/* =============================================================================
   Plays the game in a real browser and checks, one by one, the things it is
   supposed to do. Run with: npm run verify
   ========================================================================== */
import { play } from './play.mjs';
import { openMany, TEST_ADMIN } from './harness.mjs';
import { installOV } from './overlap.mjs';
import { LINE_COUNT } from '../src/mind/lines.js';

const t = await play({ width: 1100, height: 600 });
const results = [];
let section = '';
const head = (name) => { section = name; };
const check = (name, ok, detail = '') => { results.push({ section, name, ok: !!ok, detail }); };
const ONLY = process.argv[2] ? new RegExp(process.argv[2], 'i') : null;
const want = (name) => !ONLY || ONLY.test(name);
const run = async (fn, ...a) => t.ev(fn, ...a);

/* helpers that live in the page */
await run(() => {
  const g = window.__game, ts = window.__ts;
  window.V = {
    /** An empty stretch of road, the player facing along it. */
    stage() {
      if (ts.mp && ts.mp.on) ts.mp.leave(true);
      // a section starts with you alive, and nobody after you (a chase left over is a chase in the next section)
      // (and whole: a section that ends with you missing a foot, shot off in a gunfight, or an arm cut off, does not hand it on to the next)
      if (!g.player.h.alive || g.player.gone.some(Boolean) || g.player.attached.some((a) => !a)) g.respawn(false);
      const dead = document.querySelector('#dead');
      if (dead && !dead.hidden && g.ui) { dead.hidden = true; g.ui.deadT = 0; if (g.ui.input) g.ui.input.enabled = true; }
      g.police?.reset();
      if (g.police) g.police.reports.length = 0;
      g.bots?.clear();
      T.clear();
      for (const o of g.props.slice()) g.removeProp(o);
      const p = g.player;
      g.weapons.dropFrom(p, true);
      if (p.vest) p.removeVest();
      if (p.helmet) p.removeHelmet();
      for (const slot of ['arms', 'legs', 'neck']) p.removeGuard?.(slot);
      if (p.cuffed) g.weapons.uncuff(p, null);
      p.tased = 0; p.dazeT = 0;
      for (const it of g.weapons.items.slice()) g.weapons.remove(it);
      g.grab?.clear();
      g.powers?.clear();
      g.ropes?.clear(); g.fire?.clear(); g.frost?.clear(); g.arrows?.clear(); g.grenades?.clear(); p.throwing = null; g.air?.clear(); g.army?.clear(); g.power?.clear(); g.voxels?.clear(); g.scenes?.clear(); if (g.daylight && g.daylight.mode !== 'day') g.daylight.set('day');
      if (p.car) g.traffic.exit(p);
      g.traffic?.clearCars();
      p.h.heal(); p.reset(0, -18, Math.PI / 2);
      g.camYaw = Math.PI / 2; g.camPitch = -0.08; g.gore.clean(); g.aimToggle = false;
      if (g.slowmo || g.slowK) { g.slowmo = false; g.slowK = 0; g.timeScale = 1; }
      g.paused = false; g.advance(0.3);
    },
    give(type) { const p = g.player; const it = g.weapons.spawn(type, p.x + 0.3, 1, p.z); g.advance(0.3); g.weapons.pickUp(it); g.advance(0.3); return it; },
    aimAt(b) { const a = g.aim; const dx = b.px - a.ox, dy = b.py - a.oy, dz = b.pz - a.oz; g.camYaw = Math.atan2(dx, dz); g.camPitch = Math.atan2(dy, Math.hypot(dx, dz)); },
    still(h) { h.brain = { update() {}, pause: 0, mode: 'wander' }; return h; },
    /** How things stand, for a check that fails. */
    state() {
      const p = g.player, P = g.police;
      return { st: p.state, alive: p.h.alive, cuffed: !!p.cuffed, tased: +(p.tased || 0).toFixed(1), reload: !!p.reload, swap: !!p.swap, weapon: p.weapon ? p.weapon.type : null,
        wanted: P ? P.wanted : -1, cops: g.humans.filter((h) => h.officer).length, slow: g.slowmo, scale: g.timeScale, paused: g.paused, doctor: g.doctor != null, t: +g.time.toFixed(1),
        gone: p.gone.map((x, i) => (x ? i : -1)).filter((i) => i >= 0), detached: p.attached.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0), id: p.id };
    },
    /** Signed in as the test admin (whose address the test pages are told is the admin's). */
    async admin() {
      const a = ts.auth;
      if (a.admin) return;
      let r = await a.signIn({ email: 'admin@test.invalid', password: 'admin-pass-1' });
      if (r.error) r = await a.signUp({ email: 'admin@test.invalid', password: 'admin-pass-1', confirm: 'admin-pass-1', name: 'Admin' });
    },
  };
});

/* the suite plays as the admin (the abilities and the cheats are the admin's); the account and admin sections sign out to check everybody else */
await run(() => V.admin());

/* ------------------------------- the page ------------------------------- */
head('Page');
if (want('Page')) {
  const r = await run(() => ({ title: document.title, hud: !document.querySelector('#hud').hidden, menu: document.querySelector('#menu').hidden }));
  check('is called The Suffering', /the suffering/i.test(r.title), r.title);
  check('PLAY starts the game', r.hud && r.menu);
}

/* ------------------------------- controls ------------------------------- */
head('Controls');
if (want('Controls')) {
  const r = await run(() => {
    const vis = (s) => { const e = document.querySelector(s); if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 20 && b.height > 20 && getComputedStyle(e).visibility !== 'hidden'; };
    return { stick: vis('#stick-base'), crouch: vis('#btn-crouch'), jump: vis('#btn-jump'), attack: vis('#btn-attack') };
  });
  check('joystick on screen', r.stick);
  check('crouch button on screen', r.crouch);
  check('jump button on screen', r.jump);
  check('attack button on screen', r.attack);

  // the joystick itself, dragged with a real pointer
  const box = await run(() => { const b = document.querySelector('#stick-base').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 }; });
  await run(() => { V.stage(); window.__x0 = __game.player.x; __game.paused = false; });
  await t.page.mouse.move(box.x, box.y);
  await t.page.mouse.down();
  await t.page.mouse.move(box.x, box.y - box.r * 0.9, { steps: 4 });
  const mv = await run(() => { const g = __game, m = { ...__ts.input.move }; g.advance(1.5); return { m, dx: g.player.x - window.__x0, speed: g.player.speed }; });
  await t.page.mouse.up();
  await run(() => { __game.advance(0.4); __game.paused = true; });
  check('pushing the joystick walks the player', mv.dx > 3, `moved ${mv.dx.toFixed(1)} m at ${mv.speed.toFixed(1)} m/s`);

  const j = await run(() => { const g = __game, p = g.player; V.stage(); const y0 = p.y; T.press('jump'); g.advance(0.05); T.release('jump'); let top = 0; for (let i = 0; i < 60; i++) { g.advance(1 / 60); top = Math.max(top, p.y - y0); } return top; });
  check('jump button jumps', j > 0.6, `${j.toFixed(2)} m`);
  const c = await run(() => { const g = __game, p = g.player; V.stage(); const h0 = p.bodies[4].py; T.press('crouch'); g.advance(0.05); T.release('crouch'); g.advance(0.7); const h1 = p.bodies[4].py; T.press('crouch'); g.advance(0.05); T.release('crouch'); g.advance(0.7); return { h0, h1, h2: p.bodies[4].py }; });
  check('crouch button crouches and stands again', c.h0 - c.h1 > 0.3 && c.h2 - c.h1 > 0.3, `head ${c.h0.toFixed(2)} -> ${c.h1.toFixed(2)} -> ${c.h2.toFixed(2)} m`);
}

/* -------------------------------- melee --------------------------------- */
head('Melee');
for (const kit of ['fists', 'knife', 'machete']) {
  if (!want('Melee')) continue;
  const r = await run((kit) => {
    const g = __game, w = g.weapons, out = [];
    for (let i = 0; i < 4; i++) {
      V.stage();
      if (kit !== 'fists') V.give(kit);
      const h = V.still(T.dummy(1.0));
      g.advance(0.4);
      const before = h.h.wounds.length, pain0 = h.h.pain;
      const name = w.def.moves[i];
      w.attack(i); g.advance(1.3);
      out.push({ name, hit: h.h.wounds.length > before || h.h.pain > pain0 + 1 || !!h.gone.some((x) => x), types: h.h.wounds.slice(before).map((x) => x.type) });
    }
    return out;
  }, kit).catch((e) => ({ error: String(e) }));
  if (r.error) { check(`${kit}: four attacks`, false, r.error); continue; }
  const names = new Set(r.map((x) => x.name));
  check(`${kit}: four different attacks`, names.size === 4, [...names].join(', '));
  check(`${kit}: every attack connects`, r.every((x) => x.hit), r.map((x) => `${x.name}:${x.hit ? 'hit' : 'MISS'}`).join(' '));
  if (kit !== 'fists') check(`${kit}: leaves cuts, slashes or stab wounds`, r.some((x) => x.types.some((ty) => ty === 'cut' || ty === 'slash' || ty === 'stab')), [...new Set(r.flatMap((x) => x.types))].join(', '));
}

/* ------------------------------- the city ------------------------------- */
head('City');
if (want('City')) {
  const r = await run(() => {
    const g = __game, city = g.city;
    V.stage();
    __ts.settings.people = 14; g.traffic.setCount(8);
    for (let i = 0; i < 14; i++) { const s = city.randomPavement(); g.spawnHuman(s.x, s.z); }
    // the traffic (not the cars parked about the city), and the people on foot (not the ones driving it)
    const traffic = g.traffic.cars.filter((c) => c.traffic && c.mode === 'rail');
    const cars0 = traffic.map((c) => [c.x, c.z]);
    const ppl = g.humans.filter((h) => !h.isPlayer && !h.car), p0 = ppl.map((h) => [h.x, h.z]);
    let onRoad = 0, jay = 0, samples = 0, carsOff = 0;
    const R = [-90, -54, -18, 18, 54, 90];
    const roadAt = (x, z) => R.some((r) => Math.abs(x - r) < 4.5 || Math.abs(z - r) < 4.5);
    // properly out in the carriageway (not just a foot over the kerb) and nowhere near a corner, where the crossings are
    const midBlock = (x, z) => (R.some((r) => Math.abs(x - r) < 3.9) && !R.some((r) => Math.abs(z - r) < 9)) || (R.some((r) => Math.abs(z - r) < 3.9) && !R.some((r) => Math.abs(x - r) < 9));
    for (let i = 0; i < 40; i++) {
      g.advance(0.5);
      for (const h of ppl) { if (h.removed || h.state !== 0 || h.car) continue; samples++; if (roadAt(h.x, h.z)) onRoad++; if (midBlock(h.x, h.z)) jay++; }
      for (const c of traffic) if (!roadAt(c.x, c.z)) carsOff++;
    }
    const carMoved = traffic.map((c, i) => Math.hypot(c.x - cars0[i][0], c.z - cars0[i][1]));
    const walked = ppl.map((h, i) => Math.hypot(h.x - p0[i][0], h.z - p0[i][1]));
    carMoved.sort((a, b) => a - b);
    return { cars: traffic.length, drivers: traffic.filter((c) => c.seats[0]).length, carMoved: carMoved[carMoved.length >> 1], slowest: carMoved[0], carsOff, walkers: walked.filter((d) => d > 3).length, people: ppl.length, pavement: 1 - onRoad / Math.max(1, samples), jay: jay / Math.max(1, samples), upright: ppl.filter((h) => h.state === 0).length };
  });
  check('cars drive down the streets, somebody at every wheel', r.cars >= 6 && r.drivers === r.cars && r.carMoved > 40 && r.slowest > 2 && r.carsOff === 0, `${r.cars} cars, ${r.drivers} with drivers; in 20 s the typical one covered ${r.carMoved.toFixed(0)} m and the slowest (held up at a crossing) ${r.slowest.toFixed(0)} m; never off the road`);
  check('people walk on the pavements', r.walkers >= r.people * 0.6 && r.pavement > 0.6 && r.jay < 0.03, `${r.walkers}/${r.people} walked more than 3 m; ${(r.pavement * 100).toFixed(0)}% of the time on pavement, the rest on crossings at the corners; ${(r.jay * 100).toFixed(1)}% in the road mid-block`);
}

/* ------------------------------- sandbox -------------------------------- */
head('Sandbox menu');
if (want('Sandbox menu')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  const open = await run(() => !document.querySelector('#sandbox').hidden);
  check('the menu opens', open);
  const before = await run(() => ({ p: __game.humans.length, c: __game.props.filter((o) => o.kind === 'crate').length, w: __game.weapons.items.map((i) => i.type) }));
  for (const what of ['human', 'crate', 'm1911', 'ak47', 'knife', 'machete']) await t.page.click(`[data-spawn="${what}"]`);
  const after = await run(() => ({ p: __game.humans.length, c: __game.props.filter((o) => o.kind === 'crate').length, w: __game.weapons.items.map((i) => i.type) }));
  check('spawns a human', after.p === before.p + 1);
  check('spawns a crate', after.c === before.c + 1);
  for (const [type, name] of [['m1911', 'M1911'], ['ak47', 'AK-47'], ['knife', 'knife'], ['machete', 'machete']]) check(`spawns the ${name}`, after.w.filter((x) => x === type).length === before.w.filter((x) => x === type).length + 1);
  await t.page.click('[data-close="sandbox"]');
  await run(() => { __game.paused = true; });
}

/* ------------------------------- firearms ------------------------------- */
head('Firearms');
for (const gun of ['m1911', 'ak47']) {
  if (!want('Firearms')) continue;
  const r = await run((gun) => {
    const g = __game, w = g.weapons;
    V.stage();
    const it = V.give(gun);
    // a wall to put holes in, and then a person
    let holes = 0; const orig = g.gore.hole.bind(g.gore); g.gore.hole = (...a) => { holes++; return orig(...a); };
    g.camYaw = 0; g.camPitch = 0.02; g.advance(0.2);
    const a0 = it.ammo;
    for (let i = 0; i < 3; i++) { w.fire(); g.advance(0.3); }
    const used = a0 - it.ammo;
    g.gore.hole = orig;
    g.camYaw = Math.PI / 2; g.advance(0.2);
    const h = V.still(T.dummy(4));
    g.advance(0.3);
    for (let i = 0; i < 3; i++) { V.aimAt(h.bodies[2]); g.advance(0.05); }
    w.fire(); g.advance(0.6);
    const shot = h.h.wounds.filter((x) => x.type === 'gunshot').length;
    w.reload(); g.advance(3.2);
    return { mag: it.def.mag, used, holes, shot, reloaded: it.ammo };
  }, gun);
  const name = gun === 'm1911' ? 'M1911' : 'AK-47';
  check(`${name} fires and uses ammunition`, r.used === 3, `${r.used} rounds from a magazine of ${r.mag}`);
  check(`${name} leaves bullet holes`, r.holes >= 3, `${r.holes} holes`);
  check(`${name} wounds a person`, r.shot >= 1, `${r.shot} gunshot wound(s)`);
  check(`${name} reloads`, r.reloaded === r.mag);
}

/* --------------------------- ragdolls, stumbling ------------------------ */
head('Ragdolls and stumbling');
if (want('Ragdolls and stumbling')) {
  const r = await run(() => {
    const g = __game;
    V.stage();
    const a = V.still(T.dummy(3));
    g.advance(0.3);
    a.react(40, 1, 0, null);
    const s0 = T.state(a); let moved = 0; const x0 = a.x;
    for (let i = 0; i < 80 && a.state === 1; i++) { g.advance(0.05); }
    moved = Math.hypot(a.x - x0, 0);
    const s1 = T.state(a);
    const b = T.dummy(3, 2);
    g.advance(0.3);
    b.react(120, 1, 0, null);
    const s2 = T.state(b);
    g.advance(1.5);
    const low = b.bodies[2].py - b.y;
    let up = -1;
    for (let i = 0; i < 200; i++) { g.advance(0.05); if (b.state === 0) { up = i * 0.05 + 1.5; break; } }
    return { s0, s1, moved, s2, low, up, joints: b.joints.length, parts: b.bodies.length };
  });
  check('a hard shove makes someone stumble and catch themselves', r.s0 === 'STUMBLE' && r.s1 === 'ANIM', `${r.s0} -> ${r.s1} after staggering ${r.moved.toFixed(1)} m`);
  check('a harder one drops them as a ragdoll', r.s2 === 'RAGDOLL' && r.low < 0.8, `${r.parts} bodies on ${r.joints} joints, chest ${r.low.toFixed(2)} m off the ground`);
  check('they get up again', r.up > 0, r.up > 0 ? `after ${r.up.toFixed(1)} s` : 'still down after 11 s');
}

/* ------------------------------ doctor mode ----------------------------- */
head('Doctor mode');
if (want('Doctor mode')) {
  await run(() => { const g = __game; V.stage(); const h = V.still(T.dummy(3)); window.PT = h; g.advance(1.2); g.paused = false; });
  await t.page.click('#btn-doctor');
  await t.page.waitForTimeout(500);
  // where they are on the screen now that the camera has settled and a frame has been drawn
  const pos = await run(() => { const h = window.PT, o = []; __game.toScreen(h.bodies[2].px, h.bodies[2].py, h.bodies[2].pz, o); return { x: o[0], y: o[1] }; });
  await t.page.mouse.click(pos.x, pos.y);
  await t.page.waitForFunction(() => { const e = document.querySelector('#doc-cond-label'); return e && e.textContent.trim().length > 2; }, null, { timeout: 8000 }).catch(() => {});
  const r = await run(() => {
    const txt = (s) => (document.querySelector(s) || {}).textContent || '';
    return { picked: __game.selected === window.PT, name: txt('#doc-name'), cond: txt('#doc-cond-label'), vitals: (txt('#doc-vitals') + txt('#doc-state')).toUpperCase(), emo: txt('#doc-emotions').toUpperCase() };
  });
  check('tapping a person selects them', r.picked, r.name);
  check('shows their condition', r.cond.length > 2, r.cond);
  for (const k of ['AIR', 'NAUSEA', 'TEMP', 'SHOCK', 'PAIN', 'BLOOD']) check(`shows ${k.toLowerCase()}`, r.vitals.includes(k));
  for (const k of ['FEAR', 'ANGER', 'SADNESS', 'JOY', 'SURPRISE', 'BOREDOM']) check(`shows ${k.toLowerCase()}`, r.emo.includes(k));

  await t.page.click('[data-tab="xray"]');
  // the plate is redrawn a few times a second: give it time for one (reading it back repeatedly would only make the browser complain)
  await t.page.waitForTimeout(1200);
  const x0 = await run(() => { const c = document.querySelector('#doc-xray'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let lit = 0; for (let i = 0; i < d.length; i += 16) if (d[i] + d[i + 1] + d[i + 2] > 240) lit++; return { lit, w: c.width, h: c.height, legend: document.querySelector('#doc-legend').textContent }; });
  check('the X-ray draws a skeleton and organs', x0.lit > 800, `${x0.lit} lit samples on a ${x0.w}x${x0.h} plate`);
  // break a bone and puncture an organ, then look again
  const dmg = await run(() => {
    const g = __game, h = window.PT, pl = g.player;
    const arm = h.bodies[8]; h.hit({ part: 8, type: 'blunt', power: 2.6, point: [arm.px, arm.py, arm.pz], dir: [-1, 0, 0], normal: [1, 0, 0], impulse: 4, attacker: pl, weapon: 'fists' });
    // three rounds across the chest: whatever their build, one of them finds a lung or the heart
    const c = h.bodies[2]; for (const dz of [-0.08, 0, 0.08]) h.hit({ part: 2, type: 'bullet', power: 1, point: [c.px + 0.1, c.py + 0.04, c.pz + dz], dir: [-1, 0, 0], normal: [1, 0, 0], impulse: 2, attacker: pl, weapon: 'm1911', through: true });
    g.advance(1);
    const bones = Object.keys(h.h.bones).filter((k) => h.h.boneState(k) !== 'intact');
    const organs = Object.keys(h.h.organs).filter((k) => h.h.organs[k] < 100);
    return { bones, organs };
  });
  await t.page.waitForTimeout(300);
  const f = await run(() => document.querySelector('#doc-findings').textContent);
  check('bones can be damaged', dmg.bones.length > 0, dmg.bones.join(', '));
  check('organs can be damaged', dmg.organs.length > 0, dmg.organs.join(', '));
  check('the X-ray reports the damage', f.length > 10, f.slice(0, 110));
  await t.page.click('[data-close="doctor"]');
  await run(() => { __game.paused = true; });
}

/* --------------------------------- gore --------------------------------- */
head('Wounds and blood');
if (want('Wounds and blood')) {
  const r = await run(() => {
    const g = __game, out = {};
    V.stage(); V.give('machete');
    // an arm off at the elbow
    const a = V.still(T.dummy(1.2));
    g.advance(0.3);
    const s0 = { ...g.gore.stats }, blood0 = a.h.blood;
    a.sever(9, [1, 2, 0]);
    let streams = 0;
    for (let i = 0; i < 60; i++) { g.advance(0.05); streams = Math.max(streams, g.gore.stats.streams); }
    out.amputated = !a.attached[9] && !a.attached[10] && a.attached[8];
    out.piece = g.pieces.length;
    out.bleed = a.h.bleedOut; out.lost = blood0 - a.h.blood;
    out.emitted = g.gore.stats.emitted - s0.emitted; out.parted = g.gore.stats.parted - s0.parted; out.landed = g.gore.stats.landed - s0.landed;
    out.streams = streams; out.pools = g.gore.pools.length;
    // a head off
    const b = V.still(T.dummy(1.2, 2));
    g.advance(0.3);
    b.sever(4, [0, 3, 1]);
    g.advance(0.5);
    out.decap = !b.attached[4] && !b.h.alive; out.cause = b.h.cause;
    // a leg hit until it comes apart
    const c = V.still(T.dummy(3, -2));
    g.advance(0.3);
    let burst = false, shots = 0; const gibs0 = g.gore.gibCount ? g.gore.gibCount() : 0;
    const leg = c.bodies[12];
    for (; shots < 14 && !c.gone[12]; shots++) {
      const rep = c.hit({ part: 12, type: 'bullet', power: 1.25, point: [leg.px + 0.05, leg.py, leg.pz], dir: [-1, 0, 0], normal: [1, 0, 0], impulse: 2, attacker: g.player, weapon: 'ak47', hp: 34 });
      if (rep && rep.burst) burst = true;
      g.advance(0.1);
    }
    out.burst = burst || c.gone[12]; out.shots = shots;
    return out;
  });
  check('amputation: a limb comes off and lies where it fell', r.amputated && r.piece >= 1, `${r.piece} severed piece(s) on the ground`);
  check('the stump bleeds', r.bleed > 5 && r.lost > 50, `${r.bleed.toFixed(0)} ml/s, ${r.lost.toFixed(0)} ml lost in 3 s`);
  check('blood leaves in streams', r.streams > 0 && r.emitted > 40, `${r.emitted} drops emitted, up to ${r.streams} linked into streams at once`);
  check('streams part into single drops', r.parted > 5, `${r.parted} links broke`);
  check('blood lands and pools', r.landed > 10 && r.pools > 0, `${r.landed} drops landed, ${r.pools} pool(s)`);
  check('decapitation', r.decap, r.cause);
  check('a limb explodes when it takes enough damage', r.burst, `after ${r.shots} rifle rounds`);
}

/* ---------------------------- seeing, hearing --------------------------- */
head('Senses');
if (want('Senses')) {
  const r = await run(() => {
    const g = __game, p = g.player, out = {};
    V.stage();
    const f = V.still(g.spawnHuman(4, -18, -Math.PI / 2));   // facing the player
    const bk = V.still(g.spawnHuman(4, -15, Math.PI / 2));    // back turned
    const far = V.still(g.spawnHuman(60, -18, -Math.PI / 2)); // a long way off
    g.advance(1.2);
    out.front = f.mind.canSeeHuman(p) > 0; out.behind = bk.mind.canSeeHuman(p) > 0;
    out.sees = f.mind.sees.map((s) => s.text).join('; ');
    // a crate between them hides the player (they are crouched behind it)
    V.give('m1911');
    g.camYaw = 0; g.camPitch = 0.6; g.advance(0.1);
    g.weapons.fire(); g.advance(0.6);
    const heard = (h) => h.mind.memory.filter((m) => m.sense === 'heard').map((m) => m.text);
    out.nearHeard = heard(bk).join(' | '); out.farHeard = heard(far).join(' | ');
    out.deaf = bk.mind.deaf;
    out.turnedFear = bk.mind.emo.fear;
    // touch: a punch from behind, by someone they never saw
    const v = V.still(g.spawnHuman(-6, -18, -Math.PI / 2));
    g.advance(0.5);
    const c = v.bodies[2];
    v.hit({ part: 2, type: 'blunt', power: 0.8, point: [c.px, c.py, c.pz], dir: [-1, 0, 0], normal: [1, 0, 0], impulse: 5, attacker: p, weapon: 'fists' });
    g.advance(1.2);
    out.felt = v.mind.memory.filter((m) => m.sense === 'felt').map((m) => m.text).join(' | ');
    out.feels = v.mind.feels.join('; ');
    return out;
  });
  check('someone facing you sees you', r.front, r.sees);
  check('someone with their back turned does not', !r.behind);
  check('a gunshot is heard nearby', /shot|gun|bang/i.test(r.nearHeard), r.nearHeard.slice(0, 120));
  check('and heard differently from far away', r.farHeard.length > 0 && r.farHeard !== r.nearHeard, r.farHeard.slice(0, 120));
  check('a close gunshot leaves ears ringing and a fright', r.deaf > 0 && r.turnedFear > 20, `deafened ${r.deaf.toFixed(0)}, fear ${r.turnedFear.toFixed(0)}`);
  check('a blow is felt, and they know what they did not see', /blow|hit/i.test(r.felt), r.felt.slice(0, 140));
}

/* --------------------------------- speech ------------------------------- */
head('Speech');
if (want('Speech')) {
  const r = await run(async () => {
    const g = __game, v = __ts.voices, out = {};
    V.stage();
    const said = []; const orig = g.speech.say.bind(g.speech);
    g.speech.say = (h, text, o) => { if (!h.isPlayer) said.push({ text, ai: !!(o && o.ai) }); return orig(h, text, o); };
    const h = g.spawnHuman(2.2, -18, -Math.PI / 2); h.brain.pause = 60;
    g.advance(1);
    g.speech.playerSay('What is your name?'); g.advance(3.5);
    out.scripted = said.map((s) => s.text).join(' / ');
    out.heardYou = h.mind.memory.some((m) => /What is your name/.test(m.text));
    // with Claude connected, the answer comes from Claude instead
    said.length = 0;
    let prompt = '';
    v.sample = { json: async (p) => { prompt = p; const ids = [...p.matchAll(/#(\d+):/g)].map((m) => Number(m[1])); return { lines: ids.map((id) => ({ id, say: 'My cat is called Admiral Biscuit.', shout: false })) }; } };
    const idle0 = v.calls; g.advance(5); out.idleCalls = v.calls - idle0;
    g.speech.playerSay('Tell me something nobody scripted');
    for (let i = 0; i < 30; i++) { g.advance(0.1); await new Promise((r) => setTimeout(r, 5)); }
    out.ai = said.filter((s) => s.ai).map((s) => s.text).join(' / ');
    out.promptHas = /Sees:/.test(prompt) && /Emotions:/.test(prompt) && /Recently/.test(prompt) && /Tell me something nobody scripted/.test(prompt);
    v.sample = null; g.speech.say = orig;
    return out;
  });
  check('a good stock of scripted lines', LINE_COUNT >= 300, `${LINE_COUNT} lines`);
  check('people hear what you say and answer', r.heardYou && r.scripted.length > 0, r.scripted);
  check('connected to Claude, they can say anything', /Admiral Biscuit/.test(r.ai), r.ai);
  check('Claude is told what they see, feel and remember', r.promptHas);
  check('Claude is never called unless you speak or ask', r.idleCalls === 0, `${r.idleCalls} calls in 5 quiet seconds`);
}

/* ------------------------ people crouch and jump ------------------------ */
head('People');
if (want('People')) {
  const r = await run(() => {
    const g = __game, out = {};
    V.stage();
    const h = g.spawnHuman(3, -18, 0);
    let mode = 'stand';
    h.brain = { update() { h.intent.mx = 0; h.intent.mz = 0; h.intent.crouch = mode === 'crouch'; if (mode === 'jump') { h.intent.jump = true; mode = 'stand'; } }, pause: 0, mode: 'wander' };
    g.advance(0.6);
    const head0 = h.bodies[4].py;
    mode = 'crouch'; g.advance(0.8);
    out.crouch = head0 - h.bodies[4].py;
    mode = 'stand'; g.advance(0.8);
    const y0 = h.y; mode = 'jump'; let top = 0;
    for (let i = 0; i < 60; i++) { g.advance(1 / 60); top = Math.max(top, h.y - y0); }
    out.jump = top;
    // and of their own accord: a shot close by
    g.removeHuman(h);
    let ducked = 0, jumped = 0, n = 10;
    const crowd = [];
    for (let i = 0; i < n; i++) crowd.push(g.spawnHuman(4 + (i % 5) * 1.6, -19 + Math.floor(i / 5) * 2.2, -Math.PI / 2));
    g.advance(1);
    V.give('m1911'); g.camYaw = 0; g.camPitch = 0.6; g.advance(0.1);
    g.weapons.fire();
    const seenDuck = new Set(), seenJump = new Set();
    for (let i = 0; i < 60; i++) { g.advance(0.05); for (const c of crowd) { if (c.crouching) seenDuck.add(c.id); if (!c.grounded && c.state === 0 && c.vy > 1) seenJump.add(c.id); } }
    out.ducked = seenDuck.size; out.jumped = seenJump.size; out.n = n;
    out.modes = crowd.map((c) => c.brain.mode).join(',');
    return out;
  });
  check('a person can crouch', r.crouch > 0.3, `head drops ${r.crouch.toFixed(2)} m`);
  check('a person can jump', r.jump > 0.5, `${r.jump.toFixed(2)} m`);
  check('they duck or jump on their own when a shot goes off', r.ducked + r.jumped > 0, `${r.ducked} ducked, ${r.jumped} jumped out of ${r.n} (${r.modes})`);
}

/* --------------------------------- hands -------------------------------- */
head('Fingers');
if (want('Fingers')) {
  const r = await run(() => {
    const g = __game, out = {};
    V.stage();
    let pose = 'rest';
    const h = g.spawnHuman(3, -18, 0);
    h.brain = { update() { h.pose.handsUp = pose === 'up' ? 1 : 0; if (pose === 'fist') h.guardT = 1; }, pause: 0, mode: 'wander' };
    // how far the tip of the index finger is from the middle of the palm, and which way the two segments point
    const tip = () => { const m = g.boxes.m, a = h.fingers[1][0] * 16, b = h.fingers[1][1] * 16, hand = h.bodies[10];
      return { reach: Math.hypot(m[b + 12] - hand.px, m[b + 13] - hand.py, m[b + 14] - hand.pz), bend: Math.acos(Math.max(-1, Math.min(1, (m[a + 4] * m[b + 4] + m[a + 5] * m[b + 5] + m[a + 6] * m[b + 6]) / (Math.hypot(m[a + 4], m[a + 5], m[a + 6]) * Math.hypot(m[b + 4], m[b + 5], m[b + 6]))))) }; };
    g.advance(1); out.rest = { curl: h.curl[1], ...tip() };
    pose = 'fist'; g.advance(1); out.fist = { curl: h.curl[1], ...tip() };
    pose = 'up'; g.advance(1.2); out.up = { curl: h.curl[1], splay: h.splay[1], ...tip() };
    out.boxes = h.fingers[0].length + h.fingers[1].length;
    out.drawn = h.fingers[0].concat(h.fingers[1]).every((i) => g.boxes.m[i * 16 + 15] === 1);
    V.give('m1911'); g.advance(0.6);
    out.grip = { curl: g.player.curl[1], trigger: g.player.trigger };
    return out;
  });
  check('each hand has four fingers and a thumb, in two parts each', r.boxes === 20 && r.drawn, `${r.boxes} segments drawn`);
  check('the segments turn at their joints', r.fist.bend > 1.0 && r.up.bend < 0.3, `second joint bent ${r.fist.bend.toFixed(2)} rad in a fist, ${r.up.bend.toFixed(2)} rad with the hand open`);
  check('fingers close into a fist and open for raised hands', r.fist.curl > 0.9 && r.up.curl < 0.15 && r.fist.reach < r.up.reach - 0.02, `fingertip ${(r.up.reach * 100).toFixed(1)} cm from the palm open, ${(r.fist.reach * 100).toFixed(1)} cm closed; at rest ${(r.rest.reach * 100).toFixed(1)} cm`);
  check('a hand closes round a grip, trigger finger apart', r.grip.curl > 0.9 && r.grip.trigger < 0.7, `grip ${r.grip.curl.toFixed(2)}, trigger finger ${r.grip.trigger.toFixed(2)}`);
}

/* -------------------------------- holsters ------------------------------ */
head('Holstering');
if (want('Holstering')) {
  await run(() => { const g = __game; V.stage(); g.weapons.give(g.player, 'm1911'); g.weapons.give(g.player, 'ak47'); g.advance(0.5); g.paused = false; });
  const a = await run(() => { const g = __game, p = g.player, w = g.weapons, it = w.inventory[0], ak = w.inventory[1], hip = p.bodies[0], chest = p.bodies[2], v = [0, 0, 0];
    chest.toLocal(ak.px, ak.py, ak.pz, v);
    return { hand: p.weapon ? p.weapon.type : null, shown: it.shown && ak.shown, hipDist: Math.hypot(it.px - hip.px, it.py - hip.py, it.pz - hip.pz), behind: v[2], btn: !document.querySelector('#btn-holster').hidden, label: document.querySelector('#holster-label').textContent }; });
  check('a pistol not in the hand rides on the hip', a.hand === null && a.shown && a.hipDist < 0.3, `${(a.hipDist * 100).toFixed(0)} cm from the middle of the hips`);
  check('a rifle not in the hand is slung across the back', a.behind < -0.1, `${(-a.behind * 100).toFixed(0)} cm behind the chest`);
  check('the HOLSTER button offers to draw', a.btn && a.label === 'DRAW', a.label);
  await t.page.keyboard.press('KeyH');
  await run(() => { __game.paused = true; });
  const b = await run(() => { const g = __game, p = g.player; g.paused = false; g.advance(0.15); const mid = { swap: !!p.swap, reach: p.anim.reachW, hand: p.weapon ? p.weapon.type : null }; g.advance(0.9); g.paused = true;
    return { mid, hand: p.weapon ? p.weapon.type : null, label: document.querySelector('#holster-label').textContent, hold: p.hold }; });
  check('H reaches for it', b.mid.swap && b.mid.reach > 0.2 && b.mid.hand === null, `arm ${(b.mid.reach * 100).toFixed(0)}% of the way to the holster, hand still empty`);
  check('and it comes out into the hand', b.hand !== null && b.label === 'HOLSTER', `${b.hand} in hand, held as ${b.hold}`);
  const c = await run(() => { const g = __game, p = g.player, w = g.weapons; g.paused = false; const fired0 = w.equipped.ammo; w.holster(); g.advance(0.1); const blocked = !w.fire(); g.advance(1); const out = { hand: p.weapon ? p.weapon.type : null, blocked, ammo: w.inventory.map((i) => i.ammo), fired0 }; g.paused = true; return out; });
  check('HOLSTER puts it away again, and nothing fires on the way', c.hand === null && c.blocked);
}

/* --------------------------------- reload ------------------------------- */
head('Reloading');
for (const gun of ['m1911', 'ak47']) {
  if (!want('Reloading')) continue;
  const r = await run((gun) => {
    const g = __game, p = g.player, w = g.weapons, out = { stages: [] };
    V.stage(); V.give(gun); g.camYaw = 0; g.camPitch = 0.3; g.advance(0.3);
    const it = w.equipped;
    for (let i = 0; i < 3; i++) { w.fire(); g.advance(gun === 'ak47' ? 0.12 : 0.3); }
    out.before = it.ammo;
    const handL = p.bodies[7], hip = p.bodies[0];
    const rest = Math.hypot(handL.px - hip.px, handL.py - hip.py, handL.pz - hip.pz);
    w.reload(); out.started = !!p.reload;
    let sawOut = false, sawFull = false, sawSlide = false, minBelt = 9, canFire = false, mags0 = w.casings.filter((c) => c.size).length, tilt = 0, hidden = false;
    const dur = it.def.reload;
    for (let t = 0; t < dur + 0.4; t += 1 / 30) {
      g.advance(1 / 30);
      if (it.magOut) { sawOut = true; hidden = hidden || it.def.boxes.some((b, i) => b[9] && g.boxes.m[it.inst[i] * 16 + 15] === 0); }
      if (p.handFull > 0.5) sawFull = true;
      if (it.slide > 0.3) sawSlide = true;
      if (p.reload) { minBelt = Math.min(minBelt, Math.hypot(handL.px - hip.px, handL.py - hip.py, handL.pz - hip.pz)); tilt = Math.max(tilt, p.anim.reloadW); if (w.fire()) canFire = true; }
    }
    out.after = it.ammo; out.mag = it.def.mag; out.done = !p.reload;
    Object.assign(out, { sawOut, sawFull, sawSlide, minBelt, rest, canFire, tilt, hidden, mags: w.casings.filter((c) => c.size).length - mags0 });
    return out;
  }, gun);
  const name = gun === 'm1911' ? 'M1911' : 'AK-47';
  check(`${name}: the empty magazine comes out and falls`, r.started && r.sawOut && r.hidden && r.mags === 1, `${r.mags} magazine on the ground`);
  check(`${name}: the left hand goes to the belt and comes back with a full one`, r.sawFull && r.minBelt < 0.34, `hand within ${(r.minBelt * 100).toFixed(0)} cm of the hip`);
  check(`${name}: the action is worked and the gun is full`, r.sawSlide && r.done && r.after === r.mag && r.before < r.mag, `${r.before} -> ${r.after} rounds`);
  check(`${name}: it cannot be fired half way through`, !r.canFire && r.tilt > 0.9);
}

/* ---------------------------------- vest -------------------------------- */
head('Light vest');
if (want('Light vest')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="vest"]');
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    g.advance(1.5);
    const it = w.items.find((i) => i.type === 'vest');
    out.spawned = !!it;
    if (it) { p.reset(it.body.px - 0.5, it.body.pz, Math.PI / 2); g.advance(0.4); out.label = document.querySelector('#use-label').textContent; out.put = w.pickUp(); g.advance(0.3); }
    out.worn = !!p.vest;
    out.parts = p.vest ? [...new Set(p.vest.boxes.map((b) => b.part))].sort().join(',') : '';
    out.black = p.vest ? p.vest.boxes.slice(0, 2).every((b) => g.boxes.c[b.idx * 3] < 0.03 && g.boxes.c[b.idx * 3 + 1] < 0.03 && g.boxes.c[b.idx * 3 + 2] < 0.03) : false;
    out.covers = p.vest ? p.vest.boxes[0].z[0] > p.sizes[2][0] && p.vest.boxes[1].z[0] > p.sizes[1][0] : false;
    out.chip = [...document.querySelectorAll('#weapon-bar .slot')].some((b) => b.textContent === 'VEST');
    const mk = (z, vest) => { const h = V.still(g.spawnHuman(p.x + 4, p.z + z, -Math.PI / 2)); if (vest) h.wearVest(); return h; };
    const A = mk(-1, true), B = mk(1, false);
    g.advance(0.3);
    const shoot = (h, part, weapon = 'm1911') => { const c = h.bodies[part]; return h.hit({ part, type: 'bullet', power: weapon === 'ak47' ? 1.4 : 1, point: [c.px - c.hx, c.py, c.pz], dir: [1, 0, 0], normal: [-1, 0, 0], impulse: 6, attacker: p, weapon, rifle: weapon !== 'm1911', through: 0.2, hp: 32 }); };
    const a1 = shoot(A, 2), a2 = shoot(A, 1), b1 = shoot(B, 2);
    g.advance(0.5);
    out.vested = { wounds: A.h.wounds.map((x) => x.type).join(','), bleed: A.h.bleedOut, stopped: a1.stopped && a2.stopped };
    out.bare = { wounds: B.h.wounds.map((x) => x.type).join(','), bleed: B.h.bleedOut };
    const a3 = shoot(A, 4);
    out.head = A.h.wounds.some((x) => x.type === 'gunshot');
    const C = mk(3, true); g.advance(0.2);
    out.rifle = shoot(C, 2, 'ak47').stopped === false && C.h.wounds.some((x) => x.type === 'gunshot');
    w.shedVest(); g.advance(0.8);
    out.off = !p.vest && w.items.some((i) => i.type === 'vest' && i.body);
    return out;
  });
  check('it is in the spawn menu and can be put on', r.spawned && r.put && r.worn && r.label === 'PUT ON', r.label);
  check('black, over the chest and the belly', r.black && r.parts === '1,2' && r.covers, 'covers parts ' + r.parts + ' (belly, chest)');
  check('it stops a pistol round: a bruise, no bleeding', r.vested.stopped && !/gunshot/.test(r.vested.wounds) && r.vested.bleed === 0, `vested: ${r.vested.wounds}; the same shot without one: ${r.bare.wounds}, bleeding ${r.bare.bleed.toFixed(1)} ml/s`);
  check('it does not protect what it does not cover, and a rifle round goes through', r.head && r.rifle);
  check('it comes off again', r.chip && r.off);
}

/* ------------------------------ blood, again ---------------------------- */
head('Splatter and puddles');
if (want('Splatter and puddles')) {
  const r = await run(() => {
    const g = __game, p = g.player, G = g.gore, w = g.weapons, out = {};
    V.stage();
    const gy = g.world.ground(4, -18);
    const drip = (x, z, n) => { for (let i = 0; i < n; i++) G._spawn(x + (Math.random() - 0.5) * 0.05, gy + 0.4, z + (Math.random() - 0.5) * 0.05, 0, 0, 0, 6); };
    const overlaps = () => { const b = G.pools; let n = 0; for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (Math.abs(b[i].y - b[j].y) < 0.06 && Math.hypot(b[i].tx - b[j].tx, b[i].tz - b[j].tz) < (b[i].tr + b[j].tr) * 0.84) n++; return n; };
    // two wounds dripping half a metre apart: two puddles to begin with
    for (let k = 0; k < 6; k++) { drip(4, -18.3, 2); drip(4, -17.7, 2); g.advance(0.1); }
    g.advance(0.8);
    out.first = { pools: G.pools.filter((q) => q.big || q.vol > 20).length, merged: G.stats.merged };
    for (let k = 0; k < 50; k++) { drip(4, -18.3, 3); drip(4, -17.7, 3); g.advance(0.1); }
    g.advance(1.5);
    out.then = { pools: G.pools.filter((q) => q.big).length, merged: G.stats.merged, overlaps: overlaps(), r: Math.max(...G.pools.map((q) => q.r)), vol: Math.round(G.pools.reduce((a, q) => a + q.vol, 0)) };
    // a blade, a victim, and somebody standing where the blood goes
    G.clean(); w.give(p, 'machete', true); g.advance(0.3);
    const v = V.still(T.dummy(1.1)); g.advance(0.3);
    const s0 = { ...G.stats }, blade = p.weapon;
    for (let i = 0; i < 2; i++) { w.attack(i); g.advance(1.0); }
    g.advance(1.5);
    out.blade = { marks: G.bDecals.filter((d) => d.body.item === blade).length, bloody: blade.bloody };
    out.attacker = G.bDecals.filter((d) => d.human === p).length;
    out.satellites = G.stats.satellites - s0.satellites;
    const by = V.still(g.spawnHuman(p.x + 3, p.z + 3, 0)); g.advance(0.3);
    const c = by.bodies[2], on0 = G.stats.onPeople;
    G.burst(c.px - 1.0, c.py + 0.1, c.pz, 1, 0.15, 0, 40, 6, 0.25); g.advance(1.2);
    out.bystander = { marks: G.bDecals.filter((d) => d.human === by).length, hits: G.stats.onPeople - on0, felt: by.mind.memory.some((m) => /blood splashed/.test(m.text)) };
    // a pistol on somebody's hip is in the way of it too
    const gun = w.give(by, 'm1911'); g.advance(0.2);
    let onGun = 0;
    for (let k = 0; k < 6 && !onGun; k++) { G.burst(gun.px - 0.5, gun.py + 0.12, gun.pz, 1, -0.1, 0, 50, 4, 0.2); g.advance(0.5); onGun = G.bDecals.filter((d) => d.body.item === gun).length; }
    out.holstered = onGun;
    return out;
  });
  check('two puddles that grow into each other become one', r.first.pools >= 2 && r.then.pools === 1 && r.then.merged > r.first.merged, `${r.first.pools} puddles, then 1 of ${r.then.vol} ml and ${r.then.r.toFixed(2)} m across after ${r.then.merged} mergers`);
  check('no puddle lies on top of another', r.then.overlaps === 0);
  check('a blade that has cut comes away bloody', r.blade.marks >= 2 && r.blade.bloody > 0.3, `${r.blade.marks} marks on the machete`);
  check('and so does whoever swung it', r.attacker > 0, `${r.attacker} marks on the attacker`);
  check('a drop that lands hard throws smaller ones', r.satellites > 0, `${r.satellites} satellite drops`);
  check('spray lands on other people, and they notice', r.bystander.marks > 0 && r.bystander.felt, `${r.bystander.marks} marks on a bystander`);
  check('and on a weapon somebody is carrying', r.holstered > 0, `${r.holstered} marks on a holstered pistol`);
}

/* --------------------------------- police ------------------------------- */
head('Police');
if (want('Police')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, S = g.city.police, out = {};
    V.stage();
    out.station = !!S && g.city.blocks.some((b) => b.kind === 'police');
    out.staffed = g.staffStation(true);
    g.advance(2);
    const cops = () => g.humans.filter((h) => h.officer);
    out.kit = cops().map((h) => ({ vest: !!(h.vest && h.vest.police), gun: (h.kit || []).map((i) => i.type).join(','), holstered: !h.weapon, uniform: h.look.top === 0x1b2a4a, post: h.brain.post.kind, at: Math.hypot(h.x - h.brain.post.x, h.z - h.brain.post.z) }));
    out.inside = cops().some((h) => h.x > S.x0 && h.x < S.x1 && h.z > S.z0 && h.z < S.z1);
    // can you walk in?
    p.reset(S.door.x, S.door.z - 2, 0); g.camYaw = 0; g.advance(0.3); __ts.input.move.y = 1; g.advance(1.5); __ts.input.move.y = 0; g.advance(0.2);
    out.walkedIn = p.z > S.z0 + 0.5 && p.z < S.z1;
    return out;
  });
  check('there is a police station', r.station && r.walkedIn, 'with a lobby you can walk into');
  check('officers are on duty at it', r.staffed === 4 && r.kit.length === 4 && r.inside && r.kit.filter((k) => k.post !== 'beat').every((k) => k.at < 1), `${r.kit.length} officers: ${r.kit.map((k) => k.post).join(', ')}`);
  check('each has a vest and a holstered M1911', r.kit.every((k) => k.vest && k.gun.split(',').includes('m1911') && k.holstered && k.uniform));

  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="officer"]');
  await t.page.click('[data-close="sandbox"]');
  const s = await run(() => { const g = __game; g.advance(0.5); const o = g.humans.filter((h) => h.officer); return { n: o.length, vest: o[0] && !!o[0].vest, gun: o[0] && (o[0].kit || []).map((i) => i.type).join(',') }; });
  check('an officer can be spawned from the menu', s.n === 1 && s.vest && s.gun.split(',').includes('m1911'));

  const e = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    V.stage(); g.staffStation(true); g.advance(1.5);
    const cops = () => g.humans.filter((h) => h.officer);
    const said = []; const orig = g.speech.say.bind(g.speech); g.speech.say = (h, text, o) => { if (h.officer) said.push(text); return orig(h, text, o); };
    let fires = 0; const nf = w.npcFire.bind(w); w.npcFire = (h, a, sk) => { const ok = nf(h, a, sk); if (ok) fires++; return ok; };
    // a gun out in front of the station, pointed at nobody
    p.reset(0, 22, Math.PI); g.camYaw = Math.PI; g.camPitch = -0.3; w.give(p, 'm1911', true); g.advance(5);
    out.challenge = { drawn: cops().filter((h) => h.weapon).length, aiming: cops().filter((h) => h.aimYaw != null).length, fires, said: said.slice(0, 2).join(' / ') };
    // put away: they hold, then stand down, and their pistols go back
    w.holster(); g.advance(30);
    out.standDown = { modes: cops().map((h) => h.brain.mode).join(','), drawn: cops().filter((h) => h.weapon).length, fires, alive: p.h.alive };
    // now shoot somebody
    said.length = 0;
    p.h.heal(); p.reset(6, 21.5, -Math.PI / 2); g.camYaw = -Math.PI / 2; g.camPitch = 0; g.advance(0.3);
    const v = V.still(g.spawnHuman(2.5, 21.5, Math.PI / 2)); w.holster(); g.advance(0.9);
    V.aimAt(v.bodies[2]); g.advance(0.1); w.fire(); g.advance(0.3); w.fire();
    let reloading = false, down = false, calm = 0;
    for (let i = 0; i < 300; i++) {
      g.advance(0.1); if (cops().some((h) => h.reload)) reloading = true; if (p.state === 2 || !p.h.alive) down = true;
      // finished with it all: back at their posts, nothing in their hands and nothing in progress, for a few seconds
      calm = cops().every((h) => h.brain.mode === 'post' && !h.weapon && !h.reload && !h.swap && !h.cuffing) ? calm + 0.1 : 0;
      if (down && i > 150 && calm >= 3) break;
    }
    out.fight = { fires, hit: p.h.wounds.length, down, reloading, said: said.slice(0, 3).join(' / '), ammo: cops().filter((h) => !(h.kit || []).some((i) => i.def.rifle)).map((h) => { const pi = (h.kit || []).find((i) => i.type === 'm1911'); return pi ? pi.ammo : -1; }).join(','), modes: cops().map((h) => h.brain.mode + (h.weapon ? '+gun' : '')).join(','), mags: w.casings.filter((c) => c.size).length };
    g.speech.say = orig; w.npcFire = nf;
    return out;
  });
  check('a weapon out in front of them: pistols drawn, orders shouted, nobody shot', e.challenge.drawn >= 3 && e.challenge.aiming >= 3 && e.challenge.fires === 0, e.challenge.said);
  check('put it away and they stand down and holster', e.standDown.drawn === 0 && e.standDown.fires === 0 && e.standDown.alive && /^post(,post)*$/.test(e.standDown.modes));
  check('shoot somebody and they shoot back', e.fight.fires > 0 && e.fight.hit > 0, `${e.fight.fires} rounds fired; "${e.fight.said}"`);
  check('they stop when you are down', e.fight.down);
  check('officers reload, with the same animation, before they holster', e.fight.reloading && e.fight.mags > 0 && e.fight.ammo.split(',').every((a) => a === '7' || a === '-1'), `magazines on the ground: ${e.fight.mags}; pistols now hold ${e.fight.ammo}`);
}

/* ---------------------------------- taser ------------------------------- */
head('Taser');
if (want('Taser')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="taser"]');
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    g.advance(1.2);
    const it = w.items.find((i) => i.type === 'taser');
    out.spawned = !!it;
    w.pickUp(it); g.advance(0.4);
    out.label = document.querySelector('#attack-label').textContent;
    p.reset(0, -18, Math.PI / 2); g.camYaw = Math.PI / 2; g.advance(0.3);
    const v = V.still(g.spawnHuman(4.5, -18, -Math.PI / 2));
    g.advance(0.4);
    for (let i = 0; i < 3; i++) { V.aimAt(v.bodies[2]); g.advance(0.05); }
    const a0 = it.ammo;
    out.fired = w.fire(); g.advance(1.2);
    const rel = () => v.bodies.map((b) => { const q = v.bodies[0]; return Math.abs(q.qx * b.qx + q.qy * b.qy + q.qz * b.qz + q.qw * b.qw); });
    const q0 = rel(); g.advance(1.0); const q1 = rel();
    out.hit = { used: a0 - it.ammo, tased: v.tased, state: T.state(v), chest: v.bodies[2].py - v.y, wire: !!(it.wire && it.wire.hit), drift: Math.max(...q0.map((x, i) => Math.abs(x - q1[i]))),
      open: v.h.wounds.filter((x) => x.type !== 'bruise').length, acted: !!w.npcAttack(v, p), pain: v.h.pain };
    g.advance(3.3);
    out.over = v.tased;
    const a1 = it.ammo;
    out.again = w.fire(); g.advance(0.3);
    out.rezap = { tased: v.tased, free: it.ammo === a1 };
    let up = -1;
    for (let i = 0; i < 220 && up < 0; i++) { g.advance(0.1); if (v.state === 0) up = i / 10; }
    out.up = up; out.alive = v.h.alive; out.felt = v.mind.memory.some((m) => m.kind === 'tased');
    // somebody too far away for the wires
    const far = V.still(g.spawnHuman(p.x + 12, p.z + 2, 0));
    g.advance(0.3);
    w._dropWire(it); it.ammo = 2; it.cool = 0; w.cool = 0;
    for (let i = 0; i < 3; i++) { V.aimAt(far.bodies[2]); g.advance(0.05); }
    w.fire(); g.advance(0.5);
    out.far = far.tased;
    it.ammo = 0; w._dropWire(it); it.cool = 0; w.cool = 0;
    out.pre = V.state();
    w.reload(); g.advance(2.2);
    out.reloaded = it.ammo;
    w.holster(); g.advance(1);
    const l = [0, 0, 0]; p.bodies[0].toLocal(it.px, it.py, it.pz, l);
    out.holster = { hand: p.weapon ? p.weapon.type : null, side: l[0], front: l[2] };
    return out;
  });
  check('it is in the spawn menu', r.spawned && r.label === 'TASE');
  check('the probes drop a person, rigid, inside a second', r.fired && r.hit.used === 1 && r.hit.tased > 0 && r.hit.state === 'RAGDOLL' && r.hit.chest < 0.6 && r.hit.wire && r.hit.drift < 0.05,
    `chest ${r.hit.chest.toFixed(2)} m off the ground, joints moved ${r.hit.drift.toFixed(3)} in a second`);
  check('it hurts, and wounds nobody', r.hit.open === 0 && r.hit.pain > 40 && r.alive, `pain ${r.hit.pain.toFixed(0)}, no wound beyond bruises from the fall`);
  check('they can do nothing for the five seconds it lasts', !r.hit.acted && r.over === 0);
  check('the trigger sends another cycle down the wires, with no new cartridge', r.again && r.rezap.tased > 3 && r.rezap.free);
  check('they get up again afterwards, and remember it', r.up >= 0 && r.felt, `on their feet ${r.up.toFixed(1)} s after the second cycle began`);
  check('it does not reach past its wires', r.far === 0);
  check('it reloads, and holsters at the front of the left hip', r.reloaded === 2 && r.holster.hand === null && r.holster.side > 0.05 && r.holster.front > 0.05, JSON.stringify({ reloaded: r.reloaded, holster: r.holster, pre: r.pre }));
}

/* -------------------------------- handcuffs ----------------------------- */
head('Handcuffs');
if (want('Handcuffs')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="cuffs"]');
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    g.advance(1.2);
    const it = w.items.find((i) => i.type === 'cuffs');
    out.spawned = !!it;
    w.pickUp(it); g.advance(0.5);
    out.label = document.querySelector('#attack-label').textContent;
    p.reset(0, -18, Math.PI / 2); g.camYaw = Math.PI / 2; g.advance(0.3);
    const v = V.still(T.dummy(1.1));
    g.advance(0.4);
    // somebody standing there minding their own business cannot be cuffed
    out.refused = !w.cuffable(v) && !w.attack(-1);
    g.advance(0.3);
    out.stillFree = !v.cuffed && !p.cuffing;
    // somebody on the ground can
    v.toRagdoll(); v.dazeT = 8; g.advance(1.3);
    const pb = v.bodies[0];
    p.reset(pb.px - 0.9, pb.pz, Math.PI / 2); g.camYaw = Math.atan2(pb.px - p.x, pb.pz - p.z); g.advance(0.3);
    out.pre = V.state();
    out.started = w.attack(-1); g.advance(0.6);
    out.mid = { cuffing: !!p.cuffing, kneeling: p.crouching, cuffed: !!v.cuffed };
    // they are turned on to their front and their arms brought round first
    let took = 0.6;
    const trace = [], fy = () => { const q = [0, 0, 0]; v.bodies[2].dirToWorld(0, 0, 1, q); return +q[1].toFixed(2); };
    out.vinfo = { scale: +v.scale.toFixed(2), sturdy: v.sturdy, crouchHeld: !!g.crouchHeld, pcrouch: p.crouching, pscale: +p.scale.toFixed(2) };
    for (let i = 0; i < 60 && !v.cuffed; i++) {
      g.advance(0.1); took += 0.1;
      const hd = v.handled, c = p.cuffing;
      if (i % 3 === 0) trace.push([fy(), hd ? +hd.k.toFixed(2) : '-', hd ? (hd.raised ? 'R' : 'r') : '-', hd ? hd.side : '-', +Math.hypot(v.x - p.x, v.z - p.z).toFixed(2), c ? +c.t.toFixed(1) : '-', v.state, p.state].join(':'));
    }
    out.trace = trace.join(' ');
    const fr = [0, 0, 0]; v.bodies[2].dirToWorld(0, 0, 1, fr);
    out.cuffed = !!v.cuffed; out.took = took; out.front = fr[1] < -0.5; out.inv = w.inventory.map((i) => i.type).join(',');
    const gap = () => { const a = [0, 0, 0], b = [0, 0, 0], s = v.scale; v.bodies[6].toWorld(0, -0.12 * s, 0, a); v.bodies[9].toWorld(0, -0.12 * s, 0, b); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
    // (the link draws them together gently, so as not to pull a wrist through anything on the way)
    g.advance(1.5);
    out.downGap = gap();
    v.dazeT = 0;
    let up = false;
    for (let i = 0; i < 160 && !up; i++) { g.advance(0.1); up = v.state === 0; }
    g.advance(1.2);
    const lh = [0, 0, 0], rh = [0, 0, 0];
    v.bodies[2].toLocal(v.bodies[7].px, v.bodies[7].py, v.bodies[7].pz, lh); v.bodies[2].toLocal(v.bodies[10].px, v.bodies[10].py, v.bodies[10].pz, rh);
    out.standing = { up, behind: Math.max(lh[2], rh[2]), gap: gap() };
    out.cannot = !w.npcAttack(v, p) && w.give(v, 'knife') === null;
    out.drawn = w.items.some((i) => i.wornBy === v && i.shown);
    // and off again
    p.reset(v.x - 0.9, v.z, Math.PI / 2); g.advance(0.4);
    out.useLabel = document.querySelector('#btn-use').hidden ? '' : document.querySelector('#use-label').textContent;
    w.pickUp(); g.advance(0.4);
    out.free = !v.cuffed; out.dropped = w.items.some((i) => i.type === 'cuffs' && i.body);
    return out;
  });
  check('they are in the spawn menu', r.spawned && r.label === 'CUFF');
  check('somebody on their feet and minding their own business cannot be cuffed', r.refused && r.stillFree);
  check('somebody on the ground can: it takes a moment, on one knee, and they are turned on to their front', r.started && r.mid.cuffing && r.mid.kneeling && !r.mid.cuffed && r.cuffed && r.took < 5.5 && r.front && r.inv === '', `cuffed after ${r.took.toFixed(1)} s, ${r.front ? 'face down' : 'not face down'} ${JSON.stringify({ started: r.started, mid: r.mid, vinfo: r.vinfo, trace: r.trace })}`);
  check('the wrists are held together', r.downGap < 0.3 && r.standing.gap < 0.3 && r.drawn, `${(r.downGap * 100).toFixed(0)} cm apart on the ground, ${(r.standing.gap * 100).toFixed(0)} cm standing`);
  check('they can stand up, hands behind their back', r.standing.up && r.standing.behind < -0.05, `hands ${(-r.standing.behind * 100).toFixed(0)} cm behind the chest`);
  check('in cuffs they can neither hit nor carry', r.cannot);
  check('and the cuffs come off again', r.useLabel === 'UNCUFF' && r.free && r.dropped);
}

/* --------------------------------- helmet ------------------------------- */
head('Light helmet');
if (want('Light helmet')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="helmet"]');
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    g.advance(1.5);
    out.pre = V.state();
    const it = w.items.find((i) => i.type === 'helmet');
    out.spawned = !!it;
    p.reset(it.body.px - 0.4, it.body.pz, Math.PI / 2); g.advance(0.4);
    out.label = document.querySelector('#use-label').textContent;
    out.put = w.pickUp(it); g.advance(0.3);
    out.worn = !!p.helmet;
    out.onHead = p.helmet ? p.helmet.boxes.every((b) => b.part === 4) && p.helmet.boxes.length >= 5 : false;
    out.black = p.helmet ? p.helmet.boxes.slice(0, 4).every((b) => g.boxes.c[b.idx * 3] < 0.03 && g.boxes.c[b.idx * 3 + 2] < 0.03) : false;
    out.chip = [...document.querySelectorAll('#weapon-bar .slot')].some((b) => b.textContent === 'HELMET');
    const mk = (z, helm) => { const h = V.still(g.spawnHuman(p.x + 4, p.z + z, -Math.PI / 2)); if (helm) h.wearHelmet(); return h; };
    const hit = (h, type, power, where, weapon) => {
      const b = h.bodies[4], off = { top: [0, 0.1, 0], back: [0, 0.03, -0.1], face: [0, -0.02, 0.1] }[where], n = { top: [0, 1, 0], back: [0, 0, -1], face: [0, 0, 1] }[where];
      const pt = [0, 0, 0], dir = [0, 0, 0];
      b.toWorld(off[0] * h.scale, off[1] * h.scale, off[2] * h.scale, pt); b.dirToWorld(-n[0], -n[1], -n[2], dir);
      return h.hit({ part: 4, type, power, point: pt, dir, normal: n, impulse: 2, attacker: p, weapon, through: 0.2, hp: 32 });
    };
    const A = mk(-2, true), B = mk(2, false);
    A.h.tough = B.h.tough = 1;            // the same blow to the same skull, with and without
    g.advance(0.3);
    hit(A, 'blunt', 1.8, 'top', 'fists'); hit(B, 'blunt', 1.8, 'top', 'fists'); g.advance(0.6);
    out.blow = { helmet: { skull: A.h.bones.skull, conc: A.h.concussion, state: T.state(A) }, bare: { skull: B.h.bones.skull, conc: B.h.concussion, state: T.state(B) } };
    g.removeHuman(A); g.removeHuman(B);
    let turned = 0, face = 0;
    for (let i = 0; i < 20; i++) { const h = mk(0, true); g.advance(0.05); if (hit(h, 'bullet', 1, 'back', 'm1911').stopped) turned++; g.removeHuman(h); }
    for (let i = 0; i < 6; i++) { const h = mk(0, true); g.advance(0.05); const rep = hit(h, 'bullet', 1, 'face', 'm1911'); if (!rep.stopped && h.h.wounds.some((x) => x.type === 'gunshot')) face++; g.removeHuman(h); }
    out.turned = turned; out.face = face;
    const S = mk(0, true); g.advance(0.1);
    out.slash = hit(S, 'cut', 1.6, 'top', 'machete').stopped;
    g.removeHuman(S);
    w.shedHelmet(); g.advance(0.8);
    out.off = !p.helmet && w.items.some((i) => i.type === 'helmet' && i.body);
    return out;
  });
  check('it is in the spawn menu and can be put on', r.spawned && r.put && r.worn && r.label === 'PUT ON', JSON.stringify({ spawned: r.spawned, put: r.put, worn: r.worn, label: r.label, pre: r.pre }));
  check('a black shell on the head', r.onHead && r.black);
  check('it takes the worst out of a blow to the head', r.blow.helmet.skull > r.blow.bare.skull + 8 && r.blow.helmet.conc < r.blow.bare.conc && r.blow.helmet.state === 'ANIM',
    `skull ${r.blow.helmet.skull.toFixed(0)} against ${r.blow.bare.skull.toFixed(0)} without; concussion ${r.blow.helmet.conc.toFixed(0)} against ${r.blow.bare.conc.toFixed(0)}`);
  check('it turns a slash, and some pistol rounds', r.slash && r.turned >= 5 && r.turned <= 19, `${r.turned} of 20 pistol rounds to the back of the head`);
  check('it does not cover the face', r.face === 6);
  check('it comes off again', r.chip && r.off);
}

/* --------------------------------- arrests ------------------------------ */
head('Arrests');
if (want('Arrests')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, S = g.city.police, out = {};
    V.stage(); g.staffStation(true); g.advance(1.5);
    const cops = () => g.humans.filter((h) => h.officer);
    out.belts = cops().every((h) => ['m1911', 'taser', 'cuffs'].every((k) => (h.kit || []).some((i) => i.type === k)));
    const fires = { taser: 0, pistol: 0 }; const nf = w.npcFire.bind(w);
    w.npcFire = (h, a, sk) => { const what = h.weapon && h.weapon.def.taser ? 'taser' : 'pistol'; const ok = nf(h, a, sk); if (ok) fires[what]++; return ok; };
    // keep hitting somebody in front of the station, with nothing in your hands
    p.reset(0, 26.5, 0); g.camYaw = 0; g.camPitch = 0; g.advance(0.3);
    const v = V.still(g.spawnHuman(0.2, 27.6, Math.PI));
    g.advance(0.5);
    for (let i = 0; i < 4; i++) { w.attack(i % 3); g.advance(1.1); }
    let tased = false, at = -1;
    for (let i = 0; i < 260; i++) {
      if (i < 30 && i % 6 === 0 && p.state === 0 && !p.cuffed) w.attack(0);
      g.advance(0.1);
      if (p.tased > 0) tased = true;
      if (p.cuffed && at < 0) at = i / 10;
      if (p.cuffed && cops().every((h) => h.brain.mode === 'post' && !h.weapon)) break;
    }
    out.player = { tased, cuffedAfter: at, fires: { ...fires }, alive: p.h.alive, open: p.h.wounds.filter((x) => x.type !== 'bruise').length,
      chip: [...document.querySelectorAll('#weapon-bar .slot')].some((b) => b.textContent === 'CUFFED'), label: document.querySelector('#attack-label').textContent,
      blocked: !w.attack(0), posts: cops().every((h) => h.brain.mode === 'post' && !h.weapon) };
    const chip = [...document.querySelectorAll('#weapon-bar .slot')].find((b) => b.textContent === 'CUFFED');
    if (chip) chip.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    g.advance(0.5);
    out.slipped = !p.cuffed;
    // somebody else the police want, who will not stand still
    g.removeHuman(v); p.h.heal(); p.reset(-30, 0, 0);
    const n = g.spawnHuman(4, 24, 0);
    let dir = 1;
    n.brain = { update() { if (n.cuffed || n.tased > 0 || n.state !== 0) return; if (n.x > 7) dir = -1; if (n.x < -7) dir = 1; n.intent.mx = dir; n.intent.mz = 0; n.intent.run = true; }, pause: 0, mode: 'wander' };
    g.advance(0.5);
    for (const o of cops()) { const k = o.mind._know(n); k.crime = 2.2; k.crimeT = g.time; k.x = n.x; k.z = n.z; }
    let cuffedAt = -1, cellAt = -1;
    for (let i = 0; i < 1100 && cellAt < 0; i++) {
      g.advance(0.1);
      for (const o of cops()) { const k = o.mind.known.get(n.id); if (k && k.crime > 0 && !n.cuffed && n.state === 0 && n.tased <= 0) k.crimeT = g.time; }
      if (n.cuffed && cuffedAt < 0) { cuffedAt = i / 10; n.brain = new (cops()[0].brain.constructor)(n, g); }
      if (n.custody && n.custody.cell && n.x > S.cellX0 + 0.3 && n.z > S.cellDoor.z + 0.3 && n.x < S.x1 && n.z < S.z1) cellAt = i / 10;
    }
    out.npc = { cuffedAt, cellAt, alive: n.h.alive, doing: n.mind.doing, pistol: fires.pistol };
    w.npcFire = nf;
    return out;
  });
  check('officers carry a pistol, a taser and handcuffs', r.belts);
  check('someone with empty hands who will not stop is tased, not shot', r.player.tased && r.player.fires.taser > 0 && r.player.fires.pistol === 0 && r.player.alive && r.player.open === 0, `${r.player.fires.taser} taser shot(s), no pistol rounds`);
  check('and then handcuffed', r.player.cuffedAfter >= 0 && r.player.chip && r.player.label === 'CUFFED' && r.player.blocked, `cuffs on after ${r.player.cuffedAfter.toFixed(0)} s`);
  check('the officers go back to their posts once the cuffs are on', r.player.posts);
  check('in a sandbox the cuffs come off when you want them to', r.slipped);
  check('a prisoner is walked to the station and into the cell', r.npc.cuffedAt >= 0 && r.npc.cellAt >= 0 && r.npc.alive && r.npc.pistol === 0, `cuffed after ${r.npc.cuffedAt.toFixed(0)} s, behind bars after ${r.npc.cellAt.toFixed(0)} s`);
}

/* ---------------------------------- cheat ------------------------------- */
head('Infinite HP');
if (want('Infinite HP')) {
  const before = await run(() => {
    const g = __game, p = g.player;
    V.stage();
    window.shootMe = (weapon, part) => { const q = g.player, c = q.bodies[part]; return q.hit({ part, type: 'bullet', power: weapon === 'ak47' ? 1.4 : 1, point: [c.px + 0.1, c.py, c.pz], dir: [-1, 0, 0], normal: [1, 0, 0], impulse: 8, attacker: null, weapon, through: 0.2, hp: 40 }); };
    shootMe('m1911', 6); shootMe('m1911', 12); g.advance(1.2);
    g.paused = false;
    return { wounds: p.h.wounds.length, god: p.h.god };
  });
  await t.page.click('#btn-pause');
  await t.page.click('[data-ptab="settings"]');
  const there = await run(() => { const e = document.querySelector('#set-cheat-hp'); return !!e && !e.checked && /cheats/i.test(document.querySelector('[data-ppane="settings"]').textContent); });
  await t.page.click('#set-cheat-hp');
  await t.page.click('[data-ptab="main"]');
  await t.page.click('#btn-resume');
  const on = await run(() => {
    const g = __game, p = g.player, out = {};
    g.paused = true; g.paused = false; g.advance(0.4);
    out.tag = !document.querySelector('#v-cheat').hidden; out.mended = p.h.wounds.length === 0 && p.h.pain < 1;
    const marks0 = g.gore.bDecals.filter((d) => d.human === p).length;
    for (let i = 0; i < 12; i++) { shootMe('ak47', [2, 4, 1, 5, 11][i % 5]); g.advance(0.1); }
    const c = p.bodies[3];
    p.hit({ part: 3, type: 'cut', power: 3, point: [c.px + 0.05, c.py, c.pz], dir: [0, 0, 1], normal: [1, 0, 0], impulse: 6, attacker: null, weapon: 'machete', chop: 1.3 });
    p.sever(9, [1, 2, 0]); p.burst(12); p.h.kill('test');
    g.advance(1.5);
    out.after = { alive: p.h.alive, wounds: p.h.wounds.length, blood: p.h.bloodPct, whole: p.attached.every((a) => a) && !p.gone.some((x) => x), marks: g.gore.bDecals.filter((d) => d.human === p).length - marks0 };
    p.tase(2, null); g.advance(0.5); out.tased = p.tased > 0 && p.state === 2;
    g.advance(9);
    g.respawn(true); g.advance(0.3); out.kept = g.player.h.god;
    return out;
  });
  await t.page.click('#btn-pause');
  await t.page.click('[data-ptab="settings"]');
  await t.page.click('#set-cheat-hp');
  await t.page.click('[data-ptab="main"]');
  await t.page.click('#btn-resume');
  const off = await run(() => { const g = __game, p = g.player; g.advance(0.3); shootMe('m1911', 2); g.advance(0.4); const out = { tag: !document.querySelector('#v-cheat').hidden, god: p.h.god, wounds: p.h.wounds.length }; g.paused = true; return out; });
  check('it is in the options, under Cheats, while playing', there && before.wounds > 0 && !before.god);
  check('switching it on mends you and says so on the screen', on.tag && on.mended);
  check('nothing injures you: no wounds, no bleeding, nothing cut off, no dying', on.after.alive && on.after.wounds === 0 && on.after.blood > 99.9 && on.after.whole && on.after.marks === 0, `after twelve rifle rounds, a machete to the neck and three attempts to take a limb or a life: ${on.after.wounds} wounds, blood ${on.after.blood.toFixed(1)}%, ${on.after.marks} marks`);
  check('a taser still drops you', on.tased);
  check('it lasts through starting again, and switches off', on.kept && !off.tag && !off.god && off.wounds > 0);
}

/* ------------------------------ solid bodies ----------------------------- */
// Measured on the boxes that are drawn: how far one is inside another, a person's own or somebody else's.
head('Solid bodies');
if (want('Solid bodies')) {
  await installOV(t);
  const cm = (v) => (v * 100).toFixed(1) + ' cm';
  const pose = await run(() => {
    const g = __game; fresh();
    const kinds = ['', 'h.intent.mz = 1;', 'h.intent.mz = 1; h.intent.run = true;', 'h.intent.crouch = true;', 'h.guardT = 1;', 'h.pose.handsUp = 1;', 'h.pose.cower = 1; h.intent.crouch = true;', 'h.pose.kneel = 1; h.intent.crouch = true;', 'h.pose.hurt = 1;'];
    let worst = 0, pair = '';
    for (const k of kinds) {
      const h = stub(g.spawnHuman(4, -18, 0), new Function('h', k));
      g.advance(0.8);
      const r = OV.watch(1.2, [h]);
      if (r.self > worst) { worst = r.self; pair = r.selfPair; }
      g.removeHuman(h);
    }
    const p = g.player, w = g.weapons;
    let i = 0;
    const a = OV.watch(5, [p], { each: (tm) => { if (!p.anim.busy && tm > i * 1.2) { w.attack(i % 4); i++; } } });
    w.give(p, 'm1911', true); g.advance(0.5);
    const b = OV.watch(5, [p], { each: (tm) => { g.camPitch = Math.sin(tm * 1.3) * 0.7; if (tm > 1 && tm < 1.05) w.fire(); if (tm > 1.4 && tm < 1.45) w.reload(); } });
    g.paused = true;
    return { worst, pair, attack: a.self, gun: b.self };
  });
  check('in every pose, a person\'s arms and legs stay out of their own body', pose.worst < 0.012, `worst ${cm(pose.worst)} ${pose.pair}`);
  check('and while punching, aiming, firing and reloading', pose.attack < 0.012 && pose.gun < 0.012, `${cm(pose.attack)}, ${cm(pose.gun)}`);
  const fight = await run(() => {
    const g = __game, p = g.player, w = g.weapons; fresh();
    const v = stub(T.dummy(1.0)); v.h.tough = 50; g.advance(0.6);
    let i = 0;
    const r = OV.watch(8, [p, v], { pairs: true, each: (tm) => { if (!p.anim.busy && tm > i * 1.3) { if (v.state !== 0) v.h.heal(); w.attack(i % 4); i++; } } });
    g.paused = true;
    return r;
  });
  check('a fist or a foot stops at the body it lands on', fight.otherTime < 0.03 && fight.other < 0.06, `over a centimetre for ${(fight.otherTime * 100).toFixed(1)}% of the time, at worst ${cm(fight.other)} ${fight.otherPair}`);
  const crowd = await run(() => {
    const g = __game; fresh();
    const hs = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const h = g.spawnHuman(6 + Math.sin(a) * 4, -18 + Math.cos(a) * 4, a + Math.PI); stub(h, (x) => { const dx = 6 - x.x, dz = -18 - x.z, d = Math.hypot(dx, dz) || 1; x.intent.mx = dx / d; x.intent.mz = dz / d; x.intent.run = (i % 2) === 0; }); hs.push(h); }
    const r = OV.watch(6, hs, { pairs: true });
    g.paused = true;
    return r;
  });
  check('eight people walking and running into each other do not end up inside each other', crowd.otherTime < 0.04 && crowd.endOther < 0.012, `over a centimetre for ${(crowd.otherTime * 100).toFixed(1)}% of the time, at worst ${cm(crowd.other)} ${crowd.otherPair}`);
  const heap = await run(() => {
    const g = __game; fresh();
    const hs = [];
    for (let i = 0; i < 6; i++) { const h = stub(g.spawnHuman(5 + (i % 2) * 0.5, -18 + (i % 3) * 0.4, i)); hs.push(h); }
    g.advance(0.3);
    hs.forEach((h, i) => { h.h.kill('test'); h.toRagdoll(); for (const b of h.bodies) { b.teleport(b.px, b.py + 0.4 + i * 1.3, b.pz); b.vx = b.vy = b.vz = 0; } });
    const r = OV.watch(9, hs, { pairs: true });
    r.asleep = hs.filter((h) => h.island.sleeping).length;
    g.paused = true;
    return r;
  });
  check('six bodies dropped in a heap come to rest on each other, not in each other', heap.endOther < 0.025 && heap.endSelf < 0.015 && heap.asleep >= 5, `at rest: ${cm(heap.endOther)} between, ${cm(heap.endSelf)} own; ${heap.asleep} of 6 still`);
  const cuff = await run(() => {
    const g = __game; fresh();
    const o = stub(g.spawnOfficer(4, -18, Math.PI / 2)), v = stub(g.spawnHuman(4.75, -18, -Math.PI / 2));
    g.advance(0.4); v.stayDown = true; v.toRagdoll(); v.bodies[2].applyImpulse(30, 0, 0); g.advance(2.5);
    const a = [0, 0, 0]; v.bodies[2].dirToWorld(0, 0, 1, a); const upBefore = a[1];
    const started = g.weapons.cuff(o, v, true);
    const r = OV.watch(6, [o, v], { pairs: true });
    v.bodies[2].dirToWorld(0, 0, 1, a);
    r.started = started; r.upBefore = upBefore; r.upAfter = a[1]; r.cuffed = !!v.cuffed;
    g.paused = true;
    return r;
  });
  check('someone handcuffed where they lie is rolled on to their front, and the cuffs do not pull their wrists through them', cuff.started && cuff.cuffed && cuff.upAfter < -0.5 && cuff.self < 0.035, `facing ${cuff.upBefore > 0.5 ? 'up' : 'sideways or down'} before, ${cuff.upAfter < -0.5 ? 'down' : 'not down'} after; worst ${cm(cuff.self)} ${cuff.selfPair}`);
  const over = await run(() => {
    const g = __game; fresh();
    g.player.reset(-12, -12, 0); g.advance(0.2);
    const v = stub(g.spawnHuman(4, -18, Math.PI / 2)); g.advance(0.3); v.h.kill('test'); v.toRagdoll(); g.advance(2.5);
    const hs = [v];
    // across the legs, where a foot can come down on them (the trunk is walked round)
    const leg = v.bodies[12], legR = v.bodies[15];
    for (let i = 0; i < 3; i++) { const lx = (i === 1 ? legR : leg).px + (i - 1) * 0.08; const h = g.spawnHuman(lx, (i === 1 ? legR : leg).pz - 2.2 - i * 1.3, 0); stub(h, (x) => { x.intent.mz = 1; x.intent.run = i === 1; }); hs.push(h); }
    let lifted = 0;
    const z0 = v.bodies[0].pz;
    const r = OV.watch(6, hs, { pairs: true, each: () => { for (const h of hs) if (h !== v) lifted = Math.max(lifted, h.footLift[0], h.footLift[1]); } });
    r.lifted = lifted; r.across = hs.filter((h) => h !== v && h.z > z0 + 0.6).length;
    g.paused = true;
    return r;
  });
  check('people walking across a body step on it or push its limbs aside, not into it', over.across === 3 && over.other < 0.02, `${over.across} of 3 across, feet lifted up to ${cm(over.lifted)}; worst ${cm(over.other)}`);
  const up = await run(() => {
    const g = __game; fresh();
    const hs = [];
    for (let i = 0; i < 6; i++) { const h = stub(g.spawnHuman(3 + i * 1.6, -18 + (i % 2) * 1.5, i)); hs.push(h); }
    g.advance(0.5);
    hs.forEach((h, i) => { h.toRagdoll(); h.bodies[2].applyImpulse(Math.sin(i * 1.3) * 60, 20, Math.cos(i * 1.3) * 60); });
    let worst = 0, pair = '', rose = 0;
    const seen = new Set();
    OV.watch(9, hs, { each: () => { for (const h of hs) if (h.state === 3) { seen.add(h); const s = OV.self(h); if (s.d > worst) { worst = s.d; pair = s.pair; } } } });
    rose = seen.size;
    g.paused = true;
    return { worst, pair, rose };
  });
  check('getting up, the arms and legs turn at their joints instead of passing through the body', up.rose >= 4 && up.worst < 0.03, `${up.rose} got up; worst ${cm(up.worst)} ${up.pair}`);
}

/* -------------------------------- rifles -------------------------------- */
head('Rifles');
if (want('Rifles')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    for (const type of ['m4a1', 'ar15']) {
      V.stage();
      const it = w.give(p, type, true); g.advance(0.9);
      const o = out[type] = { name: it.def.name, mag: it.def.mag };
      // the trigger held down for a second
      const a0 = it.ammo;
      T.press('attack');
      for (let i = 0; i < 60; i++) g.advance(1 / 60);
      T.release('attack');
      o.held = a0 - it.ammo;
      g.advance(0.6);
      // somebody six metres off, shot once in the chest
      const v = V.still(g.spawnHuman(p.x + Math.sin(g.camYaw) * 6, p.z + Math.cos(g.camYaw) * 6, g.camYaw + Math.PI)); v.h.tough = 95; g.advance(0.5);
      for (let k = 0; k < 4; k++) { V.aimAt(v.bodies[2]); g.advance(1 / 60); }
      w.fire(); g.advance(0.4);
      o.hit = v.h.wounds.filter((x) => x.type === 'gunshot').length;
      w.reload(); g.advance(3);
      o.reloaded = it.ammo === it.def.mag;
      w.holster(); g.advance(1.2);
      o.slung = !p.weapon && w.inventory.includes(it);
    }
    g.paused = true;
    return out;
  });
  const m = r.m4a1, a = r.ar15;
  check('the M4A1 fires in bursts while the trigger is held', m.held >= 6, `${m.held} rounds in a second`);
  check('the AR-15 fires once for each pull of the trigger', a.held === 1, `${a.held} round${a.held === 1 ? '' : 's'} in a second held`);
  check('both hit what they are aimed at', m.hit > 0 && a.hit > 0, `M4A1 ${m.hit}, AR-15 ${a.hit} wounds`);
  check('both take a 30-round magazine and reload', m.mag === 30 && a.mag === 30 && m.reloaded && a.reloaded);
  check('both go on the back when put away', m.slung && a.slung);
}

/* ----------------------------- wanted level ----------------------------- */
head('Wanted level');
if (want('Wanted')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, P = g.police, out = {};
    const stars = () => { g.ui.update(0.25); return document.querySelectorAll('#wanted .stars b.on').length; };
    V.stage(); P.reset(); g.settings.cheatCops = false;
    // the most there can be is five
    P.raise(5, 'test'); out.max = P.wanted; out.maxStars = stars(); P.clear('test');
    // nobody sees it: nobody knows
    const q = V.still(T.dummy(1.0));
    for (let i = 0; i < 40 && q.h.alive; i++) { if (!p.anim.busy) w.attack(i % 3); g.advance(0.3); if (i > 12) q.h.kill('test'); }
    g.advance(3);
    out.unseen = P.wanted;
    // an officer sees a punch: one star, and they come to arrest
    V.stage(); P.reset();
    const o = g.spawnOfficer(p.x + Math.sin(g.camYaw + 0.5) * 7, p.z + Math.cos(g.camYaw + 0.5) * 7, g.camYaw + 0.5 + Math.PI);
    g.advance(1.5);
    const v = V.still(T.dummy(1.0));
    // rounds fired, as against taser probes
    let fires = 0, tasers = 0; const nf = w.npcFire.bind(w); w.npcFire = (h, aim, sk) => { const tz = !!(h.weapon && h.weapon.def.taser); const ok = nf(h, aim, sk); if (ok) { if (tz) tasers++; else fires++; } return ok; };
    for (let i = 0; i < 12 && !P.wanted; i++) { if (!p.anim.busy) w.attack(i % 2); g.advance(0.35); }
    out.punch = P.wanted; out.punchStars = stars();
    let cuffed = -1, b0 = P.stats.busted;
    for (let i = 0; i < 400; i++) { g.advance(0.1); if (p.cuffed) { cuffed = i / 10; break; } }
    out.arrest = { cuffed, fires, tasers, wanted: P.wanted, mode: o.brain.mode, busted: P.stats.busted - b0 };
    g.advance(0.5);
    out.clearedStars = stars();
    // an officer sees you shoot somebody: two stars, and they shoot
    V.stage(); P.reset();
    const o2 = g.spawnOfficer(p.x + Math.sin(g.camYaw - 0.6) * 9, p.z + Math.cos(g.camYaw - 0.6) * 9, g.camYaw - 0.6 + Math.PI);
    g.advance(1.5);
    const v2 = V.still(g.spawnHuman(p.x + Math.sin(g.camYaw) * 4, p.z + Math.cos(g.camYaw) * 4, g.camYaw + Math.PI)); v2.h.tough = 95;
    w.give(p, 'm1911', true); g.advance(0.9);
    for (let k = 0; k < 4; k++) { V.aimAt(v2.bodies[2]); g.advance(1 / 60); }
    fires = 0; w.fire(); g.advance(0.3);
    out.shoot = P.wanted; out.shootStars = stars();
    w.holster();
    for (let i = 0; i < 100 && !fires; i++) g.advance(0.1);
    out.shotAt = { fires, mode: o2.brain.mode, hurt: p.h.wounds.length };
    w.npcFire = nf;
    // out of sight for long enough, the stars go out one at a time (with no more officers sent out to look)
    V.stage(); P.reset();
    const mp = g.maxPeople; g.maxPeople = 0;
    P.raise(2, 'test'); g.advance(1);
    const t0 = g.time; let one = -1, none = -1;
    for (let i = 0; i < 2000 && none < 0; i++) { g.advance(0.1); if (one < 0 && P.wanted === 1) one = g.time - t0; if (P.wanted === 0) none = g.time - t0; }
    g.maxPeople = mp;
    out.cool = { one, none, why: P.log.slice(-2).map((l) => l.text).join(', ') };
    g.paused = true;
    return out;
  });
  check('five stars at most, all of them on the HUD', r.max === 5 && r.maxStars === 5);
  check('with nobody to see it, nobody knows', r.unseen === 0);
  check('an officer who sees you hit someone gives you one star', r.punch === 1 && r.punchStars === 1);
  check('at one star, standing still, you are told to stop and handcuffed: not shot, not tased', r.arrest.cuffed > 0 && r.arrest.fires === 0 && r.arrest.tasers === 0, r.arrest.cuffed > 0 ? `cuffed after ${r.arrest.cuffed.toFixed(1)}s, ${r.arrest.tasers} taser shots` : `not cuffed; officer ${r.arrest.mode}`);
  check('being arrested clears the stars', r.arrest.wanted === 0 && r.arrest.busted === 1 && r.clearedStars === 0);
  check('an officer who sees you shoot someone gives you two stars', r.shoot === 2 && r.shootStars === 2);
  check('at two stars they shoot, even with your gun put away', r.shotAt.fires > 0, `${r.shotAt.fires} rounds, officer ${r.shotAt.mode}`);
  check('out of their sight the stars go out one at a time', r.cool.one > 60 && r.cool.none > r.cool.one + 50, `one star after ${r.cool.one.toFixed(0)}s, none after ${r.cool.none.toFixed(0)}s (${r.cool.why})`);
}

/* ------------------------- 911 and fingerprints ------------------------- */
head('911 calls and fingerprints');
if (want('911')) {
  const crime = async (weapon) => run((weapon) => {
    const g = __game, p = g.player, w = g.weapons, P = g.police, out = { log: [] };
    V.stage(); P.reset(); P.reports.length = 0; g.settings.cheatCops = false;
    const m0 = P.stats.matches, sc0 = P.stats.scans;
    p.reset(-30, -31, Math.PI / 2); g.camYaw = Math.PI / 2; g.camPitch = -0.05; g.advance(0.5);
    g.staffStation(true); g.advance(0.5);
    const v = V.still(T.dummy(1.0));
    if (weapon !== 'fists') w.give(p, weapon, true);
    g.advance(0.6);
    for (let i = 0; i < 40 && v.h.alive; i++) { if (!p.anim.busy) w.attack(i % 3); g.advance(0.3); if (i > 14 && v.h.alive) v.h.kill('test'); }
    w.holster(); g.advance(1);
    out.prints = v.prints ? v.prints.has(p.id) : false;
    out.after = P.wanted;
    // away from it, and somebody comes along who finds the body
    p.reset(-62, 62, 0); g.advance(0.5);
    let f = null, tries = 0, scanT = -1;
    const modes = [];
    for (let i = 0; i < 3000; i++) {
      if (!f || (i % 60 === 59 && !f.mind.toCall && f.brain.mode !== 'call' && !P.reports.length && tries < 8)) {
        if (f) g.removeHuman(f);
        f = g.spawnHuman(-27, -27, Math.PI); f.mind.p.empathy = 1; tries++;
      }
      g.advance(0.1);
      if (i % 100 === 0) modes.push(`${(i / 10).toFixed(0)}s #${tries} ${f.brain.mode}${f.mind.toCall ? ' toCall ' + f.mind.toCall.kind : ''}`);
      if (P.reports.length && !out.report) { const rp = P.reports[0]; out.report = { kind: rp.kind, suspect: !!rp.suspect, t: g.time }; out.wantedAtReport = P.wanted; }
      if (P.stats.scans > sc0 && scanT < 0) { scanT = g.time; out.scan = { matches: P.stats.matches - m0, wanted: P.wanted }; }
      if (scanT > 0 && g.time > scanT + 6) break;
    }
    out.calls = P.stats.calls; out.finders = tries;
    out.modes = g.humans.filter((h) => h.officer).map((h) => h.brain.mode).join(',');
    out.final = P.wanted;
    out.policeLog = P.log.map((l) => l.text).join(' | ') + ' || finders: ' + modes.slice(0, 12).join(', ');
    g.paused = true;
    return out;
  }, weapon);
  const fist = await crime('fists');
  check('someone who finds a body rings the police, who send officers', fist.calls > 0 && !!fist.report, fist.report ? `${fist.report.kind} reported by finder #${fist.finders}` : 'no report');
  check('a caller who did not see it happen cannot say who did it', fist.report && !fist.report.suspect && fist.wantedAtReport === 0);
  check('bare hands on the victim leave your fingerprints', fist.prints);
  check('the officers scan the body, match your prints, and you are wanted', fist.scan && fist.scan.matches > 0 && fist.final >= 1, fist.scan ? `wanted ${fist.final}` : 'never scanned: ' + fist.policeLog);
  check('then they search the city for you', /search/.test(fist.modes), fist.modes);
  const knife = await crime('knife');
  check('a knife leaves no prints, and the scan finds nothing', !knife.prints && knife.scan && knife.scan.matches === 0 && knife.final === 0, knife.scan ? `prints ${knife.prints}, matches ${knife.scan.matches}, wanted ${knife.final}` : 'never scanned: ' + knife.policeLog);
}

/* ------------------------ blood runs and soaking ------------------------ */
head('Blood runs and soaking');
if (want('Blood runs')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, G = g.gore, out = {};
    V.stage(); g.settings.cheatCops = true;
    // somebody with their back to a building wall, shot through the chest
    const x0 = 0, z0 = -22, d = g.world.rayWorld(x0, 1.3, z0, 0, 0, -1, 9);
    const vz = z0 - (d - 0.55);
    p.reset(0, vz + 3.5, Math.PI); g.camYaw = Math.PI; g.advance(0.5);
    const v = V.still(g.spawnHuman(0, vz, 0)); v.h.tough = 95; g.advance(0.5);
    const s0 = { ...G.stats };
    let walls = 0; const wr = G._wallRun.bind(G); G._wallRun = (...a) => { walls++; return wr(...a); };
    w.give(p, 'm4a1', true); g.advance(0.9);
    for (let k = 0; k < 6; k++) { V.aimAt(v.bodies[2]); g.advance(1 / 60); }
    for (let i = 0; i < 2; i++) { w.fire(); g.advance(0.3); }
    g.advance(15);
    const mine = G.bDecals.filter((x) => x.human === v);
    out.runs = mine.filter((x) => x.run).length;
    out.chained = G.stats.chained - s0.chained;
    out.drips = G.stats.drips - s0.drips;
    out.soaks = mine.filter((x) => x.soak).length;
    out.cloth = Math.max(...v.soak);
    out.wound = v.h.wounds.filter((x) => x.type === 'gunshot').length;
    // as tough as that, a round comes out of the back only half the time: if neither did, somebody else against the wall
    for (let n = 0, u = v; n < 3 && !walls; n++) {
      g.removeHuman(u);
      u = V.still(g.spawnHuman(0, vz, 0)); u.h.tough = 95; g.advance(0.5);
      for (let k = 0; k < 6; k++) { V.aimAt(u.bodies[2]); g.advance(1 / 60); }
      for (let i = 0; i < 2; i++) { w.fire(); g.advance(0.3); }
      g.advance(3);
    }
    G._wallRun = wr;
    out.wall = walls;
    // a blade that has been used drips
    V.stage();
    const q = V.still(T.dummy(1.0)); q.h.tough = 95;
    w.give(p, 'knife', true); g.advance(0.8);
    const b0 = G.stats.bladeDrips;
    for (let i = 0; i < 6; i++) { if (!p.anim.busy) w.attack(i % 2); g.advance(0.4); }
    g.advance(5);
    out.blade = G.stats.bladeDrips - b0;
    g.settings.cheatCops = false;
    g.paused = true;
    return out;
  });
  check('blood thrown on a wall runs down it', r.wall > 0, `${r.wall} runs down the wall`);
  check('blood runs down the person from the wound, part to part', r.runs > 0 && r.chained > 0, `${r.runs} runs, ${r.chained} carried on to the part below`);
  check('and drips off where it runs out', r.drips > 0, `${r.drips} drops`);
  check('clothes round the wound soak it up and darken', r.soaks > 0 && r.cloth > 0.1, `${r.soaks} stains, most soaked part ${(r.cloth * 100).toFixed(0)}%`);
  check('a bloody blade drips', r.blade > 0, `${r.blade} drops`);
}

/* ---------------------------- medical state ----------------------------- */
head('Medical state');
if (want('Medical')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    V.stage();
    // running down an open street until there is nothing left
    p.reset(-62, -40, 0); g.camYaw = 0; g.advance(0.5);
    __ts.input.move.x = 0; __ts.input.move.y = 1; g.advance(4);
    out.fresh = p.speed;
    g.advance(20);
    out.tired = { stamina: p.h.stamina, speed: p.speed };
    __ts.input.move.y = 0; g.advance(15);
    out.rested = p.h.stamina;
    g.ui.update(0.25);
    out.bar = document.querySelector('#v-stam').style.width;
    // a fright: adrenaline up in seconds
    V.stage();
    const a = V.still(g.spawnHuman(p.x + Math.sin(g.camYaw) * 4, p.z + Math.cos(g.camYaw) * 4, g.camYaw + Math.PI));
    g.advance(1);
    w.give(p, 'm1911', true); g.advance(0.9);
    g.camPitch = 0.4; w.fire(); g.advance(3);
    out.adrenaline = a.h.adrenaline;
    // a knock on the head: dizzy, and less aware of what is going on
    a.h.concussion = 50; a.h.dizzy = 20; g.advance(1.2);
    out.dizzy = { dizziness: a.h.dizziness, awareness: a.h.awareness };
    // somebody fresh, on their feet, looking down an open street at the player 40 m off
    const b = V.still(g.spawnHuman(4, -18, -Math.PI / 2)); g.advance(0.3);
    const far = (aw) => { b.mind.aware = aw; return b.mind.canSee(p.x, p.y + 1.5, p.z + 0.01, true, true); };
    a.h.concussion = 0; a.h.dizzy = 0;
    p.reset(b.x + Math.sin(b.yaw) * 40, b.z + Math.cos(b.yaw) * 40, b.yaw + Math.PI); g.advance(0.1);
    out.sight = { clear: far(1), clouded: far(0.25) };
    g.paused = true;
    return out;
  });
  check('running uses up stamina until it is only a jog', r.fresh > 4.5 && r.tired.stamina < 25 && r.tired.speed < 3.5, `${r.fresh.toFixed(1)} m/s fresh, ${r.tired.speed.toFixed(1)} m/s with ${r.tired.stamina.toFixed(0)} stamina left`);
  check('rest brings it back, and the bar shows it', r.rested > 90 && parseFloat(r.bar) > 90, `${r.rested.toFixed(0)} after 15s`);
  check('a fright sends adrenaline up in seconds', r.adrenaline > 0.4, r.adrenaline.toFixed(2));
  check('a knock on the head leaves someone dizzy and less aware', r.dizzy.dizziness > 40 && r.dizzy.awareness < 75, `dizziness ${r.dizzy.dizziness.toFixed(0)}, awareness ${r.dizzy.awareness.toFixed(0)}`);
  check('somebody barely aware does not see as far', r.sight.clear > 0 && r.sight.clouded === 0, `at 40 m: ${r.sight.clear.toFixed(2)} alert, ${r.sight.clouded.toFixed(2)} clouded`);

  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="syringe"]');
  await t.page.click('[data-close="sandbox"]');
  const s = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    g.advance(0.5);
    const it = w.items.find((i) => i.type === 'syringe');
    out.spawned = !!it;
    if (it) { w.pickUp(it); g.advance(0.5); if (p.weapon !== it) w.draw?.(p, it); g.advance(0.6); }
    out.inHand = !!(p.weapon && p.weapon.type === 'syringe');
    const v = V.still(T.dummy(1.0)); g.advance(0.5);
    const said = []; const ask = v.mind.ask.bind(v.mind); v.mind.ask = (k, ...x) => { said.push(k); return ask(k, ...x); };
    out.injected = w.attack(0);
    let sick = -1, down = -1, dead = -1;
    for (let i = 0; i < 1500; i++) {
      g.advance(0.1);
      const tt = (i + 1) / 10;
      if (sick < 0 && v.h.poison > 22) sick = tt;
      if (down < 0 && v.state === 2) down = tt;
      if (dead < 0 && !v.h.alive) { dead = tt; break; }
    }
    out.course = { sick, down, dead, cause: v.h.cause, said: [...new Set(said)].join(','), prints: v.prints ? v.prints.size : 0 };
    // the doctor's view of somebody poisoned
    const v2 = V.still(T.dummy(1.6, 0.8)); v2.h.inject(100); g.advance(25);
    g.ui.toggleDoctor(true); g.ui.doctor.select(v2); g.ui.update(0.3);
    out.rows = [...document.querySelectorAll('#doc-state .meter')].map((m) => m.querySelector('label').textContent + ' ' + m.querySelector('output').textContent);
    g.ui.toggleDoctor(false);
    g.paused = true;
    return out;
  });
  check('a poison syringe can be spawned and picked up', s.spawned && s.inHand);
  check('a jab with it: they know they have been stuck with something', s.injected && /injected/.test(s.course.said), s.course.said);
  check('poison makes them sick within seconds and drops them within a minute', s.course.sick > 0 && s.course.sick < 15 && s.course.down > 15 && s.course.down < 60, `sick at ${s.course.sick}s, down at ${s.course.down}s`);
  check('then their breathing fails and they die of it', s.course.dead > s.course.down && s.course.dead < 140 && s.course.cause === 'Poisoning', `dead at ${s.course.dead}s: ${s.course.cause}`);
  check('a needle leaves no fingerprints', s.course.prints === 0);
  const names = s.rows.map((x) => x.split(' ')[0].toLowerCase());
  check('doctor mode shows awareness, dizziness, stamina, adrenaline, poison and shock', ['awareness', 'dizziness', 'stamina', 'adrenaline', 'poison', 'shock'].every((n) => names.includes(n)), s.rows.join(' / '));
}

/* ---------------------------- settings scroll ---------------------------- */
head('Settings');
if (want('Settings')) {
  await t.page.setViewportSize({ width: 844, height: 390 });
  await run(() => { __ts.ui.pause('settings'); });
  await t.page.waitForTimeout(300);
  const box = await run(() => { const c = document.querySelector('#pause .card').getBoundingClientRect(), s = document.querySelector('#pause .scroll'); return { bottom: c.bottom, vh: innerHeight, sh: s.scrollHeight, ch: s.clientHeight }; });
  await t.page.mouse.move(420, 250); await t.page.mouse.wheel(0, 500);
  // a slow (software) renderer can take a moment to get round to the wheel
  let top = 0;
  for (let i = 0; i < 20 && top <= 100; i++) { await t.page.waitForTimeout(150); top = await run(() => document.querySelector('#pause .scroll').scrollTop); }
  await run(() => { __ts.ui.resume(); });
  await t.page.setViewportSize({ width: 1100, height: 600 });
  await t.page.waitForTimeout(300);
  check('on a short screen the settings fit and scroll', box.bottom <= box.vh + 1 && box.sh > box.ch && top > 100, `card ends at ${Math.round(box.bottom)} of ${box.vh}px; scrolled ${top}px`);
}

/* -------------------------------- glock 19 ------------------------------- */
head('Glock-19');
if (want('Glock')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    V.stage();
    const it = w.give(p, 'glock', true); g.advance(0.8);
    out.mag = it.def.mag;
    let fired = 0;
    for (let i = 0; i < 20; i++) { if (w.fire()) fired++; g.advance(0.15); }
    out.fired = fired;
    w.reload(); g.advance(2.2);
    out.full = it.ammo;
    w.holster(); g.advance(1);
    out.away = !p.weapon && w.inventory.includes(it);
    g.paused = true;
    return out;
  });
  check('fifteen rounds, then empty', r.mag === 15 && r.fired === 15, `${r.fired} fired from a ${r.mag}-round magazine`);
  check('reloads, and goes in a shoulder holster', r.full === 15 && r.away);
}

/* ---------------------------- exit bullet holes --------------------------- */
head('Exit holes');
if (want('Exit holes')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    V.stage();
    const aim = (b) => { for (let k = 0; k < 6; k++) { V.aimAt(b); g.advance(1 / 60); } };
    // a crate with somebody behind it
    const c = g.spawnCrate(p.x + 3, 0.6, p.z); g.advance(1);
    const v = V.still(g.spawnHuman(p.x + 4.4, p.z, -Math.PI / 2)); v.h.tough = 95; g.advance(0.5);
    w.give(p, 'm1911', true); g.advance(0.8);
    const e0 = w.stats.exits;
    aim({ px: c.body.px, py: Math.min(c.body.py + c.body.hy - 0.06, v.bodies[11].py), pz: c.body.pz });
    for (let i = 0; i < 3; i++) { w.fire(); g.advance(0.25); }
    out.crate = { exits: w.stats.exits - e0, behind: v.h.wounds.filter((x) => x.type === 'gunshot').length };
    // a car, broadside on
    // a car parked across the line of fire: in through one door, out of the other (below the windows)
    const car = g.traffic.spawnParked('sedan', p.x + 6, p.z + 4, 0); g.advance(0.2);
    if (car) {
      const side = [Math.cos(car.yaw), 0, -Math.sin(car.yaw)];
      const e1 = w.stats.exits;
      w._bullet(p, w.def, car.x - side[0] * 3, car.y + 0.55, car.z - side[2] * 3, side[0], 0, side[2], 1.3, 0);
      out.car = w.stats.exits - e1;
      g.traffic.remove(car);
    }
    // a wooden wall
    for (const o of g.props.slice()) g.removeProp(o);
    const wall = g.voxels.wall('wood', p.x + 4, p.z, Math.PI / 2); g.advance(0.3);
    const lost0 = wall.lost, x0 = g.voxels.exits;
    aim({ px: wall.body.px, py: 1.2, pz: wall.body.pz });
    for (let i = 0; i < 3; i++) { w.fire(); g.advance(0.25); }
    out.wood = { lost: wall.lost - lost0, exits: g.voxels.exits - x0 };
    g.paused = true;
    return out;
  });
  check('a round goes through a crate and out of the far side, and hits whoever is behind it', r.crate.exits > 0 && r.crate.behind > 0, `${r.crate.exits} exit holes, ${r.crate.behind} wounds behind`);
  check('through both sides of a car', r.car > 0, `${r.car} exit holes`);
  check('through a wooden wall: a hole in, and a bigger one out', r.wood.lost > 3 && r.wood.exits > 0, `${r.wood.lost} cubes gone for 3 rounds, ${r.wood.exits} exit holes`);
}

/* --------------------------- walls and beams ---------------------------- */
head('Walls and beams');
if (want('Walls')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, Vx = g.voxels, out = {};
    V.stage();
    const aim = (x, y, z) => { for (let k = 0; k < 6; k++) { V.aimAt({ px: x, py: y, pz: z }); g.advance(1 / 60); } };
    const steel = Vx.wall('sheet', p.x + 4, p.z, Math.PI / 2), beam = Vx.beam(true, p.x, p.z + 4, 0);
    g.advance(1.5);
    out.made = { steelFixed: steel.body.kinematic, beamFree: !beam.body.kinematic, beamKg: Math.round(beam.body.mass), cubes: steel.count + beam.count };
    w.give(p, 'm1911', true); g.advance(0.8);
    aim(steel.body.px, 1.3, steel.body.pz);
    const s0 = steel.lost, t0 = w.stats.through;
    w.fire(); g.advance(0.3);
    out.pistol = { lost: steel.lost - s0, through: w.stats.through - t0 };
    for (const it of w.items.slice()) w.remove(it);
    w.give(p, 'm4a1', true); g.advance(0.9);
    aim(steel.body.px, 0.9, steel.body.pz + 0.4);
    const s1 = steel.lost, t1 = w.stats.through;
    w.fire(); g.advance(0.3);
    out.rifle = { lost: steel.lost - s1, through: w.stats.through - t1 };
    // cut through the beam's middle, a slice at a time: two beams
    const b0 = Vx.broken;
    for (let k = 0; k < beam.nz; k++) for (let j = 0; j < beam.ny; j++) for (let i = 44; i <= 45; i++) beam.remove(beam.idx(i, j, k), 0, 0, 0, false);
    g.advance(1);
    out.split = { pieces: Vx.list.filter((x) => x.kind === 'beam').length, broken: Vx.broken - b0, free: Vx.list.filter((x) => x.kind === 'beam').every((x) => !x.anchored) };
    // a wooden wall, chopped at with a machete, then cut through at the foot
    for (const o of g.props.slice()) g.removeProp(o);
    for (const it of w.items.slice()) w.remove(it);
    const wood = Vx.wall('wood', p.x + 1.05, p.z, Math.PI / 2);
    g.camYaw = Math.PI / 2; g.camPitch = -0.1;
    w.give(p, 'machete', true); g.advance(0.8);
    const c0 = w.stats.chops;
    for (let i = 0; i < 8; i++) { if (!p.anim.busy) w.attack(i % 3); g.advance(0.45); }
    out.chops = w.stats.chops - c0;
    for (let k = 0; k < wood.nz; k++) for (let j = 0; j < 3; j++) for (let i = 0; i < wood.nx; i++) wood.remove(wood.idx(i, j, k), 0, 0, 0, false);
    g.advance(0.2);
    const fell = Vx.list.find((x) => x.kind === 'wall');
    out.fell = fell ? { free: !fell.anchored } : null;
    g.advance(3);
    out.fellUp = fell ? (1 - 2 * (fell.body.qx ** 2 + fell.body.qz ** 2)).toFixed(2) : null;
    g.paused = true;
    return out;
  });
  check('walls stand where they are put, beams lie loose and heavy', r.made.steelFixed && r.made.beamFree && r.made.beamKg > 150, `large beam ${r.made.beamKg} kg; ${r.made.cubes} cubes`);
  check('a pistol round dents steel; a rifle round goes through it', r.pistol.lost === 0 && r.pistol.through === 0 && r.rifle.lost > 0 && r.rifle.through > 0, `pistol: ${r.pistol.lost} cubes, rifle: ${r.rifle.lost} cube, ${r.rifle.through} through`);
  check('cut through, a beam comes apart into two beams that fall as they will', r.split.pieces === 2 && r.split.broken >= 1 && r.split.free, `${r.split.pieces} pieces`);
  check('a machete chops cubes out of wood', r.chops > 3, `${r.chops} cubes`);
  check('a wall with its foot cut through is no longer held up, and falls', r.fell && r.fell.free && Number(r.fellUp) < 0.9, `upright ${r.fellUp} after 3 s`);
}

/* ----------------------------- rope and wire ----------------------------- */
head('Rope and wire');
if (want('Rope')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, R = g.ropes, out = {};
    V.stage(); R.clear();
    const aim = (b) => { for (let k = 0; k < 6; k++) { V.aimAt(b); g.advance(1 / 60); } };
    g.camPitch = -0.3;
    w.give(p, 'rope', true); g.advance(0.8);
    const crate = g.spawnCrate(p.x + 1.6, 0.6, p.z); g.advance(1);
    const v = V.still(g.spawnHuman(p.x + 2.2, p.z + 1.6, -Math.PI / 2)); g.advance(0.5);
    aim({ px: crate.body.px, py: crate.body.py + 0.2, pz: crate.body.pz });
    out.tie1 = w.attack(-1); out.label = document.querySelector('#attack-label').textContent;
    aim(v.bodies[1]);
    out.tie2 = w.attack(-1);
    out.ropes = R.list.length;
    v.brain = { update() { v.intent.mx = 0; v.intent.mz = 1; }, pause: 0, mode: 'wander' };
    const c0 = [crate.body.px, crate.body.pz];
    g.advance(6);
    out.dragged = Math.hypot(crate.body.px - c0[0], crate.body.pz - c0[1]);
    // tied to the ground: held there
    R.clear();
    const at = { kind: 'world', wp: [v.x, 0.02, v.z + 0.5] };
    const rr = R.make({ kind: 'human', human: v, part: 2, body: v.bodies[2], wp: [v.bodies[2].px, v.bodies[2].py, v.bodies[2].pz], lp: [0, 0, 0] }, at, p);
    const z0 = v.z; g.advance(6);
    out.held = v.z - z0;
    // a blade through a rope strung across at chest height, where a slash goes, with nobody in the way
    R.clear(); g.removeHuman(v);
    for (const it of w.items.slice()) w.remove(it);
    p.reset(0, -18, Math.PI / 2); g.camYaw = Math.PI / 2; g.camPitch = -0.15; g.advance(0.3);
    R.make({ kind: 'world', wp: [p.x + 0.8, 1.5, p.z - 0.8] }, { kind: 'world', wp: [p.x + 0.8, 1.5, p.z + 0.8] }, p);
    g.advance(0.2);
    w.give(p, 'knife', true); g.advance(0.8);
    for (let i = 0; i < 10 && R.list.length; i++) { if (!p.anim.busy) w.attack(i % 2); g.advance(0.35); }
    out.cut = R.list.length === 0;
    g.paused = true;
    return out;
  });
  check('TIE one thing, then TIE TO another: a rope between them', r.tie1 && r.label === 'TIE TO' && r.tie2 && r.ropes === 1);
  check('a crate on a rope is dragged by whoever walks off with the other end', r.dragged > 4, `${r.dragged.toFixed(1)} m`);
  check('somebody tied to the ground gets no further than the rope', r.held < 1.5, `${r.held.toFixed(2)} m, where they would have walked 6 m`);
  check('a blade cuts a rope', r.cut);
}

head('Electricity');
if (want('Electricity')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, R = g.ropes, Pw = g.power, out = {};
    V.stage(); R.clear();
    const aim = (b) => { for (let k = 0; k < 6; k++) { V.aimAt(b); g.advance(1 / 60); } };
    g.camPitch = -0.3;
    const gen = g.things.spawn('generator', p.x + 1.8, p.z, 0);
    const bulb = g.things.spawn('bulb', p.x + 1.9, p.z + 1.3, 0), bulb2 = g.things.spawn('bulb', p.x + 1.9, p.z - 1.3, 0);
    const flood = g.things.spawn('flood', p.x + 3.4, p.z + 2.4, -Math.PI / 2);
    g.advance(1);
    w.give(p, 'wire', true); g.advance(0.8);
    aim({ px: gen.body.px, py: gen.body.py + 0.1, pz: gen.body.pz });
    out.wire1 = w.attack(-1); out.label = document.querySelector('#attack-label').textContent;
    aim(bulb.body);
    out.wire2 = w.attack(-1);
    const end = (o) => ({ kind: 'prop', prop: o.prop, body: o.body, wp: [o.body.px, o.body.py, o.body.pz], lp: [0, 0, 0] });
    R.make(end(bulb), end(flood), p, 'wire');
    R.make(end(gen), end(bulb2), p, 'rope');
    g.advance(0.3);
    out.offLit = bulb.lit;
    // START, by USE, standing beside it
    p.reset(gen.body.px - 1.1, gen.body.pz, Math.PI / 2); g.advance(0.3);
    out.useLabel = document.querySelector('#use-label').textContent;
    w.pickUp(); g.advance(0.8);
    out.on = { running: gen.running, bulb: bulb.lit, flood: flood.lit, roped: bulb2.lit, lights: g.lights.stats.assigned };
    // somebody with a live wire on them
    const v = V.still(g.spawnHuman(p.x + 3.2, p.z - 1.5, -Math.PI / 2)); g.advance(0.5);
    R.make(end(gen), { kind: 'human', human: v, part: 7, body: v.bodies[7], wp: [v.bodies[7].px, v.bodies[7].py, v.bodies[7].pz], lp: [0, 0, 0] }, p, 'wire');
    g.advance(2);
    out.zap = { locked: v.tased > 0, down: v.state === 2, burn: v.h.burns[7], air: v.h.air };
    g.things.use(gen); g.advance(1.2);
    out.freed = v.tased <= 0 && !Pw.zaps.has(v);
    // a round through the floodlight's glass
    for (const it of w.items.slice()) w.remove(it);
    w.give(p, 'glock', true); g.advance(0.8);
    const lens = [0, 0, 0];
    for (let i = 0; i < 8 && !flood.broken; i++) { flood.body.toWorld(0, 0.66, 0.1, lens); aim({ px: lens[0], py: lens[1], pz: lens[2] }); w.fire(); g.advance(0.25); }
    out.lens = flood.broken;
    g.paused = true;
    return out;
  });
  check('WIRE one thing, then WIRE TO another', r.wire1 && r.label === 'WIRE TO' && r.wire2);
  check('START the generator, and lights wired to it come on, one through the other', r.useLabel === 'START' && r.on.running && r.on.bulb && r.on.flood && !r.offLit && r.on.lights > 0, `bulb ${r.on.bulb}, floodlight ${r.on.flood}, ${r.on.lights} real lights`);
  check('a rope carries no power', !r.on.roped);
  check('a live wire on somebody: locked rigid, burnt where it goes in, short of air', r.zap.locked && r.zap.down && r.zap.burn > 5 && r.zap.air < 97, `burn ${r.zap.burn.toFixed(0)}, air ${r.zap.air.toFixed(0)}`);
  check('the generator off, and it lets them go', r.freed);
  check('a round through a floodlight breaks the glass', r.lens);
}

/* ------------------------------- the flamethrower ------------------------ */
head('Flamethrower and burns');
if (want('Flamethrower')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, F = g.fire, out = {};
    V.stage();
    const aim = (b) => { for (let k = 0; k < 6; k++) { V.aimAt(b); g.advance(1 / 60); } };
    const it = w.give(p, 'flamethrower', true); g.advance(1);
    const v = g.spawnHuman(p.x + 4, p.z, -Math.PI / 2);
    const said = []; const ask = v.mind.ask.bind(v.mind); v.mind.ask = (k, ...a) => { said.push(k); return ask(k, ...a); };
    g.advance(0.6);
    aim(v.bodies[2]);
    T.press('attack'); for (let i = 0; i < 70; i++) g.advance(1 / 60); T.release('attack');
    out.fuel = it.ammo;
    out.lit = !!v.fire;
    let ran = 0, rolled = false;
    // (a bad burn can take ten or twelve seconds to smother)
    for (let i = 0; i < 64; i++) { g.advance(0.25); if (v.fire && v.state === 0 && v.speed > 2) ran++; if (v.rollT > 0) rolled = true; }
    out.burn = { area: v.h.burnArea, worst: Math.max(...v.h.burns), out: !v.fire, said: [...new Set(said)].join(','), ran, rolled };
    g.ui.toggleDoctor(true); g.ui.doctor.select(v); g.ui.update(0.3);
    out.doctor = [...document.querySelectorAll('#doc-wounds li')].map((li) => li.textContent).filter((t) => /Burn/.test(t)).length;
    g.ui.toggleDoctor(false);
    w.reload(); g.advance(3);
    out.refilled = it.ammo === it.def.mag;
    // wood catches; a crate burns down
    T.clear();
    const wall = g.voxels.wall('wood', p.x + 4, p.z, Math.PI / 2); g.advance(0.3);
    aim({ px: wall.body.px, py: 0.6, pz: wall.body.pz });
    T.press('attack'); for (let i = 0; i < 60; i++) g.advance(1 / 60); T.release('attack');
    let lit = 0;
    for (let i = 0; i < 30; i++) { g.advance(0.1); lit = Math.max(lit, wall.burning.length); }
    out.woodLit = lit;
    const n0 = wall.count; g.advance(15);
    out.woodGone = n0 - wall.count;
    const crate = g.spawnCrate(p.x + 3, 0.6, p.z + 2.5); g.advance(1);
    aim(crate.body);
    T.press('attack'); for (let i = 0; i < 90; i++) g.advance(1 / 60); T.release('attack');
    out.crateLit = !!crate.fire;
    g.advance(36);
    out.crateGone = !g.props.includes(crate);
    g.paused = true;
    return out;
  });
  check('the flamethrower uses fuel and sets people alight', r.lit && r.fuel < 95, `fuel left ${r.fuel}`);
  check('somebody on fire runs, then drops and rolls, and it goes out', r.burn.ran > 0 && r.burn.rolled && r.burn.out, `ran for ${(r.burn.ran * 0.25).toFixed(2)} s; ${r.burn.said}`);
  check('the burns are real: the medical model and the doctor show them', r.burn.area > 0.03 && r.burn.worst > 25 && r.doctor > 0, `${Math.round(r.burn.area * 100)}% of the skin, worst ${r.burn.worst.toFixed(0)}; ${r.doctor} burns listed`);
  check('a new fuel canister on reload', r.refilled);
  check('wood catches and burns away', r.woodLit > 0 && r.woodGone > 0, `${r.woodLit} cubes alight, ${r.woodGone} burnt away in 15 s`);
  check('a crate burns down', r.crateLit && r.crateGone);
}

/* ------------------------------ time of day ------------------------------ */
head('Time of day');
if (want('Time of day')) {
  const r = await run(() => {
    const g = __game, out = {};
    V.stage();
    const sel = document.querySelector('#set-tod');
    sel.value = 'night'; sel.dispatchEvent(new Event('input'));
    g.advance(0.2);
    out.night = { mode: g.daylight.mode, sun: g.sun.intensity, windows: g.city.facades[0].emissive.r, pools: g.daylight.pools.mesh.visible, lights: g.lights.stats.assigned };
    sel.value = 'day'; sel.dispatchEvent(new Event('input'));
    g.advance(0.2);
    out.day = { mode: g.daylight.mode, sun: g.sun.intensity, windows: g.city.facades[0].emissive.r, pools: g.daylight.pools.mesh.visible };
    g.paused = true;
    return out;
  });
  check('night: a dim moon, windows lit from inside, street lamps lighting the street', r.night.mode === 'night' && r.night.sun < 0.5 && r.night.windows > 0.5 && r.night.pools && r.night.lights > 0, `${r.night.lights} real lights`);
  check('and back to the afternoon', r.day.mode === 'day' && r.day.sun > 1.5 && r.day.windows === 0 && !r.day.pools);
}

head('More lines');
if (want('More lines')) {
  check('a bigger stock of lines', LINE_COUNT >= 1200, `${LINE_COUNT} lines`);
}

/* ------------------------------ armour tiers ----------------------------- */
head('Armour tiers');
if (want('Armour tiers')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  const listed = await run(() => ['vestM', 'helmetM', 'vestS', 'helmetS', 'swat'].every((k) => !!document.querySelector(`[data-spawn="${k}"]`)));
  await t.page.click('[data-spawn="vestS"]');
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    g.advance(1.2);
    const it = w.items.find((i) => i.type === 'vestS');
    out.spawned = !!it;
    if (it) { p.reset(it.body.px - 0.5, it.body.pz, Math.PI / 2); g.advance(0.4); out.label = document.querySelector('#use-label').textContent; w.pickUp(); g.advance(0.3); }
    out.worn = p.vest && p.vest.kind;
    out.parts = p.vest ? [...new Set(p.vest.boxes.map((b) => b.part))].sort((a, b) => a - b).join(',') : '';
    out.chip = [...document.querySelectorAll('#weapon-bar .slot')].some((b) => b.textContent === 'SWAT VEST');
    // swapped for a medium one: the S.W.A.T. vest is left where the medium one was
    const m = w.spawn('vestM', p.x + 0.4, 1, p.z); g.advance(0.6); w.pickUp(m); g.advance(0.3);
    out.swapped = p.vest && p.vest.kind === 'medium' && w.items.some((i) => i.type === 'vestS' && i.body);
    w.shedVest(); g.advance(0.5);
    for (const i of w.items.slice()) w.remove(i);
    // what each one does, shot by shot
    const mk = (vest, helm) => { const h = V.still(g.spawnHuman(p.x + 4, p.z, -Math.PI / 2)); if (vest) h.wearVest(vest); if (helm) h.wearHelmet(helm); g.advance(0.05); return h; };
    const shoot = (h, part, rifle, face = 'front', y = 0) => {
      const c = h.bodies[part], n = face === 'front' ? [0, 0, 1] : [1, 0, 0], pt = [0, 0, 0], dir = [0, 0, 0];
      c.toWorld(n[0] * c.hx, y, n[2] * c.hz, pt); c.dirToWorld(-n[0], -n[1], -n[2], dir);
      const rep = h.hit({ part, type: 'bullet', power: rifle ? 1.4 : 1, point: pt, dir, normal: n, impulse: 4, attacker: p, weapon: rifle ? 'm4a1' : 'glock', rifle, through: 0.2, hp: 32 });
      g.removeHuman(h);
      return rep.stopped;
    };
    out.lightPelvis = shoot(mk('light'), 0, false);
    out.mediumPelvis = shoot(mk('medium'), 0, false);
    out.mediumRifle = shoot(mk('medium'), 2, true);
    out.plateRifle = shoot(mk('swat'), 2, true);
    out.sideRifle = shoot(mk('swat'), 2, true, 'side');
    out.collar = shoot(mk('swat'), 3, false);
    let ear = 0, earLight = 0;
    for (let i = 0; i < 10; i++) { if (shoot(mk(null, 'medium'), 4, false, 'side', -0.04)) ear++; if (shoot(mk(null, 'light'), 4, false, 'side', -0.04)) earLight++; }
    out.ear = ear; out.earLight = earLight;
    const V2 = mk(null, 'swat'), vis = [], vlog = [];
    { const am = V2.armourAt.bind(V2); V2.armourAt = (pt, lp, ln) => { const m = am(pt, lp, ln); vlog.push([m, +lp[1].toFixed(3), +lp[2].toFixed(3), V2.state, V2.visorUp ? 1 : 0, V2.helmet ? V2.helmet.visor : -1].join(':')); return m; }; }
    for (let i = 0; i < 4; i++) { const c = V2.bodies[4], pt = [0, 0, 0], dir = [0, 0, 0]; c.toWorld(0, -0.02, c.hz, pt); c.dirToWorld(0, 0, -1, dir); vis.push(V2.hit({ part: 4, type: 'bullet', power: 1, point: pt, dir, normal: [0, 0, 1], impulse: 1, attacker: p, weapon: 'glock', rifle: false, through: 0.2, hp: 32 }).stopped); }
    out.visor = { first: vis[0], crazed: V2.helmet.visor >= 3, last: vis[3], glass: V2.helmet.boxes.some((b) => b.glass), vis, log: vlog.join(' ') };
    g.removeHuman(V2);
    g.paused = true;
    return out;
  });
  check('medium and S.W.A.T. vests and helmets are in the spawn menu, and go on', listed && r.spawned && r.worn === 'swat' && r.label === 'PUT ON' && r.chip, `${r.label}, worn: ${r.worn}`);
  check('a S.W.A.T. vest covers chest, belly, hips, neck and shoulders', r.parts === '0,1,2,3,5,8', 'parts ' + r.parts);
  check('putting on another vest swaps it for the one you had', r.swapped);
  check('the medium vest covers the whole torso: a pistol round to the hips is stopped (not by a light one)', r.mediumPelvis && !r.lightPelvis);
  check('soft armour does not stop a rifle round; a S.W.A.T. plate does, front and back but not at the side', !r.mediumRifle && r.plateRifle && !r.sideRifle);
  check('the S.W.A.T. collar stops a pistol round to the neck', r.collar);
  check('a medium helmet comes down over the ears; a light one does not', r.ear >= 7 && r.earLight === 0, `${r.ear}/10 against ${r.earLight}/10`);
  check('the S.W.A.T. visor is glass you can see through, it stops a pistol round, and after three it is crazed and stops nothing', r.visor.glass && r.visor.first && r.visor.crazed && !r.visor.last, JSON.stringify(r.visor));
}

/* -------------------------------- arm, leg and neck guards -------------------------------- */
head('Armour guards');
if (want('Armour guards')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  const listed = await run(() => ['armsL', 'armsM', 'legsL', 'legsM', 'neckL', 'neckM'].every((k) => !!document.querySelector(`[data-spawn="${k}"]`)));
  await t.page.click('[data-spawn="armsM"]');
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    g.advance(1.2);
    const it = w.items.find((i) => i.type === 'armsM');
    out.spawned = !!it;
    if (it) { p.reset(it.body.px - 0.5, it.body.pz, Math.PI / 2); g.advance(0.4); out.label = document.querySelector('#use-label').textContent; w.pickUp(); g.advance(0.3); }
    out.worn = p.guards.arms && p.guards.arms.kind;
    out.parts = p.guards.arms ? [...new Set(p.guards.arms.boxes.map((b) => b.part))].sort((a, b) => a - b).join(',') : '';
    out.chip = [...document.querySelectorAll('#weapon-bar .slot')].some((b) => b.textContent === 'MED ARMS');
    // light ones for the medium ones: the medium ones are left lying
    const l = w.spawn('armsL', p.x + 0.4, 1, p.z); g.advance(0.6); w.pickUp(l); g.advance(0.3);
    out.swapped = p.guards.arms && p.guards.arms.kind === 'light' && w.items.some((i) => i.type === 'armsM' && i.body);
    for (const k of ['legsM', 'neckM']) { const x = w.spawn(k, p.x + 0.4, 1, p.z); g.advance(0.6); w.pickUp(x); g.advance(0.3); }
    out.all = !!(p.guards.arms && p.guards.legs && p.guards.legs.kind === 'medium' && p.guards.neck && p.guards.neck.kind === 'medium');
    out.chips = [...document.querySelectorAll('#weapon-bar .slot')].map((b) => b.textContent).filter((x) => /ARMS|LEGS|NECK/.test(x)).join(',');
    const chip = [...document.querySelectorAll('#weapon-bar .slot')].find((b) => b.textContent === 'MED LEGS');
    if (chip) chip.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    g.advance(0.5);
    out.shed = !p.guards.legs && w.items.some((i) => i.type === 'legsM' && i.body);
    for (const s of ['arms', 'legs', 'neck']) p.removeGuard(s);
    for (const i of w.items.slice()) w.remove(i);
    // shot by shot
    const mk = (kind) => { const h = V.still(g.spawnHuman(p.x + 4, p.z, -Math.PI / 2)); if (kind) for (const s of ['arms', 'legs', 'neck']) h.wearGuard(s, kind); g.advance(0.05); return h; };
    const shoot = (h, part, how = 'pistol', y = 0, keep = false) => {
      const c = h.bodies[part], n = [0, 0, 1], pt = [0, 0, 0], dir = [0, 0, 0];
      c.toWorld(0, y * c.hy, c.hz, pt); c.dirToWorld(0, 0, -1, dir);
      const rep = h.hit({ part, type: 'bullet', power: how === 'rifle' ? 1.4 : 1, point: pt, dir, normal: n, impulse: 4, attacker: p, weapon: how === 'rifle' ? 'm4a1' : how === 'ball' ? 'musket' : 'glock', rifle: how === 'rifle', ball: how === 'ball', through: 0.2, hp: 32 });
      const st = rep.stopped;
      if (!keep) g.removeHuman(h);
      return st;
    };
    const PARTS = { uarm: 5, farm: 9, thigh: 11, shin: 15, neck: 3 };
    out.light = {}; out.bare = {};
    for (const [k, part] of Object.entries(PARTS)) { out.light[k] = shoot(mk('light'), part); out.bare[k] = shoot(mk(null), part); }
    out.hand = shoot(mk('medium'), 7);
    out.foot = shoot(mk('medium'), 16);
    out.wrist = shoot(mk('medium'), 6, 'pistol', -0.47);
    out.rifle = shoot(mk('medium'), 11, 'rifle');
    let ballM = 0, ballL = 0;
    for (let i = 0; i < 20; i++) { if (shoot(mk('medium'), 11, 'ball')) ballM++; if (shoot(mk('light'), 11, 'ball')) ballL++; }
    out.ballM = ballM; out.ballL = ballL;
    // the word on what stopped it, and a bruise, no hole
    const A = mk('light'), st = shoot(A, 12, 'pistol', 0, true);
    out.bruise = { stopped: st, wounds: A.h.wounds.map((x) => x.type).join(','), hits: A.guards.legs.hits };
    g.removeHuman(A);
    // a soldier's kit: all of it, medium
    const F = V.still(g.spawnHuman(p.x + 4, p.z, -Math.PI / 2)); F.wearFull('medium'); g.advance(0.05);
    out.full = [F.vest && F.vest.kind, F.helmet && F.helmet.kind, ...['arms', 'legs', 'neck'].map((s) => F.guards[s] && F.guards[s].kind)].join(',');
    g.removeHuman(F);
    g.paused = true;
    return out;
  });
  check('six guards in the spawn menu: arm, leg and neck, light and medium; they go on', listed && r.spawned && r.label === 'PUT ON' && r.worn === 'medium' && r.chip, `${r.label}, worn: ${r.worn}, chip ${r.chip}`);
  check('arm guards cover the upper arms and the forearms', r.parts === '5,6,8,9', 'parts ' + r.parts);
  check('another pair swaps for the pair you had; all three slots at once, each with its chip; the chip takes them off', r.swapped && r.all && r.shed && /ARMS/.test(r.chips) && /MED LEGS/.test(r.chips) && /MED NECK/.test(r.chips), `${r.chips}; swapped ${r.swapped}, all ${r.all}, shed ${r.shed}`);
  check('a light guard stops a pistol round to the upper arm, the forearm, the thigh, the shin and the neck', Object.values(r.light).every(Boolean) && !Object.values(r.bare).some(Boolean), JSON.stringify(r.light) + ' bare ' + JSON.stringify(r.bare));
  check('not the hands or the feet, nor the wrist below the pad; and not a rifle round', !r.hand && !r.foot && !r.wrist && !r.rifle, JSON.stringify({ hand: r.hand, foot: r.foot, wrist: r.wrist, rifle: r.rifle }));
  check('a medium guard turns a musket ball far more often than a light one', r.ballM >= 14 && r.ballL <= 13, `${r.ballM}/20 against ${r.ballL}/20`);
  check('a round a guard stops leaves a bruise, not a hole', r.bruise.stopped && !/gunshot/.test(r.bruise.wounds) && r.bruise.hits === 1, JSON.stringify(r.bruise));
  check('a full medium set: vest, helmet, arms, legs and neck', r.full === 'medium,medium,medium,medium,medium', r.full);
}

/* -------------------------------- S.W.A.T. -------------------------------- */
head('S.W.A.T.');
if (want('S.W.A.T')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="swat"]');
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, out = {};
    g.advance(0.6);
    const team = g.humans.filter((h) => h.swat);
    out.n = team.length;
    out.kit = team.map((h) => ({ officer: h.officer, vest: h.vest && h.vest.kind, helm: h.helmet && h.helmet.kind, kit: (h.kit || []).map((i) => i.type).sort().join(','), dark: h.look.top === 0x1c1f26 }));
    // at two stars, the reinforcements that come out of the station are S.W.A.T.
    // (an earlier section leaves the police-ignore-you cheat on, and the suite plays as the admin, for whom it works)
    T.clear(); g.settings.cheatCops = false; g.police.reset(); g.staffStation(true); g.advance(0.3);
    g.police.raise(2, 'test', { x: g.player.x, z: g.player.z });
    let swat = 0;
    for (let i = 0; i < 40; i++) { g.advance(0.5); swat = g.humans.filter((h) => h.swat).length; if (swat) break; }
    out.reinforced = swat;
    g.police.reset();
    g.paused = true;
    return out;
  });
  check('the sandbox sends a team of four', r.n === 4, `${r.n}`);
  check('each in black, with a S.W.A.T. vest and helmet, an M4A1, a Glock, a taser and cuffs', r.kit.length === 4 && r.kit.every((k) => k.officer && k.vest === 'swat' && k.helm === 'swat' && k.kit === 'cuffs,glock,m4a1,taser' && k.dark), JSON.stringify(r.kit[0]));
  check('at two stars it is the S.W.A.T. team that comes out of the station', r.reinforced > 0, `${r.reinforced}`);
}

/* ---------------------------------- cars ---------------------------------- */
head('Cars');
if (want('Cars')) {
  const traffic = await run(() => {
    const g = __game, out = {};
    V.stage(); g.traffic.setCount(6); g.advance(2);
    const live = g.traffic.cars.filter((c) => c.mode === 'rail');
    out.n = live.length; out.drivers = live.filter((c) => c.seats[0] && c.seats[0].car === c).length;
    const c = live[0];
    out.glass = c ? c.glassMesh.material.transparent && c.glassMesh.geometry.attributes.color.itemSize === 4 && c.glassMesh.geometry.attributes.color.array[3] < 0.5 : false;
    out.interior = c ? c.innerMesh.geometry.attributes.position.count > 100 : false;
    // a driver can be seen through the windscreen (a car stopped in an empty street, somebody standing in front of it)
    const sc = g.traffic.spawnParked('sedan', -40, -18, Math.PI / 2);
    const sd = V.still(g.spawnHuman(-40, -15, 0)); g.traffic.seat(sd, sc, 0, true);
    const o = V.still(g.spawnHuman(-33, -18, -Math.PI / 2)); g.advance(0.1);
    out.seen = o.mind.canSeeHuman(sd) > 0;
    // and not through the door below the window
    const lo = [0, 0, 0]; sc.toWorld(0, 0.5, 0, lo);
    out.door = o.mind.canSee(lo[0] - 0.9, 0.5, lo[2], false, false) === 0;
    g.removeHuman(o); g.removeHuman(sd); g.traffic.remove(sc);
    out.parked = g.traffic.cars.filter((c) => c.home).length;
    g.traffic.setCount(0);
    g.paused = true;
    return out;
  });
  check('traffic has somebody at the wheel of every car', traffic.n >= 5 && traffic.drivers === traffic.n, `${traffic.drivers}/${traffic.n}`);
  check('the windows are see-through glass, with seats, a dashboard and a wheel behind them', traffic.glass && traffic.interior);
  check('and the people in the street can see the driver through it', traffic.seen);
  check('the cars parked about the city are real cars too', traffic.parked >= 6, `${traffic.parked}`);

  // the player drives: walk up, DRIVE, the pedals, the arrows, the handbrake, the door
  const drive = await run(() => {
    const g = __game, p = g.player, out = {};
    V.stage(); g.paused = false;
    // a long straight stretch of empty road, heading east
    p.reset(-46, -21, Math.PI / 2); g.advance(0.2);
    const c = g.traffic.spawnParked('sedan', -46, -18, Math.PI / 2);
    g.advance(0.3);
    const sp = c.seatAt[0], a = [0, 0, 0]; c.toWorld(sp[0] + 0.9, 0, sp[2] + 0.1, a);
    p.reset(a[0], a[2], c.yaw + Math.PI); g.advance(0.4);
    out.label = document.querySelector('#use-label').textContent;
    T.press('use'); g.advance(0.05); T.release('use'); g.advance(0.7);
    out.in = p.car === c && p.pose.sit === 1;
    const vis = (s) => { const e = document.querySelector(s); if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 20 && b.height > 20; };
    out.controls = ['#btn-gas', '#btn-brake', '#btn-hand', '#btn-left', '#btn-right', '#btn-exit', '#speedo'].every(vis) && !vis('#stick-base') && !vis('#btn-attack');
    const x0 = c.x, z0 = c.z, y0 = c.yaw;
    T.press('gas'); g.advance(3); out.speed = c.speed; out.kmh = Number(document.querySelector('#speedo-v').textContent);
    out.ahead = (c.x - x0) * Math.sin(y0) + (c.z - z0) * Math.cos(y0);
    T.press('steerR'); g.advance(0.6); T.release('steerR'); T.release('gas');
    out.turned = wrapA(c.yaw - y0);
    T.press('brake'); let stopT = 0; for (let i = 0; i < 120 && c.speed > 0.3; i++) { g.advance(1 / 30); stopT += 1 / 30; } out.stopT = stopT;
    g.advance(1.5); out.rev = c.speed; out.gear = document.querySelector('#speedo-g').textContent; T.release('brake');
    T.press('gas'); g.advance(1.5); T.release('gas'); T.press('hand'); const s0 = c.speed; g.advance(1); out.hand = [s0, c.speed]; T.release('hand');
    T.press('use'); g.advance(0.05); T.release('use'); g.advance(0.8);
    out.out = !p.car && T.state(p) === 'ANIM' && Math.hypot(p.x - c.x, p.z - c.z) > 1.1;
    out.hudBack = !document.querySelector('#hud').classList.contains('driving');
    function wrapA(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
    g.paused = true;
    return out;
  });
  check('walk up to a car and DRIVE gets you in behind the wheel', drive.label === 'DRIVE' && drive.in, drive.label);
  check('in the car the controls are two pedals, a handbrake, arrows to steer and a door, and a speedometer', drive.controls);
  check('GAS drives it forward', drive.speed > 8 && drive.ahead > 12 && drive.kmh > 25, `${drive.speed.toFixed(1)} m/s (${drive.kmh} km/h) after 3 s, ${drive.ahead.toFixed(0)} m`);
  check('the right arrow turns it right', drive.turned < -0.15, `${drive.turned.toFixed(2)} rad`);
  check('BRAKE stops it, and held at a standstill backs it up', drive.stopT < 2.5 && drive.rev < -1 && drive.gear === 'R', `stopped in ${drive.stopT.toFixed(1)} s; then ${drive.rev.toFixed(1)} m/s, gear ${drive.gear}`);
  check('the handbrake brings it down', drive.hand[1] < drive.hand[0] - 3, `${drive.hand[0].toFixed(1)} -> ${drive.hand[1].toFixed(1)} m/s`);
  check('EXIT puts you back on your feet beside it', drive.out && drive.hudBack);

  const jack = await run(() => {
    const g = __game, p = g.player, out = {};
    V.stage(); g.paused = false; g.police.reset();
    const c = g.traffic.spawnParked('taxi', p.x + 4, p.z, Math.PI / 2);
    const d = g.spawnHuman(c.x, c.z + 3, 0); g.traffic.seat(d, c, 0, true);
    const w = V.still(g.spawnHuman(c.x - 2, c.z + 6, Math.PI)); g.advance(0.3);
    const sp = c.seatAt[0], a = [0, 0, 0]; c.toWorld(sp[0] + 0.9, 0, sp[2] + 0.1, a);
    p.reset(a[0], a[2], c.yaw + Math.PI); g.advance(0.4);
    out.label = document.querySelector('#use-label').textContent;
    T.press('use'); g.advance(0.05); T.release('use'); g.advance(2.5);
    out.in = p.car === c; out.out = !d.car; out.hurt = d.h.wounds.length; out.alive = d.h.alive;
    out.fear = Math.round(d.mind.emo.fear); out.anger = Math.round(d.mind.emo.anger);
    out.knows = d.mind.memory.some((m) => /dragged out of my own car/.test(m.text));
    out.saw = w.mind.memory.some((m) => /out of their car/.test(m.text));
    g.traffic.exit(p);
    g.paused = true;
    return out;
  });
  check('a car with somebody at the wheel: CARJACK pulls them out and you are in', jack.label === 'CARJACK' && jack.in && jack.out, jack.label);
  check('they come out of it frightened and angry, not hurt', jack.alive && jack.hurt === 0 && jack.fear > 30 && jack.anger > 25 && jack.knows, `fear ${jack.fear}, anger ${jack.anger}, ${jack.hurt} wounds`);
  check('and whoever saw it knows what they saw', jack.saw);

  // crashes: the same wall at different speeds
  const crash = await run(() => {
    const g = __game, W = g.world, out = {};
    V.stage(); g.paused = false;
    for (const [v, k] of [[4.2, 15], [8.3, 30], [13.9, 50], [25, 90]]) {
      const c = g.traffic.spawnParked('sedan', 0, 18, Math.PI / 2);
      c.mode = 'loose'; c.hand = 0;
      const d0 = W.rayWorld(c.x, 0.8, c.z, 1, 0, 0, 140);
      c.x += d0 - 6.5; c.vx = v; c.vz = 0; c.place(0);
      for (let i = 0; i < 150; i++) g.advance(1 / 60);
      const pos = c.shellMesh.geometry.attributes.position.array, base = c.base; let m = 0;
      for (let i = 0; i < pos.length; i += 3) m = Math.max(m, Math.hypot(pos[i] - base[i], pos[i + 1] - base[i + 1], pos[i + 2] - base[i + 2]));
      out[k] = { hp: Math.round(c.hp), smoke: c.smoke, fire: c.fire >= 0, dent: +m.toFixed(2), glass: c.windows.filter((w) => w && (w.broken || w.cracks > 0)).length };
      if (k === 50) { const grey = []; for (const h of [80, 60, 40, 10]) { c.hp = h; grey.push(c.smoke); } out.levels = grey.join(','); }
      if (k === 90) { out.boom = c.boomT; g.advance(c.boomT + 0.5); out.wreck = c.wreck && !c.drivable; }
      g.traffic.remove(c);
    }
    g.paused = true;
    return out;
  });
  check('a knock at 15 km/h is a dent in the bumper and nothing more', crash[15].dent > 0.02 && crash[15].dent < 0.2 && crash[15].hp > 95 && crash[15].smoke === 0, JSON.stringify(crash[15]));
  check('at 50 km/h the front is crushed half a metre and the engine smokes', crash[50].dent > 0.4 && crash[50].smoke >= 2 && !crash[50].fire, JSON.stringify(crash[50]));
  check('smoke: light grey when lightly damaged, grey when worse, dark grey when nearly done', crash.levels === '0,1,2,3', crash.levels);
  check('at 90 km/h it is finished: it catches fire, then goes up, and is a wreck nobody can drive', crash[90].fire && crash.wreck, JSON.stringify(crash[90]));

  // gunfire: through the windscreen into the driver; the engine until it burns and goes up
  const guns = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    V.stage(); g.paused = false;
    const c = g.traffic.spawnParked('sedan', p.x + 8, p.z, -Math.PI / 2);
    const d = V.still(g.spawnHuman(c.x, c.z + 3, 0)); g.traffic.seat(d, c, 0, true); g.advance(0.3);
    const head = d.bodies[4], dir = [head.px - p.x, head.py - 1.5, head.pz - p.z], l = Math.hypot(...dir);
    w._bullet(p, { id: 'glock', power: 1, impulse: 3, hp: 32 }, p.x, 1.5, p.z, dir[0] / l, dir[1] / l, dir[2] / l, 1, 0);
    g.advance(0.3);
    out.screen = c.windows[0].cracks > 0; out.driverHit = d.h.wounds.length > 0;
    out.stillSeated = d.car === c;
    // the engine, a rifle round at a time
    const by = V.still(g.spawnHuman(c.x + 2, c.z + 3.5, 0)); g.advance(0.1);
    let n = 0;
    while (c.fire < 0 && n < 80) { const a = [0, 0, 0]; c.toWorld(0, 0.7, 1.7, a); w._bullet(p, { id: 'ak47', rifle: true, power: 1.4, impulse: 6, hp: 40, pierce: true }, a[0], 3, a[2] + 0.01, 0, -1, 0, 1.4, 0); n++; }
    out.rounds = n; out.burning = c.fire >= 0;
    g.advance(c.boomT - c.fire + 0.4);
    out.wreck = c.wreck; out.free = !c.body.kinematic;
    out.thrown = T.state(by) === 'RAGDOLL'; out.blastHurt = by.h.wounds.length;
    out.driverOut = !d.car;
    out.wanted = g.police.wanted;
    g.advance(2);
    out.debris = g.traffic.debris.length;
    g.police.reset();
    g.paused = true;
    return out;
  });
  check('a round through the windscreen stars the glass and hits the driver behind it, who stays in the seat', guns.screen && guns.driverHit && guns.stillSeated);
  check('rounds into the engine set it on fire', guns.burning && guns.rounds < 60, `${guns.rounds} rifle rounds`);
  check('then it explodes: a free wreck, pieces everywhere, the bystander thrown and hurt, the body in it thrown out', guns.wreck && guns.free && guns.debris > 3 && guns.thrown && guns.blastHurt > 0 && guns.driverOut, `${guns.debris} pieces, bystander ${guns.blastHurt} wounds`);
  check('blowing up a car makes you wanted', guns.wanted >= 2, `${guns.wanted} stars`);

  const road = await run(() => {
    const g = __game, out = {};
    V.stage(); g.paused = false;
    const v = V.still(g.spawnHuman(-17.14, -33, Math.PI / 2)); g.advance(0.1); v.h.ko = 90; v.toRagdoll(); g.advance(1.5);
    const pel = v.bodies[0];
    const c = g.traffic.spawnParked('sedan', pel.px - 0.86, pel.pz - 8, 0); c.mode = 'loose'; c.hand = 0; c.vz = 7; c.place(0);
    const r0 = g.traffic.stats.runOver;
    for (let i = 0; i < 150; i++) g.advance(1 / 60);
    out.crushed = g.traffic.stats.runOver - r0; out.wounds = v.h.wounds.length;
    out.broken = Object.values(v.h.bones).filter((b) => b < 60).length;
    // a standing person, hit at 40 km/h
    const s = V.still(g.spawnHuman(5, 18, 0)); g.advance(0.2);
    const c2 = g.traffic.spawnParked('sedan', -6, 18, Math.PI / 2); c2.mode = 'loose'; c2.hand = 0; c2.vx = 11; c2.place(0);
    for (let i = 0; i < 90; i++) g.advance(1 / 60);
    out.struck = T.state(s) !== 'ANIM'; out.struckWounds = s.h.wounds.length; out.dented = c2.dents > 0;
    // a traffic driver knocked off the rails gets back into the traffic
    g.traffic.setCount(3); g.advance(1);
    const t = g.traffic.cars.find((c) => c.mode === 'rail' && c.seats[0]);
    g.traffic.loosen(t); t.vx += Math.cos(t.yaw) * 3; t.vz -= Math.sin(t.yaw) * 3;
    let back = -1; for (let i = 0; i < 60; i++) { g.advance(0.5); if (t.mode === 'rail') { back = i * 0.5; break; } }
    out.rejoined = back;
    g.traffic.setCount(0);
    g.paused = true;
    return out;
  });
  check('anyone lying in the road is driven over: crushed, with bones broken', road.crushed > 0 && road.wounds > 2 && road.broken > 0, `${road.crushed} times under a wheel, ${road.wounds} wounds, ${road.broken} bones broken`);
  check('somebody standing in the road is knocked down, and dents the car', road.struck && road.struckWounds > 0 && road.dented);
  check('a driver knocked off the lane stops, then drives back into the traffic', road.rejoined > 0 && road.rejoined < 40, `back in ${road.rejoined} s`);

  const flee = await run(() => {
    const g = __game, p = g.player, out = {};
    V.stage(); g.paused = false;
    const c = g.traffic.spawnParked('sedan', p.x + 4, p.z - 4, Math.PI / 2);
    const h = g.spawnHuman(p.x + 4, p.z - 1.5, 0); g.advance(0.3);
    h.mind.p.bravery = 0.5; h.mind.p.temper = 0.1;      // somebody who runs: not brave enough to fight, not so timid they freeze
    h.mind.stir('fear', 90); h.mind._threaten(p, 90); h.brain.mode = 'flee'; h.brain.modeT = 2; h.brain.carLook = 0;
    let t0 = -1;
    for (let i = 0; i < 80; i++) { g.advance(0.25); if (h.car === c && t0 < 0) t0 = i * 0.25; if (h.car && Math.abs(c.speed) > 2) break; }
    out.took = t0; out.driving = h.car === c && Math.abs(c.speed) > 2;
    g.paused = true;
    return out;
  });
  check('someone running for their life gets into an empty car and drives it away', flee.took >= 0 && flee.driving, `in after ${flee.took} s`);

  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  const carsListed = await run(() => ['car', 'policecar', 'van'].every((k) => !!document.querySelector(`[data-spawn="${k}"]`)));
  await t.page.click('[data-spawn="policecar"]');
  await t.page.click('[data-close="sandbox"]');
  const spawned = await run(() => { const g = __game; g.advance(0.3); const c = g.traffic.cars.find((c) => c.spawned); const out = { kind: c && c.kind }; g.cleanUp('cars'); out.cleaned = !g.traffic.cars.some((c) => c.spawned); g.paused = true; return out; });
  check('cars, a police car and a van are in the spawn menu, and clean up', carsListed && spawned.kind === 'police' && spawned.cleaned);
}

/* ---------------------------------- gore ---------------------------------- */
head('Gore');
if (want('Gore')) {
  const r = await run(() => {
    const g = __game, p = g.player, out = {};
    V.stage(); g.paused = false;
    const v = V.still(T.dummy(1.6)); g.advance(0.2);
    v.sever(6, [0, 1, 0]); g.advance(0.3);
    out.caps = (v.caps || []).length;
    out.capsOn = v.caps ? [...new Set(v.caps.map((c) => c.part))].sort().join(',') : '';
    const cols = (v.caps || []).map((c) => [g.boxes.c[c.idx * 3], g.boxes.c[c.idx * 3 + 1], g.boxes.c[c.idx * 3 + 2]]);
    out.bone = cols.some((c) => c[0] > 0.7 && c[1] > 0.65 && c[2] > 0.5);
    // a burst head: bone and brain among the pieces
    // (the pieces it threw are told by when they were made: the list is capped, and a full one drops its oldest as
    // these go in, so counting from where it ended before would find none)
    const burstAt = g.time;
    let died = 0; const od = g.onDeath; g.onDeath = (h) => { if (h === v) died++; od?.(h); };
    v.burst(4, [0, 2, 0]); g.advance(0.1);
    const pieces = g.gore.gibsList.filter((o) => o.born >= burstAt).map((o) => g.boxes.c[o.idx * 3] * 1000 | 0);
    out.gibs = pieces.length; out.mixed = new Set(pieces).size;
    g.advance(0.5); g.onDeath = od; out.died = died;
    // dragged along the ground, bleeding: a smear behind
    const u = V.still(T.dummy(2.5, 2)); g.advance(0.2);
    u.h.hit({ part: 1, type: 'cut', power: 2.5, lp: [0, 0, 0.09], ln: [0, 0, 1], ld: [0, 0, -1] });
    u.toRagdoll(); g.advance(1);
    const t0 = g.gore.stats.trails || 0;
    for (let i = 0; i < 60; i++) { for (const b of u.bodies) { b.vx = 2.2; b.vz = 0; } g.advance(1 / 30); }
    out.trails = (g.gore.stats.trails || 0) - t0;
    // blood thrown on to a car lands on it
    const c = g.traffic.spawnParked('sedan', p.x + 3, p.z - 4, 0); g.advance(0.2);
    const k0 = g.gore.stats.onCars || 0;
    g.gore.burst(c.x + 1.6, 1.0, c.z, -1, 0.2, 0, 40, 4, 0.3); g.advance(1.5);
    out.onCar = (g.gore.stats.onCars || 0) - k0;
    // and pools dry dark
    const G = g.gore, i = G._groundDecal(G.constructor && DECAL_SPLAT(), p.x, 0, p.z, 0.4, 0.4, 0);
    G.gInfo[i].born -= 400; G._dry();
    out.dry = G.ground.col ? G.ground.col[i * 16 + 1] : (G.gInfo[i].dry || 0);
    out.dryK = G.gInfo[i].dry || 0;
    g.traffic.remove(c);
    g.paused = true;
    return out;
    function DECAL_SPLAT() { return [0, 0, 0.1, 0.1]; }
  });
  check('a severed stump has a ring of flesh and the end of the bone standing proud of it, on both sides of the cut', r.caps >= 6 && r.capsOn === '5,6' && r.bone, `${r.caps} pieces on parts ${r.capsOn}`);
  check('a head that bursts throws bone and brain with the blood', r.gibs >= 8 && r.mixed >= 6, `${r.gibs} pieces, ${r.mixed} kinds`);
  check('and it is one death, however many ways it comes to light (one kill in the feed, one report to the police)', r.died === 1, `${r.died} deaths`);
  check('somebody bleeding who is dragged along the ground leaves a smear the way they went', r.trails > 2, `${r.trails} smears`);
  check('blood that lands on a car stays on the car', r.onCar > 2, `${r.onCar} marks`);
  check('blood on the ground goes dark as it dries', r.dryK > 0.9, `${r.dryK}`);
}

/* --------------------------------- pushing -------------------------------- */
head('Pushing people');
if (want('Pushing people')) {
  const r = await run(() => {
    const g = __game, p = g.player, inp = __ts.input, out = {};
    V.stage(); g.paused = false;
    // somebody standing in the road, and you walk into them and keep walking
    const h = V.still(g.spawnHuman(1.2, -18, -Math.PI / 2)); g.advance(0.3);
    const x0 = h.x, said0 = h.mind.want.length;
    inp.move.y = 0.4;
    let asked = false;
    for (let i = 0; i < 12; i++) { g.advance(0.25); if (h.mind.want.some((w) => w.kind === 'bump') || h.mind.memory.some((m) => m.kind === 'pushed')) asked = true; }
    inp.move.y = 0;
    out.pushed = h.x - x0; out.gap = Math.hypot(p.x - h.x, p.z - h.z); out.upright = T.state(h) === 'ANIM'; out.noticed = asked;
    out.faceErr = Math.abs(((Math.atan2(p.x - h.x, p.z - h.z) - h.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    out.facing = out.faceErr < 0.6;
    out.mem = h.mind.memory.slice(-3).map((m) => m.kind).join(',');
    // and run into somebody: they go over, or stagger
    V.stage(); g.paused = false;
    const k = V.still(g.spawnHuman(5, -18, -Math.PI / 2)); g.advance(0.3);
    inp.move.y = 1;
    let knocked = false;
    for (let i = 0; i < 25 && !knocked; i++) { g.advance(0.1); knocked = T.state(k) !== 'ANIM'; }
    inp.move.y = 0;
    out.knocked = knocked;
    g.paused = true;
    return out;
  });
  check('walk into somebody and keep walking: you push them back as you go', r.pushed > 1.2 && r.gap < 1.2 && r.upright, `${r.pushed.toFixed(2)} m in 3 s, still on their feet`);
  check('they face whoever is pushing them, and mind it', r.facing && r.noticed, `facing off by ${r.faceErr.toFixed(2)} rad; noticed ${r.noticed} (${r.mem})`);
  check('run into somebody and they are knocked off their feet', r.knocked);
}

head('Black-powder guns');
if (want('Black-powder guns')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  const listed = await run(() => ['musket', 'arquebus', 'blunderbuss', 'sword', 'crowbar'].every((k) => !!document.querySelector(`[data-spawn="${k}"]`)));
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, p = g.player, W = g.weapons, out = {};
    for (const gun of ['musket', 'arquebus', 'blunderbuss']) {
      V.stage(); g.paused = false;
      const it = W.give(p, gun, true); g.advance(1.2);
      const d = it.def, keep = d.misfire; d.misfire = 0;
      const o = out[gun] = { held: p.weapon === it, ammo: it.ammo };
      const h = V.still(g.spawnHuman(p.x + 3.2, p.z, -Math.PI / 2)); g.advance(0.3);
      // (turning the camera moves it, so aim, let it settle, and aim again)
      for (let i = 0; i < 3; i++) { V.aimAt(h.bodies[2]); g.advance(1 / 60); }
      V.aimAt(h.bodies[2]);
      // the cloud, counted puff by puff as it goes up (the match's own wisps come and go meanwhile; they are tiny)
      let cloud = 0; const puff = g.gore.puff;
      g.gore.puff = function (kind, x, y, z, size, ...rest) { const n = this.fxList.length; puff.call(this, kind, x, y, z, size, ...rest); if (kind === 'smoke' && size >= 0.2 && this.fxList.length > n) cloud++; };
      o.fired = W.fire(); o.lit = !!W.lockT;
      g.advance(0.04); o.waits = it.ammo === 1;
      g.advance(0.5); o.went = it.ammo === 0;
      g.gore.puff = puff;
      o.smoke = cloud;
      o.holes = h.h.wounds.filter((w) => w.type === 'gunshot').length;
      // loading it again: long, from the muzzle, and it ends loaded
      g.advance(0.8); W.reload(); o.loading = !!p.reload; o.dur = p.reload ? p.reload.dur : 0;
      let rod = false, near = 9, lock = 9;
      const a = [0, 0, 0];
      for (let i = 0; i < (o.dur + 0.6) * 20 && (p.reload || i < 5); i++) {
        g.advance(0.05);
        if (it.magOut) rod = true;
        const r = p.reload, u = r ? r.t / r.dur : 1;
        if (r && it.muzzleWorld) {
          p.palmAt(0, a);
          const m = it.muzzleWorld, l = it.lockWorld;
          if (u > 0.3 && u < 0.75) near = Math.min(near, Math.hypot(a[0] - m[0], a[1] - m[1], a[2] - m[2]));
          if (l && u > 0.86 && u < 0.95) lock = Math.min(lock, Math.hypot(a[0] - l[0], a[1] - l[1], a[2] - l[2]));
        }
      }
      o.rod = rod; o.near = near; o.lock = lock; o.reloaded = it.ammo === 1 && !p.reload;
      d.misfire = keep;
    }
    // a flash in the pan: nothing comes out of the barrel, and it is still loaded
    V.stage(); g.paused = false;
    const m = W.give(p, 'musket', true); g.advance(1.2);
    const keep = m.def.misfire; m.def.misfire = 1;
    W.fire(); g.advance(0.6); out.misfire = m.ammo === 1 && !W.lockT;
    m.def.misfire = keep;
    // the left hand out along the stock, not by the right
    const a = [0, 0, 0]; p.palmAt(0, a);
    const q = m.q, fx = 2 * (q[0] * q[2] + q[3] * q[1]), fy = 2 * (q[1] * q[2] - q[3] * q[0]), fz = 1 - 2 * (q[0] * q[0] + q[1] * q[1]);
    out.fore = (a[0] - m.px) * fx + (a[1] - m.py) * fy + (a[2] - m.pz) * fz;
    // what armour makes of a ball, and of shot
    const mk = (vest) => { const h = V.still(g.spawnHuman(p.x + 4, p.z, -Math.PI / 2)); if (vest) h.wearVest(vest); g.advance(0.05); return h; };
    const shoot = (vest, kind) => {
      let stopped = 0;
      for (let i = 0; i < 12; i++) {
        const h = mk(vest), c = h.bodies[2], pt = [0, 0, 0], dir = [0, 0, 0];
        c.toWorld(0, 0, c.hz, pt); c.dirToWorld(0, 0, -1, dir);
        const rep = h.hit({ part: 2, type: 'bullet', power: kind === 'shot' ? 0.48 : 1.75, point: pt, dir, normal: [0, 0, 1], impulse: 4, attacker: p, weapon: kind === 'shot' ? 'blunderbuss' : 'musket', ball: kind === 'ball', shot: kind === 'shot', through: 0.2, hp: kind === 'shot' ? 10 : 36 });
        if (rep.stopped) stopped++;
        g.removeHuman(h);
      }
      return stopped;
    };
    out.shotLight = shoot('light', 'shot'); out.ballSwat = shoot('swat', 'ball'); out.ballLight = shoot('light', 'ball');
    // a pellet is a small hole; a ball a big one
    const bare = (kind) => { const h = mk(null), c = h.bodies[2], pt = [0, 0, 0], dir = [0, 0, 0]; c.toWorld(0, 0, c.hz, pt); c.dirToWorld(0, 0, -1, dir); h.hit({ part: 2, type: 'bullet', power: kind === 'shot' ? 0.48 : 1.75, point: pt, dir, normal: [0, 0, 1], impulse: 4, attacker: p, weapon: 'musket', ball: kind === 'ball', shot: kind === 'shot', through: 0.2, hp: 10 }); const w = h.h.wounds.find((x) => x.type === 'gunshot'); const v = w ? w.size : 0; g.removeHuman(h); return v; };
    out.pellet = bare('shot'); out.ball = bare('ball');
    // people know what it is
    const o = V.still(g.spawnHuman(p.x + 3, p.z, -Math.PI / 2)); g.advance(2.5);
    out.seen = o.mind.memory.some((x) => /musket/.test(x.text || ''));
    g.removeHuman(o);
    g.paused = true;
    return out;
  });
  check('the musket, arquebus, blunderbuss, sword and crowbar are in the sandbox', listed);
  for (const gun of ['musket', 'arquebus', 'blunderbuss']) {
    const o = r[gun];
    check(`${gun}: the priming flashes first, then the charge goes off`, o.held && o.fired && o.lit && o.waits && o.went, `lit ${o.lit}, waited ${o.waits}, went ${o.went}`);
    check(`${gun}: a cloud of white smoke`, o.smoke >= 8, `${o.smoke} puffs`);
    check(`${gun}: it hits what it is aimed at`, o.holes >= (gun === 'blunderbuss' ? 3 : 1), `${o.holes} holes`);
    check(`${gun}: loaded from the muzzle: powder, ball, the rod run down it, the pan primed`, o.loading && o.dur >= 6 && o.rod && o.reloaded, `${o.dur.toFixed(1)} s, rod drawn ${o.rod}, loaded ${o.reloaded}`);
    check(`${gun}: the left hand goes to the muzzle, then to the lock`, o.near < 0.5 && o.lock < 0.25, `${o.near.toFixed(2)} m from the muzzle, ${o.lock.toFixed(2)} m from the lock`);
  }
  check('a flash in the pan leaves it loaded', r.misfire);
  check('the left hand holds the musket out along the stock', r.fore > 0.06, `${r.fore.toFixed(2)} m forward of the grip`);
  check('soft armour stops buckshot; a plate stops a musket ball; soft armour only sometimes does', r.shotLight === 12 && r.ballSwat === 12 && r.ballLight < 12, `shot ${r.shotLight}/12 on a light vest, ball ${r.ballSwat}/12 on a plate, ${r.ballLight}/12 on a light vest`);
  check('a pellet of shot makes a small hole, a musket ball a big one', r.pellet > 0 && r.ball > r.pellet * 2, `${r.pellet.toFixed(3)} against ${r.ball.toFixed(3)}`);
  check('people know a musket when they see one', r.seen);
}

head('Sword and crowbar');
if (want('Sword and crowbar')) {
  const r = await run(() => {
    const g = __game, p = g.player, W = g.weapons, out = {};
    for (const w of ['sword', 'crowbar']) {
      V.stage(); g.paused = false;
      W.give(p, w, true); g.advance(0.9);
      const h = T.dummy(1.15); g.advance(0.4);
      h.h.tough = 1;
      for (let m = 0; m < 4; m++) { W.attack(m); g.advance(1.1); if (T.state(h) !== 'ANIM') break; }
      out[w] = { moves: W.def.moves.join(','), wounds: h.h.wounds.map((x) => x.type), down: T.state(h) !== 'ANIM', bloody: p.weapon.bloody };
    }
    // a sword's reach: further than a knife's
    out.reach = W.def ? 0 : 0;
    V.stage(); g.paused = false;
    W.give(p, 'crowbar', true); g.advance(0.9);
    const car = g.traffic.spawnParked('car', p.x + 2.3, p.z, 0); g.advance(0.5);
    const d0 = car.dents, w0 = car.windows.filter((x) => x && x.broken).length;
    for (let i = 0; i < 4; i++) { g.camPitch = i < 2 ? -0.15 : 0.05; W.attack(i % 4); g.advance(1); }
    out.dents = car.dents - d0; out.windows = car.windows.filter((x) => x && x.broken).length - w0;
    // a rope is not cut by a bar
    out.ropes = g.ropes.list.length;
    g.paused = true;
    return out;
  });
  check('the sword slashes, thrusts and cleaves: cuts, and it can take a limb', r.sword.down && r.sword.wounds.some((x) => x === 'slash' || x === 'stab' || x === 'stump'), r.sword.wounds.join(','));
  check('the crowbar beats: bruises and broken bones, no cuts', r.crowbar.down && r.crowbar.wounds.length > 0 && r.crowbar.wounds.every((x) => x === 'bruise' || x === 'crush'), r.crowbar.wounds.join(','));
  check('a crowbar dents a car and breaks its windows', r.dents >= 1 && r.windows >= 1, `${r.dents} dents, ${r.windows} windows`);
}

head('Grab and drag');
if (want('Grab and drag')) {
  await run(() => { V.stage(); __game.paused = false; });
  const r = await run(() => {
    const g = __game, p = g.player, G = g.grab, out = {};
    V.stage(); g.paused = false;
    // somebody out cold on the ground in front
    const h = V.still(g.spawnHuman(p.x + 1.1, p.z + 0.2, 0)); g.advance(0.3);
    h.h.ko = 80; h.h.faint = 80; h.toRagdoll(); g.advance(2.5);
    g.camPitch = -0.3;
    const n = G.find();
    out.found = n && n.human === h; out.where = n && n.where; out.label = document.querySelector('#grab-label').textContent;
    out.button = !document.querySelector('#btn-grab').hidden;
    T.press('grab'); g.advance(0.05); T.release('grab');
    // the arm goes out to it, the body bending down for it, the fingers opening
    let stoop = 0, open = false;
    for (let i = 0; i < 40 && G.hold && G.hold.phase === 'reach'; i++) { g.advance(1 / 30); stoop = Math.max(stoop, p.stoop); if (p.grasp[1] === 0 || p.grasp[0] === 0) open = true; }
    out.stoop = stoop; out.open = open;
    out.held = !!G.hold && G.hold.phase === 'hold';
    g.advance(0.4);
    const a = [0, 0, 0], b = [0, 0, 0], H = G.hold;
    if (H) { const e = H.hands[0]; p.palmAt(e.side, a); H.body.toWorld(e.lp[0], e.lp[1], e.lp[2], b); out.gap = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); out.curl = p.curl[e.side]; }
    out.prints = !!(h.prints && h.prints.has(p.id));
    // walking backward: they come too
    const pel = h.bodies[0], x0 = pel.px;
    out.dbg0 = { dm: p.dragMax, phase: G.hold && G.hold.phase, boost: p.boost, ts: g.timeScale, mv: [__ts.input.move.x, __ts.input.move.y], gin: g.input === __ts.input, gmv: [g.input.move.x, g.input.move.y], down: Object.keys(g.input.down).filter((k) => g.input.down[k]), car: !!p.car };
    __ts.input.move.y = -1; g.advance(3); __ts.input.move.y = 0; g.advance(0.3);
    out.dragged = Math.abs(pel.px - x0); out.speed = p.dragMax; out.still = !!G.hold;
    out.gap2 = Math.hypot(p.x - pel.px, p.z - pel.pz);
    // and let go
    T.press('grab'); g.advance(0.05); T.release('grab'); g.advance(0.2);
    out.let = !G.hold && p.dragMax === Infinity && p.grasp[0] < 0 && p.grasp[1] < 0;
    // they come round while being dragged: they pull free
    T.press('grab'); g.advance(0.05); T.release('grab');
    for (let i = 0; i < 40 && !(G.hold && G.hold.phase === 'hold'); i++) g.advance(0.1);
    const held2 = !!G.hold && G.hold.phase === 'hold';
    h.h.ko = 0; h.h.faint = 0; h.h.concussion = 0; g.advance(4);
    out.freed = held2 && !G.hold && G.why === 'freed';
    // somebody standing is not something you can take hold of
    V.stage(); g.paused = false;
    const s = V.still(g.spawnHuman(p.x + 1.0, p.z, -Math.PI / 2)); g.advance(0.5);
    g.camPitch = -0.05;
    const n2 = G.find();
    out.standing = !n2 || n2.human !== s;
    // a crate: dragged along the ground, not lifted
    V.stage(); g.paused = false;
    const c = g.spawnCrate(p.x + 1.2, 0.45, p.z); g.advance(1); g.camPitch = -0.3;
    T.press('grab'); g.advance(0.05); T.release('grab'); g.advance(1.3);
    out.crateHeld = !!G.hold && G.hold.phase === 'hold' && !G.hold.carry;
    const cx0 = c.body.px; let high = 0;
    __ts.input.move.y = -1;
    for (let i = 0; i < 20; i++) { g.advance(0.1); high = Math.max(high, c.body.py); }
    __ts.input.move.y = 0; g.advance(0.3);
    out.crateMoved = Math.abs(c.body.px - cx0); out.crateHigh = high; out.crateStill = !!G.hold;
    G.clear();
    // something light: carried, then thrown
    V.stage(); g.paused = false;
    g.things.spawn('bulb', p.x + 0.8, p.z + 0.1, 0); g.advance(1);
    const bulb = g.props.find((o) => o.thing && o.thing.type === 'bulb').body;
    T.press('grab'); g.advance(0.05); T.release('grab'); g.advance(1.3);
    out.carry = !!G.hold && G.hold.carry && G.hold.phase === 'hold'; out.carryY = bulb.py - p.y;
    out.throwLabel = document.querySelector('#attack-label').textContent;
    g.camPitch = 0.1;
    T.press('attack'); g.advance(0.05); T.release('attack'); g.advance(0.15);
    out.thrown = !G.hold && Math.hypot(bulb.vx, bulb.vz) > 3;
    // somebody watching sees a body dragged
    V.stage(); g.paused = false;
    const v = V.still(g.spawnHuman(p.x + 1.1, p.z + 0.2, 0)); g.advance(0.3);
    v.h.ko = 80; v.h.faint = 80; v.toRagdoll(); g.advance(2);
    const w = V.still(g.spawnHuman(p.x + 2, p.z + 5, Math.PI)); g.advance(0.5);
    g.camPitch = -0.3;
    T.press('grab'); g.advance(0.05); T.release('grab'); g.advance(1.5);
    out.witness = w.mind.memory.some((m) => m.kind === 'drag');
    G.clear();
    g.paused = true;
    return out;
  });
  check('an unconscious person on the ground can be taken hold of: GRAB shows DRAG', r.found && r.button && r.label === 'DRAG', `${r.where}, button ${r.button} "${r.label}"`);
  check('reaching for them: the body bends down, the hand opens, the arm goes to them', r.stoop > 0.6 && r.open && r.held, `stoop ${r.stoop.toFixed(2)}, open ${r.open}, held ${r.held}`);
  check('the hand closes round the wrist and holds it', r.gap < 0.12 && r.curl > 0.7, `${(r.gap || 0).toFixed(3)} m from palm to wrist, curl ${(r.curl || 0).toFixed(2)}`);
  check('bare hands leave prints on them', r.prints);
  check('walking backward drags them along, slower than a walk', r.dragged > 1.8 && r.still && r.speed < 1.9 && r.gap2 < 2.2, `${r.dragged.toFixed(2)} m, top speed ${r.speed.toFixed(2)}, ${r.gap2.toFixed(2)} m behind ${JSON.stringify(r.dbg0)}`);
  check('GRAB again lets go', r.let);
  check('somebody who comes round while being dragged pulls free', r.freed);
  check('somebody standing cannot be grabbed', r.standing);
  check('a crate is dragged along the ground, not lifted', r.crateHeld && r.crateMoved > 1 && r.crateHigh < 0.6 && r.crateStill, `${r.crateMoved.toFixed(2)} m, never higher than ${r.crateHigh.toFixed(2)}`);
  check('something light is carried in front, and ATTACK throws it', r.carry && r.carryY > 0.6 && r.throwLabel === 'THROW' && r.thrown, `carried at ${r.carryY.toFixed(2)} m, button "${r.throwLabel}", thrown ${r.thrown}`);
  check('somebody watching remembers a body being dragged', r.witness);
}

/* ------------------------------ the bow ------------------------------ */
head('Bow and arrows');
if (want('Bow')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="bow"]');
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, A = g.arrows, out = {};
    const rot = (q, x, y, z) => { const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x); return [x + q[3] * tx + (q[1] * tz - q[2] * ty), y + q[3] * ty + (q[2] * tx - q[0] * tz), z + q[3] * tz + (q[0] * ty - q[1] * tx)]; };
    const loose = (secs, at) => { T.press('attack'); for (let i = 0; i < Math.round(60 * secs); i++) { if (at) V.aimAt(at); g.advance(1 / 60); } T.release('attack'); g.advance(1 / 60); };
    g.advance(0.6);
    const bow = w.items.find((i) => i.type === 'bow' && i.body);
    out.spawned = !!bow;
    if (!bow) return out;
    w.pickUp(bow); g.advance(1);
    out.held = p.weapon === bow && p.hold === 'bow' && bow.ammo === 1 && document.querySelector('#ammo').textContent === 'NOCKED';
    // drawn: the string comes back with the right hand
    const v = V.still(T.dummy(12)); v.h.tough = 3;
    const seer = V.still(T.dummy(4, 3)); g.advance(0.4);
    T.press('attack'); for (let i = 0; i < 70; i++) { V.aimAt(v.bodies[2]); g.advance(1 / 60); }
    const S = bow.def.string, n = rot(bow.q, 0, S.y, S.rest - S.pull * bow.draw), palm = [0, 0, 0], s = p.scale;
    p.bodies[10].toWorld(0.016 * s, -0.03 * s, 0.01, palm);
    out.draw = { k: bow.draw, label: document.querySelector('#ammo').textContent, gap: Math.hypot(bow.px + n[0] - palm[0], bow.py + n[1] - palm[1], bow.pz + n[2] - palm[2]) };
    // loosed
    T.release('attack'); g.advance(1 / 60);
    const a = A.list[A.list.length - 1];
    out.flew = !!a && a.state === 'fly' && a.kind === 'arrow';
    out.renock = { kind: p.reload && p.reload.kind, ammo: bow.ammo };
    for (let i = 0; i < 70 && a && a.state === 'fly'; i++) g.advance(1 / 60);
    out.hit = { state: a && a.state, inV: !!a && a.human === v, wound: v.h.wounds.some((x) => x.name === 'Arrow wound') };
    // it stays in, and goes where the part goes
    v.toRagdoll(); for (const b of v.bodies) { b.vx = 2.5; b.vy = 1; } g.advance(1.5);
    const M = g.boxes.m, o = a.inst[0] * 16, bp = v.bodies[a.part || 2];
    out.follows = a.state === 'stuck' && a.human === v && Math.hypot(M[o + 12] - bp.px, M[o + 13] - bp.py, M[o + 14] - bp.pz) < 0.6 && Math.hypot(bp.px - v.x, bp.pz - v.z) < 1.5;
    out.seen = seer.mind.memory.some((m) => /arrow|bow/.test(m.text));
    g.advance(0.2);
    out.renocked = bow.ammo === 1 && !p.reload;
    // barely drawn: let down again
    const n0 = A.stats.loosed; loose(0.08); out.letDown = A.stats.loosed === n0 && bow.ammo === 1;
    // a long shot: up into the air, and down on the mark
    V.stage();
    const far = V.still(T.dummy(40)); far.h.tough = 3; g.advance(0.4);
    const lb = w.give(p, 'bow', true), spread = lb.def.spread; g.advance(1);
    for (let k = 0; k < 6; k++) { V.aimAt(far.bodies[2]); g.advance(1 / 60); }
    // a steady hand: this is about the arc, not the archer (spread alone takes a quarter of shots this far wide)
    lb.def.spread = 0;
    loose(1.1, far.bodies[2]);
    lb.def.spread = spread;
    const b1 = A.list[A.list.length - 1], up = Math.atan2(b1.vy, Math.hypot(b1.vx, b1.vz));
    let top = b1.y;
    for (let i = 0; i < 120 && b1.state === 'fly'; i++) { g.advance(1 / 60); top = Math.max(top, b1.y); }
    out.long = { up: +(up - g.camPitch).toFixed(3), rose: +(top - (b1.human ? b1.human.bodies[2].py : 1.3)).toFixed(2), hit: b1.human === far, t: +b1.t.toFixed(2) };
    // wood takes it; stone turns it; it goes into the earth
    V.stage();
    const wall = g.voxels.wall('wood', p.x + 6, p.z, Math.PI / 2); g.advance(0.3);
    w.give(p, 'bow', true); g.advance(1);
    for (let k = 0; k < 6; k++) { V.aimAt({ px: wall.body.px, py: 1.2, pz: wall.body.pz }); g.advance(1 / 60); }
    loose(1); g.advance(0.5);
    const w1 = A.list[A.list.length - 1];
    out.wood = w1.state === 'stuck' && w1.prop && w1.prop.vox === wall;
    g.voxels.clear(); g.camYaw = Math.PI; g.camPitch = 0.05; g.advance(0.4);
    const gl0 = A.stats.glanced; loose(1); g.advance(1.6);
    out.stone = A.stats.glanced - gl0 === 1 && A.list[A.list.length - 1].state === 'down';
    g.camYaw = Math.PI / 2; g.camPitch = -0.35; g.advance(0.3);
    const st0 = A.stats.stuck; loose(0.6); g.advance(1);
    out.earth = A.stats.stuck - st0 === 1 && A.list[A.list.length - 1].state === 'stuck';
    // a S.W.A.T. vest turns it
    V.stage();
    const sw = V.still(T.dummy(8)); sw.wearVest('swat'); sw.h.tough = 3; g.advance(0.4);
    w.give(p, 'bow', true); g.advance(1);
    for (let k = 0; k < 6; k++) { V.aimAt(sw.bodies[2]); g.advance(1 / 60); }
    const sp0 = A.stats.stopped; loose(1, sw.bodies[2]); g.advance(0.7);
    out.vest = { stopped: A.stats.stopped - sp0, holes: sw.h.wounds.filter((x) => x.name === 'Arrow wound').length };
    g.paused = true;
    return out;
  });
  check('the bow is in the sandbox, and is held in the left hand with an arrow on the string', r.spawned && r.held);
  check('held, the trigger draws it: the string comes back with the right hand', r.draw && r.draw.k >= 0.99 && r.draw.label === 'DRAW 100%' && r.draw.gap < 0.15, r.draw && `drawn ${(r.draw.k * 100).toFixed(0)}%, string ${(r.draw.gap * 100).toFixed(0)} cm from the fingers`);
  check('let go, the arrow flies, and goes into whoever it reaches: an arrow wound', r.flew && r.hit && r.hit.state === 'stuck' && r.hit.inV && r.hit.wound, JSON.stringify(r.hit));
  check('it stays in, and goes where the body goes', r.follows);
  check('the next arrow comes out of the quiver on the back', r.renock && r.renock.kind === 'nock' && r.renock.ammo === 0 && r.renocked, JSON.stringify(r.renock));
  check('barely drawn, it is let down again, and nothing is loosed', r.letDown);
  check('at forty metres it is sent up, and comes down on the mark', r.long && r.long.up > 0.02 && r.long.rose > 0.2 && r.long.hit, JSON.stringify(r.long));
  check('it sticks in wood and in the earth, and glances off stone and falls', r.wood && r.stone && r.earth, `wood ${r.wood}, stone ${r.stone}, earth ${r.earth}`);
  check('a S.W.A.T. vest turns it', r.vest && r.vest.stopped === 1 && r.vest.holes === 0, JSON.stringify(r.vest));
  check('somebody watching knows it was an arrow', r.seen);
}

/* ---------------------------- the crossbow ---------------------------- */
head('Crossbow');
if (want('Crossbow')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, A = g.arrows, out = {};
    V.stage();
    const v = V.still(T.dummy(20)); v.h.tough = 3; g.advance(0.4);
    const cb = w.give(p, 'crossbow', true); g.advance(1);
    for (let k = 0; k < 6; k++) { V.aimAt(v.bodies[2]); g.advance(1 / 60); }
    out.loaded = cb.ammo === 1 && cb.cocked;
    w.fire(); g.advance(1 / 60);
    const b = A.list[A.list.length - 1], y0 = b.y;
    let top = b.y;
    for (let i = 0; i < 60 && b.state === 'fly'; i++) { g.advance(1 / 60); top = Math.max(top, b.y); }
    out.shot = { kind: b.kind, state: b.state, inV: b.human === v, t: +b.t.toFixed(2), rose: +(top - y0).toFixed(2), wound: v.h.wounds.some((x) => x.name === 'Bolt wound'), after: { ammo: cb.ammo, cocked: cb.cocked } };
    // spanned again: the string back on the latch first, then a bolt laid in the groove
    const t0 = g.time;
    w.reload(); out.kind = p.reload && p.reload.kind;
    let cockedAt = -1, loadedAt = -1;
    for (let i = 0; i < 300 && (p.reload || loadedAt < 0); i++) { g.advance(1 / 30); if (cockedAt < 0 && cb.cocked) cockedAt = g.time - t0; if (loadedAt < 0 && cb.ammo === 1) loadedAt = g.time - t0; }
    out.span = { cockedAt: +cockedAt.toFixed(2), loadedAt: +loadedAt.toFixed(2), done: !p.reload && cb.ammo === 1 && cb.cocked };
    g.paused = true;
    return out;
  });
  check('a crossbow shoots a bolt, fast and flat, and it goes in: a bolt wound', r.loaded && r.shot.kind === 'bolt' && r.shot.state === 'stuck' && r.shot.inV && r.shot.wound && r.shot.t < 0.4 && r.shot.rose < 0.15 && r.shot.after.ammo === 0 && !r.shot.after.cocked, JSON.stringify(r.shot));
  check('then the string is hauled back on to the latch, and a bolt laid in: a long reload', r.kind === 'span' && r.span.done && r.span.cockedAt > 0.5 && r.span.loadedAt > r.span.cockedAt && r.span.loadedAt > 2.2, JSON.stringify(r.span));
}

/* --------------------------- the frost thrower --------------------------- */
head('Frost thrower');
if (want('Frost')) {
  await run(() => { V.stage(); __game.paused = false; });
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="frostthrower"]');
  await t.page.click('[data-close="sandbox"]');
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, F = g.frost, out = {};
    const spray = (secs, at) => { T.press('attack'); for (let i = 0; i < Math.round(30 * secs); i++) { if (at) V.aimAt(at); g.advance(1 / 30); } T.release('attack'); g.advance(1 / 30); };
    g.advance(0.6);
    const ft = w.items.find((i) => i.type === 'frostthrower' && i.body);
    out.spawned = !!ft;
    if (!ft) return out;
    w.pickUp(ft); g.advance(1);
    const v = V.still(T.dummy(3.5)); g.advance(0.4);
    const col = (i) => [g.boxes.c[v.inst[i] * 3], g.boxes.c[v.inst[i] * 3 + 1], g.boxes.c[v.inst[i] * 3 + 2]];
    const c0 = col(2), t0 = v.h.temp;
    spray(1.2, v.bodies[2]);
    out.first = { fuel: ft.ammo, iced: +(v.iced || 0).toFixed(2), slow: +(v.coldMul || 1).toFixed(2), parts: v.ice ? Array.from(v.ice).filter((x) => x > 0.05).length : 0 };
    const c1 = col(2);
    const toIce = (c) => Math.hypot(c[0] - 0.8, c[1] - 0.88, c[2] - 0.95);
    out.whiter = toIce(c1) < toIce(c0) - 0.08 || toIce(c0) < 0.3;
    spray(3, v.bodies[2]);
    g.advance(6);
    out.frozen = { frozen: !!v.frozen, iced: +(v.iced || 0).toFixed(2), state: v.state, temp: +v.h.temp.toFixed(1), t0: +t0.toFixed(1), bitten: Array.from(v.h.frostbite).filter((x) => x > 3).length };
    g.ui.toggleDoctor(true); g.ui.doctor.select(v); g.ui.update(0.3);
    const li = [...document.querySelectorAll('#doc-wounds li')].map((e) => e.textContent);
    out.doctor = { frostbite: li.filter((t) => /Frostbite/.test(t)).length, frozen: li.some((t) => /Frozen stiff|Iced over/.test(t)), hypo: li.some((t) => /Hypothermia/.test(t)) };
    g.ui.toggleDoctor(false);
    // it puts out somebody on fire
    V.stage();
    const burning = V.still(T.dummy(3)); g.advance(0.3);
    for (const part of [2, 1, 5, 8]) g.fire.ignite(burning, part, 0.8, null);
    g.advance(0.3);
    const fire0 = burning.burning;
    w.give(p, 'frostthrower', true); g.advance(1);
    spray(2, burning.bodies[2]); g.advance(1);
    out.quench = { before: +fire0.toFixed(2), after: +(burning.burning || 0).toFixed(2), out: !g.fire.people.has(burning) };
    // on the street it leaves ice, and running on ice you go down
    V.stage();
    w.give(p, 'frostthrower', true); g.advance(1);
    g.camPitch = -0.5; spray(2.5);
    out.iced = F.patches.length;
    V.stage();
    for (let i = 0; i < 8; i++) F.ice(p.x + Math.sin(g.camYaw) * (2 + i * 0.7), 0, p.z + Math.cos(g.camYaw) * (2 + i * 0.7), 0.6, 30);
    let fell = false;
    __ts.input.move.y = 1;
    for (let i = 0; i < 180 && !fell; i++) { g.advance(1 / 60); if (p.state !== 0) fell = true; }
    __ts.input.move.y = 0; g.advance(2.5);
    out.slip = fell;
    // a limb frozen through breaks off under a hard blow
    V.stage();
    const ice = V.still(T.dummy(1.0)); g.advance(0.3);
    for (let k = 0; k < 2; k++) for (const part of [5, 6, 7]) F.chill(ice, part, 1, null);
    g.advance(0.1);
    const c = ice.bodies[6];
    const rep = ice.hit({ part: 6, type: 'blunt', power: 1.6, point: [c.px, c.py, c.pz], dir: [1, 0, 0], normal: [0, 0, 1], impulse: 8, attacker: p, weapon: 'crowbar' });
    out.shatter = { broke: !!(rep && rep.shattered), gone: ice.gone[6] };
    // and it all thaws
    V.stage();
    const th = V.still(T.dummy(2)); g.advance(0.3);
    for (const part of [1, 2]) F.chill(th, part, 0.35, null);
    g.advance(0.2);
    const marks = g.gore.bDecals.filter((d) => d.human === th && d.frost).length;
    g.advance(45);
    out.thaw = { marks, after: g.gore.bDecals.filter((d) => d.human === th && d.frost).length, ice: !!th.ice, slow: th.coldMul };
    g.paused = true;
    return out;
  });
  check('the frost thrower is in the sandbox, and uses coolant', r.spawned && r.first && r.first.fuel < 95, r.first && `coolant left ${r.first.fuel}`);
  check('whoever it reaches is frosted part by part: white with rime, stiff and slower', r.first && r.first.iced > 0.08 && r.first.parts >= 2 && r.first.slow < 0.97 && r.whiter, JSON.stringify(r.first));
  check('iced all over, they freeze stiff, the skin under it frostbitten, and the body cools', r.frozen && r.frozen.frozen && r.frozen.state === 2 && r.frozen.bitten >= 4 && r.frozen.temp < r.frozen.t0 - 1.5, JSON.stringify(r.frozen));
  check('the doctor shows the frostbite, the ice and the cold', r.doctor && r.doctor.frostbite >= 2 && r.doctor.frozen && r.doctor.hypo, JSON.stringify(r.doctor));
  check('it puts out somebody on fire', r.quench && r.quench.before > 1 && r.quench.out, JSON.stringify(r.quench));
  check('on the street it leaves ice, and running on ice you go down', r.iced >= 1 && r.slip, `${r.iced} patches of ice; slipped ${r.slip}`);
  check('a limb frozen through breaks off under a hard blow', r.shatter && r.shatter.broke && r.shatter.gone, JSON.stringify(r.shatter));
  check('and it thaws, rime and all', r.thaw && r.thaw.marks >= 1 && r.thaw.after === 0 && !r.thaw.ice && r.thaw.slow === 1, JSON.stringify(r.thaw));
}

/* ------------------------------ the pursuit ------------------------------ */
head('Pursuit');
if (want('Pursuit')) {
  const r = await run(() => {
    const g = __game, p = g.player, P = g.police, T = g.traffic, A = g.air, W = g.weapons, out = {};
    const R = P.response, room = g.maxPeople;
    // a clean start, a player who can take a lot of it (and is not easily knocked over), nobody else in uniform
    const fresh = (x = 0, z = -7) => {
      V.stage(); P.reset(); g.settings.cheatCops = false; g.maxPeople = room;
      for (const h of g.humans.slice()) if (h.officer) g.removeHuman(h);
      p.h.heal(); p.h.god = true; p.knock = 10; p.reset(x, z, 0); g.advance(0.3);
    };
    // the stars held where they are (and you kept in their sight) while the city does what it does
    const hold = (n, secs, each = null) => {
      for (let i = 0; i < secs * 10; i++) {
        if (p.cuffed) W.uncuff(p, null);
        if (P.wanted < n) P.raise(n, 'test', { x: p.x, z: p.z });
        P.lastSeen = { x: p.x, z: p.z, t: g.time };
        g.advance(0.1);
        if (each && each(i / 10) === true) return i / 10;
      }
      return -1;
    };
    // 1. what they hold against you: each crime once, and enough of it is more stars
    fresh();
    g.maxPeople = 0;
    const vic = (n) => ({ id: 900000 + n });
    P.raise(2, 'test', { x: p.x, z: p.z }, { kind: 'shooting', victim: vic(1) });
    for (let k = 0; k < 6; k++) P.raise(2, 'test', { x: p.x, z: p.z }, { kind: 'murder', victim: vic(1) });
    out.once = { wanted: P.wanted, heat: P.heat };
    P.raise(2, 'test', { x: p.x, z: p.z }, { kind: 'murder', victim: vic(2) });
    out.second = P.wanted;
    const steps = [P.wanted];
    for (let k = 3; k < 14 && P.wanted < 5; k++) { P.raise(2, 'test', { x: p.x, z: p.z }, { kind: 'murder', victim: vic(k) }); steps.push(P.wanted); }
    out.escalates = { steps: steps.join(','), top: P.wanted };
    P.reset();
    const cop = g.spawnOfficer(p.x + 4, p.z, -Math.PI / 2); g.advance(0.2);
    cop.lastAttacker = p; cop.h.kill('test'); g.advance(0.2);
    out.copKill = { wanted: P.wanted, why: P.why };
    g.removeHuman(cop);
    // 2. two stars: a patrol car, from out of sight, to you; and out they get
    fresh(0, -18);
    let unit = null, info = null;
    const arrived = hold(2, 45, () => {
      if (!unit) { unit = T.cars.find((c) => c.unit === 'police'); if (unit) info = { d: Math.hypot(unit.x - p.x, unit.z - p.z), seen: !!unit.cameSeen, siren: !!unit.siren, crew: unit.seats.filter((h) => h && h.officer).length }; }
      return !!unit && unit.ai && unit.ai.state === 'arrived';
    });
    let allOut = -1;
    if (unit) allOut = hold(2, 6, () => unit.seats.every((h) => !h));
    out.car = { info, arrived, allOut, near: unit ? +Math.hypot(unit.x - p.x, unit.z - p.z).toFixed(1) : null, engaging: g.humans.filter((h) => h.officer && !h.car && h.brain && h.brain.mode === 'engage').length };
    // 3. if you drive, they follow; when you stop, they stop (on a street with no other traffic to get in the way)
    fresh(-30, -18 - 2.15);
    const traffic = T.want; T.setCount(0);
    const mine = T.spawnParked('sedan', -30, -18 - 2.15, Math.PI / 2); g.advance(0.2);
    T.enter(p, mine); g.advance(0.3);
    P.raise(2, 'test', { x: p.x, z: p.z });
    const chaser = T.spawnUnit('police', { x: -54 - 2.15, z: -40, yaw: 0 });
    let closest = 99;
    __ts.input.move.y = 1;
    hold(2, 6, () => { closest = Math.min(closest, Math.hypot(chaser.x - mine.x, chaser.z - mine.z)); });
    __ts.input.move.y = -1;
    hold(2, 1.6);
    __ts.input.move.y = 0;
    const caught = hold(2, 25, () => chaser.ai && chaser.ai.state === 'arrived');
    out.follow = { closest: +closest.toFixed(1), moved: +Math.hypot(mine.x + 30, mine.z + 20.15).toFixed(1), caught, gap: +Math.hypot(chaser.x - mine.x, chaser.z - mine.z).toFixed(1) };
    T.exit(p);
    T.setCount(traffic);
    // 4. three stars: a helicopter. One with door gunners circles you and shoots from the door
    fresh(0, -7);
    let heli = null;
    hold(3, 30, () => { heli = A.list.find((x) => x.sent); return !!heli; });
    out.sent = { heli: !!heli, kind: heli && heli.kind, high: heli && heli.y > 50 };
    A.clear();
    // (from here the helicopters are put there by hand: nothing else is sent while they are watched)
    const respond = R.update;
    R.update = () => {};
    let near = 0, fires = 0;
    const nb = W._bullet.bind(W);
    W._bullet = (sh, d, ox, oy, oz, dx, dy, dz, ...rest) => {
      if (sh.car && sh.car.heli && !rest[1]) { fires++; const c = p.bodies[2], ex = c.px - ox, ey = c.py - oy, ez = c.pz - oz, al = ex * dx + ey * dy + ez * dz; if (Math.hypot(ex - dx * al, ey - dy * al, ez - dz * al) < 2.5) near++; }
      return nb(sh, d, ox, oy, oz, dx, dy, dz, ...rest);
    };
    const gun = A.spawn('gunner', 0.8);
    hold(3, 28);
    W._bullet = nb;
    out.gunner = { st: gun.state, fires, near, ring: +Math.hypot(gun.x - p.x, gun.z - p.z).toFixed(1), up: +(gun.y - p.y).toFixed(1), seeing: gun.seen < 2 };
    // shot at enough, it comes down: spinning, and it blows up where it lands
    p.h.heal(); p.reset(p.x, p.z, 0); g.advance(0.3);
    const rifle = W.give(p, 'm4a1', true); g.advance(1);
    let rounds = 0;
    for (let i = 0; i < 1200 && !gun.down; i++) {
      if (P.wanted < 3) P.raise(3, 'test');
      const a = g.aim; g.camYaw = Math.atan2(gun.x - a.ox, gun.z - a.oz); g.camPitch = Math.atan2(gun.y + 1.3 - a.oy, Math.hypot(gun.x - a.ox, gun.z - a.oz));
      if (gun.state !== 'crash' && i % 2 === 0 && rifle.ammo > 0 && !p.reload && W.fire()) rounds++;
      if (rifle.ammo <= 0 && !p.reload) W.reload();
      g.advance(1 / 30);
    }
    out.down = { rounds, down: gun.down, crashed: A.stats.crashed, wreck: gun.wreck, booms: T.stats.explosions, wanted: P.wanted };
    // one through the pilot does it too
    A.clear();
    const two = A.spawn('gunner', 2.4);
    hold(3, 9);
    const pd = two.pilot, ph = pd.bodies[4];
    pd.hit({ part: 4, type: 'bullet', power: 3, point: [ph.px, ph.py, ph.pz], dir: [0, -1, 0], normal: [0, 1, 0], impulse: 3, hp: 90, attacker: p, weapon: 'm4a1', rifle: true });
    hold(3, 30, () => two.down);
    out.pilot = { dead: !pd.h.alive || !pd.h.conscious, down: two.down };
    // the other kind: four down the ropes, and away
    fresh(0, -7);
    const drop = A.spawn('drop', 2.2);
    let roped = 0;
    const gone = hold(3, 70, () => { roped = Math.max(roped, A.stats.roped); return !!drop.removed; });
    const team = g.humans.filter((h) => h.heliTeam && !h.car && h.h.alive);
    out.drop = { roped, gone, onFoot: team.length, near: team.filter((h) => Math.hypot(h.x - p.x, h.z - p.z) < 40).length };
    R.update = respond;
    // 5. four stars: a black S.W.A.T. van (two in the cab, two on the steps), and S.W.A.T. coming on foot
    fresh(0, -18);
    let van = null, vinfo = null, foot = null;
    hold(4, 60, () => {
      if (!van) { van = T.cars.find((c) => c.unit === 'swatvan'); if (van) vinfo = { cab: [0, 1].filter((i) => van.seats[i] && van.seats[i].swat).length, steps: [2, 3].filter((i) => van.seats[i] && van.seats[i].swat && van.seats[i].pose.hang).length, black: van.paint === 0x16181c }; }
      if (!foot) { const f = g.humans.find((h) => h.footTeam); if (f) foot = { d: Math.hypot(f.x - p.x, f.z - p.z) }; }
      return !!van && van.ai.state === 'arrived' && !!foot;
    });
    const off = van ? hold(4, 8, () => van.seats.every((h) => !h)) : -1;
    out.van = { vinfo, arrived: !!van && van.ai.state === 'arrived', off, foot };
    // 6. five stars: two helicopters, and more of everything
    fresh(0, -7);
    const most = { helis: 0, swat: 0 }, s0 = { ...R.stats };
    hold(5, 60, () => { most.helis = Math.max(most.helis, R.units('heli')); most.swat = Math.max(most.swat, R._swatOnFoot()); });
    out.five = { ...most, cars: R.stats.cars - s0.cars, vans: R.stats.vans - s0.vans, teams: R.stats.swat - s0.swat };
    // 7. and when it is over, they go home
    P.clear('test');
    // (the base's own helicopters, standing on its pads, are nobody's sent)
    for (let i = 0; i < 900 && (A.list.some((x) => x.sent && !x.down) || T.cars.some((c) => c.unit)); i++) {
      g.advance(0.1);
      // (out of your sight, they are taken away: so go somewhere nothing is, in the city as big as it is now: between
      // the army base's two barracks, behind its wall)
      if (i === 20) p.reset(g.city.base.x0 + 32, 40, 0);
    }
    out.home = { helis: A.list.filter((x) => x.sent && !x.down).length, units: T.cars.filter((c) => c.unit).length };
    if (out.home.units) out.home.left = T.cars.filter((c) => c.unit).map((c) => ({ kind: c.unit, mode: c.mode, ai: c.ai && c.ai.state, wreck: c.wreck, d: Math.round(Math.hypot(c.x - p.x, c.z - p.z)), seen: R._inSight(c.x, 1.2, c.z), at: [Math.round(c.x), Math.round(c.z)], crew: c.seats.filter(Boolean).length }));
    p.h.god = false; p.knock = 1; P.reset(); A.clear();
    g.paused = true;
    return out;
  });
  check('each crime is held against you once, however many saw it or rang in', r.once.wanted === 2 && r.once.heat === 7, JSON.stringify(r.once));
  check('a second killing while wanted makes it three stars; more crime, more stars, up to five', r.second === 3 && r.escalates.top === 5, `${r.escalates.steps}`);
  check('killing a police officer is three stars at once', r.copKill.wanted >= 3, JSON.stringify(r.copKill));
  check('at two stars a patrol car comes for you: from out of sight, lights and siren going, two officers in it', !!r.car.info && !r.car.info.seen && r.car.info.siren && r.car.info.crew === 2 && r.car.info.d > 40, JSON.stringify(r.car.info));
  check('it drives to you along the streets, and the officers get out and come for you', r.car.arrived > 0 && r.car.allOut >= 0 && r.car.near < 16 && r.car.engaging >= 1, `there after ${r.car.arrived.toFixed(1)} s, ${r.car.near} m off, ${r.car.engaging} engaging`);
  check('drive, and it follows; stop, and it pulls up beside you', r.follow.moved > 15 && r.follow.caught >= 0 && r.follow.gap < 14, JSON.stringify(r.follow));
  check('at three stars a police helicopter comes, high over the city', r.sent.heli && r.sent.high, JSON.stringify(r.sent));
  check('one kind circles you with two S.W.A.T. in its doors, and they shoot from them', r.gunner.st === 'orbit' && r.gunner.fires >= 8 && r.gunner.near >= 4 && r.gunner.ring < 32, JSON.stringify(r.gunner));
  check('it can be shot down: it comes down spinning, and blows up where it lands', r.down.down && r.down.crashed >= 1 && r.down.rounds < 70, `${r.down.rounds} rounds`);
  check('so can its pilot: then it comes down', r.pilot.dead && r.pilot.down);
  check('the other kind puts four S.W.A.T. down ropes near you, then leaves', r.drop.roped === 4 && r.drop.gone > 0 && r.drop.near >= 3, JSON.stringify(r.drop));
  check('at four stars a black S.W.A.T. van comes: two in the cab, two on its steps; they all get off at you', !!r.van.vinfo && r.van.vinfo.cab === 2 && r.van.vinfo.steps === 2 && r.van.vinfo.black && r.van.arrived && r.van.off >= 0, JSON.stringify(r.van));
  check('and S.W.A.T. come on foot, from out of sight', !!r.van.foot && r.van.foot.d > 25, JSON.stringify(r.van.foot));
  check('at five stars two helicopters at once, and cars, vans and S.W.A.T. sent more often (a minute of it)', r.five.helis === 2 && r.five.cars >= 2 && r.five.vans >= 2 && r.five.teams >= 2, JSON.stringify(r.five));
  check('when it is over, they all go home', r.home.helis === 0 && r.home.units === 0, JSON.stringify(r.home));
}

/* ------------------------------- six stars: the army ------------------------------- */
head('Army');
if (want('Army')) {
  const r = await run(() => {
    const g = __game, p = g.player, P = g.police, T = g.traffic, A = g.air, M = g.army, W = g.weapons, out = {};
    const R = P.response, room = g.maxPeople;
    const fresh = (x = 0, z = 21) => {
      V.stage(); P.reset(); g.settings.cheatCops = false; g.maxPeople = room;
      for (const h of g.humans.slice()) if (h.officer) g.removeHuman(h);
      p.h.heal(); p.h.god = true; p.knock = 10; p.reset(x, z, Math.PI / 2); g.advance(0.3);
    };
    const hold = (n, secs, each = null) => {
      for (let i = 0; i < secs * 10; i++) {
        if (p.cuffed) W.uncuff(p, null);
        if (P.wanted < n) P.raise(n, 'test', { x: p.x, z: p.z });
        P.lastSeen = { x: p.x, z: p.z, t: g.time };
        g.advance(0.1);
        if (each && each(i / 10) === true) return i / 10;
      }
      return -1;
    };
    // 1. six stars: enough held against you makes it, and the box shows it
    fresh(); g.maxPeople = 0;
    for (let k = 1; k < 40 && P.wanted < 6; k++) P.raise(2, 'test', { x: p.x, z: p.z }, { kind: 'murder', victim: { id: 920000 + k } });
    out.heat = { wanted: P.wanted, heat: P.heat };
    g.ui?.wantedChanged(P.wanted, 'test');
    const vb = document.querySelector('#vitals').getBoundingClientRect(), stars = [...document.querySelectorAll('#wanted .stars b')];
    out.stars = { boxes: stars.length, lit: stars.filter((b) => b.classList.contains('on')).length, army: document.querySelector('#wanted').classList.contains('army'), inside: stars.every((b) => b.getBoundingClientRect().right <= vb.right + 0.5) };
    out.admin = [...document.querySelectorAll('#ad-wanted option')].map((o) => o.value).join(',');
    // 2. the army comes (a minute and a half of six stars): soldiers on foot, a truck of them, jeeps, an attack helicopter, a tank
    fresh(0, 21);
    const seen = { troops: 0, trucks: 0, jeeps: 0, attack: 0, tanks: 0 }, m0 = { ...M.stats };
    hold(6, 90, () => {
      seen.troops = Math.max(seen.troops, R._troopsOnFoot()); seen.trucks = Math.max(seen.trucks, R.units('armytruck')); seen.jeeps = Math.max(seen.jeeps, R.units('gunjeep'));
      seen.attack = Math.max(seen.attack, R.units('attack')); seen.tanks = Math.max(seen.tanks, R.units('tank'));
    });
    out.sent = { ...seen, rounds: M.stats.rounds - m0.rounds, shells: M.stats.shells - m0.shells, missiles: M.stats.missiles - m0.missiles, booms: M.stats.booms - m0.booms, room: g.maxPeople };
    // (one not yet hurt: somebody knocked down drops what is in their hands)
    // (or, if the fighting has been rough on all of them, one still riding in something)
    const sol = g.humans.find((h) => h.soldier && !h.car && h.h.alive && !h.h.wounds.length && h.state !== 2) || g.humans.find((h) => h.soldier && h.car && h.h.alive && !h.h.wounds.length);
    out.soldier = sol ? { desc: sol.look.desc, armour: [sol.vest && sol.vest.kind, sol.helmet && sol.helmet.kind, ...['arms', 'legs', 'neck'].map((k) => sol.guards[k] && sol.guards[k].kind)].join(','), kit: (sol.kit || []).map((i) => i.type).sort().join(',') } : null;
    // and when it drops back, the army goes home: the attack helicopters away, the trucks, jeeps and tank taken off once out of sight
    P.wanted = 5; P.heat = 50;
    for (let i = 0; i < 40; i++) { P.lastSeen = { x: p.x, z: p.z, t: g.time }; g.advance(0.1); }
    out.five = { attack: A.list.filter((x) => x.sent && x.kind === 'attack' && !x.down && x.state !== 'leave').length, room: g.maxPeople };
    P.clear('test');
    for (let i = 0; i < 900 && (A.list.some((x) => x.sent && !x.down) || T.cars.some((c) => c.unit)); i++) { g.advance(0.1); if (i === 20) p.reset(g.city.base.x0 + 32, 40, 0); }
    out.home = { helis: A.list.filter((x) => x.sent && !x.down).length, units: T.cars.filter((c) => c.unit).length };
    if (out.home.units) out.home.left = T.cars.filter((c) => c.unit).map((c) => ({ kind: c.unit, mode: c.mode, ai: c.ai && c.ai.state, wreck: c.wreck, d: Math.round(Math.hypot(c.x - p.x, c.z - p.z)), seen: R._inSight(c.x, 1.2, c.z), at: [Math.round(c.x), Math.round(c.z)], crew: c.seats.filter(Boolean).length }));
    // (from here each is sent by hand: nothing else comes while it is watched)
    const respond = R.update;
    R.update = () => {};
    // rounds from the army's guns that come near you
    const nb = W._bullet.bind(W);
    let near = 0, fired = 0;
    W._bullet = (sh, d, ox, oy, oz, dx, dy, dz, ...rest) => {
      if (d && d.id === 'mg' && !rest[1]) { fired++; const c = p.bodies[2], ex = c.px - ox, ey = c.py - oy, ez = c.pz - oz, al = ex * dx + ey * dy + ez * dz; if (Math.hypot(ex - dx * al, ey - dy * al, ez - dz * al) < 2.5) near++; }
      return nb(sh, d, ox, oy, oz, dx, dy, dz, ...rest);
    };
    const bearing = (car) => { car.turretPoint(0, 0, 0, _v3, true); car.dirToLocal(p.x - _v3[0], 0, p.z - _v3[2], _v3); return Math.abs(Math.atan2(_v3[0], _v3[2]) - car.tYaw); };
    const _v3 = [0, 0, 0];
    // 3. a jeep: it comes, stops where it can see you, its gunner stays on the gun, the gun turns to you and fires
    fresh(0, 21);
    const jeep = T.spawnUnit('gunjeep', { x: 46, z: 18 + 2.15, yaw: -Math.PI / 2 });
    const jArr = hold(6, 30, () => jeep.ai.state === 'arrived');
    near = 0; fired = 0;
    hold(6, 8);
    out.jeep = { arrived: jArr, d: +Math.hypot(jeep.x - p.x, jeep.z - p.z).toFixed(1), gunner: !!(jeep.seats[2] && jeep.seats[2].soldier && jeep.seats[2].pose.drive === 0), off: +bearing(jeep).toFixed(2), fired, near, passengerOut: !jeep.seats[1] };
    // the gunner's hands are on the gun's grips
    const gn = jeep.seats[2];
    if (gn) { jeep.turretPoint(0.065, -0.03, -0.33, _v3, true); const hb = gn.bodies[7]; out.jeep.grip = +Math.hypot(hb.px - _v3[0], hb.py - _v3[1], hb.pz - _v3[2]).toFixed(2); }
    // 4. a tank: its crew shut in, the commander up in the hatch; it stops off, the turret turns, the gun fires a shell that bursts
    fresh(0, 21);
    const tank = T.spawnUnit('tank', { x: 52, z: 18 + 2.15, yaw: -Math.PI / 2 });
    const tArr = hold(6, 40, () => tank.ai.state === 'arrived');
    const sh0 = M.stats.shells, b0 = M.stats.booms;
    const shot = hold(6, 14, () => M.stats.booms > b0);
    out.tank = { arrived: tArr, d: +Math.hypot(tank.x - p.x, tank.z - p.z).toFixed(1), crew: tank.seats.map((h) => (!h ? '-' : h.hidden ? 'in' : 'up')).join(','), off: +bearing(tank).toFixed(2), shells: M.stats.shells - sh0, burst: shot >= 0, locked: !T.enter(g.humans.find((h) => !h.officer && !h.isPlayer && !h.car) || p, tank) };
    // its armour: rifle rounds do not go through or do it any harm; a blast or two does
    const hp0 = tank.hp, crew0 = tank.seats.filter((h) => h && h.h.alive).map((h) => h.h.wounds.length).join(',');
    const rr = (a, b) => a + Math.random() * (b - a);
    for (let k = 0; k < 20; k++) { tank.toWorld(rr(-1.2, 1.2), rr(0.6, 1.8), rr(-2.5, 2.5), _v3); W._bullet(p, { id: 'm4a1', rifle: true, power: 1.4, hp: 34, impulse: 4 }, _v3[0] + 8, _v3[1], _v3[2], -1, 0, 0, 1.4, 0); }
    out.armour = { hp: +(hp0 - tank.hp).toFixed(1), crew: tank.seats.filter((h) => h && h.h.alive).map((h) => h.h.wounds.length).join(',') === crew0 };
    T.blast(tank.x + 2.5, tank.y + 1, tank.z, 1, p, null); T.blast(tank.x - 2.5, tank.y + 1, tank.z, 1, p, null);
    out.armour.blast = +(hp0 - tank.hp).toFixed(1);
    // 5. an army truck: two in the cab, six on the benches; it stops near you, and they get down over the tailgate
    fresh(0, 21);
    const truck = T.spawnUnit('armytruck', { x: 46, z: 18 + 2.15, yaw: -Math.PI / 2 });
    out.truck = { aboard: truck.seats.filter((h) => h && h.soldier).length, benches: truck.seats.slice(2).filter((h) => h && h.pose.sit > 0.5).length };
    const kArr = hold(6, 30, () => truck.ai.state === 'arrived');
    // where each one off the benches gets down: behind it, over the tailgate
    const behind = [], un = T.unseat.bind(T);
    T.unseat = (h, raw) => { const seat = h.seat, sp = un(h, raw); if (sp && h.armyTeam && seat >= 2) { truck.toLocal(sp.x, 0, sp.z, _v3); behind.push(_v3[2] < -truck.hl ? 1 : 0); } return sp; };
    const off = hold(6, 10, () => truck.seats.slice(2).every((h) => !h));
    T.unseat = un;
    // and once down, nobody walks through it
    let inside = 0;
    hold(6, 4, () => { for (const h of g.humans) if (h.armyTeam && !h.car && T._inside(truck, h.x, h.z, -0.1)) inside++; });
    out.truck.arrived = kArr; out.truck.off = off; out.truck.down = behind.length; out.truck.back = behind.reduce((a, b) => a + b, 0); out.truck.inside = inside;
    // 6. an attack helicopter: it stands off, its nose on you, the chin gun in bursts and the missiles, which burst
    fresh(0, 21);
    const atk = A.spawn('attack', 0.6);
    near = 0; fired = 0;
    const mi0 = M.stats.missiles, bo0 = M.stats.booms;
    const ran = hold(6, 45, () => M.stats.missiles - mi0 >= 2 && M.stats.booms - bo0 >= 2 && fired >= 8);
    out.attack = { kind: atk.kind, crew: atk.seats.filter((h) => h && h.soldier).length, state: atk.state, ring: +Math.hypot(atk.x - p.x, atk.z - p.z).toFixed(1), fired, near, missiles: M.stats.missiles - mi0, booms: M.stats.booms - bo0, ran };
    // and it is harder to bring down than a police one: the same rounds do it less harm
    const pol = A.spawn('gunner', 2.0);
    const h1 = atk.hp, h2 = pol.hp;
    A.shot(atk, 1, p, atk.x, atk.y, atk.z, true); A.shot(pol, 1, p, pol.x, pol.y, pol.z, true);
    out.attack.tougher = (h1 - atk.hp) < (h2 - pol.hp);
    W._bullet = nb;
    // 7. a helicopter that cannot see you does not follow you: it searches where you were last seen; and it flies forward
    fresh(-54, -54);
    const hl = A.spawn('gunner', 0.3);
    let side = 0;
    hold(3, 20, () => { const fx = Math.sin(hl.yaw), fz = Math.cos(hl.yaw); side = Math.max(side, Math.abs(hl.vx * fz - hl.vz * fx)); return hl.state === 'orbit' && hl.t > 14; });
    // gone somewhere it cannot see you, well out of its sight
    P.lastSeen = { x: p.x, z: p.z, t: g.time };
    const lx = p.x, lz = p.z;
    // (the far corner of the city, out of its reach)
    p.reset(54, 54, 0); g.advance(0.2);
    let toYou = 0, toLast = 0, n = 0;
    for (let i = 0; i < 150; i++) {
      if (P.wanted < 3) P.raise(3, 'test');
      g.advance(0.1);
      const fx = Math.sin(hl.yaw), fz = Math.cos(hl.yaw); side = Math.max(side, Math.abs(hl.vx * fz - hl.vz * fx));
      if (i > 50) { toYou += Math.hypot(hl.x - p.x, hl.z - p.z); toLast += Math.hypot(hl.x - lx, hl.z - lz); n++; }
    }
    out.search = { seen: +hl.seen.toFixed(1), toYou: Math.round(toYou / n), toLast: Math.round(toLast / n), side: +side.toFixed(1) };
    R.update = respond;
    p.h.god = false; p.knock = 1; P.reset(); A.clear(); M.clear();
    g.paused = true;
    return out;
  });
  check('six stars: when enough is held against you; the sixth star fits in the status box, and the admin can set it', r.heat.wanted === 6 && r.stars.boxes === 6 && r.stars.lit === 6 && r.stars.army && r.stars.inside && /,6$/.test(r.admin), JSON.stringify({ ...r.heat, ...r.stars, admin: r.admin }));
  check('at six stars the army comes: soldiers on foot, an army truck, jeeps, an attack helicopter and a tank', r.sent.troops >= 2 && r.sent.trucks >= 1 && r.sent.jeeps >= 1 && r.sent.attack >= 1 && r.sent.tanks >= 1, JSON.stringify(r.sent));
  check('and they fire: machine guns, the tank\'s shells, missiles', r.sent.rounds > 20 && r.sent.shells >= 1 && r.sent.missiles >= 2 && r.sent.booms >= 2, JSON.stringify(r.sent));
  check('a soldier wears medium armour all over (vest, helmet, arms, legs, neck) and carries an AR-15 and a Glock', !!r.soldier && r.soldier.desc === 'a soldier' && r.soldier.armour === 'medium,medium,medium,medium,medium' && r.soldier.kit === 'ar15,glock', JSON.stringify(r.soldier));
  check('at five stars again the attack helicopters leave; when it is over the army goes home', r.five.attack === 0 && r.home.helis === 0 && r.home.units === 0, JSON.stringify({ five: r.five, home: r.home }));
  check('a jeep stops where it can see you; its gunner stays on the gun, hands on its grips, and it turns to you and fires', r.jeep.arrived > 0 && r.jeep.d < 24 && r.jeep.gunner && r.jeep.off < 0.12 && r.jeep.fired >= 6 && r.jeep.near >= 3 && r.jeep.grip < 0.12, JSON.stringify(r.jeep));
  check('a tank: driver and gunner shut in, the commander in the hatch; it stops off, turns its turret to you and fires a shell that bursts', r.tank.arrived > 0 && r.tank.d > 15 && r.tank.d < 34 && r.tank.crew === 'in,in,up' && r.tank.off < 0.06 && r.tank.shells >= 1 && r.tank.burst && r.tank.locked, JSON.stringify(r.tank));
  check('rifle rounds do a tank no harm, and do not get through to its crew; blasts do', r.armour.hp < 2 && r.armour.crew && r.armour.blast > 8, JSON.stringify(r.armour));
  check('an army truck: two in the cab, six on the benches; it stops near you and they get down over the tailgate', r.truck.aboard === 8 && r.truck.benches === 6 && r.truck.arrived > 0 && r.truck.off >= 0 && r.truck.down === 6 && r.truck.back === 6 && r.truck.inside === 0, JSON.stringify(r.truck));
  check('an attack helicopter, crewed by soldiers, stands off and fires its chin gun and its missiles, which burst', r.attack.kind === 'attack' && r.attack.crew === 2 && r.attack.ring > 25 && r.attack.fired >= 8 && r.attack.near >= 2 && r.attack.missiles >= 2 && r.attack.booms >= 2, JSON.stringify(r.attack));
  check('it is armoured: the same rounds do it less harm than a police helicopter', r.attack.tougher);
  check('a helicopter that cannot see you does not follow you: it searches where you were last seen', r.search.seen > 4 && r.search.toLast < 70 && r.search.toYou > r.search.toLast + 40, JSON.stringify(r.search));
  check('it flies forward: it never slides sideways faster than a jog (4 m/s)', r.search.side <= 4.6, JSON.stringify(r.search));
}

/* ------------------- aiming, and shooting from the ground ------------------- */
head('Aiming');
if (want('Aiming')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, P = g.police, out = {};
    const btn = document.querySelector('#btn-aim'), xh = document.querySelector('#crosshair');
    const tap = (k) => { T.press(k); g.advance(1 / 30); T.release(k); g.advance(1 / 30); };
    const fresh = () => { V.stage(); g.settings.cheatCops = true; p.h.god = false; };
    const knock = () => { p.toRagdoll(); for (const b of p.bodies) { b.vx = -2; b.vy = 1; } g.advance(1.2); };
    const fwd = (q) => [2 * (q[0] * q[2] + q[3] * q[1]), 2 * (q[1] * q[2] - q[3] * q[0]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])];
    // 1. the button: up with a gun in your hand, not with your fists or a blade
    fresh();
    out.button = { fists: btn.hidden };
    w.give(p, 'knife', true); g.advance(0.8); out.button.knife = btn.hidden;
    const gun = w.give(p, 'm1911', true); g.advance(1.2); out.button.gun = !btn.hidden;
    // 2. AIM: in over the shoulder, zoomed, and you walk; AIM again and it is off
    const base = g.baseFov, far = g.camDistNow;
    tap('aim'); g.advance(0.6);
    out.on = { aiming: g.aiming, fov: +g.camera.fov.toFixed(1), base: +base.toFixed(1), dist: +g.camDistNow.toFixed(2), far: +far.toFixed(2), lit: btn.classList.contains('on'), xh: xh.classList.contains('aim'), ads: p.pose.ads };
    const x0 = p.x, z0 = p.z;
    __ts.input.move.y = 1; g.advance(1.5); __ts.input.move.y = 0;
    out.on.walked = +Math.hypot(p.x - x0, p.z - z0).toFixed(2);
    g.advance(0.3);
    tap('aim'); g.advance(0.6);
    out.off = { aiming: g.aiming, fov: +g.camera.fov.toFixed(1), lit: btn.classList.contains('on'), xh: xh.classList.contains('aim') };
    // or held: the right mouse button, or Q
    T.press('alt'); g.advance(0.4); out.held = g.aiming; T.release('alt'); g.advance(0.4); out.let = g.aiming;
    // 3. aimed, the rounds go closer to where the crosshair is: 28 shots each way at 25 m
    out.acc = {};
    for (const mode of ['hip', 'aimed']) {
      let hits = 0;
      for (let k = 0; k < 4; k++) {
        p.reset(0, -18, Math.PI / 2); g.camYaw = Math.PI / 2; g.advance(0.3);
        const v = V.still(T.dummy(25)); v.h.tough = 50; g.advance(0.3);
        let n = 0; const vh = v.hit.bind(v); v.hit = (info) => { n++; return vh(info); };
        g.aimToggle = mode === 'aimed';
        for (let i = 0; i < 20; i++) { V.aimAt(v.bodies[2]); g.advance(1 / 30); }
        for (let s = 0; s < 7; s++) { V.aimAt(v.bodies[2]); g.advance(1 / 60); V.aimAt(v.bodies[2]); g.advance(1 / 60); w.cool = 0; w.heat = 0; gun.ammo = 7; const before = n; w.fire(); g.advance(0.05); if (n > before) hits++; }
        g.removeHuman(v);
      }
      out.acc[mode] = hits;
    }
    g.aimToggle = false;
    // 4. knocked down with a gun in your hand: AIM, and the gun comes up from where you lie
    fresh();
    const g19 = w.give(p, 'glock', true); g.advance(1);
    const v = V.still(T.dummy(7)); v.h.tough = 3; g.advance(0.3);
    knock();
    out.down = { state: p.state, conscious: p.h.conscious };
    g.aimToggle = true;
    for (let i = 0; i < 40; i++) { V.aimAt(v.bodies[2]); g.advance(1 / 30); }
    const m = g19.muzzleWorld, c = v.bodies[2], f = fwd(g19.q);
    const tx = c.px - m[0], ty = c.py - m[1], tz = c.pz - m[2], tl = Math.hypot(tx, ty, tz);
    out.down.aiming = g.aiming; out.down.pointing = +((f[0] * tx + f[1] * ty + f[2] * tz) / tl).toFixed(3);
    // the right arm out along the line of the aim, shoulder to hand
    const DA = p.downAim, sh = [0, 0, 0], hd = p.bodies[10];
    if (DA) {
      const cp = Math.cos(DA.pitch), ad = [Math.sin(DA.yaw) * cp, Math.sin(DA.pitch), Math.cos(DA.yaw) * cp];
      p.bodies[2].toWorld(-0.17 * p.scale, 0.14 * p.scale, 0, sh);
      const ux = hd.px - sh[0], uy = hd.py - sh[1], uz = hd.pz - sh[2], ul = Math.hypot(ux, uy, uz) || 1;
      out.down.arm = +((ux * ad[0] + uy * ad[1] + uz * ad[2]) / ul).toFixed(3);
    }
    out.down.fov = +g.camera.fov.toFixed(1);
    // and it shoots
    let hitsN = 0; const vh = v.hit.bind(v); v.hit = (info) => { hitsN++; return vh(info); };
    let shots = 0;
    for (let i = 0; i < 96; i++) { V.aimAt(v.bodies[2]); if (i % 12 === 0) { T.press('attack'); g.advance(1 / 30); T.release('attack'); shots++; } else g.advance(1 / 30); }
    out.down.shots = shots; out.down.fired = 15 - g19.ammo; out.down.hits = hitsN; out.down.still = p.state;
    // AIM off: up you get
    g.aimToggle = false;
    let upAt = -1;
    for (let i = 0; i < 80 && upAt < 0; i++) { g.advance(0.1); if (p.state === 0) upAt = (i + 1) / 10; }
    out.down.upAt = upAt;
    // 5. one pull of the trigger while down, without AIM: the gun comes up and the round goes
    fresh();
    const g2 = w.give(p, 'glock', true); g.advance(1);
    const v2 = V.still(T.dummy(7)); v2.h.tough = 3; g.advance(0.3);
    knock();
    const a0 = g2.ammo;
    V.aimAt(v2.bodies[2]); T.press('attack'); g.advance(1 / 30); T.release('attack');
    let firedAt = -1;
    for (let i = 0; i < 30; i++) { V.aimAt(v2.bodies[2]); g.advance(1 / 30); if (firedAt < 0 && g2.ammo < a0) firedAt = (i + 1) / 30; }
    out.tap = { state: p.state, firedAt: +firedAt.toFixed(2) };
    // 6. a musket from the ground: the pan flashes, then the charge
    fresh();
    const mus = w.give(p, 'musket', true); g.advance(1.5);
    const v3 = V.still(T.dummy(8)); v3.h.tough = 3; g.advance(0.3);
    knock(); g.aimToggle = true;
    for (let i = 0; i < 30; i++) { V.aimAt(v3.bodies[2]); g.advance(1 / 30); }
    let fired = false;
    for (let k = 0; k < 4 && !fired; k++) {
      V.aimAt(v3.bodies[2]); T.press('attack'); g.advance(1 / 30); T.release('attack');
      for (let i = 0; i < 40; i++) { V.aimAt(v3.bodies[2]); g.advance(1 / 30); }
      fired = mus.ammo === 0;
    }
    out.musket = { fired, state: p.state, hurt: v3.h.wounds.length };
    g.aimToggle = false;
    // 7. a police officer knocked down in a gunfight shoots back from the ground
    fresh(); g.settings.cheatCops = false; p.h.god = true;
    const R = P.response, ru = R.update; R.update = () => {};
    const o = g.spawnOfficer(p.x + 9, p.z, -Math.PI / 2); g.advance(0.5);
    P.raise(2, 'test', { x: p.x, z: p.z });
    for (let i = 0; i < 30; i++) g.advance(0.1);
    out.cop = { mode: o.brain.mode, weapon: o.weapon && o.weapon.type };
    const nf = w.npcFire; let downFires = 0, maxUp = 0, doing = '';
    w.npcFire = (h, aim, sk) => { const ok = nf.call(w, h, aim, sk); if (ok && h.state === 2) downFires++; return ok; };
    o.toRagdoll(); for (const b of o.bodies) { b.vx = 1.5; b.vy = 0.5; }
    // (down for up to five and a half seconds, then the getting up)
    for (let i = 0; i < 100; i++) {
      if (P.wanted < 2) P.raise(2, 'test'); P.lastSeen = { x: p.x, z: p.z, t: g.time };
      g.advance(0.1);
      if (o.downAim) { maxUp = Math.max(maxUp, o.downAim.up); doing = o.mind.doing; }
      if (i > 20 && o.state === 0 && !o.downAim) break;
    }
    w.npcFire = nf; R.update = ru;
    out.cop.down = { fires: downFires, up: +maxUp.toFixed(2), doing, after: o.state };
    // 8. so does anybody with a gun who has been hurt by somebody, and is down
    fresh(); p.h.god = true;
    const civ = g.spawnHuman(p.x + 8, p.z, -Math.PI / 2);
    w.give(civ, 'glock', true); g.advance(0.5);
    w.give(p, 'm1911', true); g.advance(1);
    // shot (until a round goes in), and put on the ground there and then
    for (let s = 0; s < 5 && !civ.h.wounds.some((x) => x.type === 'gunshot'); s++) { V.aimAt(civ.bodies[12]); g.advance(1 / 30); w.cool = 0; w.fire(); g.advance(0.15); }
    out.civHurt = civ.h.wounds.some((x) => x.type === 'gunshot');
    let civFires = 0, koAt = -1, koFires = 0, koAim = null;
    w.npcFire = (h, aim, sk) => { const ok = nf.call(w, h, aim, sk); if (ok && h === civ && h.state === 2) { if (koAt < 0) civFires++; else koFires++; } return ok; };
    if (civ.state !== 2) { civ.toRagdoll(); for (const b of civ.bodies) { b.vx = 1.5; b.vy = 0.5; } }
    for (let i = 0; i < 60; i++) {
      g.advance(0.1);
      // then knocked out cold where they lie: the gun goes down with the arm, and no more rounds
      if (koAt < 0 && civFires >= 2) { koAt = i; civ.h.ko = 8; }
      if (koAt >= 0 && i === koAt + 4) koAim = !!civ.downAim;
    }
    w.npcFire = nf;
    out.civ = { hurt: out.civHurt, fires: civFires, alive: civ.h.alive, ko: { at: koAt, aim: koAim, fires: koFires, awake: civ.h.conscious } };
    p.h.god = false; P.reset(); g.settings.cheatCops = false;
    g.paused = true;
    return out;
  });
  check('a gun in your hand puts an AIM button up (fists and blades do not)', r.button.fists && r.button.knife && r.button.gun, JSON.stringify(r.button));
  check('AIM: the view closes in over your shoulder and zooms, the AIM button lit and the crosshair tight; the gun up to the eye', r.on.aiming && r.on.fov < r.on.base * 0.75 && r.on.dist < r.on.far - 1 && r.on.lit && r.on.xh && r.on.ads === 1, JSON.stringify(r.on));
  check('aiming, you walk rather than run', r.on.walked > 0.8 && r.on.walked < 3.2, `${r.on.walked} m in 1.5 s`);
  check('AIM again and it is off; or hold the right mouse button (or Q) to aim only while it is held', !r.off.aiming && Math.abs(r.off.fov - r.on.base) < 1 && !r.off.lit && !r.off.xh && r.held && !r.let, JSON.stringify({ off: r.off, held: r.held, let: r.let }));
  check('aimed shots go closer to the crosshair than shots from the hip', r.acc.aimed >= 22 && r.acc.aimed > r.acc.hip, `at 25 m: ${r.acc.hip} of 28 from the hip, ${r.acc.aimed} of 28 aimed`);
  check('knocked down with a gun, AIM brings it up from where you lie, pointed at the crosshair', r.down.state === 2 && r.down.aiming && r.down.pointing > 0.97 && r.down.arm > 0.8, JSON.stringify(r.down));
  check('and it shoots from the ground, and hits; you stay down while you aim, and get up when you stop', r.down.fired === r.down.shots && r.down.hits >= 6 && r.down.still === 2 && r.down.upAt > 0 && r.down.upAt < 5, JSON.stringify(r.down));
  check('one pull of the trigger while you are down: the gun comes up and the round goes', r.tap.state === 2 && r.tap.firedAt > 0 && r.tap.firedAt < 0.5, JSON.stringify(r.tap));
  check('a musket from the ground: a flash in the pan, then the charge', r.musket.fired && r.musket.state === 2 && r.musket.hurt >= 1, JSON.stringify(r.musket));
  check('a police officer knocked down in a gunfight shoots back from the ground, then gets up', r.cop.mode === 'engage' && r.cop.down.fires >= 2 && r.cop.down.up > 0.6 && /from the ground/.test(r.cop.down.doing) && r.cop.down.after === 0, JSON.stringify(r.cop));
  check('so does anyone else with a gun who is down and has been hurt by somebody', r.civ.fires >= 2, JSON.stringify(r.civ));
  check('knocked out cold while they are at it, the gun goes down and stops', r.civ.ko.at >= 0 && r.civ.ko.aim === false && r.civ.ko.fires === 0 && !r.civ.ko.awake, JSON.stringify(r.civ.ko));
}

/* -------------------- the HUD: the status box, and the top of the screen -------------------- */
head('HUD layout');
if (want('HUD layout')) {
  // what is up top on a page, and whether any of it spills or sits on something else
  const layout = () => {
    const g = __game, p = g.player, W = g.weapons;
    for (const id of ['m1911', 'glock', 'ak47', 'knife', 'bow']) W.give(p, id, false);
    W.give(p, 'm4a1', true);
    g.settings.cheatCops = false; g.police.setWanted(5);
    g.paused = false; g.advance(0.6); g.paused = true;
    __ts.ui.toast('A message, to see where it goes');
    const rect = (e) => { const b = e.getBoundingClientRect(); return { id: e.id || e.textContent, l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const ov = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
    const V = rect(document.querySelector('#vitals'));
    let spill = 0;
    for (const el of document.querySelectorAll('#vitals .vbar, #vitals .stars b, #vitals i')) { const b = el.getBoundingClientRect(); spill = Math.max(spill, b.right - V.r + 1, V.l + 1 - b.left); }
    const hbs = [...document.querySelectorAll('#topbar .hb')].filter((e) => e.offsetParent).map(rect);
    const chips = [...document.querySelectorAll('#weapon-bar > *')].map(rect);
    const toast = rect(document.querySelector('#toast'));
    const clash = [];
    for (const a of [...hbs, ...chips]) {
      if (a.l < 0 || a.r > innerWidth + 0.5) clash.push(a.id + ' off the screen');
      if (ov(a, V)) clash.push(a.id + ' on the box');
      if (ov(a, toast)) clash.push(a.id + ' under the message');
      for (const b of [...hbs, ...chips]) if (a !== b && a.id < b.id && ov(a, b)) clash.push(a.id + ' on ' + b.id);
    }
    const lit = document.querySelectorAll('#wanted .stars b.on').length;
    g.police.reset(); g.weapons.dropFrom(p, true); for (const it of W.items.slice()) W.remove(it);
    return { spill: +spill.toFixed(1), lit, box: Math.round(V.r - V.l), buttons: hbs.length, chips: chips.length, clash };
  };
  await run((fn) => { window.__lay = eval('(' + fn + ')'); }, layout.toString());
  const wide = await run(() => { V.stage(); return window.__lay(); });
  check('five stars and three bars, all inside the status box (the admin, all five stars lit)', wide.spill <= 0 && wide.lit === 5, JSON.stringify(wide));
  check('across the top, nothing on anything else, the weapons in the room between the buttons, the message below them', wide.clash.length === 0, wide.clash.join(', '));
  // a phone held upright, the user's size and a small one
  for (const [w, h] of [[412, 915], [360, 740]]) {
    const ph = await play({ width: w, height: h, touch: true });
    const r = await ph.ev(async (fn) => {
      const a = window.__ts.auth; await a.ready;
      let rr = await a.signIn({ email: 'admin@test.invalid', password: 'admin-pass-1' });
      if (rr.error) rr = await a.signUp({ email: 'admin@test.invalid', password: 'admin-pass-1', confirm: 'admin-pass-1', name: 'Admin' });
      const g = window.__game; g.paused = false; T.clear(); g.advance(0.3); g.paused = true;
      window.V = { stage() {} };
      return eval('(' + fn + ')')();
    }, layout.toString());
    await ph.close();
    check(`on a ${w} x ${h} phone, upright: the box holds its stars and bars, every button is on the screen, and nothing is on anything else`, r.spill <= 0 && r.lit === 5 && r.buttons === 8 && r.clash.length === 0, JSON.stringify(r));
  }
}

/* ------------------------------- slow motion ------------------------------- */
head('Slow motion');
if (want('Slow motion')) {
  const r = await run(() => {
    const g = __game, p = g.player, out = {};
    V.stage(); g.settings.cheatCops = true;
    const btn = document.querySelector('#btn-slow'), pause = document.querySelector('#btn-pause').getBoundingClientRect(), sb = btn.getBoundingClientRect();
    out.place = { under: sb.top > pause.bottom, right: Math.abs(sb.right - pause.right) < 2, shown: !btn.hidden };
    // a crate dropped from six metres, and somebody walking along: how far each gets in half a second of real time
    const trial = () => {
      const c = g.spawnCrate(p.x + 3, 6, p.z + 2);
      const v = V.still(g.spawnHuman(p.x + 2, p.z - 3, Math.PI / 2));
      g.advance(0.05);
      const y0 = c.body.py, x0 = v.x, t0 = g.time;
      for (let i = 0; i < 30; i++) { v.intent.mx = 1; v.intent.mz = 0; v.intent.run = false; g.advance(1 / 60); }
      const res = { fell: +(y0 - c.body.py).toFixed(2), walked: +(v.x - x0).toFixed(2), time: +(g.time - t0).toFixed(3) };
      g.removeProp(c); g.removeHuman(v);
      return res;
    };
    out.normal = trial();
    btn.click();
    out.on = { lit: btn.classList.contains('on'), pressed: btn.getAttribute('aria-pressed'), said: document.querySelector('#toast').textContent };
    g.advance(1);
    out.on.scale = +g.timeScale.toFixed(3); out.on.tint = +document.querySelector('#slowfx').style.opacity;
    out.slow = trial();
    // looking about is not slowed
    const y0 = g.camYaw; __ts.input.look.x += 0.4; g.advance(1 / 60); out.look = +(y0 - g.camYaw).toFixed(3);
    // and 0 turns it off again
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit0', key: '0' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Digit0', key: '0' }));
    g.advance(1);
    out.off = { on: g.slowmo, scale: +g.timeScale.toFixed(3), lit: btn.classList.contains('on'), said: document.querySelector('#toast').textContent };
    out.back = trial();
    g.setSlowmo(false); g.advance(0.5);
    g.paused = true;
    return out;
  });
  check('SLOWMO sits under PAUSE', r.place.under && r.place.right && r.place.shown, JSON.stringify(r.place));
  check('SLOWMO: everything runs at under a third of its speed, eased in, the edges of the picture tinted', r.on.lit && r.on.pressed === 'true' && r.on.said === 'Slow motion' && Math.abs(r.on.scale - 0.3) < 0.02 && r.on.tint > 0.95, JSON.stringify(r.on));
  check('a falling crate, a walking man and the clock all slowed', r.slow.time < r.normal.time * 0.35 && r.slow.fell < r.normal.fell * 0.25 && r.slow.walked < r.normal.walked * 0.4, `in half a real second: ${JSON.stringify(r.normal)} normally, ${JSON.stringify(r.slow)} slowed`);
  check('looking about is not slowed', Math.abs(r.look - 0.4) < 0.01, `${r.look} rad for 0.4 of look`);
  check('again (or 0) and it eases back to normal', !r.off.on && r.off.scale === 1 && !r.off.lit && r.off.said === 'Normal speed' && Math.abs(r.back.time - r.normal.time) < 0.01, JSON.stringify(r.off));
}

/* ------------------------- knocked down by gunfire ------------------------- */
head('Knockdowns');
if (want('Knockdowns')) {
  const r = await run(() => {
    const g = __game, p = g.player, w = g.weapons, out = {};
    V.stage(); g.settings.cheatCops = true;
    // what goes into knocking somebody over: a round, and a punch
    const v = V.still(T.dummy(1.0)); v.h.tough = 20; g.advance(0.4);
    const gives = []; const rc = v.react.bind(v); v.react = (f, dx, dz, rep, part, give = 1) => { gives.push(give); return rc(f, dx, dz, rep, part, give); };
    w.attack(0); g.advance(0.6);
    const punch = gives.slice();
    gives.length = 0;
    const it = w.give(p, 'm1911', false), d = it.def; w.remove(it);
    const c = v.bodies[1], ux = c.px - p.x, uy = c.py - 1.2, uz = c.pz - p.z, ul = Math.hypot(ux, uy, uz);
    w._bullet(p, d, p.x, 1.2, p.z, ux / ul, uy / ul, uz / ul, d.power, 0); g.advance(0.2);
    out.give = { punch, round: gives.slice() };
    g.removeHuman(v);
    // the same force: from a blow it puts a fresh, steady man down; from a gun it staggers him
    const fresh = () => { const h = V.still(T.dummy(2)); g.advance(0.5); return h; };
    const a = fresh(); a.react(75, 1, 0, null, 2, 1); out.blow = a.state; g.removeHuman(a);
    const b = fresh(); b.react(75, 1, 0, null, 2, out.give.round[0] || 0.8); out.shot = b.state; g.advance(1.5); out.shotLater = b.state; g.removeHuman(b);
    // and a round still staggers somebody as readily as before
    const e = fresh(); e.react(30, 1, 0, null, 2, out.give.round[0] || 0.8); out.light = e.state; g.removeHuman(e);
    g.paused = true;
    return out;
  });
  check('a round takes less out of somebody\'s balance than a blow does', r.give.punch.length > 0 && r.give.punch.every((x) => x === 1) && r.give.round.length > 0 && r.give.round.every((x) => x > 0.7 && x < 0.9), JSON.stringify(r.give));
  check('the same force that drops a man from a blow only staggers him from a gun, and he stays up', r.blow === 2 && r.shot === 1 && r.shotLater !== 2, JSON.stringify(r));
  check('a round still staggers as readily as before', r.light === 1, JSON.stringify(r));
}

head('Special abilities');
if (want('Special abilities')) {
  await run(async () => { await V.admin(); V.stage(); __game.paused = false; __game.powers.forget(); });
  await t.page.click('#btn-abilities');
  const menu = await run(() => {
    const a = document.querySelector('#btn-abilities').getBoundingClientRect(), b = document.querySelector('#btn-menu').getBoundingClientRect();
    return { open: !document.querySelector('#abilities').hidden, beside: Math.abs(a.top - b.top) < 4 && a.left > b.left && a.left - b.right < 20,
      tempest: !!document.querySelector('#abilities [data-ability="tempest"]'), fruit: !!document.querySelector('#abilities .item.fruit') };
  });
  await t.page.click('#abilities [data-ability="tempest"]');
  const r = await run(() => {
    const g = __game, p = g.player, P = g.powers, out = {};
    out.power = !document.querySelector('#btn-power').hidden && document.querySelector('#power-label').textContent === 'TEMPEST' && document.querySelector('#abilities').hidden;
    const dummy = (d, side = 0) => { const h = V.still(g.spawnHuman(p.x + d, p.z + side, -Math.PI / 2)); h.h.tough = 1; g.advance(0.3); return h; };
    const fresh = () => { V.stage(); g.paused = false; P.clear(); for (const k in P.cool) P.cool[k] = 0; };
    const holes = (h) => h.h.wounds.filter((w) => w.type === 'gunshot').length;
    const alight = (h) => !!(h.fire && Array.from(h.fire).some((v) => v > 0)) || h.h.burns.some((b) => b > 0);
    // Tempest Kick needs no fruit
    fresh();
    let h = dummy(6); g.camPitch = -0.02;
    out.tempestUsed = P.use('tempest'); g.advance(0.45);
    out.slashFlying = P.shots.some((o) => o.kind === 'slash');
    g.advance(1.2);
    out.tempestCut = h.h.wounds.some((w) => w.type === 'slash' || w.type === 'cut' || w.type === 'stump');
    out.fruitLocked = !P.use('finger');
    // the fruit
    fresh();
    out.eating = P.eat(); g.advance(1.0); out.handUp = !!(p.reachT[0] && p.reachT[0].eat);
    g.advance(2); out.fruit = P.fruit; out.label = document.querySelector('#power-label').textContent;
    // Finger Pistol
    fresh(); h = dummy(1.15);
    P.use('finger'); g.advance(0.12); out.pointing = p.point[1] > 0.5 || p.point[0] > 0.5; g.advance(0.8);
    out.fingerHole = holes(h) >= 1;
    // Leo's Flame
    fresh(); h = dummy(8);
    const fb0 = P.stats.fireballs, fh0 = P.stats.fireHits;
    P.use('flame'); g.advance(3);
    out.fireballs = P.stats.fireballs - fb0; out.fireHits = P.stats.fireHits - fh0; out.alight = alight(h);
    // Swirling Kick
    fresh(); h = dummy(7); g.camPitch = -0.02;
    const b0 = P.stats.bursts;
    P.use('swirl'); g.advance(0.6); out.ring = P.shots.some((o) => o.kind === 'ring'); g.advance(1.2);
    out.burst = P.stats.bursts - b0; out.swirlDown = T.state(h) !== 'ANIM'; out.swirlFire = alight(h);
    // Leopard Leap
    fresh(); h = dummy(4.2);
    const l0 = P.stats.leapHits;
    P.use('leap'); g.advance(0.2); out.airborne = !p.grounded; g.advance(1.2);
    out.leapHit = P.stats.leapHits - l0; out.leapHoles = holes(h);
    // Hybrid
    fresh(); h = dummy(1.0);
    P.use('hybrid'); g.advance(0.5);
    out.hybrid = P.form === 'hybrid' && p.coat != null && p.claws && p.beast && p.anim.speedUp > 1 && p.powerMul > 1;
    const cut = (w) => w.type === 'slash' || w.type === 'cut';
    for (let i = 0; i < 4 && !h.h.wounds.some(cut); i++) { g.weapons.attack(i % 3); g.advance(0.6); }
    out.clawed = h.h.wounds.some(cut);
    out.hybridWounds = h.h.wounds.map((w) => w.type).join(',') + ' d=' + Math.hypot(h.x - p.x, h.z - p.z).toFixed(2) + ' ' + T.state(h);
    P.cool.hybrid = 0; P.use('hybrid'); g.advance(0.3);
    out.hybridOff = !P.form && p.coat == null && !p.claws && p.powerMul === 1;
    // Full Leopard, with somebody watching
    fresh(); h = dummy(7);
    const w = V.still(g.spawnHuman(p.x + 2, p.z + 6, Math.PI)); g.advance(0.3);
    P.use('leopard'); g.advance(0.4);
    out.leopard = P.form === 'leopard' && p.hidden;
    __ts.input.move.y = 1; let mauled = false, top = 0;
    for (let i = 0; i < 40 && !mauled; i++) { g.advance(0.05); top = Math.max(top, p.speed); mauled = !!P.maul; }
    __ts.input.move.y = 0;
    out.leopardSpeed = top; out.mauled = mauled;
    g.advance(2.2);
    out.bitten = h.h.wounds.filter((x) => x.type === 'stab' || x.type === 'slash' || x.type === 'cut').length;
    out.turnedBack = !P.form && !p.hidden;
    out.seen = w.mind.memory.some((m) => m.kind === 'power');
    g.paused = true;
    return out;
  });
  check('an ABILITIES button beside SPAWN opens the abilities menu', menu.open && menu.beside && menu.tempest && menu.fruit, JSON.stringify(menu));
  check('choosing an ability puts it on the POWER button', r.power);
  check('Tempest Kick: a green slash flies off the kick and cuts whoever it reaches', r.tempestUsed && r.slashFlying && r.tempestCut);
  check('the fruit\u2019s abilities need the fruit', r.fruitLocked);
  check('eating the Cat-Cat Fruit: the hand goes to the mouth, and its powers are yours', r.eating && r.handUp && r.fruit, `power button "${r.label}"`);
  check('Finger Pistol: a straight finger, and a hole like a round\u2019s', r.pointing && r.fingerHole);
  check('Leo\u2019s Flame: five fireballs at the nearest person, who catches fire', r.fireballs === 5 && r.fireHits >= 3 && r.alight, `${r.fireballs} thrown, ${r.fireHits} hit`);
  check('Swirling Kick: a ring of air flies out and bursts into flame', r.ring && r.burst >= 1 && r.swirlDown && r.swirlFire);
  check('Leopard Leap: a bound, and a finger from each hand into whoever it lands on', r.airborne && r.leapHit >= 1 && r.leapHoles >= 2, `${r.leapHoles} holes`);
  check('Hybrid: fur, claws, a leopard\u2019s head; harder and faster; punches become claws; and back again', r.hybrid && r.clawed && r.hybridOff, `form ${r.hybrid}, clawed ${r.clawed}, back ${r.hybridOff}, wounds ${r.hybridWounds}`);
  check('Full Leopard: fast on all fours; pounces on whoever it runs into, mauls them, turns back', r.leopard && r.leopardSpeed > 6 && r.mauled && r.bitten >= 3 && r.turnedBack, `top speed ${r.leopardSpeed.toFixed(1)} m/s, ${r.bitten} bites and rakes`);
  check('somebody watching remembers it', r.seen);
}

/* ------------------------------ the hybrid's suit ------------------------------ */
head('Hybrid suit');
if (want('Hybrid suit')) {
  await run(() => V.admin());
  const r = await run(() => {
    V.stage();
    const g = __game, p = g.player, P = g.powers, bx = g.boxes, out = {};
    P.fruit = true; for (const k in P.cool) P.cool[k] = 0;
    const s0 = p.scale, tough0 = p.h.tough, head0 = p.bodies[4].py - p.y;
    P.use('hybrid'); g.advance(0.6);
    const H = P.hyb, hd = p.bodies[4];
    const vis = (i) => bx.m[i * 16 + 15] === 1;
    const col = (i) => [bx.c[i * 3], bx.c[i * 3 + 1], bx.c[i * 3 + 2]];
    const band = col(H.hat.band), crown = col(H.hat.crown), chest = col(p.inst[2]);
    out.hat = vis(H.hat.brim) && vis(H.hat.crown) && vis(H.hat.band) && bx.m[H.hat.crown * 16 + 13] > hd.py;
    out.band = band[0] > 0.3 && band[0] > band[1] * 3 && band[0] > band[2] * 3;   // red (colours are kept linear)
    out.black = crown.every((v) => v < 0.12) && chest.every((v) => v < 0.15);
    out.shirt = vis(H.suit.shirt) && vis(H.suit.tie);
    out.bigger = p.scale / s0; out.taller = (p.bodies[4].py - p.y) / head0;
    out.tougher = p.h.tough / tough0; out.sturdy = p.sturdy;
    // a shove that floors anybody else leaves the hybrid on its feet
    p.react(70, 1, 0, null); g.advance(0.4); out.standing = T.state(p) !== 'RAGDOLL';
    P.cool.hybrid = 0; P.use('hybrid'); g.advance(0.4);
    out.back = Math.abs(p.scale - s0) < 1e-6 && p.h.tough === tough0 && p.sturdy === 1 && !vis(H.hat.band) && p.coat == null;
    g.paused = true;
    return out;
  });
  check('Hybrid wears a black suit (white shirt, black tie) and a black top hat with a red band', r.hat && r.band && r.black && r.shirt, JSON.stringify({ hat: r.hat, band: r.band, black: r.black, shirt: r.shirt }));
  check('Hybrid is bigger and far tougher, and a hard shove does not floor it', r.bigger > 1.25 && r.taller > 1.25 && r.tougher > 2.5 && r.sturdy > 2 && r.standing, `size x${r.bigger.toFixed(2)}, height x${r.taller.toFixed(2)}, toughness x${r.tougher.toFixed(2)}, standing ${r.standing}`);
  check('turning back undoes all of it', r.back);
}

/* -------------------------------- cloth tearing -------------------------------- */
head('Cloth tearing');
if (want('Cloth tearing')) {
  const r = await run(() => {
    V.stage();
    const g = __game, p = g.player, out = {};
    const v = V.still(g.spawnHuman(p.x + 3, p.z, -Math.PI / 2)); v.h.tough = 25; v.sturdy = 50;
    g.advance(0.5);
    const hitAt = (part, type, lx, ly, power = 1, extra = {}) => {
      const b = v.bodies[part], pt = [0, 0, 0], dir = [0, 0, 0];
      b.toWorld(lx, ly, b.hz, pt); b.dirToWorld(0, 0, -1, dir);
      return v.hit({ part, type, power, point: pt, dir, normal: [0, 0, 1], impulse: 0.1, attacker: p, weapon: type === 'bullet' ? 'm1911' : type === 'cut' ? 'knife' : 'fists', hp: 30, through: 0, ...extra });
    };
    const tears = (part, rip) => g.gore.bDecals.filter((d) => d.human === v && d.tear && (part == null || d.part === part) && (rip == null || !!d.rip === rip)).length;
    const scraps0 = g.gore.stats.scraps || 0;
    out.clothed = v.clothed[2] && v.clothed[1];
    // a round through the shirt
    hitAt(2, 'bullet', 0.06, 0.05); out.shot = tears(2, false); out.scraps = (g.gore.stats.scraps || 0) - scraps0;
    // a knife across the belly: a long slit
    hitAt(1, 'cut', 0.02, 0.02, 1.6); out.slit = tears(1, true);
    // light taps do nothing to the cloth; hard punches tear it
    const before = tears(1);
    for (let i = 0; i < 4; i++) hitAt(1, 'blunt', -0.05 + i * 0.01, -0.03, 0.35);
    out.taps = tears(1) - before;
    for (let i = 0; i < 4; i++) hitAt(1, 'blunt', -0.05 + i * 0.01, -0.03, 2.4);
    out.punched = tears(1) - before;
    // what shows through a hole is the skin under it
    const d = g.gore.bDecals.find((x) => x.human === v && x.tear), sk = v.skinHex();
    const c = g.gore.body.mesh.geometry.attributes.color, tint = c ? [c.array[d.quad * 16], c.array[d.quad * 16 + 1], c.array[d.quad * 16 + 2]] : null;
    // (colours are kept linear)
    const lin = (u) => (u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4));
    out.tint = tint && tint.map((x) => +x.toFixed(3)); out.skin = [((sk >> 16) & 255) / 255, ((sk >> 8) & 255) / 255, (sk & 255) / 255].map((x) => +lin(x).toFixed(3));
    // round after round through one sleeve: it goes, and the arm is bare
    const sleeve = v.cloth[8];
    for (let i = 0; i < 6 && v.cloth[8] >= 0; i++) hitAt(8, 'bullet', 0, 0.06 - i * 0.03);
    out.sleeveGone = sleeve >= 0 && v.cloth[8] < 0 && !v.clothed[8] && !!(v.stripped & (1 << 8)) && v.cloth[9] < 0;
    // bare skin has nothing to tear
    const h0 = tears(4);
    hitAt(4, 'blunt', 0, 0, 2.4); out.headTears = tears(4) - h0;
    // and with Infinite HP not even the clothes are marked
    g.settings.cheatHp = true; const me = g.respawn(false); g.advance(0.3);
    const b = me.bodies[2], pt = [0, 0, 0], dir = [0, 0, 0];
    b.toWorld(0.03, 0.04, b.hz, pt); b.dirToWorld(0, 0, -1, dir);
    me.hit({ part: 2, type: 'bullet', power: 1.2, point: pt, dir, normal: [0, 0, 1], impulse: 0.1, weapon: 'm1911', hp: 30, through: 0 });
    out.god = { on: me.h.god, tears: g.gore.bDecals.filter((x) => x.human === me && x.tear).length };
    g.settings.cheatHp = false; g.respawn(false);
    g.advance(0.5); g.paused = true;
    return out;
  });
  check('a round through clothing leaves a ragged hole, and threads fly off it', r.clothed && r.shot >= 1 && r.scraps >= 2, JSON.stringify(r));
  check('a blade slits it', r.slit >= 1);
  check('a light tap does not tear cloth; hard punches do', r.taps === 0 && r.punched >= 2, `taps ${r.taps}, punches ${r.punched}`);
  check('the skin shows through the holes', r.tint && r.tint.every((x, i) => Math.abs(x - r.skin[i]) < 0.02), `${r.tint} vs ${r.skin}`);
  check('a sleeve shot through enough times is torn away, and the arm is bare', r.sleeveGone);
  check('bare skin does not tear', r.headTears === 0);
  check('with Infinite HP not even your clothes are marked', r.god.on && r.god.tears === 0, JSON.stringify(r.god));
}

/* ------------------------------------ the Hulk ------------------------------------ */
head('Hulk');
if (want('Hulk')) {
  await run(() => V.admin());
  const r = await run(() => {
    V.stage();
    const g = __game, p = g.player, P = g.powers, out = {};
    const still = (dx, dz, yaw = -Math.PI / 2) => { const h = V.still(g.spawnHuman(p.x + dx, p.z + dz, yaw)); h.h.tough = 1; return h; };
    const cool = () => { for (const k in P.cool) P.cool[k] = 0; };
    out.locked = !P.use('hulkPunch');
    const s0 = p.scale, t0 = p.h.tough, pants = p.cloth[0], scraps0 = g.gore.stats.scraps || 0;
    // the key: 6
    __ts.input.onAbilityKey('6'); g.advance(0.6);
    out.form = P.form; out.size = p.scale / s0; out.tough = p.h.tough / t0; out.sturdy = p.sturdy;
    out.green = p.coat && p.coat[2] === 0x5d9b3b && p.coat[4] === 0x5d9b3b; out.trousers = p.coat && p.coat[0] === (pants >= 0 ? pants : 0x2f3644);
    out.broad = p.brawn && p.brawn[2] > 1.3 && p.brawn[5] > 1.4 && p.brawn[4] < 1.1;
    out.burst = (g.gore.stats.scraps || 0) - scraps0;
    out.split = g.gore.bDecals.filter((d) => d.human === p && d.tear && (d.part === 11 || d.part === 12 || d.part === 14 || d.part === 15)).length;
    out.label = document.querySelector('#abilities-body') ? true : true;
    p.react(90, 1, 0, null); g.advance(0.4); out.standing = T.state(p) !== 'RAGDOLL';
    // HULK PUNCH (7): whoever it lands on goes flying
    let h = still(1.6, 0); g.advance(0.3); cool();
    const x0 = h.x;
    __ts.input.onAbilityKey('7'); g.advance(1.4);
    out.punch = { flung: +Math.hypot(h.x - x0, h.z - p.z).toFixed(1), st: T.state(h), hurt: h.h.wounds.length };
    // HULK SMASH (8), a tap: everybody near is thrown off their feet; far off, nobody
    V.stage(); P.use('hulk'); g.advance(0.6);
    const near = [still(2, 0), still(0, 2.5), still(-3, 0)], far = still(10, 0);
    g.advance(0.3); cool();
    const cr0 = g.gore.stats.craters || 0;
    out.tap = P.use('hulkSmash'); g.advance(0.8);
    out.smashDown = near.filter((x) => T.state(x) === 'RAGDOLL').length; out.farUp = T.state(far) !== 'RAGDOLL'; out.crater = (g.gore.stats.craters || 0) - cr0;
    // held: a leap, and the smash on top of whoever is nearest
    V.stage(); P.use('hulk'); g.advance(0.6);
    h = still(13, 3); g.advance(0.3); cool();
    const sh0 = P.stats.smashHits;
    P.use('hulkSmash', 'hold');
    let top = p.y, flew = false;
    for (let i = 0; i < 70; i++) { g.advance(0.05); top = Math.max(top, p.y); if (P.smash && P.smash.leap) flew = true; if (flew && !P.smash) break; }
    out.leap = { flew, top: +top.toFixed(2), landed: !P.smash, gap: +Math.hypot(h.x - p.x, h.z - p.z).toFixed(2), hit: P.stats.smashHits - sh0, st: T.state(h) };
    // ROCK THROW (9): out of the ground, up overhead, and at whoever is in the sights
    V.stage(); P.use('hulk'); g.advance(0.6); cool();
    P.choose('rock');
    __ts.input.onAbilityKey('9'); g.advance(1.2);
    const C = P.carry;
    out.rock = { held: !!C && C.kind === 'rock' && C.phase === 'hold', over: C ? +(C.body.py - p.bodies[4].py).toFixed(2) : null, label: document.querySelector('#power-label').textContent };
    h = still(11, 0); g.advance(0.3);
    V.aimAt(h.bodies[2]);
    __ts.input.onAbilityKey('9'); g.advance(2.0);
    out.thrown = { gone: !P.carry, st: T.state(h), hurt: h.h.wounds.length, rocks: g.props.filter((o) => o.kind === 'rock').length };
    // next to a car: the car instead
    V.stage(); P.use('hulk'); g.advance(0.6); cool();
    const car = g.traffic._make('sedan', 0x2a6fb0); car.x = p.x + 3.2; car.z = p.z; car.yaw = 0; car.y = 0; car.mode = 'parked'; car.hand = 1; car.place(0);
    g.advance(0.3);
    P.use('rock'); g.advance(1.2);
    out.car = { held: !!P.carry && P.carry.kind === 'car' && car.carried === p, over: +(car.body.py - p.bodies[4].py).toFixed(2) };
    g.camYaw = Math.PI / 2; g.camPitch = -0.05;
    const cx = car.body.px;
    P.use('rock'); g.advance(2.5);
    out.carThrown = { wreck: car.wreck, far: +(car.body.px - cx).toFixed(1), loose: !car.carried && !car.body.kinematic };
    // and back to a person
    cool(); P.use('hulk'); g.advance(0.5);
    out.back = { form: P.form, size: +(p.scale / s0).toFixed(3), coat: p.coat, brawn: p.brawn, tatters: g.gore.bDecals.filter((d) => d.human === p && d.tear).length };
    g.paused = true;
    return out;
  });
  check('the Hulk’s moves need the Hulk', r.locked);
  check('HULK TRANSFORM (6): half as big again, five times as tough, green, broad in the chest and arms, the trousers kept', r.form === 'hulk' && r.size > 1.4 && r.tough > 4.9 && r.green && r.trousers && r.broad, JSON.stringify({ size: r.size, tough: r.tough, green: r.green, trousers: r.trousers, broad: r.broad }));
  check('the shirt and the shoes burst off in pieces, the trousers split down the legs', r.burst >= 8 && r.split >= 4, `${r.burst} scraps, ${r.split} splits`);
  check('a shove that floors anybody else leaves the Hulk standing', r.standing);
  check('HULK PUNCH (7): whoever it lands on is knocked flying', r.punch.flung > 5 && r.punch.st === 'RAGDOLL' && r.punch.hurt > 0, JSON.stringify(r.punch));
  check('HULK SMASH (8), tapped: the ground breaks and everybody near is thrown off their feet; further off, nobody', r.tap && r.smashDown === 3 && r.farUp && r.crater >= 1, `${r.smashDown} of 3 down, far one standing ${r.farUp}`);
  check('HULK SMASH, held: a leap at the nearest person, and the smash on top of them', r.leap.flew && r.leap.top > 2 && r.leap.landed && r.leap.gap < 2.6 && r.leap.hit >= 1 && r.leap.st === 'RAGDOLL', JSON.stringify(r.leap));
  check('ROCK THROW (9): a rock pulled out of the ground and held overhead; POWER says THROW', r.rock.held && r.rock.over > 0.4 && r.rock.label === 'THROW', JSON.stringify(r.rock));
  check('pressed again, the rock is thrown, and comes down on whoever was in the sights', r.thrown.gone && r.thrown.st === 'RAGDOLL' && r.thrown.hurt > 0, JSON.stringify(r.thrown));
  check('next to a car, ROCK THROW picks up the car instead, and throws it', r.car.held && r.car.over > 0.5 && r.carThrown.wreck && r.carThrown.loose && r.carThrown.far > 6, JSON.stringify({ ...r.car, ...r.carThrown }));
  check('turning back: the size they were, their own colours, their clothes in tatters', !r.back.form && Math.abs(r.back.size - 1) < 1e-3 && r.back.coat == null && r.back.brawn == null && r.back.tatters >= 3, JSON.stringify(r.back));
}

/* ---------------------------------- accounts ---------------------------------- */
head('Accounts');
if (want('Accounts')) {
  const r = await run(async () => {
    const a = __ts.auth, out = {};
    a.signOut();
    const up = await a.signUp({ email: 'Some.Body+games@Gmail.com', password: 'pass-word-1', confirm: 'pass-word-1', name: 'Somebody' });
    out.up = !!up.ok; out.name = a.name; out.hint = a.hint; out.notAdmin = !a.admin;
    // what is kept: neither the address nor the password, as typed
    const kept = JSON.stringify(localStorage);
    out.noAddress = !/some\.?body[^"\\]*@/i.test(kept) && !/rusty|screen\.user/i.test(kept); out.noPassword = !kept.includes('pass-word-1');
    out.session = !!JSON.parse(localStorage.getItem('suffering.session') || 'null');
    a.signOut(); out.out = !a.signedIn;
    out.wrong = (await a.signIn({ email: 'somebody@gmail.com', password: 'nope' })).error || '';
    // Gmail reads capitals, dots and +labels as the same inbox: so does signing in
    out.sameInbox = !!(await a.signIn({ email: 'SOMEBODY@gmail.com', password: 'pass-word-1' })).ok;
    out.dup = (await a.signUp({ email: 'some.body@gmail.com', password: 'x1x1x1', confirm: 'x1x1x1', name: 'Again' })).error || '';
    out.short = (await a.signUp({ email: 'other@gmail.com', password: '123', confirm: '123', name: 'Other' })).error || '';
    out.mismatch = (await a.signUp({ email: 'other@gmail.com', password: '123456', confirm: '654321', name: 'Other' })).error || '';
    out.bad = (await a.signUp({ email: 'not an address', password: '123456', confirm: '123456', name: 'Other' })).error || '';
    a.signOut();
    return out;
  });
  check('a fresh browser is asked to SIGN IN or SIGN UP, or play as a guest', t.authAtStart);
  check('SIGN UP with an email address and a password, SIGN IN again later (Gmail dots, capitals and +labels are the same inbox)', r.up && r.out && r.sameInbox && r.name === 'Somebody', `shown as ${r.hint}`);
  check('a wrong password, a taken address, a short password, two different passwords and a non-address are refused', /not the password/.test(r.wrong) && /already/.test(r.dup) && /6 characters/.test(r.short) && /not the same/.test(r.mismatch) && /not an email/.test(r.bad));
  check('neither the address nor the password is kept as typed; you stay signed in on this device', r.noAddress && r.noPassword && r.session);
  // the screen itself
  await run(() => { __ts.ui.showMenu(); __ts.ui.authui.open('up'); });
  await t.page.fill('#auth-name', 'Screen'); await t.page.fill('#auth-email', 'screen.user@gmail.com');
  await t.page.fill('#auth-pass', 'screen-pass'); await t.page.fill('#auth-confirm', 'screen-pass');
  await t.page.click('#auth-go');
  await t.page.waitForFunction(() => document.querySelector('#auth').hidden, null, { timeout: 20000 }).catch(() => {});
  const s = await run(() => ({ closed: document.querySelector('#auth').hidden, err: document.querySelector('#auth-err').textContent, who: document.querySelector('#menu-who').textContent, btn: document.querySelector('#btn-account').textContent }));
  // (should the screen still be up, the check below says why, and the run goes on)
  if (s.closed) await t.page.click('#btn-account'); else await run(() => { __ts.ui.authui.close(); });
  const s2 = await run(() => ({ who: document.querySelector('#menu-who').textContent, btn: document.querySelector('#btn-account').textContent }));
  check('the sign-up screen works, and the title screen says who you are, with SIGN OUT', s.closed && /Signed in as Screen/.test(s.who) && s.btn === 'SIGN OUT' && /guest/.test(s2.who) && s2.btn === 'SIGN IN', `${s.who} / ${s2.who}${s.closed ? '' : ' / still open: ' + (s.err || 'no error shown')}`);
  await run(() => { __ts.ui.play(); __game.paused = true; });
}

/* ------------------------------------ admin ------------------------------------ */
head('Admin');
if (want('Admin')) {
  const r = await run(async () => {
    const a = __ts.auth, g = __game, ui = __ts.ui, out = {};
    V.stage(); a.signOut();
    // anybody else: no abilities, no cheats, no admin menu (single player too)
    ui.toggleAbilities(true); out.gAbil = document.querySelector('#abilities').hidden;
    out.gUse = !g.powers.use('tempest') && !g.powers.eat();
    ui.input.onAbilityKey('J'); out.gKey = /only for the admin/.test(document.querySelector('#toast').textContent);
    out.gBtn = document.querySelector('#btn-admin').hidden && document.querySelector('#btn-abilities').classList.contains('locked');
    __ts.settings.cheatHp = true; ui.apply(); out.gGod = g.player.h.god; __ts.settings.cheatHp = false; ui.apply();
    __ts.settings.cheatCops = true; out.gIgnored = g.police.ignored; __ts.settings.cheatCops = false;
    ui.pause('settings'); out.gCheats = document.querySelector('#cheats').hidden && !document.querySelector('#cheats-locked').hidden; ui.resume();
    ui.adminui.toggle(true); out.gMenu = document.querySelector('#admin').hidden;
    // the admin
    await V.admin(); g.paused = false;
    out.admin = a.admin;
    out.aBtn = !document.querySelector('#btn-admin').hidden && !document.querySelector('#btn-abilities').classList.contains('locked');
    for (const k in g.powers.cool) g.powers.cool[k] = 0;
    out.aUse = g.powers.use('tempest'); g.advance(1.2);
    __ts.settings.cheatHp = true; ui.apply(); out.aGod = g.player.h.god; __ts.settings.cheatHp = false; ui.apply();
    __ts.settings.cheatCops = true; out.aIgnored = g.police.ignored; __ts.settings.cheatCops = false;
    ui.pause('settings'); out.aCheats = !document.querySelector('#cheats').hidden; ui.resume(); g.paused = false;
    // the admin menu, on yourself: speed, max HP, toughness, wanted
    ui.adminui.toggle(true); out.aMenu = !document.querySelector('#admin').hidden;
    out.targets = Array.from(document.querySelectorAll('#ad-targets .tg')).map((e) => e.firstChild.textContent);
    const run = (secs) => { const p = g.player, x0 = p.x, z0 = p.z; __ts.input.move.y = 1; g.advance(secs); __ts.input.move.y = 0; g.advance(0.4); return Math.hypot(p.x - x0, p.z - z0); };
    const shot = () => { const p = g.player, c = p.bodies[2], pt = [0, 0, 0], dir = [0, 0, 0]; c.toWorld(0, 0, c.hz, pt); c.dirToWorld(0, 0, -1, dir); const b0 = p.h.bloodPct; p.hit({ part: 2, type: 'bullet', power: 1.2, point: pt, dir, normal: [0, 0, 1], impulse: 0, attacker: null, weapon: 'm1911', through: 0.2, hp: 32 }); g.advance(4); return b0 - p.h.bloodPct; };
    const shove = () => { const p = g.player; p.h.heal(); p.reset(p.x, p.z, p.yaw); g.advance(0.6); p.react(150, 1, 0, null); g.advance(0.5); const down = p.state === 2; p.h.heal(); p.reset(p.x, p.z, p.yaw); g.advance(0.5); return down; };
    V.stage(); g.paused = false; g.camYaw = g.player.yaw;
    const set = (sp, hp, tg, wl) => { document.querySelector('#ad-speed').value = String(sp); document.querySelector('#ad-hp').value = String(hp); document.querySelector('#ad-tough').value = String(tg); document.querySelector('#ad-wanted').value = String(wl); document.querySelector('#ad-apply').click(); };
    set(1, 100, 1, 0); out.run1 = run(1.6); out.bled1 = shot(); g.player.h.heal(); out.down1 = shove();
    V.stage(); g.paused = false; g.camYaw = g.player.yaw; ui.adminui.toggle(true);
    set(2, 400, 6, 2); out.msg = document.querySelector('#ad-msg').textContent;
    out.wanted = g.police.wanted; out.run2 = run(1.6); out.bled2 = shot(); g.player.h.heal(); out.down2 = shove();
    // through a respawn, what was set stays
    g.respawn(false); g.advance(0.3); out.kept = g.player.boost === 2 && g.player.knock === 6 && g.player.h.hpMul === 4;
    set(1, 100, 1, 0); out.cleared = g.police.wanted === 0 && g.player.boost === 1;
    out.kickOff = document.querySelector('#ad-kick').disabled; out.banOff = document.querySelector('#ad-ban').disabled;
    ui.adminui.toggle(false); g.paused = true;
    return out;
  });
  check('anybody but the admin: no abilities (menu, POWER, keys or fruit), single player too', r.gAbil && r.gUse && r.gKey && r.gBtn);
  check('anybody but the admin: the cheats are hidden and do nothing; no admin menu', !r.gGod && !r.gIgnored && r.gCheats && r.gMenu);
  check('the admin account: the abilities, the cheats and the ADMIN menu', r.admin && r.aBtn && r.aUse && r.aGod && r.aIgnored && r.aCheats && r.aMenu);
  check('the admin menu lists whoever you can choose, you at the top', r.targets.length >= 1 && /\(you\)/.test(r.targets[0]), JSON.stringify(r.targets));
  check('APPLY on yourself: speed, max HP, toughness and wanted level all take', r.run2 > r.run1 * 1.6 && r.bled2 < r.bled1 * 0.6 && r.down1 && !r.down2 && r.wanted === 2,
    `ran ${r.run1.toFixed(1)} m then ${r.run2.toFixed(1)} m; bled ${r.bled1.toFixed(2)}% then ${r.bled2.toFixed(2)}%; knocked down ${r.down1} then ${r.down2}; wanted ${r.wanted}`);
  check('what the admin set lasts through a respawn, and can be set back', r.kept && r.cleared);
  check('in single player there is nobody to kick, and bans need claude.ai', r.kickOff && r.banOff);
}

/* --------------------------------- multiplayer --------------------------------- */
/* ------------------------------ the city and the base ------------------------------ */
head('City and base');
if (want('City and base')) {
  const r = await run(() => {
    V.stage();
    const g = window.__game, c = g.city, T = g.traffic, W = g.weapons, A = g.air, B = c.base, Wd = g.world;
    for (const h of g.humans.slice()) if (h.soldier) g.removeHuman(h);
    g.staffBase(true); g.armBase(); A.pads();
    g.advance(0.5);
    const out = { blocks: c.blocks.length, junctions: c.junctions.length };
    // the walls: a ray out through the west wall stops at it, one through the gate goes on into the street
    out.wall = +Wd.rayWorld(B.x0 + 6, 1.2, 22, -1, 0, 0, 14).toFixed(2);
    out.gate = Wd.rayWorld(B.x0 + 6, 1.2, 0, -1, 0, 0, 14);
    out.east = +Wd.rayWorld(B.x1 - 6, 1.2, 22, 1, 0, 0, 14).toFixed(2);
    const army = T.cars.filter((x) => x.home && x.army);
    out.army = army.map((x) => x.kind).sort().join(',');
    out.inside = army.every((x) => x.x > B.x0 && x.x < B.x1 && x.z > B.z0 && x.z < B.z1);
    out.helis = A.list.map((h) => h.kind + ':' + h.state).sort().join(',');
    out.onPads = A.list.length === 2 && A.list.every((h) => c.helipads.some((p) => Math.hypot(p.x - h.x, p.z - h.z) < 1.5));
    const guards = g.humans.filter((h) => h.guard && h.soldier && h.h.alive);
    out.guards = guards.map((h) => [(h.kit || []).map((i) => i.type).sort().join('+'), h.vest && h.vest.kind, h.helmet && h.helmet.kind].join('/'));
    out.armoury = W.items.filter((i) => i.home).map((i) => i.type).sort().join(',');
    // the pavements lead in at the gate
    const path = c.path(c.nearestNode(-18, -24), c.nearestNode(B.x0 + 20, 2));
    const pts = path.map((i) => c.nodes[i]);
    out.path = { n: pts.length, gate: pts.some((n) => n.x > B.x0 - 3 && n.x < B.x0 + 6 && Math.abs(n.z) < 3), end: pts.length ? [Math.round(pts[pts.length - 1].x), Math.round(pts[pts.length - 1].z)] : null };
    g.paused = true;
    return out;
  });
  check('the city is five blocks by five', r.blocks === 25 && r.junctions === 36, JSON.stringify({ blocks: r.blocks, junctions: r.junctions }));
  check('east of it, an army base behind a wall, its gate in the wall facing the city', r.wall > 0 && r.wall < 8 && r.gate < 0 && r.east > 0 && r.east < 8, JSON.stringify({ wall: r.wall, gate: r.gate, east: r.east }));
  check('two tanks and two army trucks in its shed, and two gun jeeps', r.army === 'armytruck,armytruck,gunjeep,gunjeep,tank,tank' && r.inside, r.army);
  check('an attack helicopter and a police helicopter standing on its helipads', r.helis === 'attack:parked,gunner:parked' && r.onPads, r.helis);
  check('soldiers on guard in it, in medium armour, with an AR-15 and a Glock', r.guards.length === 4 && r.guards.every((x) => x === 'ar15+glock/medium/medium'), r.guards.join(' '));
  check('an armoury table with an M4A1, an AR-15, a Glock and medium armour laid out on it', r.armoury === 'ar15,armsM,glock,helmetM,legsM,m4a1,vestM', r.armoury);
  check('the pavements lead in at the gate', r.path.n > 2 && r.path.gate, JSON.stringify(r.path));
}

/* ------------------------------ flying ------------------------------ */
head('Flying');
if (want('Flying')) {
  const r = await run(() => {
    V.stage();
    const g = window.__game, p = g.player, A = g.air, M = g.army, I = g.input, $ = (s) => document.querySelector(s);
    A.pads();
    const hl = A.list.find((h) => h.kind === 'attack');
    const d = [0, 0, 0]; hl.toWorld(1.7, 0, 1.5, d);
    p.reset(d[0], d[2], hl.yaw - Math.PI / 2); g.camYaw = hl.yaw; g.advance(0.4);
    const out = { near: A.near === hl, label: $('#use-label').textContent };
    g.weapons.pickUp();
    g.advance(0.4);
    out.aboard = p.car === hl && hl.state === 'player';
    out.ui = { fire: !$('#btn-vfire').hidden, alt: !$('#btn-valt').hidden && $('#btn-valt').textContent, up: !$('#btn-up').hidden && !$('#btn-down').hidden, flying: $('#hud').classList.contains('flying') };
    // the rotors run up, then UP climbs
    for (let i = 0; i < 60; i++) g.advance(0.05);
    I.down.jump = true; for (let i = 0; i < 80; i++) g.advance(0.05); I.down.jump = false;
    out.alt = Math.round(hl.y - hl._floor(hl.x, hl.z)); out.shown = $('#speedo-g').textContent;
    // the stick: forward, and round
    const x0 = hl.x, z0 = hl.z, yaw0 = hl.yaw;
    I.move.y = 0.8; for (let i = 0; i < 50; i++) g.advance(0.05); I.move.y = 0;
    out.flew = Math.round(Math.hypot(hl.x - x0, hl.z - z0)); out.speed = +hl.speed.toFixed(1);
    I.move.x = 1; for (let i = 0; i < 30; i++) g.advance(0.05); I.move.x = 0;
    out.turned = +Math.abs(((hl.yaw - yaw0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI).toFixed(2);
    for (let i = 0; i < 40; i++) g.advance(0.05);
    // its guns, at the ground ahead
    g.camYaw = hl.yaw; g.camPitch = -0.45;
    const s0 = { ...M.stats };
    I.down.attack = true; for (let i = 0; i < 30; i++) g.advance(0.05); I.down.attack = false;
    out.rounds = M.stats.rounds - s0.rounds;
    I.down.alt = true; for (let i = 0; i < 30; i++) g.advance(0.05); I.down.alt = false;
    out.missiles = M.stats.missiles - s0.missiles; out.vgun = $('#vgun').textContent;
    for (let i = 0; i < 60; i++) g.advance(0.05);
    out.ready = $('#vgun').textContent;
    // DOWN, all the way, and out (over the parade ground, clear of the walls and the other pad)
    const Bs = g.city.base; hl.x = Bs.x0 + 28; hl.z = -12; hl.vx = 0; hl.vz = 0;
    I.down.crouch = true; for (let i = 0; i < 500 && !hl.landed; i++) g.advance(0.05); I.down.crouch = false;
    g.advance(0.4);
    out.landed = hl.landed;
    window.T.press('use'); g.advance(0.1); window.T.release('use'); g.advance(0.5);
    out.out = !p.car && hl.state === 'parked'; out.beside = +Math.hypot(p.x - hl.x, p.z - hl.z).toFixed(1); out.standing = window.T.state(p);
    // the police helicopter: no guns of its own; out in the air and it falls, and so do you
    const ph = A.list.find((h) => h.kind !== 'attack');
    p.reset(ph.x + 4, ph.z + 2, 0); g.advance(0.2);
    out.board2 = A.board(p, ph); g.advance(0.4);
    out.ui2 = { fire: !$('#btn-vfire').hidden, alt: !$('#btn-valt').hidden, up: !$('#btn-up').hidden };
    for (let i = 0; i < 60; i++) g.advance(0.05);
    I.down.jump = true; for (let i = 0; i < 70; i++) g.advance(0.05); I.down.jump = false;
    out.alt2 = Math.round(ph.y - ph._floor(ph.x, ph.z));
    A.getOut(p); g.advance(0.2);
    out.fell = { car: !!p.car, st: window.T.state(p), heli: ph.state };
    for (let i = 0; i < 80; i++) g.advance(0.05);
    if (p.h.alive) p.h.heal();
    g.paused = true;
    return out;
  });
  check('at a helicopter\'s door on the ground: FLY', r.near && r.label === 'FLY', JSON.stringify({ near: r.near, label: r.label }));
  check('FLY puts you at the controls: UP and DOWN, FIRE and MISSILES in the attack helicopter', r.aboard && r.ui.fire && r.ui.alt === 'MISSILES' && r.ui.up && r.ui.flying, JSON.stringify(r.ui));
  check('the rotors run up, then UP climbs; its height shows where the gear would', r.alt > 15 && /^\d+ M$/.test(r.shown), JSON.stringify({ alt: r.alt, shown: r.shown }));
  check('the stick flies it forward, and turns it', r.flew > 8 && r.turned > 0.5, JSON.stringify({ flew: r.flew, speed: r.speed, turned: r.turned }));
  check('FIRE is the chin gun; MISSILES a pair, then three seconds to load', r.rounds >= 8 && r.missiles === 2 && /LOADING/.test(r.vgun) && /READY/.test(r.ready), JSON.stringify({ rounds: r.rounds, missiles: r.missiles, vgun: r.vgun, ready: r.ready }));
  check('DOWN brings it down, and EXIT gets you out beside it on the ground', r.landed && r.out && r.beside < 4 && r.standing === 'ANIM', JSON.stringify({ landed: r.landed, out: r.out, beside: r.beside, st: r.standing }));
  check('the police helicopter flies the same, with no guns of its own', r.board2 && !r.ui2.fire && !r.ui2.alt && r.ui2.up && r.alt2 > 10, JSON.stringify({ board: r.board2, ui: r.ui2, alt: r.alt2 }));
  check('out of it in the air: you fall, and so does it', !r.fell.car && r.fell.st === 'RAGDOLL' && r.fell.heli === 'crash', JSON.stringify(r.fell));
  // in the game's own loop, not stepped by the test (whose pauses skip the loop's sounds): boarding goes on running
  const live = await run(async () => {
    V.stage();
    const g = window.__game, A = g.air, p = g.player, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    A.pads();
    const out = {};
    for (const kind of ['attack', 'gunner']) {
      const hl = A.list.find((h) => h.kind === kind && h.state === 'parked');
      const d = [0, 0, 0]; hl.toWorld(1.7, 0, kind === 'attack' ? 1.5 : 1.1, d);
      p.reset(d[0], d[2], hl.yaw - Math.PI / 2); g.camYaw = hl.yaw;
      let frames = 0; const f = g.frame; g.frame = (dt) => { frames++; return f.call(g, dt); };
      g.paused = false;
      await wait(300);
      for (const s1 = performance.now(); A.near !== hl && performance.now() - s1 < 8000; ) await wait(100);
      out[kind + 'Near'] = A.near === hl;
      g.weapons.pickUp();
      const f0 = frames, t0 = g.time, s0 = performance.now();
      // (however slowly this browser draws: the frames go on coming, where before the first one after it was the last)
      while (frames - f0 < 4 && performance.now() - s0 < 8000) await wait(250);
      out[kind] = { aboard: p.car === hl, frames: frames - f0, time: +(g.time - t0).toFixed(2), ms: Math.round(performance.now() - s0) };
      A.getOut(p);
      await wait(300);
      g.paused = true; g.frame = f;
    }
    return out;
  });
  check('in the game\'s own loop, getting into a helicopter does not stop the game: the frames keep coming', ['attack', 'gunner'].every((k) => live[k].aboard && live[k].frames >= 4 && live[k].time > 0.05), JSON.stringify(live));
}

/* ------------------------------ a tank's guns, and a jeep's ------------------------------ */
head('Tank guns');
if (want('Tank guns')) {
  const r = await run(() => {
    V.stage();
    const g = window.__game, p = g.player, T = g.traffic, M = g.army, I = g.input, $ = (s) => document.querySelector(s);
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const tk = T.spawnParked('tank', p.x + 7, p.z, Math.PI / 2);
    g.advance(0.3);
    const out = { in: T.enter(p, tk) };
    g.advance(0.5);
    out.ui = { fire: !$('#btn-vfire').hidden && $('#btn-vfire').textContent, alt: !$('#btn-valt').hidden && $('#btn-valt').textContent, cross: $('#hud').classList.contains('armed'), vgun: !$('#vgun').hidden && $('#vgun').textContent };
    // the turret turns to where you look
    g.camYaw = tk.yaw + 1.0; g.camPitch = -0.05;
    for (let i = 0; i < 70; i++) g.advance(0.05);
    out.turned = +wrap(tk.tYaw).toFixed(2);
    g.camYaw = tk.yaw; g.camPitch = 0.02;
    for (let i = 0; i < 70; i++) g.advance(0.05);
    out.back = +wrap(tk.tYaw).toFixed(2);
    // FIRE: one shell, then four seconds to load
    const s0 = { ...M.stats };
    I.down.attack = true; for (let i = 0; i < 6; i++) g.advance(0.05);
    out.loading = $('#vgun').textContent;
    for (let i = 0; i < 20; i++) g.advance(0.05);
    I.down.attack = false;
    out.shells = M.stats.shells - s0.shells;
    for (let i = 0; i < 70; i++) g.advance(0.05);
    out.ready = $('#vgun').textContent;
    // MG: the machine gun beside it
    I.down.alt = true; for (let i = 0; i < 20; i++) g.advance(0.05); I.down.alt = false;
    out.coax = M.stats.rounds - s0.rounds;
    // it turns on the spot
    const x0 = tk.x, z0 = tk.z, y0 = tk.yaw;
    I.move.x = 1; for (let i = 0; i < 40; i++) g.advance(0.05); I.move.x = 0;
    for (let i = 0; i < 20; i++) g.advance(0.05);
    out.pivot = { turned: +Math.abs(wrap(tk.yaw - y0)).toFixed(2), moved: +Math.hypot(tk.x - x0, tk.z - z0).toFixed(1) };
    T.exit(p); g.advance(0.3);
    // a jeep: its machine gun worked from the wheel
    const jp = T.spawnParked('gunjeep', p.x - 7, p.z + 1, -Math.PI / 2);
    g.advance(0.3);
    out.in2 = T.enter(p, jp); g.advance(0.5);
    out.ui2 = { fire: !$('#btn-vfire').hidden, alt: !$('#btn-valt').hidden && $('#btn-valt').textContent };
    g.camYaw = jp.yaw; g.camPitch = 0.05;
    for (let i = 0; i < 30; i++) g.advance(0.05);
    const r0 = M.stats.rounds;
    I.down.attack = true; for (let i = 0; i < 20; i++) g.advance(0.05); I.down.attack = false;
    out.jeep = M.stats.rounds - r0;
    T.exit(p); g.advance(0.3);
    g.paused = true;
    return out;
  });
  check('in a tank: FIRE and MG, and the crosshair', r.in && r.ui.fire === 'FIRE' && r.ui.alt === 'MG' && r.ui.cross && /GUN/.test(r.ui.vgun), JSON.stringify(r.ui));
  check('the turret turns to where you look, and back', Math.abs(r.turned - 1.0) < 0.15 && Math.abs(r.back) < 0.15, JSON.stringify({ turned: r.turned, back: r.back }));
  check('FIRE: a shell, and four seconds to load before the next', r.shells === 1 && /LOADING/.test(r.loading) && /READY/.test(r.ready), JSON.stringify({ shells: r.shells, loading: r.loading, ready: r.ready }));
  check('MG: the machine gun beside the gun', r.coax >= 8, `${r.coax} rounds`);
  check('a tank turns on the spot', r.pivot.turned > 0.6 && r.pivot.moved < 3, JSON.stringify(r.pivot));
  check('in a gun jeep you work its machine gun from the wheel', r.in2 && r.ui2.fire && r.jeep >= 8, JSON.stringify({ ui: r.ui2, rounds: r.jeep }));
}

/* ------------------------------ bots ------------------------------ */
head('Bots');
if (want('Bots')) {
  const WARN = 'Spawning this Bot, You accept that this Bot will Automatically be connected to Claude Haiku 5.5 Medium to Move, See, Hear, Use chat, Use Items and Vehicles, and Interact with you and other bots.';
  const pre = await run(() => { V.stage(); const g = window.__game; g.player.reset(-54, -40, 0); g.camYaw = 0; g.camPitch = -0.08; g.advance(0.3); g.paused = true; const p = g.player; return { alive: p.h.alive, cause: p.h.cause, mech: p.h.mechanism, dead: !document.querySelector('#dead').hidden, deadT: g.ui && g.ui.deadT, wanted: g.police && g.police.wanted, cars: g.traffic.cars.filter((c) => Math.hypot(c.x - p.x, c.z - p.z) < 12).map((c) => c.kind + ':' + (c.unit || '') + ':' + Math.round(Math.hypot(c.vx, c.vz))), people: g.humans.length }; });
  if (pre.dead || !pre.alive) console.log('BOTS START: ' + JSON.stringify(pre));
  await t.page.click('#btn-abilities');
  const ui = await run(() => ({ card: !!document.querySelector('#btn-spawnbot'), name: document.querySelector('#btn-spawnbot b')?.textContent, status: document.querySelector('#bot-status')?.textContent }));
  await t.page.click('#btn-spawnbot');
  const warn = await run(() => ({ shown: !document.querySelector('#botwarn').hidden, text: document.querySelector('#botwarn-text').textContent, bots: window.__game.bots.count }));
  await t.page.click('#botwarn-no');
  const cancel = await run(() => ({ shown: !document.querySelector('#botwarn').hidden, bots: window.__game.bots.count }));
  await t.page.click('#btn-spawnbot');
  await t.page.click('#botwarn-yes');
  const made = await run(() => {
    const g = window.__game, B = g.bots, b = B.list[0];
    g.paused = false; g.advance(1.2); g.paused = true;
    return { bots: B.count, name: b && b.name, brain: b && b.brain.constructor.name, look: b && b.h.look.name, player: !!(b && b.h.look.longSleeve !== undefined && b.h.mind),
      list: document.querySelector('#bot-list').textContent, tag: [...document.querySelectorAll('#tags .tag.bot')].map((e) => e.textContent), feed: [...document.querySelectorAll('#feed .fe')].map((e) => e.textContent) };
  });
  await run(() => window.__ts.ui.toggleAbilities(false));
  check('ABILITIES has Spawn Bot, under Bots', ui.card && ui.name === 'Spawn Bot', JSON.stringify(ui));
  check('it warns you before spawning, in those words', warn.shown && warn.text === WARN && warn.bots === 0, warn.text);
  check('CANCEL spawns nothing', !cancel.shown && cancel.bots === 0);
  check('SPAWN brings in a bot: a player with a gamertag over its head, in the bot list and the feed', made.bots === 1 && made.brain === 'BotBrain' && made.look === made.name && made.tag.includes(made.name) && made.list.includes(made.name) && made.feed.some((f) => f.includes(made.name + ' joined')), JSON.stringify(made));
  // straight across the road, at a run: not along the pavement to the crossing
  const cross = await run(() => {
    const g = window.__game, b = g.bots.list[0], h = b.h;
    g.paused = false;
    if (h.car) g.traffic.exit(h);
    h.reset(-60, -40, 0); g.advance(0.3);
    b.thinkT = 999;
    b.brain.setPlan({ action: 'move_to', x: -48, z: -31, run: true }, 'test');
    const ax = h.x, az = h.z, L = Math.hypot(-48 - ax, -31 - az);
    let off = 0, t = 0, top = 0;
    for (let i = 0; i < 80 && b.brain.plan.action === 'move_to'; i++) {
      b.thinkT = 999; g.advance(0.1); t += 0.1; top = Math.max(top, h.speed || 0);
      const ux = (-48 - ax) / L, uz = (-31 - az) / L, ex = h.x - ax, ez = h.z - az;
      off = Math.max(off, Math.abs(ex * uz - ez * ux));
    }
    g.paused = true;
    return { done: b.brain.result, t: +t.toFixed(1), off: +off.toFixed(2), top: +top.toFixed(1), mode: b.brain.mode };
  });
  check('a bot runs where it is going, straight across the road, not along the pavements to a crossing', /got to/.test(cross.done) && cross.off < 1.2 && cross.t < 7 && cross.top > 3.5 && cross.mode === 'bot', JSON.stringify(cross));
  // a gun and armour off the ground; draws and fights
  const kit = await run(() => {
    const g = window.__game, B = g.bots, b = B.list[0], h = b.h, W = g.weapons;
    g.paused = false;
    W.dropFrom(h, true);
    h.reset(-54, -40, 0); g.advance(0.2);
    const gun = W.spawn('m4a1', -52, 0.6, -37), vest = W.spawn('vestM', -56, 0.6, -36);
    g.advance(0.6); gun.uid = B.nextUid(); vest.uid = B.nextUid();
    b.brain.setPlan({ action: 'pick_up', target: 'w' + gun.uid }, 'test');
    for (let i = 0; i < 80 && !(h.kit || []).includes(gun); i++) { b.thinkT = 999; g.advance(0.1); }
    b.brain.setPlan({ action: 'pick_up', target: 'w' + vest.uid }, 'test');
    for (let i = 0; i < 80 && !h.vest; i++) { b.thinkT = 999; g.advance(0.1); }
    const d = window.T.dummy(1, 0); d.reset(-54, -26, Math.PI); g.advance(0.2);
    b.brain.setPlan({ action: 'attack', target: 'p' + d.id }, 'test');
    for (let i = 0; i < 100 && d.h.condition.pct > 60; i++) { b.thinkT = 999; g.advance(0.1); }
    g.paused = true;
    return { kit: (h.kit || []).map((i) => i.type), vest: h.vest && h.vest.kind, weapon: h.weapon && h.weapon.type, dummy: Math.round(d.h.condition.pct), wounds: d.h.wounds.length };
  });
  check('it picks up a gun, and puts on armour it finds', kit.kit.includes('m4a1') && kit.vest === 'medium', JSON.stringify(kit));
  check('it draws it and shoots whoever it is after', kit.weapon === 'm4a1' && kit.dummy < 60 && kit.wounds >= 1, JSON.stringify(kit));
  const flamer = await run(() => {
    const g = window.__game, b = g.bots.list[0], h = b.h, W = g.weapons;
    g.paused = false;
    for (const o of g.humans.slice()) if (!o.isPlayer && !o.bot) g.removeHuman(o);
    W.dropFrom(h, true); h.reset(-54, -40, 0); g.advance(0.2);
    W.give(h, 'flamethrower', true); g.advance(1);
    const d = window.T.dummy(1, 0); d.reset(-54, -30, Math.PI); g.advance(0.2);
    const fuel = h.weapon ? h.weapon.ammo : 0;
    b.brain.setPlan({ action: 'attack', target: 'p' + d.id }, 'test');
    for (let i = 0; i < 50; i++) { b.thinkT = 999; g.advance(0.1); }
    g.paused = true;
    return { weapon: h.weapon && h.weapon.type, used: fuel - (h.weapon ? h.weapon.ammo : 0), burning: !!d.fire, burns: +(d.h.burnArea * 100).toFixed(1) };
  });
  check('and works a flamethrower like you do: up close, the flames on them', flamer.weapon === 'flamethrower' && flamer.used > 5 && flamer.burns > 1, JSON.stringify(flamer));
  // a car, across the city
  const car = await run(() => {
    const g = window.__game, B = g.bots, b = B.list[0], h = b.h, T = g.traffic;
    g.paused = false;
    for (const o of g.humans.slice()) if (!o.isPlayer && !o.bot) g.removeHuman(o);
    h.reset(-48, -36, 0); g.advance(0.2);
    const c = T.spawnParked('sedan', -52, -30, 0); c.uid = B.nextUid(); g.advance(0.2);
    b.brain.setPlan({ action: 'enter_vehicle', target: 'c' + c.uid }, 'test');
    for (let i = 0; i < 80 && !h.car; i++) { b.thinkT = 999; g.advance(0.1); }
    const inCar = h.car === c;
    b.brain.setPlan({ action: 'drive_to', x: 54, z: 54 }, 'test');
    for (let i = 0; i < 450 && b.brain.plan.action === 'drive_to'; i++) { b.thinkT = 999; g.advance(0.1); }
    const left = Math.round(Math.hypot(54 - c.x, 54 - c.z));
    b.brain.setPlan({ action: 'exit_vehicle' }, 'test');
    for (let i = 0; i < 30 && h.car; i++) { b.thinkT = 999; g.advance(0.1); }
    g.paused = true;
    return { inCar, left, result: b.brain.result, out: !h.car };
  });
  check('it takes a car and drives it across the city, and gets out', car.inCar && car.left < 10 && car.out, JSON.stringify(car));
  // a tank: its gun on whoever it is after
  const tank = await run(() => {
    const g = window.__game, B = g.bots, b = B.list[0], h = b.h, T = g.traffic, M = g.army;
    g.paused = false;
    const tk = T.spawnParked('tank', 54, -10, 0); tk.uid = B.nextUid();
    h.reset(57.5, -10, 0); g.advance(0.3);
    b.brain.setPlan({ action: 'enter_vehicle', target: 'c' + tk.uid }, 'test');
    for (let i = 0; i < 80 && !h.car; i++) { b.thinkT = 999; g.advance(0.1); }
    const inTank = h.car === tk;
    const d = window.T.dummy(1, 0); d.reset(54, 24, Math.PI); g.advance(0.2);
    const s0 = { ...M.stats };
    b.brain.setPlan({ action: 'attack', target: 'p' + d.id }, 'test');
    for (let i = 0; i < 160 && (d.h.alive && d.h.condition.pct > 30); i++) { b.thinkT = 999; g.advance(0.1); }
    const res = { inTank, shells: M.stats.shells - s0.shells, rounds: M.stats.rounds - s0.rounds, dummy: Math.round(d.h.condition.pct) };
    b.brain.setPlan({ action: 'exit_vehicle' }, 'test');
    for (let i = 0; i < 30 && h.car; i++) { b.thinkT = 999; g.advance(0.1); }
    T.remove(tk); g.removeHuman(d);
    g.paused = true;
    return res;
  });
  check('it takes a tank, turns the turret on whoever it is after, and fires', tank.inTank && tank.shells + tank.rounds >= 1 && tank.dummy <= 30, JSON.stringify(tank));
  // the attack helicopter: up, across, down; its guns; out (landing first)
  const fly = await run(() => {
    const g = window.__game, B = g.bots, b = B.list[0], h = b.h, AIR = g.air, M = g.army;
    g.paused = false;
    AIR.pads();
    const hl = AIR.list.find((x) => x.kind === 'attack'); hl.uid = B.nextUid();
    h.reset(hl.x + 4, hl.z + 3, 0); g.advance(0.3);
    b.brain.setPlan({ action: 'enter_vehicle', target: 'h' + hl.uid }, 'test');
    for (let i = 0; i < 80 && !h.car; i++) { b.thinkT = 999; g.advance(0.1); }
    const aboard = h.car === hl;
    b.brain.setPlan({ action: 'drive_to', x: 40, z: -40 }, 'test');
    let top = 0;
    for (let i = 0; i < 700 && b.brain.plan.action === 'drive_to'; i++) { b.thinkT = 999; g.advance(0.1); top = Math.max(top, hl.y); }
    const flew = { left: Math.round(Math.hypot(40 - hl.x, -40 - hl.z)), top: Math.round(top), landed: hl.landed, result: b.brain.result };
    const d = window.T.dummy(1, 0); d.reset(hl.x + 34, hl.z + 24, 0); g.advance(0.2);
    const s0 = { ...M.stats };
    b.brain.setPlan({ action: 'attack', target: 'p' + d.id }, 'test');
    for (let i = 0; i < 300 && d.h.alive && d.h.condition.pct > 30; i++) { b.thinkT = 999; g.advance(0.1); }
    const guns = { rounds: M.stats.rounds - s0.rounds, missiles: M.stats.missiles - s0.missiles, dummy: Math.round(d.h.condition.pct), up: Math.round(hl.y - hl._floor(hl.x, hl.z)) };
    b.brain.setPlan({ action: 'exit_vehicle' }, 'test');
    for (let i = 0; i < 500 && h.car; i++) { b.thinkT = 999; g.advance(0.1); }
    g.removeHuman(d);
    g.paused = true;
    return { aboard, flew, guns, out: !h.car, st: window.T.state(h), heli: hl.state };
  });
  check('it flies a helicopter: up, across the city, and down where it was going', fly.aboard && fly.flew.left < 10 && fly.flew.top > 20 && fly.flew.landed, JSON.stringify(fly.flew));
  check('and fires the attack helicopter\'s guns on whoever it is after', fly.guns.rounds + fly.guns.missiles >= 1 && fly.guns.dummy <= 30, JSON.stringify(fly.guns));
  check('getting out up there, it brings it down first', fly.out && fly.heli === 'parked' && fly.st === 'ANIM', JSON.stringify({ out: fly.out, st: fly.st, heli: fly.heli }));
  // into the army base on foot, by the gate
  const base = await run(() => {
    const g = window.__game, b = g.bots.list[0], h = b.h, B = g.city.base;
    g.paused = false;
    h.reset(72, -18, 0); g.advance(0.2);
    b.brain.setPlan({ action: 'move_to', x: B.x0 + 20, z: 24, run: true }, 'test');
    for (let i = 0; i < 400 && b.brain.plan.action === 'move_to'; i++) { b.thinkT = 999; g.advance(0.1); }
    g.paused = true;
    return { result: b.brain.result, at: [Math.round(h.x), Math.round(h.z)], inside: h.x > B.x0 && h.z > B.z0 && h.z < B.z1 };
  });
  check('it runs into the army base, by the gate', /got to/.test(base.result) && base.inside, JSON.stringify(base));
  // Claude decides: the page's Claude, stood in for
  const ask = await run(async () => {
    const g = window.__game, V2 = window.__ts.voices, B = g.bots, b = B.list[0], M = B.minds;
    window.__calls = [];
    window.__answer = { action: 'move_to', target: '', x: b.h.x + 6, z: b.h.z - 6, run: true, item: '', say: 'on my way lol' };
    V2.sample = async (input, opts) => { window.__calls.push({ input, opts: { model: opts.model, effort: opts.effort, modelTier: opts.modelTier, cache: opts.cache } }); await new Promise((r) => setTimeout(r, 20)); return { text: JSON.stringify(window.__answer), truncated: false, modelApplied: opts.model, modelTierApplied: 'quick' }; };
    V2.sampleDead = false; M.backoff = 0; M.error = ''; M.lastAsk = 0;
    b.thinkT = 0; const c0 = b.claude;
    g.paused = false;
    for (let i = 0; i < 40 && b.claude === c0; i++) { g.advance(0.1); await new Promise((r) => setTimeout(r, 30)); }
    g.advance(0.3);
    g.paused = true;
    const c = window.__calls[0] || {};
    return { status: M.status().text, calls: window.__calls.length, opts: c.opts, told: !!c.input && c.input.includes('You are ' + b.name + ', a player') && /People you can see|Nobody in sight/.test(c.input) && c.input.includes('Your last action'),
      plan: b.brain.plan.action, from: b.brain.plan.from, said: b.said && b.said.text,
      bubble: g.speech.active.some((x) => x.human === b.h && x.text === 'on my way lol' && /ai/.test(x.el.className)), feed: [...document.querySelectorAll('#feed .fe')].some((e) => e.textContent === b.name + ': on my way lol') };
  });
  check('it is connected to Claude Haiku 5.5 at medium effort, and told what it can see, hear and feel', ask.calls >= 1 && ask.opts.model === 'claude-haiku-5-5' && ask.opts.effort === 'medium' && ask.opts.cache === false && ask.told && /Claude Haiku 5\.5, medium effort/.test(ask.status), JSON.stringify({ calls: ask.calls, opts: ask.opts, told: ask.told, status: ask.status }));
  check('what Claude decides, it does, and what it says is said aloud and goes in the feed', ask.plan === 'move_to' && ask.from === 'claude' && ask.said === 'on my way lol' && ask.bubble && ask.feed, JSON.stringify(ask));
  const talk = await run(async () => {
    const g = window.__game, B = g.bots, b = B.list[0], p = g.player;
    window.__answer = { action: 'follow', target: 'p' + p.id, x: 0, z: 0, run: true, item: '', say: 'ok following' };
    b.thinkT = 40; B.minds.lastAsk = 0;
    p.reset(b.h.x + 3, b.h.z, -Math.PI / 2); g.camYaw = -Math.PI / 2;
    g.paused = false; g.advance(0.2);
    const n0 = window.__calls.length;
    g.speech.playerSay('hey, follow me');
    for (let i = 0; i < 40 && b.brain.plan.action !== 'follow'; i++) { g.advance(0.1); await new Promise((r) => setTimeout(r, 30)); }
    g.paused = true;
    const last = window.__calls[window.__calls.length - 1] || {};
    return { asked: window.__calls.length - n0, heard: !!last.input && last.input.includes('hey, follow me'), plan: b.brain.plan.action, you: b.brain.plan.target === p };
  });
  check('talk to it and it thinks again, your words in what Claude is told', talk.asked >= 1 && talk.heard && talk.plan === 'follow' && talk.you, JSON.stringify(talk));
  const off = await run(async () => {
    const g = window.__game, V2 = window.__ts.voices, B = g.bots, b = B.list[0], M = B.minds;
    V2.sample = async () => { throw { code: 'rate_limited', message: 'slow down' }; };
    b.thinkT = 0; M.lastAsk = 0;
    g.paused = false;
    for (let i = 0; i < 20; i++) { g.advance(0.1); await new Promise((r) => setTimeout(r, 20)); }
    const rl = { back: Math.round((M.backoff - performance.now()) / 1000), ready: M.ready() };
    M.backoff = 0; M.error = '';
    V2.sample = async () => { throw { code: 'not_granted', message: 'no' }; };
    b.thinkT = 0; M.lastAsk = 0;
    for (let i = 0; i < 20; i++) { g.advance(0.1); await new Promise((r) => setTimeout(r, 20)); }
    const ng = { dead: V2.sampleDead, usable: M.usable, status: M.status().text };
    b.brain.plan.idle = true; b.brain.plan.from = ''; b.thinkT = 0;
    const s0 = b.self;
    for (let i = 0; i < 30; i++) g.advance(0.1);
    g.paused = true;
    V2.sample = null; V2.sampleDead = false; M.error = '';
    return { rl, ng, self: b.self - s0 };
  });
  check('when Claude is busy it waits a while; when it is not allowed, the bot decides for itself', off.rl.back > 20 && !off.rl.ready && off.ng.dead && !off.ng.usable && /built in/.test(off.ng.status) && off.self >= 1, JSON.stringify(off));
  // a Claude API key (the downloaded game): the request itself
  const reqs = [];
  await t.page.route('https://api.anthropic.com/**', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    reqs.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify({ action: 'jump', target: '', x: 0, z: 0, run: false, item: '', say: 'boing' }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 900, output_tokens: 40 } }) });
  });
  const key = await run(async () => {
    const g = window.__game, s = window.__ts.settings, B = g.bots, b = B.list[0], M = B.minds;
    const was = { key: s.aiKey, live: s.aiLive };
    s.aiKey = 'sk-ant-test-key'; s.aiLive = false; M.reset(); M.lastAsk = 0;
    b.thinkT = 0; const c0 = b.claude;
    g.paused = false;
    for (let i = 0; i < 40 && b.claude === c0; i++) { g.advance(0.1); await new Promise((r) => setTimeout(r, 50)); }
    g.paused = true;
    const out = { status: M.status().text, via: M.via, said: b.said && b.said.text };
    s.aiKey = was.key; s.aiLive = was.live; M.reset();
    return out;
  });
  await t.page.unroute('https://api.anthropic.com/**');
  const q = reqs[0] || {};
  check('with a Claude API key: Claude Haiku 5.5 at medium effort through the API, the answer held to the shape of a decision', reqs.length >= 1 && q.model === 'claude-haiku-5-5' && q.output_config && q.output_config.effort === 'medium' && q.output_config.format && q.output_config.format.type === 'json_schema' && key.via === 'key' && key.said === 'boing', JSON.stringify({ n: reqs.length, model: q.model, oc: q.output_config && { effort: q.output_config.effort, format: q.output_config.format && q.output_config.format.type }, ...key }));
  // dies, and is back
  const death = await run(() => {
    const g = window.__game, B = g.bots, b = B.list[0], h = b.h;
    g.paused = false;
    if (h.car) g.traffic.exit(h);
    h.h._die('test');
    for (let i = 0; i < 20; i++) g.advance(0.1);
    const dead = !h.h.alive, feed = [...document.querySelectorAll('#feed .fe')].map((e) => e.textContent);
    for (let i = 0; i < 90; i++) g.advance(0.1);
    g.paused = true;
    return { dead, deaths: b.deaths, back: !!b.h && b.h !== h && b.h.h.alive, corpse: !h.removed && !h.bot, feed: feed.some((f) => f.startsWith(b.name) && /died/.test(f)) };
  });
  check('it dies like anybody (in the feed), and is back a few seconds later in a new body', death.dead && death.deaths === 1 && death.back && death.corpse && death.feed, JSON.stringify(death));
  // six at most; REMOVE
  const many = await run(() => { const g = window.__game, B = g.bots; for (let i = 0; i < 6; i++) B.spawn(); g.paused = false; g.advance(0.5); g.paused = true; return { n: B.count, err: B.spawn().error || '' }; });
  await t.page.click('#btn-abilities');
  const before = await run(() => document.querySelectorAll('#bot-list .botrow').length);
  await t.page.click('#bot-list .botrow button');
  const after = await run(() => { const g = window.__game; g.paused = false; g.advance(0.3); g.paused = true; return { rows: document.querySelectorAll('#bot-list .botrow').length, n: g.bots.count, humans: g.humans.filter((h) => h.bot).length }; });
  await run(() => { window.__ts.ui.toggleAbilities(false); window.__game.bots.clear(); });
  check('six bots at most; REMOVE sends one away', many.n === 6 && /6 bots at most/.test(many.err) && before === 6 && after.rows === 5 && after.n === 5 && after.humans === 5, JSON.stringify({ many, before, after }));
}

/* ------------------------------ a sniper rifle and a pump shotgun ------------------------------ */
head('Sniper and shotgun');
if (want('Sniper and shotgun')) {
  await run(() => { V.stage(); const g = window.__game; g.player.reset(-54, -60, 0); g.camYaw = 0; g.camPitch = -0.05; g.advance(0.3); g.paused = true; });
  const listed = await run(() => ['l96a1', 'mossberg'].map((k) => { const b = document.querySelector(`[data-spawn="${k}"]`); return b ? b.querySelector('b').textContent : null; }));
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="l96a1"]');
  await t.page.click('[data-close="sandbox"]');
  const sn = await run(() => {
    const g = window.__game, p = g.player, W = g.weapons;
    g.paused = false; g.advance(0.5);
    const it = W.items.find((i) => i.type === 'l96a1' && i.body);
    if (!it) { g.paused = true; return { found: false }; }
    p.reset(it.body.px, it.body.pz - 0.6, 0); g.advance(0.3);
    W.pickUp(it); g.advance(1.2);
    g.camYaw = 0; g.camPitch = 0.05;
    const c0 = W.casings.length, out = { found: true, held: p.weapon === it, mag: it.ammo };
    out.fired = W.fire(); g.advance(0.05);
    out.after = { ammo: it.ammo, action: p.reload && p.reload.kind };
    out.blocked = !W.fire();
    let back = 0; for (let i = 0; i < 12; i++) { g.advance(0.05); back = Math.max(back, it.slide || 0); }
    const cs = W.casings[W.casings.length - 1];
    out.bolt = { back: +back.toFixed(2), casings: W.casings.length - c0, long: !!(cs && cs.size && cs.size[2] > 0.04) };
    g.advance(0.8);
    out.ready = !p.reload && it.cycled === true;
    out.again = W.fire(); g.advance(0.1);
    out.ammo = it.ammo;
    g.paused = true;
    return out;
  });
  check('an L96A1 and a Mossberg 500 in the spawn menu', listed[0] === 'L96A1' && listed[1] === 'Mossberg 500', JSON.stringify(listed));
  check('the L96A1: ten rounds; after every shot the bolt is worked, back and forward, and a long brass case flies out', sn.found && sn.held && sn.mag === 10 && sn.fired && sn.after.ammo === 9 && sn.after.action === 'bolt' && sn.bolt.back > 0.8 && sn.bolt.casings === 1 && sn.bolt.long, JSON.stringify(sn));
  check('and the trigger does nothing till the bolt is home; then it fires again', sn.blocked && sn.ready && sn.again && sn.ammo === 8, JSON.stringify({ blocked: sn.blocked, ready: sn.ready, again: sn.again, ammo: sn.ammo }));
  // the scope
  const sc = await run(() => {
    const g = window.__game, p = g.player;
    g.paused = false; g.advance(1.2);
    g.aimToggle = true; g.advance(0.6);
    const out = { scoped: g.scoped, fov: +g.camera.fov.toFixed(1), base: +g.baseFov.toFixed(1), overlay: !document.querySelector('#scope').hidden, cross: getComputedStyle(document.querySelector('#crosshair')).display, gun: p.weapon.shown };
    const hd = p.bodies[4]; out.eye = +Math.hypot(g.camera.position.x - hd.px, g.camera.position.y - hd.py, g.camera.position.z - hd.pz).toFixed(2);
    // a man forty metres down the street: the reticle on his chest, and the trigger
    const d = window.T.dummy(1, 0); d.reset(p.x, p.z + 40, Math.PI); g.advance(0.4);
    p.crouching = true; window.__ts.input.down.crouch = true; g.advance(0.4);
    const c = d.bodies[2];
    for (let i = 0; i < 40 && (p.reload || g.weapons.cool > 0); i++) g.advance(0.05);
    g.camYaw = Math.atan2(c.px - g.camera.position.x, c.pz - g.camera.position.z); g.camPitch = Math.atan2(c.py - g.camera.position.y, Math.hypot(c.px - g.camera.position.x, c.pz - g.camera.position.z));
    g.advance(1 / 60);
    g.camYaw = Math.atan2(c.px - g.camera.position.x, c.pz - g.camera.position.z); g.camPitch = Math.atan2(c.py - g.camera.position.y, Math.hypot(c.px - g.camera.position.x, c.pz - g.camera.position.z));
    const w0 = d.h.wounds.length;
    out.shot = g.weapons.fire(); g.advance(0.2);
    out.hit = d.h.wounds.length > w0; out.hurt = Math.round(d.h.condition.pct);
    window.__ts.input.down.crouch = false; g.aimToggle = false; g.advance(0.5);
    out.out = !g.scoped && document.querySelector('#scope').hidden;
    g.paused = true;
    return out;
  });
  check('AIM looks through its scope: six times closer, the scope\'s reticle, your own rifle out of the way', sc.scoped && Math.abs(sc.fov - sc.base / 6) < 0.6 && sc.overlay && sc.cross === 'none' && !sc.gun && sc.eye < 1.1 && sc.out, JSON.stringify(sc));
  check('through it, a round goes where the reticle is: a man forty metres off, hit', sc.shot && sc.hit, JSON.stringify({ shot: sc.shot, hit: sc.hit, hurt: sc.hurt }));
  // what armour does: a sniper round through a medium vest, buckshot stopped by a light one
  const arm = await run(() => {
    const g = window.__game, p = g.player, W = g.weapons;
    g.paused = false;
    const res = {};
    for (const [type, vest, k] of [['l96a1', 'medium', 'sniper'], ['mossberg', 'light', 'buck'], ['m1911', 'medium', 'pistol']]) {
      const h = window.T.dummy(1, 0); h.reset(p.x + 3 + Object.keys(res).length * 2, p.z + 6, Math.PI); h.wearVest(vest); g.advance(0.3);
      const c = h.bodies[2], probe = W._make(type), D2 = probe.def;
      W.remove(probe);
      const ox = c.px, oy = c.py, oz = c.pz - 4;
      W._bullet(p, D2, ox, oy, oz, 0, 0, 1, D2.power, 0);
      g.advance(0.1);
      res[k] = { through: h.h.wounds.filter((w) => w.type === 'gunshot').length, all: h.h.wounds.map((w) => w.type).join(',') };
    }
    g.paused = true;
    return res;
  });
  check('a sniper round goes through a medium vest; a pellet of buckshot is stopped by a light one, as a pistol round is by a medium', arm.sniper.through >= 1 && arm.buck.through === 0 && arm.pistol.through === 0, JSON.stringify(arm));
  // the shotgun
  const sg = await run(() => {
    const g = window.__game, p = g.player, W = g.weapons;
    g.paused = false;
    W.dropFrom(p, true);
    const it = W.spawn('mossberg', p.x, 0.6, p.z + 1); g.advance(0.6); W.pickUp(it); g.advance(1.2);
    const d = window.T.dummy(1, 0); d.reset(p.x, p.z + 5, Math.PI); g.advance(0.3);
    const c = d.bodies[2], cam = g.camera.position;
    const aim = () => { g.camYaw = Math.atan2(c.px - cam.x, c.pz - cam.z); g.camPitch = Math.atan2(c.py - cam.y, Math.hypot(c.px - cam.x, c.pz - cam.z)); };
    aim(); g.advance(0.3); aim(); g.advance(1 / 60); aim();
    const out = { held: p.weapon === it, mag: it.ammo };
    const w0 = d.h.wounds.length, c0 = W.casings.length;
    out.fired = W.fire(); g.advance(0.05);
    out.pellets = d.h.wounds.length - w0;
    out.action = p.reload && p.reload.kind; out.blocked = !W.fire();
    // the forend back and forward, and the left hand with it
    const hand = p.bodies[7], q = it.q, fz = [2 * (q[0] * q[2] + q[3] * q[1]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])];
    // (the palm, measured along the gun, against the point on the forend it holds)
    const pm = [0, 0, 0], along = (x, z) => x * fz[0] + z * fz[1];
    p.palmAt(0, pm);
    let back = 0, handBack = 0, gap = 0; const h0 = along(pm[0], pm[2]);
    for (let i = 0; i < 12; i++) {
      g.advance(0.04); back = Math.max(back, it.slide || 0);
      p.palmAt(0, pm); const a = along(pm[0], pm[2]); handBack = Math.max(handBack, h0 - a);
      if (p._foreT) gap = Math.max(gap, Math.abs(a - along(p._foreT.x, p._foreT.z)));
    }
    g.advance(0.3);
    const hull = W.casings[W.casings.length - 1];
    out.pump = { back: +back.toFixed(2), hand: +handBack.toFixed(3), gap: +gap.toFixed(3), hull: !!(hull && hull.size && hull.size[0] > 0.015), ready: !p.reload && it.cycled === true };
    // emptied, then loaded a shell at a time
    for (let k = 0; k < 10 && it.ammo > 0; k++) { for (let i = 0; i < 40 && (p.reload || W.cool > 0); i++) g.advance(0.05); W.fire(); g.advance(0.1); }
    for (let i = 0; i < 40 && p.reload; i++) g.advance(0.05);
    out.empty = it.ammo;
    W.reload();
    const seen = [];
    for (let i = 0; i < 20; i++) { g.advance(0.1); if (seen[seen.length - 1] !== it.ammo) seen.push(it.ammo); }
    out.loading = seen.join(',');
    // the trigger in the middle of it: it stops, the pump is worked (nothing was in the chamber), and it fires
    let fired = false;
    for (let i = 0; i < 40 && !fired; i++) { fired = W.fire(); g.advance(0.05); }
    out.interrupted = fired; out.after = it.ammo;
    g.paused = true;
    return out;
  });
  check('the Mossberg 500: six shells, nine pellets of buckshot to a shot (a man five metres off, full of them)', sg.held && sg.mag === 6 && sg.fired && sg.pellets >= 4, JSON.stringify({ mag: sg.mag, pellets: sg.pellets }));
  check('after every shot the pump: the forend back and forward with the hand on it, a red hull out of the side; nothing fires till it is done', sg.action === 'pump' && sg.blocked && sg.pump.back > 0.8 && sg.pump.hand > 0.035 && sg.pump.gap < 0.025 && sg.pump.hull && sg.pump.ready, JSON.stringify({ action: sg.action, blocked: sg.blocked, ...sg.pump }));
  check('RELOAD feeds shells into the tube one at a time; the trigger stops it and fires', sg.empty === 0 && /^0,1,2,3/.test(sg.loading) && sg.interrupted, JSON.stringify({ empty: sg.empty, loading: sg.loading, interrupted: sg.interrupted, after: sg.after }));
  // a bot with each: they fire, and work the action
  const bots = await run(() => {
    const g = window.__game, B = g.bots, W = g.weapons, out = {};
    g.paused = false;
    for (const [type, dist] of [['mossberg', 8], ['l96a1', 30]]) {
      B.clear(); for (const o of g.humans.slice()) if (!o.isPlayer) g.removeHuman(o);
      const b = B.spawn({ persona: 'camper' }); b.thinkT = 999;
      const h = b.h; g.advance(0.5); if (h.car) g.traffic.exit(h);
      W.dropFrom(h, true); h.reset(-54, -40, 0); g.advance(0.2);
      W.give(h, type, true); g.advance(1);
      const d = window.T.dummy(1, 0); d.reset(-54, -40 + dist, Math.PI); g.advance(0.3);
      b.brain.setPlan({ action: 'attack', target: 'p' + d.id }, 'test');
      let cycles = 0, was = false;
      for (let i = 0; i < 150 && d.h.alive && d.h.condition.pct > 40; i++) { b.thinkT = 999; g.advance(0.1); const c = !!(h.reload && h.reload.cycle); if (c && !was) cycles++; was = c; }
      out[type] = { weapon: h.weapon && h.weapon.type, cycles, hurt: Math.round(d.h.condition.pct), wounds: d.h.wounds.length };
    }
    B.clear();
    g.paused = true;
    return out;
  });
  check('a bot fires either, and works the bolt or the pump after each shot', bots.mossberg.cycles >= 1 && bots.mossberg.wounds >= 1 && bots.l96a1.cycles >= 1 && bots.l96a1.wounds >= 1, JSON.stringify(bots));
}

/* ------------------------------ rockets and grenades ------------------------------ */
head('Rockets and grenades');
if (want('Rockets and grenades')) {
  await run(() => { V.stage(); const g = window.__game; g.player.reset(-54, -60, 0); g.camYaw = 0; g.camPitch = -0.05; g.advance(0.3); g.paused = true; });
  const listed = await run(() => ['rpg7', 'f1'].map((k) => { const b = document.querySelector(`[data-spawn="${k}"]`); return b ? b.querySelector('b').textContent : null; }));
  await t.page.click('#btn-menu');
  await t.page.click('[data-spawn="rpg7"]');
  await t.page.click('[data-close="sandbox"]');
  const rk = await run(() => {
    const g = window.__game, p = g.player, W = g.weapons, Tr = g.traffic, A = g.army;
    g.paused = false; g.advance(0.5);
    const it = W.items.find((i) => i.type === 'rpg7' && i.body);
    if (!it) { g.paused = true; return { found: false }; }
    p.reset(it.body.px, it.body.pz - 0.6, 0); g.advance(0.3);
    W.pickUp(it); g.advance(1.2);
    p.reset(-54, -60, 0); g.advance(0.3);
    const car = Tr.spawnParked('sedan', p.x + 0.5, p.z + 28, Math.PI / 2);
    const back = V.still(g.spawnHuman(p.x, p.z - 2.2, 0)), side = V.still(g.spawnHuman(p.x + 2.6, p.z - 0.4, 0));
    g.advance(0.5);
    const at = { px: car.x, py: 1.0, pz: car.z };
    for (let i = 0; i < 30; i++) { V.aimAt(at); g.advance(1 / 60); }
    const out = { found: true, held: p.weapon === it, mag: it.ammo, label: document.querySelector('#attack-label').textContent };
    const b0 = A.stats.booms, h0 = A.stats.heat || 0;
    out.fired = W.fire();
    out.flying = A.shots.filter((s) => s.kind === 'rocket' && s.by === p).length;
    out.ammo = it.ammo;
    let maxSp = 0, minSp = 999, t = 0;
    for (let i = 0; i < 90 && A.shots.some((s) => s.kind === 'rocket'); i++) {
      for (const s of A.shots) if (s.kind === 'rocket') { const v = Math.hypot(s.vx, s.vy, s.vz); maxSp = Math.max(maxSp, v); minSp = Math.min(minSp, v); }
      g.advance(1 / 60); t += 1 / 60;
    }
    out.flight = { t: +t.toFixed(2), from: Math.round(minSp), to: Math.round(maxSp), booms: A.stats.booms - b0, heat: (A.stats.heat || 0) - h0 };
    out.car = { hp: Math.round(car.hp), burning: car.fire >= 0 || car.wreck };
    g.advance(0.5);
    const burns = (h) => +Array.from(h.h.burns).reduce((a, b) => a + b, 0).toFixed(1);
    out.back = { down: back.state === 2, burns: burns(back) };
    out.side = { down: side.state === 2, burns: burns(side) };
    // RELOAD: the tube stood up, the next rocket from the bag on the back into its mouth
    W.reload(); out.kind = p.reload && p.reload.kind;
    let inHand = false, tilt = 0;
    for (let i = 0; i < 300 && p.reload; i++) { g.advance(1 / 60); if (p.reload && p.reload.magIdx >= 0) inHand = true; tilt = Math.max(tilt, p.anim.reloadW); }
    out.reload = { inHand, tilt: +tilt.toFixed(2), ammo: it.ammo, done: !p.reload };
    g.paused = true;
    return out;
  });
  check('an RPG-7 and F1 grenades in the spawn menu', listed[0] === 'RPG-7' && listed[1] === 'F1 grenade', JSON.stringify(listed));
  check('the RPG-7: one rocket; FIRE sends it, faster and faster, at whatever the crosshair is on', rk.found && rk.held && rk.mag === 1 && rk.label === 'FIRE' && rk.fired && rk.flying === 1 && rk.ammo === 0 && rk.flight.to > rk.flight.from + 10 && rk.flight.booms === 1, JSON.stringify(rk));
  check('a car it hits square burns (its shaped charge, more than the blast alone)', rk.flight.heat === 1 && rk.car.burning && rk.car.hp === 0, JSON.stringify({ flight: rk.flight, car: rk.car }));
  check('the back blast: a man close behind the tube is thrown and burnt; a man beside it is not', rk.back.down && rk.back.burns > 3 && !rk.side.down && rk.side.burns === 0, JSON.stringify({ back: rk.back, side: rk.side }));
  check('RELOAD stands the tube up and feeds the next rocket into its mouth, from the hand', rk.kind === 'rocket' && rk.reload.inHand && rk.reload.tilt > 0.8 && rk.reload.ammo === 1 && rk.reload.done, JSON.stringify({ kind: rk.kind, ...rk.reload }));
  const rk2 = await run(() => {
    const g = window.__game, p = g.player, W = g.weapons, Tr = g.traffic, A = g.army;
    g.paused = false; Tr.clearCars(); for (const o of g.humans.slice()) if (!o.isPlayer) g.removeHuman(o);
    const it = p.weapon, out = {};
    const full = () => { if (it.ammo <= 0) { W.reload(); for (let i = 0; i < 300 && p.reload; i++) g.advance(1 / 60); } };
    const shoot = (at) => { full(); for (let i = 0; i < 25; i++) { V.aimAt(at); g.advance(1 / 60); } W.cool = 0; const f = W.fire(); for (let i = 0; i < 60; i++) g.advance(1 / 60); return f; };
    // 1. too close to the tube to have armed: it breaks on the van, and nothing goes off
    const van = Tr.spawnParked('van', p.x, p.z + 3.4, Math.PI / 2); g.advance(0.4);
    const b0 = A.stats.booms, d0 = A.stats.duds || 0;
    out.dud = { fired: shoot({ px: van.x, py: 1.1, pz: van.z }), duds: (A.stats.duds || 0) - d0, booms: A.stats.booms - b0, burning: van.fire >= 0, me: p.h.alive && p.state !== 2 };
    Tr.clearCars(); g.advance(0.2);
    // 2. a tank: twice, and it burns
    const tk = Tr.spawnParked('tank', p.x, p.z + 30, Math.PI / 2); g.advance(0.5);
    const hp = [];
    for (let n = 0; n < 2; n++) { shoot({ px: tk.x, py: (tk.y || 0) + 1.0, pz: tk.z }); hp.push(Math.round(tk.hp)); }
    out.tank = { hp, burning: tk.fire >= 0 || tk.wreck };
    Tr.clearCars(); g.advance(0.2);
    // 3. a police helicopter hanging in the air (its doors open on either side): one, and it is coming down
    const hl = g.air.spawn('gunner');
    if (hl) {
      hl.update = () => {};
      hl.x = p.x; hl.z = p.z + 36; hl.y = 12; hl.vx = hl.vy = hl.vz = 0; hl.group.position.set(hl.x, hl.y, hl.z);
      g.advance(0.1);
      shoot({ px: hl.x, py: hl.y + 1.2, pz: hl.z });
      out.heli = { hp: Math.round(hl.hp) };
    }
    g.air.clear();
    // 4. not from a car seat
    const car = Tr.spawnParked('sedan', p.x + 3, p.z, 0); g.advance(0.3);
    full();
    W.select(-1); g.advance(0.8);
    Tr.enter(p, car); g.advance(1.2);
    W.cool = 0;
    const gun = W.carGun(), toast = document.querySelector('#toast').textContent;
    out.car = { in: p.car === car, gun, toast, fired: W._rocket(p, it), ammo: it.ammo };
    Tr.exit(p); g.advance(1);
    Tr.clearCars();
    g.paused = true;
    return out;
  });
  check('it arms only some metres from the tube: closer, it breaks on what it hits without going off', rk2.dud.fired && rk2.dud.duds === 1 && rk2.dud.booms === 0 && !rk2.dud.burning && rk2.dud.me, JSON.stringify(rk2.dud));
  check('a tank takes one on its armour, and a second sets it burning', rk2.tank.hp[0] > 0 && rk2.tank.hp[0] < 80 && rk2.tank.burning, JSON.stringify(rk2.tank));
  check('a police helicopter hit square is brought down', !!rk2.heli && rk2.heli.hp <= 0, JSON.stringify(rk2.heli));
  check('it cannot be fired from a car seat (the back blast would fill the car)', rk2.car.in && !rk2.car.gun && !rk2.car.fired && rk2.car.ammo === 1 && /back blast/.test(rk2.car.toast), JSON.stringify(rk2.car));
  // F1 grenades
  const gr = await run(() => {
    const g = window.__game, p = g.player, W = g.weapons, G = g.grenades;
    g.paused = false;
    for (const it of W.items.slice()) W.remove(it);
    p.reset(-54, -60, 0); p.h.god = true; g.advance(0.3);
    const it = V.give('f1'); g.advance(1);
    const out = { held: p.weapon === it, ammo: it.ammo, label: document.querySelector('#attack-label').textContent, box: document.querySelector('#ammo').textContent };
    const throwFor = (frames) => {
      g.camYaw = 0; g.camPitch = 0.05;
      T.press('attack');
      let pin = -1, k = 0;
      for (let i = 0; i < frames; i++) { g.camYaw = 0; g.camPitch = 0.05; g.advance(1 / 60); if (pin < 0 && p.throwing && p.throwing.pin) pin = i; if (p.throwing) k = p.throwing.k; }
      const box = document.querySelector('#ammo').textContent, act = p.anim.action && p.anim.action.name, before = G.list.length;
      T.release('attack');
      const x0 = p.x, z0 = p.z;
      for (let i = 0; i < 60 && G.list.length === before; i++) { g.camYaw = 0; g.advance(1 / 60); }
      // (the fuse burns from the moment it leaves the hand)
      const one = G.list[G.list.length - 1], t0 = g.time;
      let rest = null, burst = -1;
      for (let i = 0; i < 330; i++) {
        g.advance(1 / 60);
        if (!G.list.includes(one)) { burst = +(g.time - t0).toFixed(2); break; }
        if (!rest && Math.hypot(one.body.vx, one.body.vy, one.body.vz) < 0.4) rest = +Math.hypot(one.body.px - x0, one.body.pz - z0).toFixed(1);
      }
      return { pin, k: +k.toFixed(2), box, act, out: !!one, rest, burst, fuse: one ? +one.fuse.toFixed(2) : -1 };
    };
    const f0 = G.stats.frags;
    out.full = throwFor(70);
    out.afterFull = { ammo: it.ammo, held: p.weapon === it, frags: G.stats.frags - f0 };
    out.tap = throwFor(3);
    out.left = it.ammo;
    // knocked flat with the pin out: it falls from the hand, live
    g.camYaw = 0; T.press('attack');
    for (let i = 0; i < 40 && !(p.throwing && p.throwing.pin); i++) g.advance(1 / 60);
    const pinned = !!(p.throwing && p.throwing.pin), n0 = G.list.length;
    p.toRagdoll(); g.advance(1 / 60); g.advance(1 / 60);
    T.release('attack');
    const dropped = G.list[G.list.length - 1];
    out.dropped = { pinned, live: G.list.length - n0, near: dropped ? +Math.hypot(dropped.body.px - p.x, dropped.body.pz - p.z).toFixed(1) : -1, ammo: it.ammo };
    G.clear();
    // and that was the last: nothing left in the hand
    out.gone = { inHand: p.weapon === it, carried: W.inventory.includes(it), exists: W.items.includes(it) };
    for (let i = 0; i < 180 && p.state === 2; i++) g.advance(1 / 60);
    p.h.god = false;
    g.paused = true;
    return out;
  });
  check('F1 grenades: three to a pick up; FIRE says THROW, and the ammo box how many are left', gr.held && gr.ammo === 3 && gr.label === 'THROW' && gr.box === '3 LEFT', JSON.stringify({ held: gr.held, ammo: gr.ammo, label: gr.label, box: gr.box }));
  check('FIRE held: the arm goes back, the pin comes out, and the throw grows stronger the longer it is held', gr.full.act === 'grenadeThrow' && gr.full.pin > 0 && gr.full.k === 1 && gr.tap.k < 0.3 && /^THROW 100%$/.test(gr.full.box), JSON.stringify({ full: gr.full, tap: gr.tap.k }));
  check('let go and it is thrown along the crosshair, far; a tap only lobs it', gr.full.out && gr.full.rest > 14 && gr.tap.out && gr.tap.rest > 1 && gr.tap.rest < 10, JSON.stringify({ full: gr.full.rest, tap: gr.tap.rest }));
  check('three to four seconds after it leaves the hand, it bursts: its pieces fly out every way', gr.full.burst >= 3.1 && gr.full.burst <= 4.3 && Math.abs(gr.full.burst - gr.full.fuse) < 0.1 && gr.afterFull.frags >= 100, JSON.stringify({ burst: gr.full.burst, fuse: gr.full.fuse, frags: gr.afterFull.frags }));
  check('knocked flat with the pin out, it falls from the hand, live; and after the last, the hand is empty', gr.dropped.pinned && gr.dropped.live === 1 && gr.dropped.near < 1.5 && gr.dropped.ammo === 0 && !gr.gone.inHand && !gr.gone.carried && !gr.gone.exists, JSON.stringify({ dropped: gr.dropped, gone: gr.gone }));
  const fr = await run(() => {
    const g = window.__game, p = g.player, G = g.grenades;
    g.paused = false;
    const empty = () => { for (const o of g.humans.slice()) if (!o.isPlayer) g.removeHuman(o); };
    empty();
    p.reset(-54, -90, 0); g.advance(0.3);
    const cx = -54, cz = -60, out = {};
    // where it went off: a man two metres off, one four, one thirty
    const ds = [2, 4, 30], vs = ds.map((d, i) => V.still(g.spawnHuman(cx + Math.cos(i * 2.1) * d, cz + Math.sin(i * 2.1) * d, 0)));
    g.advance(0.3);
    G.live(p, cx, 0.3, cz, 0, 0, 0, 0.05, false, false);
    for (let i = 0; i < 40; i++) g.advance(1 / 60);
    out.hit = vs.map((v, i) => ({ d: ds[i], wounds: v.h.wounds.length, down: v.state === 2, pct: Math.round(v.h.condition.pct) }));
    // people who see one land near them run from it: three of them, whatever they are like, one at a time
    out.ran = [];
    for (let k = 0; k < 3; k++) {
      empty();
      const man = g.spawnHuman(cx + 5, cz, -Math.PI / 2); g.advance(0.5);
      const d0 = Math.hypot(man.x - cx, man.z - cz);
      G.live(p, cx, 1.4, cz, 0, 1, 0, 9, false, false);
      for (let i = 0; i < 210; i++) g.advance(1 / 60);
      out.ran.push({ from: +d0.toFixed(1), to: +Math.hypot(man.x - cx, man.z - cz).toFixed(1), saw: !!man.mind && man.mind.memory.some((m) => m.kind === 'grenade') });
      G.clear();
    }
    empty();
    g.paused = true;
    return out;
  });
  check('it wounds whoever is close (most of all the nearest) and leaves somebody thirty metres off alone', fr.hit[0].wounds >= 2 && fr.hit[0].down && fr.hit[1].wounds >= 1 && fr.hit[2].wounds === 0, JSON.stringify(fr.hit));
  check('people who see a grenade land near them run from it', fr.ran.every((r) => r.saw && r.to > r.from + 3), JSON.stringify(fr.ran));
  // bots: the RPG at a car, a grenade at somebody a throw away, and away from one burning at their feet
  const bt = await run(() => {
    const g = window.__game, B = g.bots, W = g.weapons, Tr = g.traffic, G = g.grenades, out = {};
    g.paused = false;
    const fresh = () => {
      B.clear(); g.police?.reset(); for (const o of g.humans.slice()) if (!o.isPlayer) g.removeHuman(o);
      Tr.clearCars(); G.clear();
      const b = B.spawn({ persona: 'camper' }); b.thinkT = 999; g.advance(0.5);
      if (b.h.car) Tr.exit(b.h);
      W.dropFrom(b.h, true); b.h.reset(-54, -40, 0); g.advance(0.2);
      return b;
    };
    // 1. an RPG (and a steady hand), and somebody sitting still at the wheel of a car thirty metres off
    let b = fresh(), h = b.h;
    b.skill = 1;
    W.give(h, 'm1911', true); W.give(h, 'rpg7', true); g.advance(1);
    const car = Tr.spawnParked('sedan', -54, -10, Math.PI / 2), d = V.still(window.T.dummy(1, 0)); g.advance(0.3);
    Tr.enter(d, car); car.hand = 1; g.advance(0.5);
    const r0 = W.stats.rockets || 0;
    b.brain.setPlan({ action: 'attack', target: 'p' + d.id }, 'test');
    for (let i = 0; i < 120 && !(car.fire >= 0 || car.wreck); i++) { b.thinkT = 999; g.advance(0.1); }
    out.rpg = { weapon: h.weapon && h.weapon.type, rockets: (W.stats.rockets || 0) - r0, burning: car.fire >= 0 || car.wreck };
    // 2. grenades, and a man fourteen metres off
    b = fresh(); h = b.h;
    W.give(h, 'ak47', true); W.give(h, 'f1', true); g.advance(1);
    const m = V.still(window.T.dummy(1, 0)); m.reset(-54, -26, Math.PI); g.advance(0.3);
    const t0 = G.stats.thrown;
    b.brain.nadeT = 0;
    b.brain.setPlan({ action: 'attack', target: 'p' + m.id }, 'test');
    let landed = -1;
    for (let i = 0; i < 100 && G.stats.thrown === t0; i++) { b.thinkT = 999; g.advance(0.1); }
    const mine = G.list.find((x) => x.by === h);
    for (let i = 0; i < 60 && mine && G.list.includes(mine); i++) { g.advance(0.05); if (mine.down) { landed = +Math.hypot(mine.body.px - m.x, mine.body.pz - m.z).toFixed(1); break; } }
    out.nade = { thrown: G.stats.thrown - t0, by: !!mine, landed };
    G.clear();
    // 3. nothing but grenades: one thrown, the rest go back on the belt, and its fists come up
    b = fresh(); h = b.h;
    W.give(h, 'f1', true); g.advance(1);
    const m3 = V.still(window.T.dummy(1, 0)); m3.reset(-54, -26, Math.PI); g.advance(0.3);
    const t3 = G.stats.thrown;
    b.brain.nadeT = 0;
    b.brain.setPlan({ action: 'attack', target: 'p' + m3.id }, 'test');
    let fists = false;
    for (let i = 0; i < 100 && !fists; i++) { b.thinkT = 999; g.advance(0.1); G.clear(); fists = G.stats.thrown > t3 && !h.weapon && !h.swap; }
    out.fists = { thrown: G.stats.thrown - t3, fists, left: (h.kit || []).filter((x) => x.type === 'f1').map((x) => x.ammo)[0] || 0 };
    // 4. a grenade at its own feet: away from it
    b = fresh(); h = b.h;
    b.brain.setPlan({ action: 'wait', idle: true }, 'test');
    const x0 = h.x, z0 = h.z;
    G.live(h, x0 + 1.5, 0.4, z0, 0, 0, 0, 9, false, false);
    for (let i = 0; i < 20; i++) { b.thinkT = 999; g.advance(0.1); }
    out.flee = { moved: +Math.hypot(h.x - x0, h.z - z0).toFixed(1), away: +Math.hypot(h.x - (x0 + 1.5), h.z - z0).toFixed(1) };
    G.clear(); B.clear(); Tr.clearCars();
    g.paused = true;
    return out;
  });
  check('a bot fires the RPG-7 at somebody in a car, and the car burns', bt.rpg.rockets >= 1 && bt.rpg.burning, JSON.stringify(bt.rpg));
  check('a bot throws a grenade at somebody a throw away, and it comes down near them', bt.nade.thrown >= 1 && bt.nade.by && bt.nade.landed >= 0 && bt.nade.landed < 6, JSON.stringify(bt.nade));
  check('a bot with nothing but grenades throws one, puts the rest away and brings its fists up', bt.fists.thrown === 1 && bt.fists.fists && bt.fists.left === 2, JSON.stringify(bt.fists));
  check('and a bot runs from a grenade burning at its feet', bt.flee.away > 6, JSON.stringify(bt.flee));
}

/* ------------------------- car chases and crime scenes ------------------------- */
head('Car chases and crime scenes');
if (want('Car chases and crime scenes')) {
  // (the middle row of junctions, west to east: a long straight run through the city)
  await run(() => {
    const g = window.__game, J = g.city.junctions, zs = [...new Set(J.map((j) => Math.round(j.z)))].sort((u, v) => u - v);
    const zRow = zs[Math.floor(zs.length / 2)], row = J.filter((j) => Math.round(j.z) === zRow).sort((u, v) => u.x - v.x);
    const a = row[0], b = row[row.length - 1], bl = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / bl, dz = (b.z - a.z) / bl;
    window.__row = { a, bl, dx, dz, yaw: Math.atan2(dx, dz), lane: (s) => ({ x: a.x + dx * s - dz * 2.15, z: a.z + dz * s + dx * 2.15 }) };
    // you, driving, kept to your lane by a hand on the wheel (the test's)
    window.__autopilot = (car, speed) => {
      const R = window.__row, I = g.input, al = (car.x - R.a.x) * R.dx + (car.z - R.a.z) * R.dz, la = R.lane(al + 12);
      const want = Math.atan2(la.x - car.x, la.z - car.z), ang = Math.atan2(Math.sin(want - car.yaw), Math.cos(want - car.yaw));
      I.move.x = Math.max(-1, Math.min(1, -ang * 2.6)); I.down.gas = Math.hypot(car.vx, car.vz) < speed; I.down.brake = false;
      return al;
    };
  });
  // what they know of you
  const id = await run(() => {
    V.stage();
    const g = window.__game, p = g.player, W = g.weapons, P = g.police, $ = (s) => document.querySelector(s);
    P.clear('test'); P.response.reset(); window.T.clear(); g.paused = false;
    const S = g.city.police; p.reset(-54, -40, 0); g.advance(0.3);
    const hud = () => ({ hollow: $('#wanted').classList.contains('hollow'), row: !$('#known').hidden, who: $('#known .who').classList.contains('on'), car: $('#known .car').classList.contains('on') });
    const out = {};
    const caller = g.spawnHuman(p.x + 30, p.z, 0); caller.brain = { update() {}, pause: 0 };
    P.report(caller, { kind: 'shooting', x: p.x, z: p.z, suspect: p, desc: '', look: { face: false, car: null } });
    g.advance(0.5);
    out.far = { wanted: P.wanted, face: P.face, ...hud() };
    // (an officer a few steps in front of you, facing you)
    const o = g.spawnOfficer(p.x, p.z + 5, Math.PI, { x: p.x, z: p.z + 5, yaw: Math.PI, kind: 'block' });
    g.camYaw = 0; g.advance(2);
    const k = o.mind.known.get(p.id);
    out.passed = { face: P.face, kw: k ? k.wanted : 0, suspect: o.brain.suspect === p };
    const it = W.spawn('glock', p.x + 0.3, 1, p.z); g.advance(0.3); W.pickUp(it); g.advance(1.5);
    out.armed = { face: P.face, kw: k ? k.wanted : 0, ...hud() };
    g.removeHuman(o); g.removeHuman(caller);
    // (and whatever was sent to that call, and the call itself)
    P.clear('test'); P.reports.length = 0; P.response.reset();
    for (const h of g.humans.slice()) if (h.officer) g.removeHuman(h);
    g.advance(0.2);
    // only a car seen: in it, they know it is you; out of it, out of sight, you are anybody again
    const car = g.traffic.spawnParked('sedan', p.x - 4, p.z + 2, 0); g.advance(0.3);
    P.raise(2, 'test: a car ran someone down', { x: p.x, z: p.z }, { kind: 'car', face: false, car });
    // (nobody sent, nobody out of the station: nobody to see you get in or out)
    const Rs = P.response; Rs.t.car = Rs.t.heli = Rs.t.van = Rs.t.swat = Rs.t.block = 999; Rs.reinT = 999;
    out.carOnly = { face: P.face, known: P.car === car, hunted: P.hunted, ...hud() };
    g.traffic.enter(p, car); g.advance(1.2);
    out.inCar = { hunted: P.hunted, ...hud() };
    g.traffic.exit(p); g.advance(1.2);
    out.outCar = { hunted: P.hunted, face: P.face, ...hud(), log: P.log.slice(-4).map((l) => l.text), cops: g.humans.filter((h) => h.officer).map((h) => Math.round(Math.hypot(h.x - p.x, h.z - p.z))) };
    P.clear('test');
    g.paused = true;
    return out;
  });
  check('a caller who could not make out your face: the stars go up, hollow, and the person icon stays off', id.far.wanted === 2 && !id.far.face && id.far.hollow && id.far.row && !id.far.who, JSON.stringify(id.far));
  check('an officer you walk past does not know you (nothing in your hand): not wanted, as far as they can tell', !id.passed.face && !id.passed.kw && !id.passed.suspect, JSON.stringify(id.passed));
  check('a gun in your hand close by, near where it happened: they know who you are, the stars fill in and the person icon shows', id.armed.face && id.armed.kw === 2 && !id.armed.hollow && id.armed.who, JSON.stringify(id.armed));
  check('they know only your car: in it, the car icon, and they know it is you; out of it unseen, you are anybody again', id.carOnly.known && !id.carOnly.hunted && id.inCar.hunted && id.inCar.car && !id.outCar.hunted && !id.outCar.car, JSON.stringify({ carOnly: id.carOnly, inCar: id.inCar, outCar: id.outCar }));

  // a gun out of the window
  const db = await run(() => {
    V.stage();
    const g = window.__game, p = g.player, W = g.weapons, $ = (s) => document.querySelector(s);
    window.T.clear(); g.paused = false;
    p.reset(-54, -40, 0); g.camYaw = 0; g.advance(0.3);
    const it = W.spawn('glock', p.x + 0.3, 1, p.z); g.advance(0.3); W.pickUp(it); g.advance(1.2); W.select(-1); g.advance(1);
    const car = g.traffic.spawnParked('sedan', p.x + 3, p.z, 0); g.advance(0.3);
    g.traffic.enter(p, car); g.advance(1.5);
    const out = { btn: !$('#btn-cgun').hidden };
    out.drew = W.carGun(); g.advance(1.2);
    out.ui = { gunout: $('#hud').classList.contains('gunout'), fire: !$('#btn-vfire').hidden, ammo: $('#vgun').textContent };
    out.window = !!(car.windows[2] && car.windows[2].broken);
    const d = window.T.dummy(1, 0), lx = Math.cos(car.yaw), lz = -Math.sin(car.yaw);
    const aimAt = () => { const c = d.bodies[2]; g.camYaw = Math.atan2(c.px - g.camera.position.x, c.pz - g.camera.position.z); g.camPitch = Math.atan2(c.py - g.camera.position.y, Math.hypot(c.px - g.camera.position.x, c.pz - g.camera.position.z)); };
    // (a man six metres off to one side, a little ahead, so that the line out passes through a front window)
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const at = (side) => { d.reset(car.x + lx * 6 * side + fx * 1.2, car.z + lz * 6 * side + fz * 1.2, Math.atan2(-lx * side, -lz * side)); g.advance(0.5); for (let i = 0; i < 25; i++) { aimAt(); g.advance(1 / 60); } aimAt(); };
    at(1);
    const m = it.muzzleWorld, ml = [0, 0, 0]; car.toLocal(m[0], m[1], m[2], ml); out.muzzleOut = +ml[0].toFixed(2);
    let w0 = d.h.wounds.length; out.fired = W.fire(); g.advance(0.3); out.left = d.h.wounds.length > w0;
    at(-1);
    w0 = d.h.wounds.length; const before = car.windows.map((w) => !!(w && w.broken));
    for (let i = 0; i < 3; i++) { W.cool = 0; W.fire(); for (let k = 0; k < 15; k++) { aimAt(); g.advance(1 / 60); } }
    // (out through whichever of the far side's windows the line went: front or back)
    const broke = car.windows.map((w, i) => (w && w.broken && !before[i] ? i : -1)).filter((i) => i >= 0);
    out.across = { hit: d.h.wounds.length > w0, broke, glass: broke.includes(4) };
    g.paused = true;
    return out;
  });
  check('in a car with a gun on you: GUN puts it out of the window (the window comes down), FIRE and the rounds left on the screen', db.btn && db.drew && db.ui.gunout && db.ui.fire && /GLOCK/.test(db.ui.ammo) && db.window, JSON.stringify(db));
  check('out of the window it hits a man six metres off; across the car, the round goes out through the far window', db.fired && db.left && db.muzzleOut > 0.9 && db.across.hit && db.across.glass, JSON.stringify({ fired: db.fired, left: db.left, muzzleOut: db.muzzleOut, across: db.across }));

  // tyres
  const ty = await run(() => {
    V.stage();
    const g = window.__game, p = g.player, W = g.weapons, T = g.traffic;
    window.T.clear(); g.paused = false;
    p.reset(-54, -40, 0); g.advance(0.3);
    // (its left side toward you, four metres off)
    const car = T.spawnParked('sedan', p.x - 1.3, p.z + 4, Math.PI / 2); g.advance(0.3);
    const it = W.spawn('m1911', p.x + 0.3, 1, p.z); g.advance(0.3); W.pickUp(it); g.advance(1.2);
    // the front left tyre, and the crosshair on it
    const wp = car.wheelPos[0], at = [0, 0, 0]; car.toWorld(wp[0] * 1.05, wp[1], wp[2], at);
    const aim = () => { g.camYaw = Math.atan2(at[0] - g.camera.position.x, at[2] - g.camera.position.z); g.camPitch = Math.atan2(at[1] - g.camera.position.y, Math.hypot(at[0] - g.camera.position.x, at[2] - g.camera.position.z)); };
    g.aimToggle = true;
    for (let i = 0; i < 40; i++) { aim(); g.advance(1 / 60); }
    let n = 0; const y0 = car.y;
    for (let i = 0; i < 6 && !(car.flat && car.flat[0]); i++) { W.cool = 0; W.fire(); n++; for (let k = 0; k < 12; k++) { aim(); g.advance(1 / 60); } }
    g.aimToggle = false; g.advance(0.6);
    const out = { flat: !!(car.flat && car.flat[0]), shots: n, flats: car.flats || 0, pull: +(car.pull || 0).toFixed(3) };
    // a car on a flat: slower, and it pulls
    T.enter(p, car); g.advance(1.2);
    const I = g.input; I.down.gas = true; I.move.x = 0;
    let top = 0; for (let i = 0; i < 80; i++) { g.advance(0.05); top = Math.max(top, Math.hypot(car.vx, car.vz)); }
    I.down.gas = false; I.down.brake = true; for (let i = 0; i < 40; i++) g.advance(0.05); I.down.brake = false;
    out.top = +top.toFixed(1);
    T.exit(p);
    g.paused = true;
    return out;
  });
  check('a round into a tyre bursts it: that corner down on its rim, and the car pulls to that side', ty.flat && ty.flats === 1 && Math.abs(ty.pull) > 0.02, JSON.stringify(ty));

  // a car chase
  const ch = await run(() => {
    V.stage();
    const g = window.__game, p = g.player, T = g.traffic, P = g.police, I = g.input, R = window.__row;
    window.T.clear(); P.clear('test'); P.response.reset(); g.paused = false;
    const s0 = R.lane(10);
    p.reset(s0.x - 3, s0.z, 0); g.advance(0.3);
    const car = T.spawnParked('sedan', s0.x, s0.z, R.yaw); g.advance(0.2);
    T.enter(p, car); g.advance(1.2);
    P.setWanted(2);
    const Rs = P.response; Rs.t.car = 999; Rs.t.block = 999; Rs.t.heli = 999;
    // (moving first: the patrol car comes up behind somebody already driving)
    for (let i = 0; i < 20; i++) { window.__autopilot(car, 11); g.advance(0.05); }
    const al0 = (car.x - R.a.x) * R.dx + (car.z - R.a.z) * R.dz, u0 = R.lane(al0 - 16);
    const unit = T.spawnUnit('police', { x: u0.x, z: u0.z, yaw: R.yaw });
    const pass = unit.seats[1];
    let shots = 0, leaned = false;
    const fire0 = g.weapons.npcFire.bind(g.weapons);
    g.weapons.npcFire = (h, aim, sk) => { const ok = fire0(h, aim, sk); if (ok && h === pass) shots++; return ok; };
    // (where it was when it boxed you in, whenever that was: spun to a stop by it, or stopped on purpose)
    let box = null;
    const boxed = () => { if (!box && unit.ai.state === 'arrived' && unit.boxing != null) box = { d: +Math.hypot(unit.x - car.x, unit.z - car.z).toFixed(1), slot: unit.boxing, t: +g.time.toFixed(1) }; };
    for (let i = 0; i < 400; i++) {
      const al = window.__autopilot(car, 11);
      g.advance(0.05);
      if (pass && pass.carShoot) leaned = true;
      boxed();
      // (once boxed in, stay stopped: see whether they get out)
      if (box) break;
      if (al > R.bl - 30) break;
    }
    g.weapons.npcFire = fire0;
    const mid = { rams: T.stats.rams || 0, pits: T.stats.pits || 0, pitHits: T.stats.pitHits || 0, leaned, shots, flats: car.flats || 0, hp: Math.round(car.hp) };
    // stop: they box you in, and get out
    I.down.gas = false; I.down.brake = true; I.move.x = 0;
    for (let i = 0; i < 200; i++) { g.advance(0.05); boxed(); if (Math.hypot(car.vx, car.vz) < 0.3) I.down.brake = false; if (unit.ai.state === 'arrived' && unit.seats.every((h) => !h || h.isPlayer)) break; }
    for (let i = 0; i < 30; i++) g.advance(0.05);
    const end = { boxed: T.stats.boxed || 0, box, out: unit.seats.filter((h) => h).length === 0 };
    I.down.brake = false;
    P.clear('test');
    g.paused = true;
    return { mid, end };
  });
  check('in a chase, a patrol car rams your back bumper or turns into your back corner (the PIT)', ch.mid.rams + ch.mid.pitHits >= 1, JSON.stringify(ch.mid));
  check('the officer beside its driver leans out of the window and shoots at your tyres', ch.mid.leaned && ch.mid.shots >= 1, JSON.stringify(ch.mid));
  check('stop (or be spun to a stop), and they box you in: the car pulls up hard by yours and its two get out', ch.end.boxed >= 1 && !!ch.end.box && ch.end.box.d < 9 && ch.end.out, JSON.stringify(ch.end));

  // a road block
  const rb = await run(() => {
    V.stage();
    const g = window.__game, p = g.player, T = g.traffic, P = g.police, I = g.input, R = window.__row, Rs = P.response;
    window.T.clear(); P.clear('test'); Rs.reset(); g.paused = false;
    const s0 = R.lane(10);
    p.reset(s0.x - 3, s0.z, 0); g.advance(0.3);
    const car = T.spawnParked('sedan', s0.x, s0.z, R.yaw); g.advance(0.2);
    T.enter(p, car); g.advance(1.2);
    p.h.god = true;
    P.setWanted(3);
    Rs.t.car = 999; Rs.t.heli = 999; Rs.t.van = 999; Rs.t.swat = 999; Rs.t.block = 0.5;
    let block = null;
    for (let i = 0; i < 320; i++) {
      const al = window.__autopilot(car, 12);
      g.advance(0.05);
      if (Rs.block && !block) { const B = Rs.block; block = { ahead: +(((B.x - R.a.x) * R.dx + (B.z - R.a.z) * R.dz) - al).toFixed(1), cars: B.cars.map((c) => c.kind), cops: B.cops.length, stinger: !!B.stinger, across: +Math.abs(Math.sin(B.cars[0].yaw - R.yaw)).toFixed(2) }; }
      if (al > R.bl - 20 || (car.flats >= 2 && Math.hypot(car.vx, car.vz) < 4)) break;
    }
    const out = { block, flats: car.flats || 0, stung: T.stats.stung || 0, blocks: Rs.stats.blocks };
    I.down.gas = false; I.move.x = 0;
    p.h.god = false;
    P.clear('test');
    g.paused = true;
    return out;
  });
  check('a road block across the street ahead of you: two patrol cars across it, officers behind them, a stinger laid in front', !!rb.block && rb.block.ahead > 25 && rb.block.cars.join() === 'police,police' && rb.block.cops >= 2 && rb.block.stinger && rb.block.across > 0.8, JSON.stringify(rb));
  check('drive over the stinger and your tyres go', rb.stung >= 1 && rb.flats >= 1, JSON.stringify({ stung: rb.stung, flats: rb.flats }));

  // a patrol car to a body, and the tape round it
  const sc = await run(() => {
    V.stage();
    const g = window.__game, p = g.player, P = g.police, Rs = P.response;
    window.T.clear(); P.clear('test'); Rs.reset(); g.paused = false;
    g.daylight.set('night');
    p.reset(-54, -40, 0); g.advance(0.3);
    const V0 = g.spawnHuman(p.x + 3, p.z + 4, 0); V0.brain = { update() {}, pause: 0 }; g.advance(0.3);
    V0.h._die('test'); V0.toRagdoll(); g.advance(1.5);
    const caller = g.spawnHuman(p.x + 8, p.z, 0); caller.brain = { update() {}, pause: 0 };
    const rep = P.report(caller, { kind: 'body', x: V0.x, z: V0.z, victim: V0, suspect: null, desc: '' });
    p.reset(p.x - 10, p.z - 6, 0);
    const out = {};
    let lit = 0;
    for (let i = 0; i < 360; i++) {
      g.advance(0.25);
      if (rep.car && !out.sent) out.sent = { from: Math.round(Math.hypot(rep.car.x - V0.x, rep.car.z - V0.z)), siren: rep.car.siren, unit: rep.car.unit, st: rep.car.ai && rep.car.ai.state, crew: rep.car.seats.filter(Boolean).length, t: +g.time.toFixed(1), v: [Math.round(V0.x), Math.round(V0.z)], c: [Math.round(rep.car.x), Math.round(rep.car.z)], people: g.humans.length, max: g.maxPeople };
      if (rep.car && rep.car.ai.state === 'arrived' && !out.parked) out.parked = Math.round(Math.hypot(rep.car.x - V0.x, rep.car.z - V0.z));
      lit = Math.max(lit, g.torches.stats.lit);
      const s = g.scenes.list[0];
      if (s && s.done && rep.scanned) { out.tape = { stakes: s.pts.filter((q) => q.idx >= 0).length, lengths: s.segs.filter(Boolean).length, r: s.r }; break; }
    }
    for (let i = 0; i < 16; i++) g.advance(0.25);
    out.scanned = !!rep.scanned; out.lit = lit;
    out.cops = (rep.car && rep.car.crew || []).map((h) => (h.removed ? 'removed: ' : '') + h.mind.doing);
    out.scenes = g.scenes.list.map((s) => [s.next, s.done]); out.status = rep.status; out.parked2 = out.parked;
    g.daylight.set('day');
    g.paused = true;
    return out;
  });
  check('a body called in, and no officer near: a patrol car is sent, lights going, and parks near it', !!sc.sent && sc.sent.siren && sc.parked != null && sc.parked < 12, JSON.stringify({ sent: sc.sent, parked: sc.parked }));
  check('its two read the prints, then walk a ring of stakes round the body and run the tape, and keep people back from it', sc.scanned && !!sc.tape && sc.tape.stakes === 8 && sc.tape.lengths === 8 && sc.cops.some((t) => /tape/.test(t)), JSON.stringify({ tape: sc.tape, cops: sc.cops }));
  check('after dark they use their flashlights', sc.lit >= 1, JSON.stringify({ lit: sc.lit }));

  // a bot driving, with a gun of its own: out of the window with it
  const bc = await run(() => {
    V.stage();
    const g = window.__game, B = g.bots, W = g.weapons, T = g.traffic;
    g.paused = false;
    window.T.clear();
    const b = B.spawn({ persona: 'camper' }); b.thinkT = 999;
    const h = b.h; g.advance(0.5); if (h.car) T.exit(h);
    W.dropFrom(h, true); h.reset(-54, -40, 0); g.advance(0.2);
    W.give(h, 'glock'); g.advance(0.3);
    const car = T.spawnParked('sedan', -54, -36, 0); g.advance(0.2);
    T.seat(h, car, 0, true); g.advance(0.5);
    const d = window.T.dummy(1, 0); d.reset(-54, -14, Math.PI); g.advance(0.3);
    b.brain.setPlan({ action: 'attack', target: 'p' + d.id }, 'test');
    let leaned = false;
    for (let i = 0; i < 160 && d.h.alive && d.h.condition.pct > 40; i++) { b.thinkT = 999; g.advance(0.1); if (h.carShoot && h.car) leaned = true; }
    const out = { inCar: h.car === car, leaned, weapon: h.weapon && h.weapon.type, wounds: d.h.wounds.length, hurt: Math.round(d.h.condition.pct) };
    B.clear();
    g.paused = true;
    return out;
  });
  check('a bot in a car with a gun of its own shoots out of the window at whoever it is after', bc.inCar && bc.leaned && bc.weapon === 'glock' && bc.wounds >= 1, JSON.stringify(bc));

  // a flashlight of your own
  const fl = await run(() => {
    V.stage();
    const g = window.__game, p = g.player, W = g.weapons;
    g.paused = false;
    const listed = !!document.querySelector('[data-spawn="flashlight"]');
    const it = W.spawn('flashlight', p.x + 0.3, 1, p.z); g.advance(0.3); W.pickUp(it); g.advance(1.2);
    const held = p.weapon === it;
    g.daylight.set('night'); g.advance(0.2);
    g.input._press('attack'); g.advance(0.05); g.input._release('attack'); g.advance(0.3);
    const on = !!it.on, lit = g.torches.stats.lit, beam = [...g.torches.beams.values()].some((m) => m.visible);
    g.input._press('attack'); g.advance(0.05); g.input._release('attack'); g.advance(0.3);
    const off = !it.on;
    g.daylight.set('day');
    g.paused = true;
    return { listed, held, on, lit, beam, off };
  });
  check('a flashlight in the spawn menu: picked up, FIRE turns it on (a beam of light at night) and off', fl.listed && fl.held && fl.on && fl.lit >= 1 && fl.beam && fl.off, JSON.stringify(fl));
}

head('Multiplayer');
if (want('Multiplayer')) {
  // a copy of the game on its own: nothing to play through
  const solo = await run(async () => {
    V.stage(); const ui = __ts.ui, mp = __ts.mp;
    ui.showMenu(); document.querySelector('#btn-mp').click();
    const out = { open: !document.querySelector('#mp').hidden, status: document.querySelector('#mp-status').textContent, servers: mp.servers.length, host: (await mp.host({ name: 'x' })).error || '' };
    ui.mpui.close(); ui.play(); __game.paused = true;
    return out;
  });
  check('opened on its own, MULTIPLAYER says it needs claude.ai, and there are no servers', solo.open && /claude\.ai/.test(solo.status) && solo.servers === 0 && /claude\.ai/.test(solo.host));

  // two players in one browser, each their own claude.ai viewer: A owns the page and is the admin; B is a friend
  const M = await openMany([{ uid: 'u_owner', owner: true }, { uid: 'u_friend' }], { width: 900, height: 540 });
  const [A, B] = M.pages;
  for (const x of [A, B]) await x.page.waitForFunction(() => window.__game && window.__ts.mp, null, { timeout: 180000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const step = async (secs, dt = 0.1) => { for (let s = 0; s < secs; s += dt) { for (const x of [A, B]) await x.ev((dt) => { const g = window.__game; g.paused = false; g.advance(dt); g.paused = true; }, dt); await sleep(12); } };
  const enter = (x, email, name) => x.ev(async ([email, name]) => {
    const a = window.__ts.auth; await a.ready;
    const res = await a.signUp({ email, password: 'secret-12', confirm: 'secret-12', name });
    document.querySelector('#auth').hidden = true; await window.__ts.mp.ready; window.__ts.ui.play(); window.__game.paused = true;
    return { ok: !!res.ok, admin: a.admin, err: res.error || '' };
  }, [email, name]);
  const reserved = await B.ev(async (email) => { const a = window.__ts.auth; await a.ready; return (await a.signUp({ email, password: 'secret-12', confirm: 'secret-12', name: 'Fake' })).error || ''; }, TEST_ADMIN);
  const ea = await enter(A, TEST_ADMIN, 'Boss'), eb = await enter(B, 'friend.player@gmail.com', 'Friend');
  check('on claude.ai the admin address is the page owner’s alone: anybody else is refused it', ea.admin && !eb.admin && /reserved/.test(reserved), reserved);
  // each player's city has its own people, who fight back at someone shooting in the street and can knock the shooter down mid-check: empty streets
  for (const x of [A, B]) await x.ev(() => { const g = window.__game; window.__ts.settings.people = 0; g.traffic.setCount(0); g.traffic.clearCars(); for (const h of g.humans.slice()) if (!h.isPlayer) g.removeHuman(h); });
  await step(0.5);
  const store = await B.ev(async () => { const db = await window.claude.use('db'); const s = await db.doc('config/admin').get(); let forged = false; try { await db.doc('config/admin').set({ id: 'u_friend' }); forged = true; } catch { forged = false; } return { id: s.exists ? s.data().id : null, forged }; });
  check('the admin’s platform id is in the shared store, and nobody else can write it', store.id === 'u_owner' && !store.forged);

  await A.ev(async () => { await window.__ts.mp.host({ name: 'Test City', max: 8 }); window.__game.paused = true; });
  await step(1.2);
  const list = await B.ev(() => { const ui = window.__ts.ui; ui.showMenu(); document.querySelector('#btn-mp').click(); const rows = Array.from(document.querySelectorAll('#mp-servers .srv')).map((r) => ({ name: r.querySelector('.srv-name b').textContent, n: r.querySelector('.srv-n').textContent, ping: r.querySelector('.srv-ping').textContent })); return { rows, servers: window.__ts.mp.servers }; });
  check('HOST puts a server in everyone’s list, with its name, players and a measured ping', list.rows.length === 1 && list.rows[0].name === 'Test City' && list.rows[0].n === '1/8' && /^\d+ ms$/.test(list.rows[0].ping), JSON.stringify(list.rows));
  await B.ev(async () => { await window.__ts.ui.mpui._join(window.__ts.mp.servers[0].id); window.__game.paused = true; });
  await step(2.5);
  const seen = await Promise.all([A, B].map((x) => x.ev(() => { const mp = window.__ts.mp, r = [...mp.remotes.values()][0]; window.__ts.ui.mpui._tags(0.3); return { on: mp.on, count: mp.count, host: mp.isHost, other: r ? r.name : null, puppet: !!(r && r.h && r.h.puppet), tags: document.querySelectorAll('#tags .tag').length, chip: document.querySelector('#mp-chip-n').textContent, ping: mp.you.ping }; })));
  check('JOIN: both are on the server and see each other, a name over each', seen[0].on && seen[1].on && seen[0].other === 'Friend' && seen[1].other === 'Boss' && seen[0].puppet && seen[1].puppet && seen[0].tags === 1 && seen[1].tags === 1 && seen[0].host && !seen[1].host && seen[1].chip === '2/8', JSON.stringify(seen));
  check('the player who joined measures their ping to the host', seen[1].ping > 0, `${seen[1].ping} ms`);
  // slow motion is not for a server: no button, and asking for it does nothing
  await step(0.5);
  const noSlow = await A.ev(() => { const g = window.__game, on = g.setSlowmo(true); g.paused = false; g.advance(0.3); g.paused = true; return { on, now: g.slowmo, scale: g.timeScale, hidden: document.querySelector('#btn-slow').hidden }; });
  check('on a server there is no SLOWMO: the button goes, and the city keeps time with everybody else', !noSlow.on && !noSlow.now && noSlow.scale === 1 && noSlow.hidden, JSON.stringify(noSlow));
  // B walks; A's stand-in for B follows
  await B.ev(() => { window.__ts.input.move.y = 1; }); await step(1.5); await B.ev(() => { window.__ts.input.move.y = 0; }); await step(0.6);
  const bAt = await B.ev(() => [window.__game.player.x, window.__game.player.z]);
  const aSees = await A.ev(() => { const r = [...window.__ts.mp.remotes.values()][0]; return [r.h.x, r.h.z]; });
  const gap = Math.hypot(bAt[0] - aSees[0], bAt[1] - aSees[1]);
  check('a player who moves is drawn where they are on everybody else’s screen', gap < 0.15, `${(gap * 100).toFixed(1)} cm apart`);
  const face = async (d) => {
    const a = await A.ev(() => { const g = window.__game, p = g.player; return [p.x, p.z, g.camYaw]; });
    await B.ev(([x, z, yaw, d]) => { const p = window.__game.player; p.h.heal(); p.reset(x + Math.sin(yaw) * d, z + Math.cos(yaw) * d, yaw + Math.PI); p.h.tough = 1; }, [...a, d]);
    await step(1);
  };
  // how both pages stand, for a check that fails
  const diag = async () => JSON.stringify(await Promise.all([A, B].map((x) => x.ev(() => { const g = window.__game, mp = window.__ts.mp, p = g.player, r = [...mp.remotes.values()][0]; return { on: mp.on, n: mp.remotes.size, alive: p.h.alive, st: p.state, dn: p.h.deathNo, admin: window.__ts.auth.admin, me: [+p.x.toFixed(2), +p.z.toFixed(2)], pup: r && r.h ? { st: r.h.state, gone: r.h.gone.filter(Boolean).length, at: [+r.h.x.toFixed(2), +r.h.z.toFixed(2)] } : null, k: window.__k }; }))));
  const aim = () => A.ev(() => { const g = window.__game, r = [...window.__ts.mp.remotes.values()][0], c = r.h.bodies[2], a = g.aim; g.camYaw = Math.atan2(c.px - a.ox, c.pz - a.oz); g.camPitch = Math.atan2(c.py - a.oy, Math.hypot(c.px - a.ox, c.pz - a.oz)); });
  // blows: A punches B on A's screen; B's own game takes them
  await face(1.0);
  for (let i = 0; i < 5; i++) { await A.ev((i) => { const g = window.__game; g.paused = false; g.weapons.attack(i % 3); g.advance(0.05); g.paused = true; }, i); await step(0.6); }
  await step(1);
  const punched = await B.ev(() => { const p = window.__game.player; return { wounds: p.h.wounds.length, pain: Math.round(p.h.pain), by: p.lastAttacker && p.lastAttacker.remote ? p.lastAttacker.remote.name : null }; });
  check('a punch on another player lands in their own game, put down to whoever threw it', punched.wounds >= 1 && punched.by === 'Boss', JSON.stringify(punched));
  // rounds
  await face(6);
  await A.ev(() => { const g = window.__game; g.weapons.give(g.player, 'm1911', true); g.paused = false; g.advance(0.8); g.paused = true; });
  for (let i = 0; i < 3; i++) { await aim(); await A.ev(() => { const g = window.__game; g.paused = false; g.advance(0.15); g.weapons.fire(); g.advance(0.05); g.paused = true; }); await step(0.5); }
  await step(1);
  const shotB = await B.ev(() => { const p = window.__game.player; return { holes: p.h.wounds.filter((w) => w.type === 'gunshot').length, weapon: p.lastWeapon }; });
  check('so does a round; and everybody else sees and hears the shot', shotB.holes >= 1 && shotB.weapon === 'm1911', JSON.stringify(shotB));
  // down on the ground with that gun up at somebody: everybody else sees the gun pointed where it is aimed
  const aDown = await A.ev(() => {
    const g = window.__game, p = g.player;
    g.paused = false; p.toRagdoll(); g.advance(1.2); g.aimToggle = true; g.advance(0.8); g.paused = true;
    return { st: p.state, yaw: p.downAim ? +p.downAim.yaw.toFixed(3) : null, pitch: p.downAim ? +p.downAim.pitch.toFixed(3) : null };
  });
  await step(1);
  const downB = await B.ev(() => {
    const r = [...window.__ts.mp.remotes.values()][0], h = r.h, it = h.weapon, A = h.downAim;
    if (!it || !A) return { st: h.state, da: !!A };
    const q = it.q, f = [2 * (q[0] * q[2] + q[3] * q[1]), 2 * (q[1] * q[2] - q[3] * q[0]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])];
    const cp = Math.cos(A.pitch), d = [Math.sin(A.yaw) * cp, Math.sin(A.pitch), Math.cos(A.yaw) * cp];
    return { st: h.state, da: true, yaw: +A.yaw.toFixed(3), dot: +(f[0] * d[0] + f[1] * d[1] + f[2] * d[2]).toFixed(3), shown: it.shown };
  });
  await A.ev(() => {
    const g = window.__game, p = g.player;
    g.aimToggle = false; g.paused = false; g.advance(4);
    if (p.state !== 0) { p.h.heal(); p.reset(p.x, p.z, p.yaw); g.advance(0.3); }
    g.paused = true;
  });
  await step(1);
  check('a player down on the ground with a gun up: everybody else sees them lying there, the gun aimed where they aim it', aDown.st === 2 && downB.st === 2 && downB.da && downB.shown && downB.dot > 0.98 && Math.abs(downB.yaw - aDown.yaw) < 0.05, JSON.stringify({ aDown, downB }));
  // the admin's Tempest Kick, at B: B's game takes the cut, and B's screen shows the slash
  await face(5);
  await A.ev(() => { const g = window.__game; g.weapons.select(-1); g.paused = false; g.advance(0.8); g.paused = true; });
  await aim();
  await A.ev(() => { const g = window.__game; g.camPitch = -0.02; g.paused = false; for (const k in g.powers.cool) g.powers.cool[k] = 0; window.__k = g.powers.use('tempest'); g.advance(0.05); g.paused = true; });
  let ghost = 0;
  for (let i = 0; i < 12; i++) { await step(0.1); ghost = Math.max(ghost, await B.ev(() => window.__game.powers.shots.filter((o) => o.ghost).length)); }
  await step(1);
  const kicked = await B.ev(() => { const p = window.__game.player; return { cuts: p.h.wounds.filter((w) => w.type === 'slash' || w.type === 'cut' || w.type === 'stump').length, weapon: p.lastWeapon }; });
  const kickOk = (await A.ev(() => window.__k)) && ghost >= 1 && kicked.cuts >= 1 && kicked.weapon === 'tempest';
  check('the admin’s Tempest Kick cuts another player, who sees the slash come', kickOk, `ghost slashes ${ghost}, ${JSON.stringify(kicked)}${kickOk ? '' : ' ' + (await diag())}`);
  // a kill: the feed on both screens, and the score
  await face(5);
  await A.ev(() => { const g = window.__game; g.weapons.give(g.player, 'ak47', true); g.paused = false; g.advance(0.8); g.paused = true; });
  await B.ev(() => { window.__game.player.h.tough = 0.3; });
  // at the head while they stand, at the chest once they are down (a head on the ground is a small mark behind the rest of them): a magazine at most
  for (let i = 0; i < 30; i++) {
    await aim(); await A.ev(() => { const g = window.__game, r = [...window.__ts.mp.remotes.values()][0], c = r.h.bodies[r.h.state === 2 ? 2 : 4], a = g.aim; g.camYaw = Math.atan2(c.px - a.ox, c.pz - a.oz); g.camPitch = Math.atan2(c.py - a.oy, Math.hypot(c.px - a.ox, c.pz - a.oz)); g.paused = false; g.advance(0.12); g.weapons.fire(); g.advance(0.05); g.paused = true; });
    await step(0.25);
    if (!(await B.ev(() => window.__game.player.h.alive))) break;
  }
  // rounds through the chest that miss the heart take a while to kill: bleeding out, they die in their own game
  for (let i = 0; i < 30 && (await B.ev(() => window.__game.player.h.alive)); i++) await step(0.5);
  await step(1.5);
  const score = await Promise.all([A, B].map((x) => x.ev(() => ({ kills: window.__ts.mp.you.kills, deaths: window.__ts.mp.you.deaths, feed: Array.from(document.querySelectorAll('#feed .fe.kill')).map((e) => e.textContent) }))));
  const killOk = score[0].kills === 1 && score[1].deaths === 1 && score[0].feed.some((f) => /Boss.*AK-47.*Friend/.test(f)) && score[1].feed.some((f) => /Boss.*AK-47.*Friend/.test(f));
  check('a kill goes in the feed on both screens, and on the scoreboard', killOk, JSON.stringify(score) + (killOk ? '' : ' ' + (await diag())));
  // B gets up again: a new stand-in
  await A.ev(() => { window.__oldH = [...window.__ts.mp.remotes.values()][0].h; });
  await B.ev(() => document.querySelector('#btn-respawn').click());
  await step(1.5);
  const back = await A.ev(() => { const r = [...window.__ts.mp.remotes.values()][0]; return { fresh: r.h !== window.__oldH && window.__oldH.removed && r.h.h.alive }; });
  check('a player who gets up again is a fresh stand-in on everybody else’s screen', back.fresh);
  // an arrow at another player: they see it come, it goes into their own body, and it stays in, on both screens
  await face(8);
  await A.ev(() => { const g = window.__game; g.weapons.give(g.player, 'bow', true); g.paused = false; g.advance(1); g.paused = true; });
  await A.ev(() => {
    const g = window.__game, ts = window.__ts, r = [...ts.mp.remotes.values()][0];
    const at = () => { const c = r.h.bodies[2], a = g.aim; g.camYaw = Math.atan2(c.px - a.ox, c.pz - a.oz); g.camPitch = Math.atan2(c.py - a.oy, Math.hypot(c.px - a.ox, c.pz - a.oz)); };
    g.paused = false; ts.input._press('attack');
    for (let i = 0; i < 60; i++) { at(); g.advance(1 / 60); }
    ts.input._release('attack'); g.advance(1 / 60); g.paused = true;
  });
  await step(1.5);
  const ghostArrow = await B.ev(() => window.__game.arrows.stats.ghosts >= 1);
  const arrowB = await B.ev(() => { const g = window.__game, p = g.player; return { wounds: p.h.wounds.filter((w) => w.name === 'Arrow wound').length, inMe: g.arrows.inHuman(p) }; });
  const arrowA = await A.ev(() => { const g = window.__game, r = [...window.__ts.mp.remotes.values()][0]; return g.arrows.inHuman(r.h); });
  check('an arrow at another player: they see it come, it goes into their own body, and it stays in, on both screens', ghostArrow && arrowB.wounds >= 1 && arrowB.inMe === 1 && arrowA >= 1, `seen in the air ${ghostArrow}; ${JSON.stringify(arrowB)}; in the stand-in here ${arrowA}`);
  // frost: their own game ices them
  await face(3);
  await A.ev(() => { const g = window.__game; g.weapons.give(g.player, 'frostthrower', true); g.paused = false; g.advance(1); g.paused = true; });
  await A.ev(() => {
    const g = window.__game, ts = window.__ts, r = [...ts.mp.remotes.values()][0];
    const at = () => { const c = r.h.bodies[2], a = g.aim; g.camYaw = Math.atan2(c.px - a.ox, c.pz - a.oz); g.camPitch = Math.atan2(c.py - a.oy, Math.hypot(c.px - a.ox, c.pz - a.oz)); };
    g.paused = false; ts.input._press('attack');
    for (let i = 0; i < 45; i++) { at(); g.advance(1 / 30); }
    ts.input._release('attack'); g.paused = true;
  });
  await step(1);
  const iceB = await B.ev(() => +(window.__game.player.iced || 0).toFixed(2));
  check('and frost: whoever it reaches is iced in their own game', iceB > 0.05, `${iceB} of the skin`);
  // a rocket (the host's, off down the street behind them) and a grenade (the other player's, at the host's feet): each is
  // seen in the air on the other screen, where it harms nobody itself; whoever the real one reaches is told by the game it went off in
  await face(12);
  const before = await B.ev(() => { const g = window.__game; return { rockets: g.army.stats.rockets || 0, booms: g.army.stats.booms, wounds: g.player.h.wounds.length }; });
  await A.ev(() => { const g = window.__game; g.weapons.give(g.player, 'rpg7', true); g.camYaw += Math.PI; g.camPitch = 0.12; g.paused = false; g.advance(1); g.weapons.cool = 0; window.__k = g.weapons.fire(); g.paused = true; });
  let ghostRk = 0;
  for (let i = 0; i < 12 && !ghostRk; i++) { await step(0.1); ghostRk = await B.ev(() => window.__game.army.shots.filter((s) => s.kind === 'rocket' && s.ghost).length); }
  for (let i = 0; i < 12 && (await B.ev(() => window.__game.army.shots.length)); i++) await step(0.5);
  const rkB = await B.ev((b) => { const g = window.__game; return { rockets: (g.army.stats.rockets || 0) - b.rockets, booms: g.army.stats.booms - b.booms, wounds: g.player.h.wounds.length - b.wounds, left: g.army.shots.length }; }, before);
  check('a player’s rocket is seen flying on the other screen, and bursts there harming nobody by itself', (await A.ev(() => window.__k)) && ghostRk === 1 && rkB.rockets === 1 && rkB.booms === 0 && rkB.wounds === 0 && rkB.left === 0, JSON.stringify({ ghostRk, ...rkB }));
  for (const x of [A, B]) await x.ev(() => { const p = window.__game.player; p.h.heal(); p.h.tough = 4; });
  const g0 = await A.ev(() => { const g = window.__game; return { ghosts: g.grenades.stats.ghosts, frags: g.grenades.stats.frags, wounds: g.player.h.wounds.length }; });
  await B.ev(() => { const g = window.__game, W = g.weapons; W.give(g.player, 'f1', true); g.paused = false; g.advance(0.5); g.paused = true; });
  await B.ev(() => {
    const g = window.__game, p = g.player, r = [...window.__ts.mp.remotes.values()][0].h, dx = p.x - r.x, dz = p.z - r.z, d = Math.hypot(dx, dz) || 1;
    window.__k = g.weapons._windup(p, p.weapon);
    if (p.throwing) p.throwing.aim = [r.x + dx / d * 2.5, 0.1, r.z + dz / d * 2.5];
  });
  let ghostGr = 0;
  for (let i = 0; i < 20 && !ghostGr; i++) { await step(0.1); ghostGr = await A.ev(() => window.__game.grenades.list.filter((q) => q.ghost).length); }
  await step(5);
  const grA = await A.ev((b) => { const g = window.__game, p = g.player; return { ghosts: g.grenades.stats.ghosts - b.ghosts, frags: g.grenades.stats.frags - b.frags, wounds: p.h.wounds.length - b.wounds, by: p.lastAttacker && p.lastAttacker.remote ? p.lastAttacker.remote.name : null, live: g.grenades.list.length }; }, g0);
  check('so is a grenade; and the player it goes off beside is wounded, put down to whoever threw it', (await B.ev(() => window.__k)) && ghostGr === 1 && grA.ghosts === 1 && grA.frags === 0 && grA.wounds >= 1 && grA.by === 'Friend' && grA.live === 0, JSON.stringify({ ghostGr, ...grA }));
  await A.ev(() => { const g = window.__game, p = g.player; p.h.heal(); p.h.tough = 1.35; p.reset(p.x, p.z, p.yaw); });
  await B.ev(() => { const g = window.__game, p = g.player; p.h.heal(); p.h.tough = 1; p.reset(p.x, p.z, p.yaw); });
  await step(1);
  // talk
  await B.ev(() => window.__game.speech.playerSay('hello boss!'));
  await step(0.6);
  const heard = await A.ev(() => ({ feed: Array.from(document.querySelectorAll('#feed .fe.chat')).map((e) => e.textContent), bubble: Array.from(document.querySelectorAll('#bubbles .bubble')).some((b) => b.textContent === 'hello boss!') }));
  check('what a player says is heard: a bubble over them and a line in the chat', heard.feed.includes('Friend: hello boss!') && heard.bubble, JSON.stringify(heard.feed));
  // a car
  await B.ev(() => { const g = window.__game, p = g.player; const car = g.traffic.spawnParked('sedan', p.x + 3, p.z, 0); g.traffic.enter(p, car); window.__ts.input._press('gas'); });
  await step(2); await B.ev(() => window.__ts.input._release('gas')); await step(0.5);
  const cars = await Promise.all([B.ev(() => { const c = window.__game.player.car; return c ? [c.x, c.z] : null; }), A.ev(() => { const c = [...window.__ts.mp.remotes.values()][0].car; return c ? [c.x, c.z] : null; })]);
  check('a car somebody drives goes with them, on everybody’s screen', cars[0] && cars[1] && Math.hypot(cars[0][0] - cars[1][0], cars[0][1] - cars[1][1]) < 1.0, JSON.stringify(cars));
  await B.ev(() => { const g = window.__game; g.traffic.exit(g.player); }); await step(1);
  // the admin's menu on B
  const applied = await A.ev(() => {
    const ui = window.__ts.ui, mp = window.__ts.mp; ui.adminui.toggle(true);
    const rows = Array.from(document.querySelectorAll('#ad-targets .tg'));
    const out = { rows: rows.map((e) => e.firstChild.textContent) };
    rows[1].click();
    document.querySelector('#ad-speed').value = '2'; document.querySelector('#ad-hp').value = '300'; document.querySelector('#ad-tough').value = '4'; document.querySelector('#ad-wanted').value = '1';
    document.querySelector('#ad-apply').click(); out.msg = document.querySelector('#ad-msg').textContent;
    return out;
  });
  await step(0.8);
  const onB = await B.ev(() => { const g = window.__game, p = g.player; return { boost: p.boost, hpMul: p.h.hpMul, knock: p.knock, wanted: g.police.wanted }; });
  check('the admin menu lists everyone on the server, you first; APPLY sets their speed, max HP, toughness and wanted level', applied.rows.length === 2 && /you/.test(applied.rows[0]) && applied.rows[1] === 'Friend' && onB.boost === 2 && onB.hpMul === 3 && onB.knock === 4 && onB.wanted === 1, JSON.stringify(onB));
  // somebody else trying it: nothing happens
  await B.ev(() => { const mp = window.__ts.mp; mp._emit('adm', [...mp.remotes.keys()][0], { op: 'kick', note: 'ha' }); mp._emit('adm', [...mp.remotes.keys()][0], { op: 'set', sp: 5, hp: 1, tg: 0.1, wl: 2 }); });
  await step(0.8);
  const forged = await A.ev(() => ({ on: window.__ts.mp.on, boost: window.__game.player.boost, refused: window.__ts.mp.stats.refused }));
  check('an admin command from anybody but the admin is ignored', forged.on && forged.boost === 1 && forged.refused >= 2, JSON.stringify(forged));
  // KICK
  await A.ev(() => { document.querySelector('#ad-note').value = 'cool it'; document.querySelector('#ad-kick').click(); });
  await step(1);
  const kick = await B.ev(async () => { const mp = window.__ts.mp; const again = await mp.join((mp.servers[0] || {}).id); return { on: mp.on, toast: document.querySelector('#toast').textContent, again: again.error || 'joined' }; });
  check('KICK: they are off the server, told why, and cannot come straight back', !kick.on && /kicked/.test(kick.toast) && /cool it/.test(kick.toast) && /kicked/.test(kick.again), kick.toast);
  // BAN, with a note and a length; then lifted
  await B.ev(async () => { const mp = window.__ts.mp; mp.kickedFrom.clear(); await mp.join(mp.servers[0].id); window.__game.paused = true; });
  await step(2);
  await A.ev(() => { const ui = window.__ts.ui; ui.adminui.render(); const rows = document.querySelectorAll('#ad-targets .tg'); rows[1].click(); document.querySelector('#ad-note').value = 'griefing'; document.querySelector('#ad-length').value = '3600000'; });
  await A.ev(async () => { await window.__ts.ui.adminui.ban(); });
  await step(1.5);
  const ban = await B.ev(async () => { const mp = window.__ts.mp; return { on: mp.on, banned: !!mp.banned, text: mp.banText(), join: (await mp.join((mp.servers[0] || {}).id)).error || '', host: (await mp.host({ name: 'x' })).error || '' }; });
  const listed = await A.ev(() => Array.from(document.querySelectorAll('#ad-bans li')).map((e) => e.textContent));
  check('BAN: off the server, told the note and until when, and cannot join or host', !ban.on && ban.banned && /griefing/.test(ban.text) && /until/.test(ban.text) && /banned/.test(ban.join) && /banned/.test(ban.host), ban.text);
  check('the admin sees the ban in the list, and can lift it', listed.some((l) => /Friend/.test(l) && /griefing/.test(l)), JSON.stringify(listed));
  await A.ev(async () => { const b = window.__ts.mp.banList[0]; await window.__ts.mp.adminUnban(b.id); });
  await step(0.6);
  const lifted = await B.ev(() => !window.__ts.mp.banned);
  check('UNBAN: they may play again', lifted);
  // the host leaves: whoever has been on longest hosts it now
  await B.ev(async () => { const mp = window.__ts.mp; await mp.join(mp.servers[0].id); window.__game.paused = true; });
  await step(2);
  await A.ev(async () => { await window.__ts.mp.leave(true); });
  await step(2);
  const moved = await B.ev(() => ({ host: window.__ts.mp.isHost, list: window.__ts.mp.servers.map((s) => s.name + '/' + s.host) }));
  check('when the host leaves, the server carries on with a new host', moved.host && moved.list.includes('Test City/Friend'), JSON.stringify(moved));
  const errs = [...A.logs, ...B.logs].filter((l) => !/401|Failed to load resource|willReadFrequently/.test(l));
  check('no errors on either player’s page', errs.length === 0, errs.slice(0, 3).join(' | '));
  await M.close();

  // one person with the game open twice (two tabs, or a phone and a computer): the platform calls both pages theirs, and each is still a player
  const M2 = await openMany([{ uid: 'u_owner', owner: true }, { uid: 'u_owner', owner: true }], { width: 900, height: 540 });
  const [C, D] = M2.pages;
  for (const x of [C, D]) await x.page.waitForFunction(() => window.__game && window.__ts.mp, null, { timeout: 180000 });
  const step2 = async (secs, dt = 0.1) => { for (let s = 0; s < secs; s += dt) { for (const x of [C, D]) await x.ev((dt) => { const g = window.__game; g.paused = false; g.advance(dt); g.paused = true; }, dt); await sleep(12); } };
  const enter2 = (x, email, name) => x.ev(async ([email, name]) => {
    const a = window.__ts.auth; await a.ready;
    let r = await a.signIn({ email, password: 'secret-12' });
    if (r.error) r = await a.signUp({ email, password: 'secret-12', confirm: 'secret-12', name });
    document.querySelector('#auth').hidden = true; await window.__ts.mp.ready; window.__ts.ui.play(); window.__game.paused = true;
    return { admin: a.admin, err: r.error || '' };
  }, [email, name]);
  const ec = await enter2(C, TEST_ADMIN, 'Boss'), ed = await enter2(D, 'second.tab@gmail.com', 'Alt');
  await step2(0.5);
  await C.ev(async () => { await window.__ts.mp.host({ name: 'Two Tabs', max: 8 }); window.__game.paused = true; });
  await step2(0.5);
  // the other page looks at the list from the menu (the game paused behind it), and nothing is advanced: the list and the pings go on anyway
  await D.ev(() => { window.__ts.ui.showMenu(); document.querySelector('#btn-mp').click(); });
  await sleep(3000);
  const row = await D.ev(() => {
    const b0 = document.querySelector('#mp-servers .srv button.join');
    window.__ts.ui.mpui._servers(); window.__ts.ui.mpui.changed();
    const r = document.querySelector('#mp-servers .srv'), s = window.__ts.mp.servers[0];
    return r ? { name: r.querySelector('.srv-name b').textContent, host: r.querySelector('.srv-name small').textContent, ping: r.querySelector('.srv-ping').textContent, join: !r.querySelector('button.join').disabled, mine: s.mine, paused: window.__game.paused, same: !!b0 && b0 === r.querySelector('button.join') } : null;
  });
  check('the same person on two pages: each page is a player, and can join the other’s server', ec.admin && !ed.admin && row && row.name === 'Two Tabs' && row.join && !row.mine, JSON.stringify(row));
  check('in the server list (the game paused behind it) the ping is measured, and the host shown as they are', row && row.paused && /^[1-9]\d* ms$/.test(row.ping) && /Boss \(admin\)/.test(row.host), JSON.stringify(row));
  check('the list is brought up to date in place: JOIN is the same button after a refresh, so a tap on it is not lost', row && row.same);
  await D.page.click('#mp-servers .srv button.join');
  await step2(2.5);
  const both = await Promise.all([C, D].map((x) => x.ev(() => { const mp = window.__ts.mp, r = [...mp.remotes.values()][0]; return { on: mp.on, other: r ? r.name : null, otherAdmin: r ? r.admin : null }; })));
  check('on it, they see each other: the page signed in as the admin is the admin, the other page nobody special', both[0].on && both[1].on && both[0].other === 'Alt' && both[1].other === 'Boss' && both[1].otherAdmin === true && both[0].otherAdmin === false, JSON.stringify(both));
  // leaving from a menu: the server list follows at once, with nothing advanced
  await D.ev(async () => { await window.__ts.mp.leave(true); window.__game.paused = true; });
  await sleep(1500);
  const n1 = await D.ev(() => (window.__ts.mp.servers.find((s) => s.name === 'Two Tabs') || {}).n ?? null);
  await C.ev(async () => { await window.__ts.mp.leave(true); window.__game.paused = true; });
  await sleep(1500);
  const gone = await D.ev(() => window.__ts.mp.servers.length);
  check('players leaving with the game paused: the server’s count, then the server itself, go from the list at once', n1 === 1 && gone === 0, `count ${n1}, then ${gone} servers`);
  const errs2 = [...C.logs, ...D.logs].filter((l) => !/401|Failed to load resource|willReadFrequently/.test(l));
  check('no errors on either page', errs2.length === 0, errs2.slice(0, 3).join(' | '));
  await M2.close();
}

/* ---------------------------------- one city ---------------------------------- */
head('Shared city');
if (want('Shared city')) {
  const M = await openMany([{ uid: 'u_owner', owner: true }, { uid: 'u_friend' }], { width: 900, height: 540 });
  const [A, B] = M.pages;
  for (const x of [A, B]) await x.page.waitForFunction(() => window.__game && window.__ts.mp, null, { timeout: 180000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const step = async (secs, dt = 0.1, who = [A, B]) => { for (let s = 0; s < secs; s += dt) { for (const x of who) await x.ev((dt) => { const g = window.__game; g.paused = false; g.advance(dt); g.paused = true; }, dt); await sleep(12); } };
  const enter = (x, email, name) => x.ev(async ([email, name]) => {
    const a = window.__ts.auth; await a.ready;
    let r = await a.signIn({ email, password: 'secret-12' });
    if (r.error) r = await a.signUp({ email, password: 'secret-12', confirm: 'secret-12', name });
    document.querySelector('#auth').hidden = true; await window.__ts.mp.ready; window.__ts.ui.play(); window.__game.paused = true;
  }, [email, name]);
  await enter(A, TEST_ADMIN, 'Boss'); await enter(B, 'friend.player@gmail.com', 'Friend');
  // A's city is the busy one; B's has its own people and cars until it joins
  await A.ev(() => { const g = window.__game; window.__ts.settings.people = 0; g.traffic.setCount(0); g.traffic.clearCars(); for (const h of g.humans.slice()) if (!h.isPlayer) g.removeHuman(h); });
  const own = await B.ev(() => { const g = window.__game; g.spawnHuman(g.player.x + 4, g.player.z, 0); return { people: g.humans.filter((h) => !h.isPlayer).length, cars: g.traffic.cars.length }; });
  await A.ev(async () => { await window.__ts.mp.host({ name: 'One City', max: 8 }); window.__game.paused = true; });
  await step(1.2);
  await B.ev(async () => { await window.__ts.ui.mpui._join(window.__ts.mp.servers[0].id); window.__game.paused = true; });
  await step(2);
  // A puts people and things in the street, near B
  const ids = await A.ev(() => {
    const g = window.__game, b = [...window.__ts.mp.remotes.values()][0].h;
    const still = (h) => { h.brain = { update() {}, pause: 0, mode: 'wander' }; return h; };
    const t = window.__t = {
      n1: still(g.spawnHuman(b.x + 3, b.z, -Math.PI / 2)), cop: still(g.spawnOfficer(b.x + 3, b.z + 2, -Math.PI / 2)),
      crate: g.spawnCrate(b.x - 2, 0.5, b.z + 2), gun: g.weapons.spawn('m1911', b.x + 1, 0.4, b.z - 1.5),
      wall: g.voxels.wall('wood', b.x - 4, b.z - 3, 0), gen: g.things.spawn('generator', b.x - 2, b.z - 3, 0),
    };
    const car = t.car = g.traffic._make('sedan', 0x2a6fb0); car.x = b.x + 1; car.z = b.z + 6; car.yaw = Math.PI / 2; car.y = 0; car.mode = 'parked'; car.hand = 1; car.place(0);
    return { n1: t.n1.id, cop: t.cop.id, car: car.id };
  });
  await step(3);
  const seen = await B.ev((ids) => {
    const g = window.__game, S = window.__ts.mp.shared, G = [...S.ghosts.values()].filter((x) => x.obj);
    const n1 = S.person(ids.n1), cop = S.person(ids.cop), car = S.ghosts.get('c' + ids.car);
    return { mode: S.mode, own: g.humans.filter((h) => !h.isPlayer && !h.puppet).length, people: G.filter((x) => x.ty === 'h').length, things: G.filter((x) => x.ty === 'o').map((x) => x.obj.kind + (x.obj.item ? ':' + x.obj.item.type : '') + (x.obj.thing ? ':' + x.obj.thing.type : '')),
      n1: n1 && [n1.x, n1.z], cop: cop && { kit: (cop.kit || []).map((i) => i.type).sort().join(','), vest: cop.vest ? cop.vest.kind : null, at: [cop.x, cop.z] }, car: car && car.obj ? [car.obj.x, car.obj.z] : null };
  }, ids);
  const truth = await A.ev(() => { const t = window.__t; return { n1: [t.n1.x, t.n1.z], cop: [t.cop.x, t.cop.z], car: [t.car.x, t.car.z], people: window.__game.humans.filter((h) => !h.isPlayer && !h.puppet).length }; });
  const off = (a, b) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 99);
  check('joining a server: your own city empties, and you see the host’s instead', own.people >= 1 && seen.mode === 'mirror' && seen.own === 0 && seen.people === truth.people, JSON.stringify({ own, mode: seen.mode, left: seen.own, people: seen.people, host: truth.people }));
  check('the host’s people stand where they stand there, carrying and wearing what they do', off(seen.n1, truth.n1) < 0.15 && off(seen.cop.at, truth.cop) < 0.15 && /m1911/.test(seen.cop.kit) && seen.cop.vest === 'light', JSON.stringify({ n1: off(seen.n1, truth.n1).toFixed(3), cop: seen.cop }));
  const want = ['crate', 'weapon:m1911', 'wall', 'thing:generator'];
  check('and so does everything spawned or lying about: crates, guns, walls, generators, cars', want.every((k) => seen.things.includes(k)) && off(seen.car, truth.car) < 0.15, JSON.stringify({ things: seen.things, car: off(seen.car, truth.car).toFixed(3) }));
  // B hits one of A's people: it lands in A's city
  await B.ev((id) => { const g = window.__game, p = g.player, n = window.__ts.mp.shared.person(id); p.reset(n.x - 1.0, n.z, Math.PI / 2); g.camYaw = Math.PI / 2; g.camPitch = -0.1; g.paused = false; g.advance(0.4); for (let i = 0; i < 4; i++) { g.weapons.attack(i % 3); g.advance(0.7); } g.paused = true; }, ids.n1);
  await step(1.5);
  const hurt = await A.ev(() => { const n = window.__t.n1; return { wounds: n.h.wounds.length, by: n.lastAttacker && n.lastAttacker.remote ? n.lastAttacker.remote.name : null }; });
  check('a blow on one of the host’s people lands in the host’s city, put down to whoever struck it', hurt.wounds >= 1 && hurt.by === 'Friend', JSON.stringify(hurt));
  // B picks up A's gun, then drops it again
  const pick = await B.ev(() => { const g = window.__game, p = g.player, W = g.weapons, it = W.items.find((i) => i.mirror && i.type === 'm1911'); if (!it) return { found: false }; p.reset(it.body.px - 0.5, it.body.pz, Math.PI / 2); g.paused = false; g.advance(0.3); const ok = W.pickUp(it); g.advance(0.2); g.paused = true; return { found: true, ok, inv: W.inventory.map((i) => i.type) }; });
  await step(1.5);
  const gone = await A.ev(() => window.__game.weapons.items.filter((i) => i.type === 'm1911' && i.body).length);
  await B.ev(() => { const g = window.__game; g.paused = false; g.weapons.drop(); g.advance(0.2); g.paused = true; });
  await step(2);
  const dropped = await Promise.all([A, B].map((x) => x.ev(() => window.__game.weapons.items.filter((i) => i.type === 'm1911' && i.body).map((i) => (i.mirror ? 'shown' : 'own')))));
  check('a gun of the host’s picked up is gone from their city; dropped, it is back there, once', pick.ok && pick.inv.includes('m1911') && gone === 0 && dropped[0].join() === 'own' && dropped[1].join() === 'shown', JSON.stringify({ pick, gone, dropped }));
  // B knocks the crate A spawned
  const c0 = await A.ev(() => { const b = window.__t.crate.body; return [b.px, b.pz]; });
  await B.ev(() => { const g = window.__game, c = g.props.filter((o) => o.kind === 'crate' && o.mirror).sort((a, b) => Math.hypot(a.body.px - g.player.x, a.body.pz - g.player.z) - Math.hypot(b.body.px - g.player.x, b.body.pz - g.player.z))[0]; c.body.applyImpulse(240, 40, 0, c.body.px, c.body.py, c.body.pz); });
  await step(1.5);
  const c1 = await A.ev(() => { const b = window.__t.crate.body; return [b.px, b.pz]; });
  check('a knock on one of the host’s things moves it in their city', Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 1, `${Math.hypot(c1[0] - c0[0], c1[1] - c0[1]).toFixed(2)} m`);
  // B takes A's car, and leaves it
  const take = await B.ev((id) => { const g = window.__game, p = g.player, G = window.__ts.mp.shared.ghosts.get('c' + id); if (!G || !G.obj) return { found: false }; const car = G.obj; p.reset(car.x, car.z - 2.2, 0); g.paused = false; g.advance(0.3); const ok = g.traffic.enter(p, car); g.advance(0.5); g.paused = true; return { found: true, ok, inCar: p.car === car }; }, ids.car);
  await step(1.5);
  const carA = await A.ev(() => ({ world: window.__game.traffic.cars.some((c) => c === window.__t.car), driving: !![...window.__ts.mp.remotes.values()][0].car }));
  await B.ev(() => { const g = window.__game; g.paused = false; g.traffic.exit(g.player); g.advance(0.3); g.paused = true; });
  await step(3);
  const back = await Promise.all([A, B].map((x) => x.ev(() => window.__game.traffic.cars.filter((c) => c.nonce || (c.mirror && c.mirror.intro && c.mirror.intro.n)).length)));
  const counts = await Promise.all([A, B].map((x) => x.ev(() => window.__game.traffic.cars.length)));
  check('a car of the host’s is yours while you drive it, and back in their city when you leave it', take.ok && take.inCar && !carA.world && carA.driving && back[0] === 1 && back[1] === 1 && counts[0] === counts[1], JSON.stringify({ take, carA, back, counts }));
  // A's officer shoots at B, and shouts: B is hit, and hears it
  await A.ev(() => { const g = window.__game, o = window.__t.cop; g.weapons.draw(o, o.kit.find((i) => i.type === 'm1911')); g.paused = false; g.advance(1); g.paused = true; });
  await B.ev(() => { const g = window.__game, p = g.player, S = window.__ts.mp.shared, cop = [...S.ghosts.values()].find((G) => G.obj && G.obj.vest); p.h.heal(); p.reset(cop.obj.x - 5, cop.obj.z, Math.PI / 2); g.paused = false; g.advance(0.3); g.paused = true; });
  await step(1.5);
  for (let i = 0; i < 4; i++) {
    await A.ev(() => { const g = window.__game, o = window.__t.cop, c = [...window.__ts.mp.remotes.values()][0].h.bodies[2]; g.paused = false; g.advance(0.2); if (o.weapon) o.weapon.cool = 0; g.weapons.npcFire(o, [c.px, c.py, c.pz], 1); g.advance(0.05); g.paused = true; });
    await step(0.5);
  }
  await A.ev(() => { window.__game.speech.say(window.__t.cop, 'Police! Drop it!', { shout: true }); });
  await step(1.2);
  const shot = await B.ev(() => { const g = window.__game, p = g.player, A = p.lastAttacker; return { holes: p.h.wounds.filter((w) => w.type === 'gunshot').length, byOfficer: !!(A && A.remote && A.remote.npc != null && A.vest), heard: g.speech.active.some((b) => b.text === 'Police! Drop it!' && b.human.remote && b.human.remote.npc != null) }; });
  check('the host’s people hurt the other players too: an officer’s rounds land, put down to the officer', shot.holes >= 1 && shot.byOfficer, JSON.stringify(shot));
  check('and what they say is heard on everybody’s screen', shot.heard);
  // the army in the host's city: a tank (its turret turned), a soldier in their armour; its guns seen firing on B's screen
  await B.ev(() => { const A = window.__game.army; window.__seenArmy = { rounds: 0, flying: 0 }; const gr = A.ghostRound.bind(A), la = A.launch.bind(A); A.ghostRound = (...a) => { window.__seenArmy.rounds++; return gr(...a); }; A.launch = (...a) => { if (a[11]) window.__seenArmy.flying++; return la(...a); }; });
  const army = await A.ev(() => {
    const g = window.__game, b = [...window.__ts.mp.remotes.values()][0].h;
    const tank = window.__t.tank = g.traffic.spawnParked('tank', b.x + 10, b.z + 8, 0);
    tank.tYaw = 1.2; tank.tPitch = 0.1;
    const sol = window.__t.sol = g.spawnSoldier(b.x - 3, b.z + 3, 0); sol.brain = { update() {}, pause: 0, mode: 'wander' };
    g.paused = false; g.advance(0.2); g.paused = true;
    return { tank: tank.id, sol: sol.id };
  });
  await step(2.5);
  await A.ev(() => {
    const g = window.__game, sol = window.__t.sol, tank = window.__t.tank, M = g.army;
    // a burst over B's head, and a shell away down the street
    for (let k = 0; k < 4; k++) M.fire(sol, sol.x, sol.y + 1.6, sol.z, 0.2, 0.6, 1);
    // (up into the sky, where it bursts on nothing and nobody)
    const at = [0, 0, 0]; tank.turretPoint(0, 0, 4.6, at, true); M.cannon(sol, tank, at[0], at[1], at[2], 0.05, 1, 0.05);
    g.paused = false; g.advance(0.1); g.paused = true;
  });
  await step(2);
  const armyB = await B.ev((ids) => {
    const S = window.__ts.mp.shared, T = S.ghosts.get('c' + ids.tank), sol = S.person(ids.sol);
    const car = T && T.obj;
    return { kind: car && car.kind, tYaw: car ? +car.tYaw.toFixed(2) : null, olive: car ? car.paint === 0x545b3e : false, soldier: sol ? [sol.vest && sol.vest.kind, sol.helmet && sol.helmet.kind, ...['arms', 'legs', 'neck'].map((k) => sol.guards[k] && sol.guards[k].kind)].join(',') : null, ...window.__seenArmy };
  }, army);
  check('the army in the host\'s city is there on everybody\'s screen: a tank with its turret turned, a soldier in all their armour', armyB.kind === 'tank' && Math.abs(armyB.tYaw - 1.2) < 0.06 && armyB.olive && armyB.soldier === 'medium,medium,medium,medium,medium', JSON.stringify(armyB));
  check('and its guns are seen firing there: machine-gun rounds, a shell in flight', armyB.rounds >= 3 && armyB.flying >= 1, JSON.stringify(armyB));
  await A.ev(() => { const g = window.__game, t = window.__t; g.traffic.remove(t.tank); g.removeHuman(t.sol); g.army.clear(); });
  await step(1);
  // a bot of the host's: a player on everybody's screen
  const botA = await A.ev(() => {
    const g = window.__game, Bt = g.bots, rem = [...window.__ts.mp.remotes.values()][0].h;
    const b = window.__bot = Bt.spawn({ persona: 'friendly' }); b.thinkT = 999;
    b.h.reset(rem.x, rem.z - 5, 0);
    g.weapons.dropFrom(b.h, true);
    b.brain.setPlan({ action: 'wait', target: 'p' + rem.id }, 'test');
    return { name: b.name };
  });
  await step(3);
  const botB = await B.ev(() => { const g = window.__game; return { ghosts: g.humans.filter((h) => h.botTag).map((h) => h.botTag), tag: [...document.querySelectorAll('#tags .tag.bot')].map((e) => e.textContent), locked: g.bots.locked, spawn: g.bots.spawn().error || 'spawned', feed: [...document.querySelectorAll('#feed .fe')].map((e) => e.textContent) }; });
  check('the host\'s bot is a player on everybody\'s screen: its name over it, and in the feed', botB.ghosts.includes(botA.name) && botB.tag.includes(botA.name) && botB.feed.includes(botA.name + ' joined'), JSON.stringify({ name: botA.name, ...botB }));
  check('only the host brings bots in', botB.locked && /only the host/.test(botB.spawn), botB.spawn);
  await A.ev(() => { window.__bot.thinkT = 999; window.__bot.brain.say('hey, wanna team up?'); });
  await step(1.2);
  const talkB = await B.ev((name) => ({ feed: [...document.querySelectorAll('#feed .fe')].map((e) => e.textContent).includes(name + ': hey, wanna team up?'), bubble: window.__game.speech.active.some((x) => x.text === 'hey, wanna team up?') }), botA.name);
  // (B whole and awake first: the tank's shells may have left them out cold, and somebody out cold says nothing)
  await B.ev(() => { const g = window.__game, p = g.player; if (!p.h.alive) g.respawn(false); p.h.heal(); const dead = document.querySelector('#dead'); if (dead && !dead.hidden && g.ui) { dead.hidden = true; g.ui.deadT = 0; if (g.ui.input) g.ui.input.enabled = true; } });
  await step(1.2);
  await B.ev(() => { window.__game.speech.playerSay('sure, lets go'); });
  let heardA = [];
  for (let k = 0; k < 8 && !heardA.some((x) => /sure, lets go/.test(x)); k++) { await step(0.5); heardA = await A.ev(() => window.__game.bots.recentChat(window.__bot.h, 15).map((c) => c.who + ': ' + c.text)); }
  const whyA = heardA.some((x) => /sure, lets go/.test(x)) ? null : await A.ev(() => { const g = window.__game, r = [...window.__ts.mp.remotes.values()][0], h = r && r.h, b = window.__bot.h, L = g.speech.last; return { rem: h ? { alive: h.h.alive, con: h.h.conscious, head: !!h.attached[0], d: +Math.hypot(h.x - b.x, h.z - b.z).toFixed(1) } : null, last: L ? L.text : null, chat: g.bots.chat.slice(-8).map((c) => c.who + ':' + c.text.slice(0, 20)) }; });
  const whyB = whyA ? await B.ev(() => { const p = window.__game.player; return { alive: p.h.alive, con: p.h.conscious, st: p.state }; }) : null;
  check('what it says is heard by everyone, and it hears what the others say', talkB.feed && talkB.bubble && heardA.some((x) => /sure, lets go/.test(x)), JSON.stringify({ talkB, heardA, whyA, whyB }));
  // it turns on the other player
  await B.ev(() => { const p = window.__game.player; p.h.heal(); p.lastAttacker = null; });
  await A.ev(() => { const b = window.__bot, rem = [...window.__ts.mp.remotes.values()][0].h; b.brain.setPlan({ action: 'attack', target: 'p' + rem.id }, 'test'); });
  let hitB = { wounds: 0, by: null };
  for (let k = 0; k < 8 && !(hitB.wounds >= 1 && hitB.by); k++) {
    await A.ev(() => { window.__bot.thinkT = 999; });
    await step(1);
    hitB = await B.ev(() => { const p = window.__game.player; return { wounds: p.h.wounds.length, by: p.lastAttacker && p.lastAttacker.remote ? p.lastAttacker.remote.name : null }; });
  }
  await A.ev(() => { window.__bot.brain.setPlan({ action: 'wait' }, 'test'); });
  check('it fights the other players too, and what it does lands on them, put down to it by name', hitB.wounds >= 1 && hitB.by === botA.name, JSON.stringify(hitB));
  await A.ev(() => { window.__bot.h.h._die('test'); });
  await step(1.5);
  const diedB = await B.ev((name) => [...document.querySelectorAll('#feed .fe')].map((e) => e.textContent).some((f) => f.startsWith(name) && /died/.test(f)), botA.name);
  check('and its death goes in everybody\'s feed', diedB);
  await A.ev(() => { window.__game.bots.clear(); });
  // the host's helicopters are the host's to fly
  const flyB = await B.ev(() => { const g = window.__game, p = g.player, hl = g.air.list.find((h) => h.mirror); if (!hl) return { found: false }; p.h.heal(); const ok = g.air.board(p, hl); return { found: true, ok, inside: !!p.car, toast: document.querySelector('#toast').textContent }; });
  check('on a server only the host flies the helicopters', flyB.found && !flyB.ok && !flyB.inside && /only the host flies/.test(flyB.toast), JSON.stringify(flyB));
  await B.ev(() => { const g = window.__game, p = g.player; if (!p.h.alive) g.respawn(false); p.h.heal(); const dead = document.querySelector('#dead'); if (dead && !dead.hidden && g.ui) { dead.hidden = true; g.ui.deadT = 0; if (g.ui.input) g.ui.input.enabled = true; } });
  await step(1);
  // A as the Hulk, with a rock overhead: B sees it all
  await A.ev(() => { const g = window.__game, P = g.powers; g.paused = false; P.use('hulk'); g.advance(0.6); for (const k in P.cool) P.cool[k] = 0; P.use('rock'); g.advance(1.2); g.paused = true; });
  await step(2.5);
  const hulk = await B.ev(() => { const r = [...window.__ts.mp.remotes.values()][0], h = r.h, S = window.__ts.mp.shared, rock = [...S.ghosts.values()].find((G) => G.obj && G.obj.kind === 'rock'); return { form: h.costume && h.costume.form, big: +h.scale.toFixed(2), green: !!h.coat && h.coat[2] === 0x5d9b3b, rock: rock ? +(rock.obj.body.py - h.bodies[4].py).toFixed(2) : null }; });
  check('another player as the Hulk is the Hulk on your screen, rock and all', hulk.form === 'hulk' && hulk.big > 1.3 && hulk.green && hulk.rock > 0.3, JSON.stringify(hulk));
  // the host leaves: B's game takes the city over
  await A.ev(async () => { const g = window.__game; g.paused = false; g.powers.clear(); g.paused = true; await window.__ts.mp.leave(true); });
  await step(3, 0.1, [B]);
  const after = await B.ev(() => { const g = window.__game, S = window.__ts.mp.shared; return { mode: S.mode, host: window.__ts.mp.isHost, people: g.humans.filter((h) => !h.isPlayer).map((h) => (h.puppet ? 'shown' : h.mind ? 'real' : 'mindless')), crates: g.props.filter((o) => o.kind === 'crate').map((o) => (o.body.kinematic ? 'fixed' : 'loose')), cars: g.traffic.cars.filter((c) => c.mirror).length }; });
  check('when the host leaves, the next host’s game makes the city its own: its people, things and cars real', after.mode === 'host' && after.host && after.people.length >= 2 && after.people.every((x) => x === 'real') && after.crates.length >= 1 && after.crates.every((x) => x === 'loose') && after.cars === 0, JSON.stringify(after));
  // the admin, on somebody else's server, as the Hulk: what it does lands in that city
  // (the list A has may still show the server as A's own a moment after leaving it: a server that is not, until on it)
  for (let k = 0; k < 8; k++) {
    const on = await A.ev(async () => { const mp = window.__ts.mp, s = mp.servers.find((x) => x && !x.mine); if (s) await mp.join(s.id); window.__game.paused = true; return !!mp.on; });
    if (on) break;
    await step(1);
  }
  await step(3);
  const pre = await B.ev(() => { const g = window.__game, n = g.humans.find((h) => !h.isPlayer && !h.puppet && !h.vest && !h.car); n.brain = { update() {}, pause: 0, mode: 'wander' }; n.h.heal?.(); window.__v = n; return { id: n.id, x: n.x }; });
  await step(1.5);
  // (the Hulk first, beside them, and a moment for the host's game to see you there; then the punch, and as long as it
  // takes the punch to reach the host's game, up to four seconds)
  await A.ev((id) => { const g = window.__game, P = g.powers, p = g.player, n = window.__ts.mp.shared.person(id); if (!n) return; g.paused = false; P.use('hulk'); g.advance(0.6); p.reset(n.x - 1.6, n.z, Math.PI / 2); g.camYaw = Math.PI / 2; g.advance(0.3); g.paused = true; }, pre.id);
  await step(1.2);
  const ph = await A.ev((id) => { const g = window.__game, P = g.powers, p = g.player, n = window.__ts.mp.shared.person(id); if (!n) { const S = window.__ts.mp.shared, G = S.ghosts.get('h' + id); return { found: false, mode: S.mode, on: window.__ts.mp.on, host: window.__ts.mp.isHost, hs: [...S.ghosts.keys()].filter((k) => k[0] === 'h').length, ghost: G ? { obj: !!G.obj, removed: !!(G.obj && G.obj.removed) } : null, humans: g.humans.length, me: [Math.round(p.x), Math.round(p.z)] }; } g.paused = false; p.reset(n.x - 1.6, n.z, Math.PI / 2); g.camYaw = Math.PI / 2; g.advance(0.2); for (const k in P.cool) P.cool[k] = 0; const ok = P.use('hulkPunch'); g.advance(1.2); g.paused = true; return { found: true, ok }; }, pre.id);
  let top = 0;
  for (let i = 0; i < 40 && top <= 8; i++) { await step(0.1); top = Math.max(top, await B.ev(() => { const b = window.__v.bodies[0]; return Math.hypot(b.vx, b.vy, b.vz); })); }
  const flew = await B.ev(() => { const n = window.__v; return { st: n.state, x: n.x, z: n.z, removed: !!n.removed, people: window.__game.humans.filter((h) => !h.isPlayer && !h.puppet).length, remotes: window.__ts.mp.remotes.size }; });
  check('the Hulk punching somebody in another player’s city sends them flying there', ph.ok && flew.st === 2 && top > 8, JSON.stringify({ ph, top: +top.toFixed(1), moved: +(flew.x - pre.x).toFixed(1), flew, pre }));
  const errs = [...A.logs, ...B.logs].filter((l) => !/401|Failed to load resource|willReadFrequently/.test(l));
  check('no errors on either player’s page', errs.length === 0, errs.slice(0, 3).join(' | '));
  await M.close();
}

/* --------------------------------- report ------------------------------- */
const errors = t.logs.filter((l) => !/401|Failed to load resource|willReadFrequently/.test(l));
head('Console');
check('no errors or warnings in the console', errors.length === 0, errors.slice(0, 3).join(' | '));
await t.close();

let failed = 0, last = '';
for (const r of results) {
  if (r.section !== last) { console.log('\n' + r.section); last = r.section; }
  if (!r.ok) failed++;
  console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.detail ? '  -  ' + r.detail : ''}`);
}
console.log(`\n${results.length - failed} of ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
