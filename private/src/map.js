/* =============================================================================
   MILITARY - the Arena map. A walled army base at night: green grass, grey
   concrete walls all the way round, corner watchtowers with floodlights, a
   hangar, tents, a truck, a parked tank, sandbag nests and crates.

   Also owns everything the rest of the game asks the map:
     colliders  axis-aligned boxes the player and zombies cannot walk through
     raycast    where a bullet stops
     nav        a grid flow field that tells zombies the way to the player
   ========================================================================== */
import * as THREE from 'three';
import { tiledBox, MeshBucket, blockLit } from './voxel.js';
import { makeMapTextures } from './textures.js';
import { rand, seeded } from './util.js';

export const ARENA = 30;          // inner half-size of the walled area, metres
const WALL_T = 1.2, WALL_H = 4.2;

export function buildMilitaryMap(scene) {
  const T = makeMapTextures();
  // every solid surface of the map is lit block by block (see blockLit)
  const lam = (map, extra = {}) => blockLit(new THREE.MeshLambertMaterial({ map, ...extra }));
  const M = {
    concrete: lam(T.concrete), concreteTop: lam(T.concreteTop), sandbag: lam(T.sandbag),
    crateAmmo: lam(T.crateAmmo), crateStar: lam(T.crateStar), crateTop: lam(T.crateTop),
    barrelGreen: lam(T.barrelGreen), barrelRed: lam(T.barrelRed), barrelTop: lam(T.barrelTop),
    tent: lam(T.tent), tentDoor: lam(T.tentDoor), wood: lam(T.wood), metal: lam(T.metal),
    grate: lam(T.grate), olive: lam(T.olive), camo: lam(T.camo), tire: lam(T.tire),
    glass: lam(T.glass), hazard: lam(T.hazard), hangarDoor: lam(T.hangarDoor),
    needles: lam(T.needles), bark: lam(T.bark),
    wire: lam(T.wire, { alphaTest: 0.5, side: THREE.DoubleSide }),
    signDanger: lam(T.signDanger), signZone: lam(T.signZone), signKeep: lam(T.signKeep),
    lamp: new THREE.MeshBasicMaterial({ map: T.lamp }),
  };
  const root = new THREE.Group();
  root.name = 'map';
  scene.add(root);

  const colliders = [];
  const solid = (minX, maxX, minZ, maxZ, top, kind = 'prop') =>
    colliders.push({ minX, maxX, minZ, maxZ, top, kind });

  const B = new MeshBucket();
  const SIDES = (side, top, bottom = null) => [side, side, top, bottom, side, side];

  /* --------------------------------- ground -------------------------------- */

  T.grass.repeat.set(40, 40);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), lam(T.grass));
  ground.rotation.x = -Math.PI / 2;
  ground.matrixAutoUpdate = false;
  ground.updateMatrix();
  root.add(ground);

  const decalMat = (map, extra = {}) => lam(map, {
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, ...extra,
  });
  T.road.repeat.set(2, 26);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(4, 52), decalMat(T.road));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.01, 4);
  root.add(road);

  const pad = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), decalMat(T.helipad));
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, 0.02, -2);
  root.add(pad);

  for (const [x, z, w, d] of [[-22, 18, 6, 4], [20, -20, 4, 4], [-18, -20, 4, 2], [21, 8, 2, 4], [-24, -2, 2, 2]]) {
    const tex = T.dirt.clone();
    tex.needsUpdate = true;
    tex.repeat.set(w / 2, d / 2);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), decalMat(tex));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.012, z);
    root.add(m);
  }

  /* ------------------------------ perimeter walls -------------------------- */

  const wallSeg = tiledBox(10, WALL_H, WALL_T, 2);
  const pillar = tiledBox(1.6, WALL_H + 0.6, 1.6, 2);
  const W0 = ARENA + WALL_T / 2;
  for (let i = -3; i < 3; i++) {
    const c = i * 10 + 5;
    // north & south run along x, east & west along z
    if (!(i === -1 || i === 0)) B.box(wallSeg, c, WALL_H / 2, W0, SIDES('concrete', 'concreteTop'));
    B.box(wallSeg, c, WALL_H / 2, -W0, SIDES('concrete', 'concreteTop'));
    B.box(wallSeg, W0, WALL_H / 2, c, SIDES('concrete', 'concreteTop'), Math.PI / 2);
    B.box(wallSeg, -W0, WALL_H / 2, c, SIDES('concrete', 'concreteTop'), Math.PI / 2);
  }
  // the south wall's middle: concrete either side of a big metal gate
  const sideBit = tiledBox(5, WALL_H, WALL_T, 2);
  B.box(sideBit, -7.5, WALL_H / 2, W0, SIDES('concrete', 'concreteTop'));
  B.box(sideBit, 7.5, WALL_H / 2, W0, SIDES('concrete', 'concreteTop'));
  const gateLeaf = tiledBox(4.9, WALL_H - 0.4, 0.3, 1.2);
  B.box(gateLeaf, -2.5, (WALL_H - 0.4) / 2, ARENA + 0.4, 'metal');
  B.box(gateLeaf, 2.5, (WALL_H - 0.4) / 2, ARENA + 0.4, 'metal');
  const gateStripe = tiledBox(9.8, 0.5, 0.34, 1);
  B.box(gateStripe, 0, 0.45, ARENA + 0.4, 'hazard');
  B.box(tiledBox(9.8, 0.4, 0.4, 1), 0, WALL_H - 0.2, ARENA + 0.4, 'metal');

  for (let i = -3; i <= 3; i++) {
    const c = i * 10;
    for (const [x, z] of [[c, W0], [c, -W0], [W0, c], [-W0, c]]) {
      if (z === W0 && Math.abs(c) < 6) continue;
      B.box(pillar, x, (WALL_H + 0.6) / 2, z, SIDES('concrete', 'concreteTop'));
    }
  }
  for (const x of [-5.4, 5.4]) B.box(tiledBox(1.4, WALL_H + 1.4, 1.8, 2), x, (WALL_H + 1.4) / 2, W0, SIDES('concrete', 'concreteTop'));

  solid(-ARENA - 2, ARENA + 2, -ARENA - 2, -ARENA, 99, 'wall');
  solid(-ARENA - 2, ARENA + 2, ARENA, ARENA + 2, 99, 'wall');
  solid(-ARENA - 2, -ARENA, -ARENA - 2, ARENA + 2, 99, 'wall');
  solid(ARENA, ARENA + 2, -ARENA - 2, ARENA + 2, 99, 'wall');

  // barbed wire coils along the tops
  const wireMeshes = [];
  for (const [x, z, len, ry] of [[0, W0, 60, 0], [0, -W0, 60, 0], [W0, 0, 60, Math.PI / 2], [-W0, 0, 60, Math.PI / 2]]) {
    const tex = T.wire.clone();
    tex.needsUpdate = true;
    tex.repeat.set(len / 3.2, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.8), lam(tex, { alphaTest: 0.5, side: THREE.DoubleSide }));
    m.position.set(x, WALL_H + 0.4, z);
    m.rotation.y = ry;
    root.add(m);
    wireMeshes.push(m);
  }

  // signs on the inner faces of the walls
  const signGeo = new THREE.PlaneGeometry(2.4, 0.8);
  for (const [key, x, z, ry] of [
    ['signDanger', -16, -ARENA + 0.02, 0], ['signKeep', 18, -ARENA + 0.02, 0],
    ['signZone', ARENA - 0.02, 4, -Math.PI / 2], ['signDanger', -ARENA + 0.02, 18, Math.PI / 2],
    ['signZone', -12, ARENA - 0.02, Math.PI], ['signKeep', 14, ARENA - 0.02, Math.PI],
  ]) {
    const s = new THREE.Mesh(signGeo, M[key]);
    s.position.set(x, 2.3, z);
    s.rotation.y = ry;
    root.add(s);
  }

  /* ---------------------------------- towers ------------------------------- */

  const towers = [];
  const leg = tiledBox(0.3, 6, 0.3, 1);
  const beamX = tiledBox(3.4, 0.25, 0.25, 1);
  const beamZ = tiledBox(0.25, 0.25, 3.4, 1);
  const platform = tiledBox(3.6, 0.3, 3.6, 1);
  const railX = tiledBox(3.6, 1, 0.12, 1);
  const railZ = tiledBox(0.12, 1, 3.6, 1);
  const post = tiledBox(0.15, 2.3, 0.15, 1);
  const roof = tiledBox(4, 0.3, 4, 1);
  const lampBox = new THREE.BoxGeometry(0.7, 0.55, 0.55);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = sx * (ARENA - 1.7), cz = sz * (ARENA - 1.7);
    for (const lx of [-1.5, 1.5]) for (const lz of [-1.5, 1.5]) B.box(leg, cx + lx, 3, cz + lz, 'wood');
    for (const y of [1.1, 3.6]) {
      for (const lz of [-1.5, 1.5]) B.box(beamX, cx, y, cz + lz, 'wood');
      for (const lx of [-1.5, 1.5]) B.box(beamZ, cx + lx, y, cz, 'wood');
    }
    B.box(platform, cx, 6.1, cz, SIDES('wood', 'grate', 'wood'));
    for (const lz of [-1.74, 1.74]) B.box(railX, cx, 6.75, cz + lz, 'wood');
    for (const lx of [-1.74, 1.74]) B.box(railZ, cx + lx, 6.75, cz, 'wood');
    for (const lx of [-1.6, 1.6]) for (const lz of [-1.6, 1.6]) B.box(post, cx + lx, 7.4, cz + lz, 'wood');
    B.box(roof, cx, 8.7, cz, SIDES('metal', 'metal', 'wood'));
    solid(cx - 1.8, cx + 1.8, cz - 1.8, cz + 1.8, 9, 'tower');

    // floodlight aimed into the arena
    const lamp = new THREE.Group();
    lamp.position.set(cx - sx * 1.2, 7.25, cz - sz * 1.2);
    const housing = new THREE.Mesh(lampBox, M.metal);
    lamp.add(housing);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.42), M.lamp);
    face.position.z = 0.28;
    lamp.add(face);
    const target = new THREE.Vector3(cx * 0.35, 0, cz * 0.35);
    lamp.lookAt(target);
    root.add(lamp);
    towers.push({ lamp, target, x: cx, z: cz });
  }

  /* ---------------------------------- hangar ------------------------------- */

  const HZ0 = -ARENA, HZ1 = -22;
  B.box(tiledBox(18, 6, 8, 2), 0, 3, (HZ0 + HZ1) / 2, SIDES('metal', null));
  [[18.4, 6.0], [15.2, 6.6], [11, 7.2], [5.6, 7.7]].forEach(([w, y]) => {
    B.box(tiledBox(w, 0.6, 8.4, 2), 0, y + 0.3, (HZ0 + HZ1) / 2, SIDES('metal', 'metal'));
  });
  const door = new THREE.Mesh(new THREE.PlaneGeometry(12, 5.4), M.hangarDoor);
  door.position.set(0, 2.7, HZ1 + 0.02);
  root.add(door);
  B.box(tiledBox(12.6, 0.3, 0.3, 1), 0, 5.55, HZ1 + 0.1, 'hazard');
  for (const x of [-6.3, 6.3]) B.box(tiledBox(0.3, 5.7, 0.3, 1), x, 2.85, HZ1 + 0.1, 'hazard');
  solid(-9.2, 9.2, HZ0 - 1, HZ1, 9, 'hangar');

  // searchlight on the hangar roof: a sweeping beam and a pool of light
  const searchHead = new THREE.Group();
  searchHead.position.set(0, 8.4, -25);
  searchHead.add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.6), M.metal));
  const searchFace = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), M.lamp);
  searchFace.position.z = 0.31;
  searchHead.add(searchFace);
  root.add(searchHead);
  B.box(tiledBox(0.3, 0.6, 0.3, 1), 0, 8.1, -25, 'metal');

  /* ----------------------------------- tents ------------------------------- */

  const tentSteps = [[5, 0], [3.8, 0.7], [2.6, 1.4], [1.4, 2.1]];
  for (const tz of [-9, 9]) {
    for (const [w, y] of tentSteps) B.box(tiledBox(6, 0.7, w, 1.5), -27, y + 0.35, tz, SIDES('tent', 'tent'));
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.0), M.tentDoor);
    door.position.set(-23.98, 1.0, tz);
    door.rotation.y = Math.PI / 2;
    root.add(door);
    solid(-ARENA, -24, tz - 2.5, tz + 2.5, 2.8, 'tent');
  }

  /* ----------------------------------- truck ------------------------------- */
  {
    const x = 25.8, z0 = -16, z1 = -8;
    const zc = (z0 + z1) / 2;
    B.box(tiledBox(2.6, 1.0, 8, 2), x, 1.1, zc, 'olive');
    B.box(tiledBox(2.5, 1.5, 2.2, 2), x, 2.35, z1 - 1.1, SIDES('olive', 'olive'));
    B.box(tiledBox(2.52, 0.6, 1.6, 1), x, 2.65, z1 - 1.1, ['glass', 'glass', null, null, 'glass', null]);
    B.box(tiledBox(2.6, 1.3, 5.4, 1.5), x, 2.25, z0 + 2.7, SIDES('tent', 'tent'));
    B.box(tiledBox(2.0, 0.4, 5.4, 1.5), x, 3.1, z0 + 2.7, SIDES('tent', 'tent'));
    const wheel = tiledBox(0.5, 1.1, 1.1, 0.6);
    for (const wz of [z0 + 1.2, z0 + 2.6, z1 - 1.3]) for (const wx of [-1.35, 1.35]) B.box(wheel, x + wx, 0.55, wz, 'tire');
    B.box(tiledBox(2.7, 0.3, 0.2, 1), x, 0.9, z1 + 0.05, 'metal');
    solid(x - 1.6, x + 1.6, z0, z1 + 0.2, 3.4, 'truck');
  }

  /* ----------------------------------- tank -------------------------------- */
  {
    const x = 15, z = 15;
    for (const tx of [-2.1, 2.1]) B.box(tiledBox(0.9, 1.1, 7, 0.8), x + tx, 0.55, z, 'tire');
    B.box(tiledBox(3.6, 1.2, 6.4, 2), x, 1.5, z, 'camo');
    B.box(tiledBox(3.3, 0.3, 1.6, 2), x, 1.0, z - 3.6, 'camo');
    B.box(tiledBox(2.6, 0.9, 3, 2), x, 2.55, z + 0.4, 'camo');
    B.box(tiledBox(0.9, 0.3, 0.9, 1), x + 0.5, 3.15, z + 0.9, 'olive');
    B.box(tiledBox(0.32, 0.32, 4.2, 1), x, 2.5, z - 3.2, 'olive');
    B.box(tiledBox(0.45, 0.45, 0.6, 1), x, 2.5, z - 5.2, 'olive');
    solid(x - 2.6, x + 2.6, z - 3.5, z + 3.5, 2.8, 'tank');
  }

  /* --------------------------------- sandbags ------------------------------ */

  const bagH = 0.95;
  const bags = (minX, maxX, minZ, maxZ) => {
    const w = maxX - minX, d = maxZ - minZ;
    B.box(tiledBox(w, bagH, d, 1.9, bagH), (minX + maxX) / 2, bagH / 2, (minZ + maxZ) / 2, 'sandbag');
    solid(minX, maxX, minZ, maxZ, bagH, 'sandbag');
  };
  bags(-12, -7, -8.4, -7.6); bags(-12.8, -12, -8.4, -4);
  bags(7, 12, -8.4, -7.6); bags(12, 12.8, -8.4, -4);
  bags(-14, -9, 9.6, 10.4); bags(-14.8, -14, 6, 10.4); bags(-9, -8.2, 6, 10.4);
  bags(-7, -3, 22, 22.8); bags(3, 7, 22, 22.8);
  bags(18.5, 22, 2.6, 3.4);

  /* ---------------------------------- crates ------------------------------- */

  const crateGeo = tiledBox(1, 1, 1, 1);
  const crate = (x, z, stack = 1, variant = 0) => {
    for (let k = 0; k < stack; k++) {
      const side = (variant + k) % 2 ? 'crateStar' : 'crateAmmo';
      B.box(crateGeo, x, k + 0.5, z, SIDES(side, 'crateTop', 'crateTop'), ((variant + k) % 3) * 0.04);
    }
    solid(x - 0.5, x + 0.5, z - 0.5, z + 0.5, stack, 'crate');
  };
  crate(-17.5, 13.5); crate(-16.5, 13.5, 2, 1); crate(-17.5, 14.5, 1, 1); crate(-16.5, 14.5);
  crate(17, -12); crate(18, -12, 2, 1); crate(19, -12);
  crate(-6.5, -17.5, 1, 1); crate(-5.5, -17.5, 2);
  crate(21, 6, 2, 1); crate(22, 6);
  crate(-21, -3, 1, 1);
  crate(8.5, 24.5); crate(9.5, 24.5, 1, 1);
  crate(-3.5, 14, 1, 1);

  /* ---------------------------------- barrels ------------------------------ */

  const barrelGeo = new THREE.BoxGeometry(0.72, 1.0, 0.72);
  const barrel = (x, z, red = false) => {
    const side = red ? 'barrelRed' : 'barrelGreen';
    B.box(barrelGeo, x, 0.5, z, SIDES(side, 'barrelTop', 'barrelTop'));
    solid(x - 0.36, x + 0.36, z - 0.36, z + 0.36, 1.0, 'barrel');
  };
  barrel(-22, -19); barrel(-21.2, -19.3); barrel(-21.7, -18.3, true);
  barrel(22, 21); barrel(22.8, 21.3, true); barrel(22.3, 22.1); barrel(21.4, 21.9);
  barrel(5.6, -18.4, true); barrel(6.4, -18);
  barrel(-24, 24); barrel(-23.2, 24.4, true);
  barrel(24, -2, true); barrel(24.6, -1.4);

  /* ----------------------------- jersey barriers --------------------------- */

  const jersey = tiledBox(3, 0.9, 0.6, 1.5, 0.9);
  for (const x of [-6.5, 6.5]) {
    B.box(jersey, x, 0.45, 26.2, SIDES('concrete', 'concreteTop'));
    solid(x - 1.5, x + 1.5, 25.9, 26.5, 0.9, 'barrier');
  }

  /* -------------------------------- lamp posts ----------------------------- */

  const glowMat = new THREE.MeshBasicMaterial({
    map: T.glow, color: 0xffd080, transparent: true, opacity: 0.85, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false,
  });
  const glows = [];
  for (const [x, z] of [[-7, 2], [7, 2], [-3.5, -20.5], [3.5, -20.5]]) {
    B.box(tiledBox(0.16, 4, 0.16, 1), x, 2, z, 'metal');
    B.box(tiledBox(0.7, 0.12, 0.16, 1), x + Math.sign(-x) * 0.27, 4, z, 'metal');
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.34), M.lamp);
    head.position.set(x + Math.sign(-x) * 0.55, 3.9, z);
    root.add(head);
    const g = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.glow, color: 0xffcf7a, transparent: true, opacity: 0.8, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false,
    }));
    g.position.copy(head.position);
    g.scale.set(1.8, 1.8, 1);
    root.add(g);
    glows.push(g);
    solid(x - 0.15, x + 0.15, z - 0.15, z + 0.15, 4, 'post');
  }

  /* --------------------------- trees outside the walls --------------------- */

  const rnd = seeded(5);
  const trunk = tiledBox(0.5, 2.2, 0.5, 0.5);
  const tiers = [3.6, 2.7, 1.8, 0.9].map((w) => tiledBox(w, 1.5, w, 1));
  const trees = [];
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2 + rnd() * 0.08;
    const r = 37 + rnd() * 22;
    let x = Math.cos(a) * r, z = Math.sin(a) * r;
    const s = 0.8 + rnd() * 0.6;
    // a ring of trees reaches inside the square walls near the corners (where
    // the watchtowers stand): push those back out until the widest branches
    // clear the outside of the wall
    const edge = Math.max(Math.abs(x), Math.abs(z));
    const need = ARENA + WALL_T + 1 + 1.8 * s;
    if (edge < need) { x *= need / edge; z *= need / edge; }
    trees.push({ x, z, half: 1.8 * s });
    const m = new THREE.Matrix4().makeScale(s, s, s);
    m.setPosition(x, 1.1 * s, z);
    B.add(trunk, m, 'bark');
    tiers.forEach((g, k) => {
      const mm = new THREE.Matrix4().makeScale(s, s, s);
      mm.setPosition(x, (2.2 + k * 1.35 + 0.75) * s, z);
      B.add(g, mm, 'needles');
    });
  }

  B.build(M, root);

  /* ------------------------------------ sky -------------------------------- */

  const sky = buildSky(T);
  scene.add(sky.group);
  scene.fog = new THREE.Fog(0x0d1a33, 22, 95);
  scene.background = new THREE.Color(0x0d1a33);

  /* ---------------------------------- lighting ----------------------------- */

  const hemi = new THREE.HemisphereLight(0x8094d8, 0x2c3d26, 1.35);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xb8c8ff, 1.15);
  moon.position.copy(sky.moonDir).multiplyScalar(50);
  scene.add(moon);
  scene.add(moon.target);

  const towerLights = towers.map((t) => {
    const l = new THREE.PointLight(0xffd6a0, 9, 36, 1.1);
    l.position.copy(t.lamp.position).lerp(t.target, 0.08);
    scene.add(l);
    return l;
  });

  // fake volumetric beams from the floodlights
  const beamMat = new THREE.MeshBasicMaterial({
    map: T.beam, color: 0xffe2b0, transparent: true, opacity: 0.16, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const beams = [];
  const makeBeam = (from, to, radius) => {
    const len = from.distanceTo(to);
    const g = new THREE.CylinderGeometry(0.3, radius, len, 4, 1, true);
    g.translate(0, -len / 2, 0);
    const m = new THREE.Mesh(g, beamMat);
    m.position.copy(from);
    m.lookAt(to);
    m.rotateX(-Math.PI / 2);
    root.add(m);
    beams.push(m);
    return m;
  };
  for (const t of towers) makeBeam(t.lamp.position, t.target, 4.5);
  const poolMat = new THREE.MeshBasicMaterial({
    map: T.glow, color: 0xffd9a8, transparent: true, opacity: 0.2, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
  for (const t of towers) {
    // 16 m across, so each step of the square glow covers exactly one block
    const p = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), poolMat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(Math.round(t.target.x), 0.03, Math.round(t.target.z));
    root.add(p);
  }
  // the searchlight sweeps, so its beam and pool are rebuilt as it turns
  const searchBeamMat = beamMat.clone();
  searchBeamMat.opacity = 0.2;
  searchBeamMat.color.set(0xdfe9ff);
  const searchLen = 26;
  const sg = new THREE.CylinderGeometry(0.3, 3.2, searchLen, 4, 1, true);
  sg.translate(0, -searchLen / 2, 0);
  const searchBeam = new THREE.Mesh(sg, searchBeamMat);
  root.add(searchBeam);
  const searchPool = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), poolMat.clone());
  searchPool.material.color.set(0xdfe9ff);
  searchPool.material.opacity = 0.28;
  searchPool.rotation.x = -Math.PI / 2;
  root.add(searchPool);

  /* -------------------------------- navigation ----------------------------- */

  const nav = new NavGrid(ARENA);
  nav.build(colliders, 0.45);

  const spawnCells = [];
  for (let i = 0; i < nav.N * nav.N; i++) {
    if (nav.blocked[i]) continue;
    const { x, z } = nav.center(i);
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > ARENA - 6 && edge < ARENA - 1) spawnCells.push({ x, z });
    else if (z < -15 && z > -21 && Math.abs(x) < 9) spawnCells.push({ x, z });
  }

  /* --------------------------------- per frame ----------------------------- */

  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  let time = 0;
  function update(dt) {
    time += dt;
    sky.clouds.position.x = (time * 1.4) % sky.cloudWidth;
    const ang = Math.sin(time * 0.23) * 1.1;
    const tx = Math.sin(ang) * 16, tz = -25 + Math.cos(ang) * 22;
    tmpB.set(tx, 0, tz);
    searchHead.lookAt(tmpB);
    tmpA.copy(searchHead.position);
    searchBeam.position.copy(tmpA);
    searchBeam.lookAt(tmpB);
    searchBeam.rotateX(-Math.PI / 2);
    const len = tmpA.distanceTo(tmpB);
    searchBeam.scale.set(1, len / searchLen, 1);
    searchPool.position.set(tx, 0.035, tz);
    const flick = 0.97 + Math.sin(time * 37) * 0.015 + Math.sin(time * 13.7) * 0.015;
    for (const l of towerLights) l.intensity = 9 * flick;
  }

  // on LOW graphics the floodlights keep their glow and beams but stop lighting the scene
  const setQuality = (q) => { for (const l of towerLights) l.visible = q !== 'low'; };

  return {
    root, colliders, nav, spawnCells, towerLights, update, setQuality, trees,
    playerSpawn: { x: 0, z: 5, yaw: 0 },
    raycast: (o, d, max) => raycastWorld(colliders, o, d, max),
    segmentClear: (x0, z0, x1, z1, minTop = 0, pad = 0) => segmentClear(colliders, x0, z0, x1, z1, minTop, pad),
    bounds: ARENA,
    textures: T,
    // for the secret behind the 07 gate (secret.js)
    gate: { door, z: HZ1, halfWidth: 6, height: 5.4 },
    hemi, moon, sky: sky.group, materials: M,
  };
}

/* ------------------------------------- sky ---------------------------------- */

function buildSky(T) {
  const group = new THREE.Group();
  // the sky fades from the horizon up in hard bands (see T.sky)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(220, 16, 12), new THREE.MeshBasicMaterial({
    map: T.sky, side: THREE.BackSide, fog: false, depthWrite: false,
  }));
  dome.renderOrder = -10;
  group.add(dome);

  const rnd = seeded(77);
  const starPos = [];
  for (let i = 0; i < 520; i++) {
    const a = rnd() * Math.PI * 2, y = 0.12 + rnd() * 0.88;
    const r = Math.sqrt(1 - y * y);
    starPos.push(Math.cos(a) * r * 200, y * 200, Math.sin(a) * r * 200);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({
    color: 0xdfe6ff, size: 3, sizeAttenuation: false, fog: false, depthWrite: false,
  }));
  stars.renderOrder = -9;
  group.add(stars);

  // a square moon in a square halo
  const moonDir = new THREE.Vector3(-0.45, 0.62, -0.64).normalize();
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), new THREE.MeshBasicMaterial({
    map: T.moon, fog: false, depthWrite: false,
  }));
  moon.position.copy(moonDir).multiplyScalar(190);
  moon.lookAt(0, 0, 0);
  moon.renderOrder = -8;
  group.add(moon);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshBasicMaterial({
    map: T.glow, color: 0x4f66a0, transparent: true, opacity: 0.5, fog: false, depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  halo.position.copy(moonDir).multiplyScalar(195);
  halo.lookAt(0, 0, 0);
  halo.renderOrder = -9;
  group.add(halo);

  // blocky night clouds: flat slabs drifting overhead. The field is built
  // twice, side by side, so it can scroll forever without a seam.
  const clouds = new THREE.Group();
  const CW = 240;
  const cloudBucket = new MeshBucket();
  const crnd = seeded(91);
  for (let i = 0; i < 26; i++) {
    const w = 8 + Math.floor(crnd() * 4) * 4, d = 6 + Math.floor(crnd() * 3) * 4;
    const x = -CW / 2 + crnd() * CW, z = -110 + crnd() * 220, y = 58 + Math.floor(crnd() * 3) * 4;
    const g = new THREE.BoxGeometry(w, 3, d);
    for (const off of [0, -CW]) cloudBucket.box(g, x + off, y, z, 'cloud');
    if (crnd() < 0.6) {
      const g2 = new THREE.BoxGeometry(w * 0.5, 3, d * 0.6);
      for (const off of [0, -CW]) cloudBucket.box(g2, x + off + w * 0.3, y + 3, z, 'cloud');
    }
  }
  cloudBucket.build({
    cloud: new THREE.MeshBasicMaterial({ color: 0x27324f, transparent: true, opacity: 0.85, fog: false, depthWrite: false }),
  }, clouds);
  clouds.children.forEach((m) => { m.renderOrder = -7; });
  group.add(clouds);
  return { group, moonDir, clouds, cloudWidth: CW };
}

/* --------------------------------- ray tests -------------------------------- */

/**
 * Nearest hit of a ray against the colliders and the ground. A collider spans
 * the ground up to its top, or from minY when it has one. The hit says which
 * collider it was (c), or none for the ground.
 */
export function raycastWorld(colliders, o, d, max) {
  let best = max, nx = 0, ny = 0, nz = 0, hitC = null;
  if (d.y < -1e-6) {
    const t = -o.y / d.y;
    if (t > 0 && t < best) { best = t; nx = 0; ny = 1; nz = 0; }
  }
  for (const c of colliders) {
    let tmin = 0, tmax = best, axis = -1, sign = 0;
    const slabs = [[o.x, d.x, c.minX, c.maxX], [o.y, d.y, c.minY || 0, c.top], [o.z, d.z, c.minZ, c.maxZ]];
    let miss = false;
    for (let a = 0; a < 3; a++) {
      const [oo, dd, lo, hi] = slabs[a];
      if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) { miss = true; break; } continue; }
      let t1 = (lo - oo) / dd, t2 = (hi - oo) / dd, s = -1;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
      if (t1 > tmin) { tmin = t1; axis = a; sign = s; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) { miss = true; break; }
    }
    if (miss || axis < 0 || tmin >= best) continue;
    best = tmin;
    hitC = c;
    nx = axis === 0 ? sign : 0; ny = axis === 1 ? sign : 0; nz = axis === 2 ? sign : 0;
  }
  if (best >= max) return null;
  return { t: best, x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best, nx, ny, nz, c: hitC };
}

/** True if a straight line along the ground misses every collider taller than minTop. */
function segmentClear(colliders, x0, z0, x1, z1, minTop, pad) {
  const dx = x1 - x0, dz = z1 - z0;
  for (const c of colliders) {
    if (c.top < minTop || c.kind === 'wall') continue;
    let tmin = 0, tmax = 1;
    const ax = [[x0, dx, c.minX - pad, c.maxX + pad], [z0, dz, c.minZ - pad, c.maxZ + pad]];
    let hit = true;
    for (const [o, d, lo, hi] of ax) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { hit = false; break; } continue; }
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) { hit = false; break; }
    }
    if (hit) return false;
  }
  return true;
}

/* -------------------------------- nav grid ---------------------------------- */

/**
 * A 1 m grid over the arena. Dijkstra from the player's cell gives every cell
 * its walking distance to the player; zombies step toward the neighbour with
 * the smallest distance, which takes them around crates and walls.
 */
export class NavGrid {
  constructor(half) {
    this.half = half;
    this.N = half * 2;
    this.blocked = new Uint8Array(this.N * this.N);
    this.dist = new Float32Array(this.N * this.N).fill(Infinity);
    this.heap = new MinHeap(this.N * this.N * 4);
    this.target = -1;
  }

  build(colliders, inflate) {
    const N = this.N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i - this.half + 0.5, z = j - this.half + 0.5;
      let b = 0;
      if (Math.abs(x) > this.half - 0.5 || Math.abs(z) > this.half - 0.5) b = 1;
      for (const c of colliders) {
        if (c.kind === 'wall') continue;
        if (x > c.minX - inflate && x < c.maxX + inflate && z > c.minZ - inflate && z < c.maxZ + inflate) { b = 1; break; }
      }
      this.blocked[j * N + i] = b;
    }
  }

  cellOf(x, z) {
    const i = Math.floor(x + this.half), j = Math.floor(z + this.half);
    if (i < 0 || j < 0 || i >= this.N || j >= this.N) return -1;
    return j * this.N + i;
  }

  center(c) {
    return { x: (c % this.N) - this.half + 0.5, z: Math.floor(c / this.N) - this.half + 0.5 };
  }

  /** Recomputes walking distances to (x, z). Cheap: 3600 cells. */
  compute(x, z) {
    const N = this.N;
    let start = this.cellOf(x, z);
    if (start < 0) return;
    this.target = start;
    const dist = this.dist, blocked = this.blocked, heap = this.heap;
    dist.fill(Infinity);
    heap.clear();
    dist[start] = 0;
    heap.push(start, 0);
    const D = Math.SQRT2;
    while (heap.size) {
      const [c, d] = heap.pop();
      if (d > dist[c]) continue;
      const ci = c % N, cj = (c - ci) / N;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const n = nj * N + ni;
        if (blocked[n]) continue;
        if (di && dj && (blocked[cj * N + ni] || blocked[nj * N + ci])) continue;
        const nd = d + (di && dj ? D : 1);
        if (nd < dist[n]) { dist[n] = nd; heap.push(n, nd); }
      }
    }
  }

  /**
   * Writes the direction a walker at (x, z) should head into out. Returns
   * false when the cell has no route (then the caller walks straight).
   */
  direction(x, z, out) {
    const N = this.N;
    const c = this.cellOf(x, z);
    if (c < 0) return false;
    const ci = c % N, cj = (c - ci) / N;
    let best = this.dist[c], bi = -1;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
      const n = nj * N + ni;
      if (this.blocked[n]) continue;
      if (di && dj && (this.blocked[cj * N + ni] || this.blocked[nj * N + ci])) continue;
      if (this.dist[n] < best) { best = this.dist[n]; bi = n; }
    }
    if (bi < 0 || !Number.isFinite(best)) return false;
    const p = this.center(bi);
    const dx = p.x - x, dz = p.z - z, l = Math.hypot(dx, dz) || 1;
    out.x = dx / l; out.z = dz / l;
    return true;
  }
}

class MinHeap {
  constructor(cap) {
    this.ids = new Int32Array(cap);
    this.keys = new Float32Array(cap);
    this.size = 0;
  }
  clear() { this.size = 0; }
  push(id, key) {
    let i = this.size++;
    if (i >= this.ids.length) { this.size--; return; }
    const ids = this.ids, keys = this.keys;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      ids[i] = ids[p]; keys[i] = keys[p]; i = p;
    }
    ids[i] = id; keys[i] = key;
  }
  pop() {
    const ids = this.ids, keys = this.keys;
    const id = ids[0], key = keys[0];
    const lastId = ids[--this.size], lastKey = keys[this.size];
    let i = 0;
    while (true) {
      let l = i * 2 + 1;
      if (l >= this.size) break;
      if (l + 1 < this.size && keys[l + 1] < keys[l]) l++;
      if (keys[l] >= lastKey) break;
      ids[i] = ids[l]; keys[i] = keys[l]; i = l;
    }
    ids[i] = lastId; keys[i] = lastKey;
    return [id, key];
  }
}
