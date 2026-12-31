/* =============================================================================
   A bot: a player, played by Claude.

   A bot is somebody in the city who plays the way a person at a keyboard
   does, not the way the city's own people live in it. It has a name over
   its head and a player's clothes, and it does what a player can: runs
   where it is going, straight across the road and round the corner,
   jumps, picks up guns and armour and puts them on, draws, aims, fires,
   reloads, holsters and drops, fights with its fists or a blade, takes
   cars, trucks, jeeps, tanks and helicopters and drives or flies them (a
   tank's gun and a jeep's, an attack helicopter's gun and missiles, at
   whoever it is after), spawns things the way you can from the sandbox,
   and talks. It does not stroll the pavements, wait at the crossings, ring
   911 or cower.

   Every few seconds it decides what to do next. Claude decides (Claude
   Haiku 5.5, at medium effort: botminds.js), from a plain account of what
   it can see, hear and feel, what it carries and how its last move went
   (observe(), below). When Claude cannot be asked it decides for itself
   (decideHere()), the same way, by its playstyle. Either way a decision is
   one action and some words, and this carries the action out, frame by
   frame.
   ========================================================================== */
import { Brain } from './brain.js';
import { ST } from '../human/human.js';
import { P } from '../human/rig.js';
import { WEAPONS } from '../combat/weapons.js';
import { BASE, inBase } from '../world/city.js';
import { clamp, rand, chance, pick, wrapAngle } from '../core/util.js';

/** What a bot can do: one of these at a time. */
export const ACTIONS = ['explore', 'move_to', 'follow', 'flee', 'attack', 'pick_up', 'equip', 'holster', 'reload', 'drop',
  'enter_vehicle', 'exit_vehicle', 'drive_to', 'jump', 'crouch', 'wait', 'look_at', 'spawn'];
/** What it may make appear in front of it, as you can from the sandbox. */
export const SPAWNABLE = ['crate', 'car', 'armytruck', 'gunjeep', 'tank', 'm1911', 'glock', 'ak47', 'm4a1', 'ar15', 'musket', 'blunderbuss', 'bow', 'crossbow',
  'knife', 'machete', 'sword', 'crowbar', 'flamethrower', 'frostthrower', 'vest', 'vestM', 'helmet', 'helmetM', 'armsM', 'legsM'];

const NOKIT = [];
const _eye = [0, 0, 0];
/** What it is doing, in a word or two, for doctor mode and the bot list. */
const DOING = { explore: 'exploring', move_to: 'on the move', follow: 'following somebody', flee: 'running away', attack: 'fighting', pick_up: 'picking something up', equip: 'drawing',
  holster: 'holstering', reload: 'reloading', drop: 'dropping something', enter_vehicle: 'getting in', exit_vehicle: 'getting out', drive_to: 'driving', jump: 'jumping', crouch: 'crouching',
  wait: 'waiting', look_at: 'looking about', spawn: 'spawning something' };
const _d1 = [0, 0, 0], _d2 = [0, 0, 0];
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Things a bot fights with (not the taser's wires, the tools, the needle or armour). */
const FIGHTS = (it) => !!it && !it.def.tool && !it.def.rope && !it.def.syringe && !it.def.wear && !it.def.cuffs && !it.def.scanner;
/** Where a player goes when they have nothing better to do: the places worth seeing. */
const SIGHTS = [
  { name: 'the park', x: 0, z: 0 }, { name: 'the police station', x: 0, z: 25 }, { name: 'the car park', x: 36, z: -36 },
  { name: 'the army base', x: BASE.x0 + 14, z: 0 }, { name: 'the base helipads', x: BASE.x0 + 30, z: 10 }, { name: 'the base motor pool', x: BASE.x0 + 26, z: -30 },
  { name: 'the north-west corner of the city', x: -72, z: -72 }, { name: 'the south-west corner of the city', x: -72, z: 72 }, { name: 'the north-east of the city', x: 72, z: -72 },
];

export class BotBrain extends Brain {
  constructor(human, game, bot) {
    super(human, game);
    this.bot = bot;
    this.mode = 'bot';
    this.plan = { action: 'wait', t: 0, target: null, x: 0, z: 0, run: false, idle: true, from: '' };
    this.combo = 0; this.swingT = 0; this.aimT = 0; this.sayCool = 0;
    this.route = null; this.routeTo = null; this.losT = 0;
    this.result = 'just spawned';
  }

  /* -------------------------------- deciding ------------------------------- */

  /** Takes a decision ({ action, target, x, z, run, item, say }) and starts on it. */
  setPlan(d, from = 'claude') {
    const h = this.h, g = this.g, W = g.weapons;
    if (!d || h.removed || !h.h.alive) return;
    const action = ACTIONS.includes(d.action) ? d.action : 'explore';
    const plan = { action, t: 0, target: this._resolve(d.target), x: Number.isFinite(+d.x) ? +d.x : 0, z: Number.isFinite(+d.z) ? +d.z : 0, run: d.run !== false, item: String(d.item || ''), from };
    // somewhere to go, if it was not told where
    if (action === 'explore' && !plan.x && !plan.z) { const s = this._sight(); plan.x = s.x; plan.z = s.z; plan.place = s.name; }
    this.plan = plan; this.combo = 0; this.aimT = 0; this.route = null;
    this.bot.lastDecision = { ...d, action, from, t: g.time };
    // anything that needs its feet gets it out of what it is in first (an armed one can stay in to fight; so can one
    // at the wheel of a car with a gun of its own, to shoot out of the window)
    const ownGun = !!(h.kit || NOKIT).find((i) => i.def.gun && !i.def.flame && !i.def.frost && i.def.hold !== 'bow' && !i.def.taser);
    const inV = h.car, keep = action === 'exit_vehicle' || action === 'drive_to' || action === 'wait' || action === 'spawn' || action === 'look_at' || (action === 'attack' && inV && (inV.turretCfg || inV.kind === 'attack' || (!inV.heli && ownGun && inV.seats[0] === h)));
    if (inV && !keep) this._leave();
    if (d.say && this.sayCool <= 0) this.say(d.say);
    const kit = h.kit || NOKIT;
    if (action === 'equip') {
      const it = kit.find((x) => x.type === plan.item || x.def.name.toLowerCase() === plan.item.toLowerCase()) || kit.find(FIGHTS);
      this._done(it ? (W.draw(h, it) ? `took out the ${it.def.name}` : `could not take out the ${it.def.name} right now`) : 'had nothing like that to take out');
    } else if (action === 'holster') this._done(h.weapon ? (W.putAway(h) ? `put away the ${h.weapon.def.name}` : 'could not put it away right now') : 'had nothing in hand');
    else if (action === 'reload') this._done(h.weapon && h.weapon.def.gun ? (W.reloadFor(h) ? `reloading the ${h.weapon.def.name}` : 'could not reload right now') : 'had no gun to reload');
    else if (action === 'drop') { const it = h.weapon; if (it) { W.dropFrom(h); this._done(`dropped the ${it.def.name}`); } else this._done('had nothing in hand to drop'); }
    else if (action === 'exit_vehicle') this._done(h.car ? (this._leave() ? (this.landFirst ? 'is bringing it down, to get out' : 'got out') : 'could not get out yet') : 'was not in anything');
    else if (action === 'jump') { this.jumpNow = true; this._done('jumped'); }
    else if (action === 'spawn') this._done(this.bot.bots.spawnFor(h, plan.item));
    else if (action === 'drive_to' && !h.car) this._done('was not in anything to drive');
  }

  /** An id from an account of the scene ("p12", "w5", "c3", "h2") back to the thing. */
  _resolve(id) {
    const g = this.g, s = String(id || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!s) return null;
    const n = Number(s.slice(1));
    if (s[0] === 'p') return g.humans.find((o) => o.id === n && !o.removed) || null;
    if (s[0] === 'w') return g.weapons.items.find((i) => i.uid === n) || null;
    if (s[0] === 'c') return g.traffic?.cars.find((c) => c.uid === n && !c.removed) || null;
    if (s[0] === 'h') return g.air?.list.find((c) => c.uid === n && !c.removed) || null;
    return null;
  }

  _done(result) {
    this.result = result;
    this.plan = { action: 'wait', t: 0, target: null, x: 0, z: 0, run: false, idle: true, from: '' };
    this.bot.wantThink(0.5);
    return result;
  }

  say(text) {
    const h = this.h, g = this.g;
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!text || !h.h.alive || !h.h.conscious) return;
    g.speech?.say(h, text, { shout: /!$/.test(text) || (text === text.toUpperCase() && /[A-Z]{3}/.test(text)), ai: this.plan.from === 'claude' });
    this.bot.said = { text, t: g.time };
    this.bot.bots.onSay(this.bot, text);
    this.sayCool = 1.5;
  }

  /** Something said within its earshot (it is a player: it answers a player, rather than a scripted line). */
  heard(src, text, d) {
    if (!src || src === this.h) return;
    if (src.isPlayer || src.bot || src.puppet) this.bot.wantThink(d < 14 ? 0.15 : 1);
  }

  /* --------------------------------- frame --------------------------------- */

  update(dt) {
    const h = this.h, it = h.intent, g = this.g, m = this.m;
    it.mx = 0; it.mz = 0; it.run = false; it.crouch = false; it.face = null;
    h.pose.cower = 0; h.pose.handsUp = 0; h.pose.phone = 0; h.pose.call = 0; h.pose.scan = 0; h.pose.ads = 0;
    this.swingT -= dt; this.sayCool -= dt; this.sayT -= dt;
    if (h.state !== ST.ANIM) h.aimYaw = null;
    if (!h.h.alive || !h.h.conscious) { if (m) m.doing = h.h.alive ? 'out cold' : 'dead'; return; }
    if (h.car) { this._vehicle(dt); return; }
    if (h.state !== ST.RAGDOLL) { h.downAim = null; this.downLimit = 0; }
    if (h.state === ST.RAGDOLL) { h.crawlDir = null; h.stayDown = false; this._downShoot(dt); return; }
    if (h.state !== ST.ANIM || h.cuffed) return;
    if (this.jumpNow) { it.jump = true; this.jumpNow = false; }
    const pl = this.plan;
    pl.t += dt;
    if (pl.action !== 'attack') { h.aimYaw = null; h.aimPitch = h.weapon && h.weapon.def.gun ? -0.85 : 0; }
    // a grenade burning near it (anybody's, its own too): away from it before anything else, as a player would be
    const gr = g.grenades?.near(h.x, h.z, 8);
    if (gr && gr.t > 0.3 && !h.throwing) {
      const dx = h.x - gr.body.px, dz = h.z - gr.body.pz, d = Math.hypot(dx, dz) || 1;
      this._go(h.x + dx / d * 6, h.z + dz / d * 6, true, 1);
      if (m) m.doing = 'running from a grenade';
      this.fledGrenade = (this.fledGrenade || 0) + dt;
      this._unstick(dt);
      return;
    }
    this._act(dt, pl);
    this._traffic(dt);
    this._unstick(dt);
    if (this.stuck >= 2 && this.route) { this.route = null; this.routeTo = null; this.losT = 0; }
    if (!this.plan.target || this.plan.action === 'explore') this._look();
  }

  _act(dt, pl) {
    const h = this.h, g = this.g, T = pl.target, label = (o) => this.bot.bots.label(o);
    if (this.m) this.m.doing = DOING[pl.action] || 'playing';
    switch (pl.action) {
      case 'explore': case 'move_to': {
        const d = this._moveTo(pl.x, pl.z, pl.run, dt);
        if (d < 2.2) this._done(pl.place ? `got to ${pl.place}` : `got to (${Math.round(pl.x)}, ${Math.round(pl.z)})`);
        else if (pl.t > 50) this._done('took too long getting there');
        // now and then, a jump on the way, as players do
        else if (pl.run && chance(dt * 0.12)) this.jumpNow = true;
        break;
      }
      case 'follow': {
        if (!T || T.removed) { this._done('lost who it was following'); break; }
        const tx = T.car ? T.car.x : T.x, tz = T.car ? T.car.z : T.z, d = Math.hypot(tx - h.x, tz - h.z);
        if (d > 2.6) this._moveTo(tx, tz, d > 5 || pl.run, dt); else h.intent.face = Math.atan2(tx - h.x, tz - h.z);
        if (pl.t > 30) this._done(`followed ${label(T)} for a while`);
        break;
      }
      case 'flee': {
        if (!T || T.removed) { this._done('nothing to run from'); break; }
        const dx = h.x - T.x, dz = h.z - T.z, d = Math.hypot(dx, dz) || 1;
        if (d > 34 || pl.t > 14) { this._done(`got away from ${label(T)}`); break; }
        this._go(h.x + dx / d * 6, h.z + dz / d * 6, true, 1);
        break;
      }
      case 'attack': this._attack(dt, T); break;
      case 'pick_up': this._pickUp(T, dt); break;
      case 'enter_vehicle': this._board(T, dt); break;
      case 'crouch': h.intent.crouch = true; if (pl.t > 4) this._done('crouched'); break;
      case 'look_at': if (T && !T.removed) h.intent.face = Math.atan2(T.x - h.x, T.z - h.z); if (pl.t > 3) this._done(T ? `looked at ${label(T)}` : 'looked about'); break;
      case 'wait': if (T && !T.removed) h.intent.face = Math.atan2(T.x - h.x, T.z - h.z); if (pl.t > 6 && !pl.idle) this._done('waited'); break;
      default: break;
    }
  }

  /** Somewhere worth going: a place in the city, or wherever the nearest other player is. */
  _sight() {
    const h = this.h, g = this.g;
    const others = this.bot.bots.players().filter((o) => o !== h && o.h.alive);
    if (others.length && chance(0.45)) { const o = pick(others); return { name: 'where ' + this.bot.bots.label(o) + ' is', x: o.x + rand(-4, 4), z: o.z + rand(-4, 4) }; }
    const far = SIGHTS.filter((s) => Math.hypot(s.x - h.x, s.z - h.z) > 20);
    return pick(far.length ? far : SIGHTS);
  }

  /* -------------------------------- moving --------------------------------- */

  /** Is the way between two points open (nothing fixed in it, at the knees and the chest)? */
  _clear(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    if (d < 0.2) return true;
    const W = this.g.world, y = this.h.y + 0.45;
    return W.rayWorld(ax, y, az, dx / d, 0, dz / d, d) < 0 && W.rayWorld(ax, y + 0.85, az, dx / d, 0, dz / d, d) < 0;
  }

  /**
   * Where it is going, the way a player goes: straight there whenever nothing is in the way, across the road and
   * all; round the buildings by the corners when something is, cutting each corner it can see past. Running, unless
   * told to walk. Returns how far it still has to go.
   */
  _moveTo(x, z, run = true, dt = 0.016) {
    const h = this.h, g = this.g, city = g.city, d = Math.hypot(x - h.x, z - h.z);
    if (d < 0.5) return d;
    this.losT -= dt;
    if (this.losT <= 0) {
      this.losT = 0.45;
      if (d < 3 || this._clear(h.x, h.z, x, z)) this.route = null;
      else if (!this.route || !this.routeTo || Math.hypot(this.routeTo.x - x, this.routeTo.z - z) > 6) {
        const path = city.path(city.nearestNode(h.x, h.z), city.nearestNode(x, z));
        this.route = path.map((i) => ({ x: city.nodes[i].x, z: city.nodes[i].z }));
        this.route.push({ x, z });
        this.routeTo = { x, z };
      }
      // the furthest point along the way it can already see: straight for that
      if (this.route) while (this.route.length > 1 && this._clear(h.x, h.z, this.route[1].x, this.route[1].z)) this.route.shift();
    }
    if (this.route && this.route.length) {
      const n = this.route[0];
      this._go(n.x, n.z, run, 1);
      if (Math.hypot(n.x - h.x, n.z - h.z) < 1.1) this.route.shift();
      if (!this.route.length) this.route = null;
      return d;
    }
    this._go(x, z, run, 1);
    return d;
  }

  /* -------------------------------- fighting ------------------------------- */

  /** Can it see a car (or a helicopter), whoever is inside it: nothing fixed between its eyes and the body of it. */
  _seeVehicle(v) {
    const h = this.h, e = _eye;
    h.eye(e);
    const y = (v.y || 0) + (v.heli ? 1.2 : 0.9), d = Math.hypot(v.x - e[0], v.z - e[2]);
    return d < 90 && this.g.world.lineClear(e[0], e[1], e[2], v.x, y, v.z);
  }

  /** The best thing it has to fight with at this distance. */
  _best(d, vehicle = false) {
    const kit = (this.h.kit || NOKIT).filter(FIGHTS);
    // (a grenade, for as long as it means to throw one: _attack)
    if (this.nading > 0) { const n = kit.find((x) => x.def.grenade && x.ammo > 0); if (n) return n; }
    // (of its guns: the shotgun close in, the sniper rifle far off, the rocket launcher at anything driven or flown or a
    // long way off, and never at anybody close enough for the blast to reach it, anything else in between)
    const guns = kit.filter((x) => x.def.gun && !x.def.taser && !x.def.flame && !x.def.frost && !(x.def.rocket && d < 12));
    const fit = (x) => (x.def.rocket ? (vehicle ? 4 : d > 25 ? 2 : -1) : x.def.sniper ? (d > 30 ? 3 : 0) : x.def.pellets ? (d < 12 ? 3 : -1) : 1);
    const gun = guns.sort((a, b) => fit(b) - fit(a))[0] || null;
    const spray = kit.find((x) => (x.def.flame || x.def.frost) && x.ammo > 0) || null;
    const blade = kit.find((x) => x.def.melee) || null;
    // close in, fire or frost first; further off, a gun
    if (spray && (d < 9 || !gun)) return spray;
    if (d > 3 && gun) return gun;
    return blade || gun || spray || null;
  }

  _attack(dt, T) {
    const h = this.h, g = this.g, W = g.weapons, label = (o) => this.bot.bots.label(o);
    if (!T || T.removed || T === h) { this._done('nobody there to attack'); return; }
    if (!T.h.alive && this.plan.t > 1.5) { this._done(`${label(T)} is dead`); return; }
    if (this.plan.t > 45) { this._done(`gave up on ${label(T)}`); return; }
    const tgt = T.car || null;
    const c = tgt ? null : T.bodies[T.gone[P.CHEST] ? P.PELVIS : P.CHEST];
    const tx = tgt ? tgt.x : T.x, tz = tgt ? tgt.z : T.z;
    const dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz);
    // now and then, a grenade at somebody a throw away (not at a car going by, nor at anything in the air)
    const nade = (h.kit || NOKIT).find((x) => x.def.grenade && x.ammo > 0);
    this.nadeT = (this.nadeT ?? rand(2, 5)) - dt;
    if (this.nading > 0) this.nading -= dt;
    if (nade && !(this.nading > 0) && this.nadeT <= 0 && d > 8 && d < 22 && !(tgt && (tgt.heli || Math.hypot(tgt.vx || 0, tgt.vz || 0) > 4))) { this.nadeT = rand(7, 14); this.nading = 3; }
    const want = this._best(d, !!tgt);
    if (want && h.weapon !== want && !h.swap && !h.reload && !h.anim.busy) W.draw(h, want);
    if (!want && h.weapon && !FIGHTS(h.weapon) && !h.swap) W.putAway(h);
    const w = h.weapon, gun = !!(w && w.def.gun && !w.def.flame && !w.def.frost), spray = !!(w && (w.def.flame || w.def.frost));
    // (somebody in a car: the car is what is seen, behind its doors or not)
    const seen = this.m ? this.m.canSeeHuman(T) > 0 || d < 3 || (!!tgt && this._seeVehicle(tgt)) : true;
    if (w && w.def.grenade) {
      // drawn back and over at them, landing at their feet (where they are going to be)
      h.intent.face = yaw; h.aimYaw = null;
      if (h.throwing) { this.nading = Math.max(this.nading, 0.3); return; }
      if (this.nading > 0 && seen && !h.swap && !h.anim.busy && g.time - (this.nadeAt ?? -9) > 2) {
        const vx = tgt ? tgt.vx : T.vx || 0, vz = tgt ? tgt.vz : T.vz || 0;
        if (W.npcThrow(h, [tx + vx * 0.8, (tgt ? tgt.y : T.y) + 0.1, tz + vz * 0.8])) { this.nadeAt = g.time; this.nading = 0.8; }
      }
      // (done with it, and nothing else to fight with: it goes back on the belt, and the fists come up)
      if (!(this.nading > 0) && !h.swap && !h.anim.busy) W.putAway(h);
      if (!seen) this._moveTo(tx, tz, true, dt);
      return;
    }
    if (spray) {
      // up close (it carries six or seven metres), and the stream on them
      const reach = (w.def.range || 6) - 1.5, aimY = c ? c.py : (tgt ? tgt.y + 0.8 : T.y + 1);
      if (d > reach || !seen) this._moveTo(tx, tz, true, dt); else if (d < 2) this._go(h.x - dx / d * 2, h.z - dz / d * 2, false, 0.8);
      h.intent.face = yaw;
      h.aimYaw = yaw; h.aimPitch = Math.atan2(aimY - (h.y + 1.3 * h.scale), d);
      if (seen && d < reach + 1) W.npcSpray(h, [tx, aimY, tz], dt);
      return;
    }
    if (gun) {
      // (a rocket is worth stopping for from further off: it stands, aims, and only then fires)
      const stand = !!w.def.rocket && w.ammo > 0 && d < 42;
      if (!seen && d > 2) this._moveTo(tx, tz, true, dt);
      else if (d > 26 && !stand) this._moveTo(tx, tz, true, dt);
      else if (d < 3) this._go(h.x - dx / d * 3, h.z - dz / d * 3, false, 0.8);
      else if (chance(dt * 0.6)) this.strafeDir = -(this.strafeDir || 1);
      // a player circles as they shoot (not with a rocket launcher on the shoulder: that is aimed standing)
      if (seen && d > 4 && d < 26 && !w.def.rocket) { const s = this.strafeDir || 1; h.intent.mx += -dz / d * s * 0.5; h.intent.mz += dx / d * s * 0.5; }
      h.intent.face = yaw;
      const eye = h.y + 1.42 * h.scale, aimY = c ? c.py : (tgt ? tgt.y + (tgt.heli ? 1.2 : 0.9) : T.y + 1);
      if (seen && !h.reload && !h.swap) { h.aimYaw = yaw; h.aimPitch = Math.atan2(aimY - eye, d); this.aimT += dt; } else { h.aimYaw = null; h.aimPitch = -0.85; this.aimT = 0; }
      if (!seen || this.aimT < 0.45 || d > 45 || h.reload || h.swap) return;
      if (w.ammo <= 0 && !w.def.taser) { W.reloadFor(h); return; }
      // (a rocket launcher is not fired at anybody near enough for its blast to come back: it backs off first)
      if (w.def.rocket && d < 12) { this._go(h.x - dx / d * 4, h.z - dz / d * 4, true, 1); return; }
      if (w.def.rocket && h.speed > 0.8) return;
      // (a rocket takes a moment to get there: it is sent where they will be)
      const vx = tgt ? tgt.vx : T.vx || 0, vz = tgt ? tgt.vz : T.vz || 0, lead = w.def.rocket ? d / 130 : 0.08;
      W.npcFire(h, [tx + vx * lead, aimY + rand(-0.12, 0.1), tz + vz * lead], this.bot.skill);
      return;
    }
    // close in, and hit them with whatever is in the hand
    h.aimYaw = null;
    if (tgt) { this._moveTo(tx, tz, true, dt); return; }
    const def = w && w.def.melee ? w.def : WEAPONS.fists;
    const reach = (def === WEAPONS.fists ? 0.95 : def.long ? 1.5 : 1.15) * h.scale;
    h.intent.face = yaw; h.guardT = 2;
    if (d > reach) this._moveTo(tx, tz, d > 3, dt);
    if (d < reach + 0.4 && !h.anim.busy && this.swingT <= 0) {
      if (def === WEAPONS.fists) W.npcAttack(h, T); else W._swing(h, def.moves[this.combo++ % def.moves.length], def, T);
      this.swingT = rand(0.2, 0.55);
    }
  }

  _pickUp(item, dt) {
    const h = this.h, g = this.g;
    if (!item || !g.weapons.items.includes(item)) { this._done('it was gone'); return; }
    if (!item.body) { this._done(item.holder === h ? 'already had it' : 'somebody else had it'); return; }
    const b = item.body, d = Math.hypot(b.px - h.x, b.pz - h.z);
    if (d > 1.0) { this._moveTo(b.px, b.pz, true, dt); if (this.plan.t > 35) this._done('could not get to it'); return; }
    this._done(g.weapons.takeFor(h, item) ? (item.def.wear ? `put on the ${item.def.name}` : `picked up the ${item.def.name}`) : `could not pick up the ${item.def.name} (hands full)`);
  }

  /* -------------------------------- vehicles ------------------------------- */

  /** To a car (a truck, a jeep, a tank) or a helicopter, and in: at the wheel, or the controls. */
  _board(v, dt) {
    const h = this.h, g = this.g, T = g.traffic, A = g.air;
    if (!v || v.removed || v.down || v.wreck || (v.drivable === false)) { this._done('there was nothing there to get into'); return; }
    let door;
    if (v.heli) { v.toWorld(1.6, 0, v.kind === 'attack' ? 1.5 : 1.1, _d1); v.toWorld(-1.6, 0, v.kind === 'attack' ? 1.5 : 1.1, _d2); }
    else { const sp = v.seatAt[0]; v.toWorld(sp[0] + v.hw * 0.5 + 0.5, 0, sp[2] + 0.1, _d1); v.toWorld(-sp[0] - v.hw * 0.5 - 0.5, 0, sp[2] + 0.1, _d2); }
    door = Math.hypot(_d2[0] - h.x, _d2[2] - h.z) < Math.hypot(_d1[0] - h.x, _d1[2] - h.z) ? _d2 : _d1;
    const d = Math.hypot(door[0] - h.x, door[2] - h.z);
    if (d > 1.1) { this._moveTo(door[0], door[2], true, dt); if (this.plan.t > 40) this._done('could not get to it'); return; }
    const ok = v.heli ? A.board(h, v) : T.enter(h, v);
    if (!ok) { this._done('could not get in'); return; }
    if (!v.heli) { v.mode = 'loose'; v.traffic = false; v.hand = 0; v.ai = null; }
    this._done(v.heli ? `got into the ${v.kind === 'attack' ? 'attack' : 'police'} helicopter, at the controls` : `got in at the wheel of the ${this.bot.bots.vehicleName(v)}`);
  }

  _getOut() {
    const h = this.h, g = this.g, v = h.car;
    this.landFirst = false;
    if (!v) return false;
    if (v.ai && v.ai.goal) v.ai = null;
    if (v.fireMain != null) { v.fireMain = false; v.fireAlt = false; v.aimAt = null; }
    if (v.heli) return g.air.getOut(h);
    g.traffic.exit(h);
    return !h.car;
  }

  /** Out of whatever it is in: at once on the ground; up in a helicopter, it brings it down first (a player would). */
  _leave() {
    const v = this.h.car;
    if (!v) return false;
    if (v.heli && v.seats[0] === this.h && !(v.y - v._floor(v.x, v.z) < 0.7 && v.speed < 4)) { this.landFirst = true; return true; }
    return this._getOut();
  }

  /** In something: drive it (or fly it) where it was told, fight from it if it has a gun, or sit still in it. */
  _vehicle(dt) {
    const h = this.h, g = this.g, v = h.car, pl = this.plan;
    pl.t += dt;
    if (v.seats[0] !== h) { if (pl.action !== 'wait') this._getOut(); return; }
    if (this.landFirst) {
      if (!v.heli) { this._getOut(); return; }
      this._fly(dt, v, { x: v.x, z: v.z }, null, true);
      if (v.y - v._floor(v.x, v.z) < 0.6 && v.speed < 3) this._getOut();
      return;
    }
    if (this.m) this.m.doing = (pl.action === 'drive_to' || pl.action === 'explore' || pl.action === 'move_to' ? (v.heli ? 'flying' : 'driving') : pl.action === 'attack' ? 'fighting' : 'sitting') + ' in the ' + this.bot.bots.vehicleName(v);
    let goal = null, foe = null;
    if (pl.action === 'drive_to' || pl.action === 'explore' || pl.action === 'move_to') goal = { x: pl.x, z: pl.z };
    if (pl.action === 'follow' && pl.target && !pl.target.removed) goal = { x: pl.target.x, z: pl.target.z };
    if (pl.action === 'attack' && pl.target && !pl.target.removed && pl.target.h.alive) foe = pl.target;
    if (pl.action === 'attack' && (!foe || pl.t > 60)) { this._done(foe ? 'gave up the attack' : 'nobody left to attack'); return; }
    if (v.heli) { this._fly(dt, v, goal, foe); return; }
    // a gun on it: on whoever it is after, and fire once it is on them and it can see them
    const armed = !!v.turretCfg;
    v.fireMain = false; v.fireAlt = false; v.aimAt = null;
    if (foe) {
      const c = foe.car || foe.bodies[P.CHEST], ty = foe.car ? foe.car.y + 1 : c.py;
      const fx = foe.car ? foe.car.x : c.px, fz = foe.car ? foe.car.z : c.pz, d = Math.hypot(fx - v.x, fz - v.z);
      if (armed) {
        v.aimAt = [fx, ty, fz];
        const C = v.turretCfg;
        v.turretPoint(0, 0, 0, _d1, true);
        const ex = fx - _d1[0], ey = ty - _d1[1], ez = fz - _d1[2], de = Math.hypot(ex, ey, ez) || 1;
        v.gunDir(_d2);
        const on = (_d2[0] * ex + _d2[1] * ey + _d2[2] * ez) / de > 0.995;
        const clear = g.world.rayWorld(_d1[0], _d1[1], _d1[2], ex / de, ey / de, ez / de, de - 1) < 0;
        if (on && clear) { if (v.kind === 'tank') { v.fireMain = d > 12; v.fireAlt = true; } else v.fireMain = true; }
        // a building in the way: round it, until there is a clear shot
        this.blindT = clear ? 0 : (this.blindT || 0) + dt;
        void C;
      }
      // no gun on it, but one of its own: out of the window with that, from a little way off
      const W = g.weapons, own = !armed && W.seatGun(h) ? (h.kit || []).find((i) => i.def.gun && !i.def.flame && !i.def.frost && i.def.hold !== 'bow' && !i.def.taser) : null;
      const sees = own && d < 32 && g.world.lineClear(h.x, h.y + 1.3, h.z, fx, ty, fz);
      if (sees) {
        if (h.weapon !== own) { if (!h.swap && !h.reload) W.draw(h, own); }
        else {
          if (!h.carShoot) { h.carShoot = true; v.lowerWindow?.(v.windowFor(h.seat)); }
          const hd = h.bodies[P.HEAD];
          h.aimYaw = Math.atan2(fx - h.x, fz - h.z); h.aimPitch = Math.atan2(ty - hd.py, Math.hypot(fx - hd.px, fz - hd.pz));
          if (own.cool <= 0 && (!this.carShotT || g.time > this.carShotT)) { this.carShotT = g.time + rand(0.35, 0.8); W.npcFire(h, [fx + (foe.vx || 0) * 0.1, ty, fz + (foe.vz || 0) * 0.1], this.bot.skill * 0.9); }
        }
      } else if (h.carShoot) { h.carShoot = false; h.aimYaw = null; }
      // closer, if it is far or out of sight; else stop and let the gun work (no gun: run them down, or get out and fight)
      goal = d > (armed ? 30 : sees ? 14 : 4) || (armed && this.blindT > 1.5) ? { x: fx, z: fz } : null;
      if (!armed && !own && d < 8) { this._getOut(); return; }
    } else if (h.carShoot) { h.carShoot = false; h.aimYaw = null; }
    if (goal) {
      if (!v.ai || !v.ai.goal || Math.hypot(v.ai.goal.x - goal.x, v.ai.goal.z - goal.z) > 6) {
        v.ai = { state: 'pursue', t: 0, stuck: 0, route: null, routeT: 0, wp: 0, rx: 0, rz: 0, goal: { x: goal.x, z: goal.z } };
        v.mode = 'loose'; v.traffic = false;
      }
      v.ai.goal.x = goal.x; v.ai.goal.z = goal.z;
      if (v.ai.state === 'arrived' && (pl.action === 'drive_to' || pl.action === 'explore' || pl.action === 'move_to')) this._done(`drove to (${Math.round(goal.x)}, ${Math.round(goal.z)})`);
      if (pl.t > 70) this._done('drove about for a while');
    } else {
      // nowhere to go: stop where it is
      v.ai = { state: 'arrived', t: 0, stuck: 0, goal: { x: v.x, z: v.z } };
      if (pl.action === 'wait' && pl.t > 6 && !pl.idle) this._done('sat in it a while');
    }
  }

  /** At a helicopter's controls: up to a safe height, over to where it is going, and down (or round its target). */
  _fly(dt, hl, goal, foe, down = false) {
    const C = hl.ctl, g = this.g;
    C.fire = false; C.alt = false; hl.aimAt = null;
    let tx = hl.x, tz = hl.z, land = down, cruise = Math.max(28, hl.safeAlt(hl.x, hl.z, 12) + 10);
    if (foe) {
      const c = foe.car || foe.bodies[P.CHEST], fx = foe.car ? foe.car.x : c.px, fy = foe.car ? foe.car.y + 1 : c.py, fz = foe.car ? foe.car.z : c.pz;
      // stand off, nose on them; the attack helicopter's guns
      const dx = hl.x - fx, dz = hl.z - fz, d = Math.hypot(dx, dz) || 1;
      tx = fx + dx / d * 38; tz = fz + dz / d * 38;
      hl.aimAt = [fx, fy, fz];
      const face = Math.atan2(fx - hl.x, fz - hl.z), off = wrapAngle(face - hl.yaw);
      if (Math.abs(tx - hl.x) + Math.abs(tz - hl.z) < 12) C.turn = clamp(-off * 1.5, -1, 1);
      if (hl.kind === 'attack') {
        const clear = g.world.rayWorld(hl.x, hl.y + 0.3, hl.z, (fx - hl.x) / d, (fy - hl.y) / Math.hypot(fx - hl.x, fy - hl.y, fz - hl.z), (fz - hl.z) / d, Math.hypot(fx - hl.x, fy - hl.y, fz - hl.z) - 1) < 0;
        C.fire = clear && Math.abs(off) < 1.4;
        C.alt = clear && Math.abs(off) < 0.2 && chance(dt * 0.4);
      }
    } else if (goal) { tx = goal.x; tz = goal.z; land = down || this.plan.action !== 'follow'; }
    const dx = tx - hl.x, dz = tz - hl.z, dh = Math.hypot(dx, dz);
    const floor = hl._floor(hl.x, hl.z), up = hl.y - floor;
    // height: up to cruise height while going anywhere; down at the end of it, if it is to land there (and with
    // nowhere to go, it stays as it is: on the ground, or hovering)
    const wantY = foe ? cruise : goal ? (land && dh < 8 ? floor : cruise) : hl.landed || up < 0.5 ? floor : Math.max(hl.y, floor + 8);
    C.lift = clamp((wantY - hl.y) * 0.25, -1, 1);
    if (land && dh < 8 && up < 0.6) C.lift = 0;
    // the nose round toward it, and forward once it is pointing there (and high enough to clear the roofs)
    if (dh > 4) {
      const want = Math.atan2(dx, dz), off = wrapAngle(want - hl.yaw);
      if (!foe || dh > 12) C.turn = clamp(-off * 1.6, -1, 1);
      C.fwd = Math.abs(off) < 0.5 && hl.y > Math.min(cruise - 4, hl.safeAlt(hl.x, hl.z, 10) + 2) ? clamp(dh / 30, 0.25, 1) : 0;
    } else { C.fwd = 0; if (!foe) C.turn = 0; }
    if (!down && land && dh < 8 && up < 0.15 && hl.landed && (this.plan.action === 'drive_to' || this.plan.action === 'explore' || this.plan.action === 'move_to')) this._done(`flew to (${Math.round(tx)}, ${Math.round(tz)}) and landed`);
    if (this.plan.t > 90) this._done('flew about for a while');
  }

  /* ------------------------------- perceiving ------------------------------ */

  /** Everything this bot can see, hear and feel right now, in plain words, for whoever is deciding. */
  observe() {
    const h = this.h, g = this.g, me = this.bot, B = me.bots, hh = h.h, W = g.weapons;
    const out = [];
    out.push(`You are ${me.name}, a player. Your playstyle: ${me.persona.text}`);
    out.push(`${B.players().length - 1} other players are about (you and the bots).${g.mp && g.mp.on ? ' This is a multiplayer server.' : ''} It is ${g.daylight.mode === 'day' ? 'daytime' : g.daylight.mode}.`);
    const c = hh.condition;
    const kit = (h.kit || NOKIT).map((x) => x.def.name + (x.def.gun && !x.def.flame && !x.def.frost ? ` (${x.ammo}/${x.def.mag})` : '')).join(', ') || 'nothing';
    const hurt = hh.wounds.filter((w) => w.type !== 'bruise').length;
    out.push(`You: ${c.label.toLowerCase()} (${Math.round(c.pct)}%), blood ${Math.round(hh.bloodPct)}%, stamina ${Math.round(hh.stamina)}%${hurt ? `, ${hurt} wounds` : ''}${hh.pain > 40 ? ', in a lot of pain' : ''}${h.fire && h.burning > 0.1 ? ', ON FIRE' : ''}.`);
    const armour = [h.vest && h.vest.def.name, h.helmet && h.helmet.def.name, ...['arms', 'legs', 'neck'].map((s) => h.guards[s] && h.guards[s].def.name)].filter(Boolean).join(', ');
    out.push(`Holding: ${h.weapon ? h.weapon.def.name + (h.weapon.def.gun && !h.weapon.def.flame ? ` with ${h.weapon.ammo} rounds` : '') : 'nothing (fists)'}. Carrying: ${kit}. Armour: ${armour || 'none'}.`);
    const v = h.car;
    out.push(`You are at (${Math.round(h.x)}, ${Math.round(h.z)}), facing ${COMPASS[((Math.round(-wrapAngle(h.yaw - Math.PI) / (Math.PI / 4)) % 8) + 8) % 8]}${inBase(h.x, h.z) ? ', inside the army base' : ''}${v ? `, in the ${B.vehicleName(v)}${v.seats[0] === h ? ' at the controls' : ''}${v.heli ? `, ${Math.round(v.y - v._floor(v.x, v.z))} m up` : ''}` : ''}${h.state !== ST.ANIM && !v ? ', down on the ground' : ''}.`);
    // people in sight
    const seen = [];
    for (const o of g.humans) {
      if (o === h || o.removed) continue;
      const d = Math.hypot(o.x - h.x, o.z - h.z);
      if (d > 60) continue;
      if (d > 2.5 && this.m && this.m.canSeeHuman(o) <= 0 && !(o.car && d < 40)) continue;
      seen.push([d, o]);
    }
    seen.sort((a, b) => a[0] - b[0]);
    out.push(seen.length ? 'People you can see:' : 'Nobody in sight.');
    for (const [d, o] of seen.slice(0, 10)) {
      const state = !o.h.alive ? 'dead' : !o.h.conscious ? 'unconscious' : o.car ? `in a ${B.vehicleName(o.car)}` : o.state === ST.RAGDOLL ? 'on the ground' : o.state === ST.STUMBLE ? 'staggering' : o.speed > 3 ? 'running' : o.speed > 0.4 ? 'walking' : 'standing';
      const hurtMe = me.hurtBy.get(o.id);
      out.push(`- [p${o.id}] ${B.label(o, true)}: ${Math.round(d)} m ${this._bearing(o.x, o.z)}, ${state}${o.weapon ? `, holding a ${o.weapon.def.name}` : ''}${o.fire && o.burning > 0.1 ? ', on fire' : ''}${hurtMe && g.time - hurtMe < 30 ? `, hurt you ${Math.round(g.time - hurtMe)} s ago` : ''}.`);
    }
    // things on the ground
    const things = [];
    for (const it of W.items) { if (!it.body || it.mirror) continue; const d = Math.hypot(it.body.px - h.x, it.body.pz - h.z); if (d < 34) things.push([d, it]); }
    things.sort((a, b) => a[0] - b[0]);
    if (things.length) {
      out.push('On the ground nearby:');
      for (const [d, it] of things.slice(0, 7)) { if (it.uid == null) it.uid = B.nextUid(); out.push(`- [w${it.uid}] ${it.def.name}: ${Math.round(d)} m ${this._bearing(it.body.px, it.body.pz)}.`); }
    }
    // what can be driven or flown
    const vs = [];
    for (const car of g.traffic ? g.traffic.cars : NOKIT) { if (car.mirror || car.removed) continue; const d = Math.hypot(car.x - h.x, car.z - h.z); if (d < 40) vs.push([d, car, 'c']); }
    for (const hl of g.air ? g.air.list : NOKIT) { if (hl.mirror || hl.removed || hl.down) continue; const d = Math.hypot(hl.x - h.x, hl.z - h.z); if (d < 60) vs.push([d, hl, 'h']); }
    vs.sort((a, b) => a[0] - b[0]);
    if (vs.length) {
      out.push('Vehicles nearby (cars, trucks, jeeps and tanks can be driven, helicopters flown; tanks, jeeps and the attack helicopter have guns):');
      for (const [d, x, k] of vs.slice(0, 6)) {
        if (x.uid == null) x.uid = B.nextUid();
        const who = x.seats[0], state = x.heli ? (x.state === 'parked' ? 'standing empty' : who ? 'flying' : 'in the air') : !x.drivable ? 'wrecked' : who ? 'with somebody at the wheel' : 'empty';
        out.push(`- [${k}${x.uid}] ${B.vehicleName(x)}, ${state}: ${Math.round(d)} m ${this._bearing(x.x, x.z)}.`);
      }
    }
    // what it has seen, heard and felt lately
    const now = g.time, mem = this.m ? this.m.memory.filter((x) => now - x.t < 25 && x.sal >= 0.2).slice(-8) : [];
    if (mem.length) { out.push('Lately you:'); for (const x of mem) out.push(`- ${Math.round(now - x.t)} s ago: ${x.text}`); }
    const said = B.recentChat(h, 30);
    if (said.length) { out.push('Said aloud near you:'); for (const s of said) out.push(`- ${Math.round(now - s.t)} s ago, ${s.who}: "${s.text}"`); }
    out.push(`Your last action: ${me.lastDecision ? me.lastDecision.action : 'none'}. What came of it: ${this.result}.`);
    if (me.said && now - me.said.t < 40) out.push(`You last said: "${me.said.text}"`);
    out.push(`You have ${me.kills} kills and ${me.deaths} deaths.`);
    return out.join('\n');
  }

  _bearing(x, z) {
    const h = this.h, dx = x - h.x, dz = z - h.z;
    const a = wrapAngle(Math.atan2(dx, dz) - h.yaw);
    return Math.abs(a) < 0.5 ? 'ahead' : Math.abs(a) > 2.4 ? 'behind you' : a > 0 ? (Math.abs(a) < 1.3 ? 'ahead to your left' : 'to your left') : (Math.abs(a) < 1.3 ? 'ahead to your right' : 'to your right');
  }

  /* ------------------------------ its own brain ---------------------------- */

  /** Without Claude: a decision from its playstyle and what is about, in Claude's shape; null to carry on. */
  decideHere() {
    const h = this.h, g = this.g, me = this.bot, B = me.bots, P0 = me.persona.id, now = g.time;
    const d0 = { action: 'explore', target: '', x: 0, z: 0, run: true, item: '', say: '' };
    const able = (o) => o.h.alive && o.h.conscious;
    const near = (pred, r = 34) => { let best = null, bd = r; for (const o of g.humans) { if (o === h || o.removed || !pred(o)) continue; const d = Math.hypot(o.x - h.x, o.z - h.z); if (d < bd) { bd = d; best = o; } } return best; };
    let foe = null;
    for (const [id, t] of me.hurtBy) if (now - t < 12) { const o = g.humans.find((x) => x.id === id && !x.removed); if (o && able(o)) foe = o; }
    const kit = h.kit || NOKIT, armed = kit.some(FIGHTS);
    if (chance(0.18)) d0.say = pick(LINES[P0] || LINES.friendly);
    // somebody (a player) spoke to it just now
    const talk = B.recentChat(h, 5).find((s) => s.src && (s.src.isPlayer || s.src.bot || s.src.puppet));
    if (talk && !foe) {
      const say = pick(REPLY[P0] || REPLY.friendly);
      if (P0 === 'friendly') return { ...d0, action: 'follow', target: 'p' + talk.src.id, say };
      if (P0 === 'griefer' || P0 === 'aggressive') return { ...d0, action: 'attack', target: 'p' + talk.src.id, say };
      return { ...d0, action: 'look_at', target: 'p' + talk.src.id, say };
    }
    if (foe) {
      if (h.h.condition.pct < 35 && P0 !== 'aggressive' && P0 !== 'griefer') return { ...d0, action: 'flee', target: 'p' + foe.id, say: chance(0.6) ? pick(['STOP!', 'bro stop', 'ok ok i give up', 'leave me alone!']) : '' };
      return { ...d0, action: 'attack', target: 'p' + foe.id, say: chance(0.5) ? pick(['oh you want to fight?', 'BIG mistake', 'come here!', 'you shot me??']) : '' };
    }
    // nothing new: it carries on with what it was doing
    if (!this.plan.idle && this.plan.from && this.plan.t < 14) return null;
    // in something: drive it somewhere, or get out
    if (h.car) { const s = this._sight(); return chance(0.3) ? { ...d0, action: 'exit_vehicle' } : { ...d0, action: 'drive_to', x: s.x, z: s.z }; }
    // unarmed: something to fight with, if there is any about (and armour)
    if (!armed || (!h.vest && chance(0.4))) {
      let best = null, bd = 40;
      for (const it of g.weapons.items) { if (!it.body || it.mirror || (!FIGHTS(it) && !it.def.wear)) continue; if (it.def.wear && !armed) continue; const d = Math.hypot(it.body.px - h.x, it.body.pz - h.z); if (d < bd) { bd = d; best = it; } }
      if (best) { if (best.uid == null) best.uid = B.nextUid(); return { ...d0, action: 'pick_up', target: 'w' + best.uid }; }
    }
    if (P0 === 'griefer') { const t = B.you(); if (t && able(t)) return { ...d0, action: 'attack', target: 'p' + t.id }; }
    if (P0 === 'aggressive' || (P0 === 'camper' && armed)) {
      const t = near((o) => able(o) && (o.bot || o.isPlayer || o.puppet || chance(0.4)), P0 === 'camper' ? 24 : 34);
      if (t) return { ...d0, action: 'attack', target: 'p' + t.id };
    }
    if (P0 === 'camper' && armed) return { ...d0, action: 'wait' };
    if (P0 === 'friendly') { const t = B.you(); if (t && able(t) && Math.hypot(t.x - h.x, t.z - h.z) > 6) return { ...d0, action: 'follow', target: 'p' + t.id }; }
    if (P0 === 'chaotic' || chance(0.25)) {
      // a vehicle: the nearest it could take
      let best = null, bd = 45, k = 'c';
      for (const car of g.traffic ? g.traffic.cars : NOKIT) { if (car.mirror || !car.drivable || car.seats[0]) continue; const d = Math.hypot(car.x - h.x, car.z - h.z); if (d < bd) { bd = d; best = car; k = 'c'; } }
      for (const hl of g.air ? g.air.list : NOKIT) { if (hl.mirror || hl.down || hl.seats[0] || hl.state !== 'parked') continue; const d = Math.hypot(hl.x - h.x, hl.z - h.z); if (d < bd) { bd = d; best = hl; k = 'h'; } }
      if (best && chance(0.6)) { if (best.uid == null) best.uid = B.nextUid(); return { ...d0, action: 'enter_vehicle', target: k + best.uid }; }
      if (P0 === 'chaotic' && chance(0.4)) { const t = near((o) => able(o), 20); if (t) return { ...d0, action: 'attack', target: 'p' + t.id }; }
      if (chance(0.15)) return { ...d0, action: 'spawn', item: pick(['car', 'crate', 'ak47', 'sword', 'gunjeep', 'tank']) };
    }
    const s = this._sight();
    return { ...d0, action: 'explore', x: s.x, z: s.z };
  }
}

/** What a bot says when there is nobody to put words in its mouth, by playstyle. */
const LINES = {
  aggressive: ['1v1 me', 'who wants it', 'get over here', 'too easy', 'ez', "you're next", 'run.'],
  friendly: ['hey!', 'wanna team up?', "i've got your back", 'gg', 'nice one', 'need help?', "what's up"],
  chaotic: ['LOL', 'watch this', 'yeet', 'chaos time', 'i stole a tank lmao', 'wheeee'],
  newbie: ['how do i shoot', 'wait what button', 'where is everyone', 'is this game fun', 'how do you fly the heli', 'lol i fell over'],
  griefer: ['found you', 'lol', 'cry about it', 'get rekt', 'stop running'],
  camper: ['...', 'shh', 'i see you', 'nice spot'],
};

/** What a bot says back when you talk to it, by playstyle, when it has no Claude to answer with. */
const REPLY = {
  aggressive: ['talk is cheap', 'you wanna go?', 'nah', 'fight me'],
  friendly: ['sure!', 'yeah lets go', 'hi!! :)', 'ok follow me', 'deal'],
  chaotic: ['lmao what', 'sure why not', 'only if we steal a tank', 'yes. chaos.'],
  newbie: ['hi! how do i get a gun', 'ok but how do i jump', 'hello?', 'wait are you a real person'],
  griefer: ['no lol', 'found you', 'cry about it', 'who asked'],
  camper: ['shh', 'go away, you will give away my spot', '...'],
};

/** Playstyles: an id, and how it is put to Claude. */
export const PERSONAS = [
  { id: 'aggressive', text: 'aggressive. You like fighting other players and win most fights; you grab weapons and armour fast, and love the tanks.' },
  { id: 'friendly', text: 'friendly. You like teaming up with the other players, the human one most of all, helping out and showing them things; you only fight back.' },
  { id: 'chaotic', text: 'chaotic. You do whatever is funniest: steal tanks and helicopters, start fights with strangers, jump around, spawn things, cause mayhem.' },
  { id: 'newbie', text: 'new to the game. You are still working out the controls, try everything out, ask the others questions, and get into trouble.' },
  { id: 'griefer', text: 'a griefer. You like annoying the other players, the human one most of all: following them, attacking them, stealing their things and their cars.' },
  { id: 'camper', text: 'a camper. You find a good gun and some armour, pick a spot with a view, and wait for people to come to you.' },
];
