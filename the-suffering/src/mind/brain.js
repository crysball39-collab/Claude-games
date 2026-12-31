/* =============================================================================
   What people do.

   A mind decides how someone feels; this decides what they do about it.
   Left alone they walk the pavements, wait for a gap in the traffic, stop to
   look at their phone or pass the time of day. Given a reason they run,
   freeze with their hands up, curl into a ball, stand and stare, kneel by
   somebody who has been hurt - or swing back.

   They crouch when they cower, when they kneel, and for a moment when a gun
   goes off. They jump when a crate is in the way of their running, when a
   car is about to hit them, and sometimes just because something made them.
   ========================================================================== */
import { ST } from '../human/human.js';
import { P } from '../human/rig.js';
import { onRoad } from '../world/city.js';
import { clamp, rand, chance, wrapAngle, pick, TAU } from '../core/util.js';

const _a = [0, 0, 0], _r = [0, 0];
const WORD = { m1911: 'gun', glock: 'gun', ak47: 'rifle', m4a1: 'rifle', ar15: 'rifle', musket: 'musket', arquebus: 'gun', blunderbuss: 'blunderbuss', knife: 'knife', machete: 'machete', sword: 'sword', crowbar: 'crowbar', taser: 'taser', flamethrower: 'flamethrower', frostthrower: 'frost thrower', bow: 'bow', crossbow: 'crossbow' };
/** A real gun: anything that fires bullets. */
const _door = [0, 0, 0], _door2 = [0, 0, 0];
const isGun = (id) => id === 'm1911' || id === 'glock' || id === 'ak47' || id === 'm4a1' || id === 'ar15' || id === 'l96a1' || id === 'mossberg' || id === 'rpg7' || id === 'f1' || id === 'musket' || id === 'arquebus' || id === 'blunderbuss';
const NOKIT = [];
const _w = [0, 0, 0];
/** What a caller says once they have got through, by what they are calling about. */
const CALL_LINE = { body: 'callBody', assault: 'callAssault', stabbing: 'callStabbing', shooting: 'callShooting', shots: 'callShots', murder: 'callMurder', menace: 'callMenace', burning: 'callBurning', electrocution: 'callShock', freezing: 'callFreezing' };
const WHAT_WORD = { body: 'a body', assault: 'an assault', stabbing: 'a stabbing', shooting: 'a shooting', shots: 'shots fired', murder: 'a killing', menace: 'a man with a weapon' };

export class Brain {
  constructor(human, game) {
    this.h = human; this.g = game; this.m = human.mind;
    this.mode = human.officer ? 'post' : 'wander'; this.modeT = 0;
    // officers only
    this.post = null; this.suspect = null; this.sk = null; this.aimT = 0; this.calmT = 9; this.skill = rand(0.55, 0.85);
    this.dest = null; this.saidDown = false; this.saidReload = false; this.firedAt = false; this.strafe = 1;
    this.warned = 0; this.saidTaser = 0; this.detainee = null; this.leftT = 0;
    this.callout = null; this.scanT = 0; this.sceneT = 0; this.saidScan = false; this.dest2 = null; this.lookT = 0; this.look0 = 0;
    this.callT = 0; this.callSaid = 0;
    this.path = []; this.at = game.city.nearestNode(human.x, human.z); this.prev = this.at;
    this.side = rand(-0.75, 0.75);
    this.pause = rand(0, 2); this.phone = 0;
    this.decideT = rand(0, 0.35); this.replan = 0;
    this.stuck = 0; this.lx = human.x; this.lz = human.z; this.stuckT = 0; this.dodge = 0; this.dodgeSide = 1;
    this.attackT = 0; this.sayT = rand(4, 14); this.subject = null; this.duck = 0; this.ducked = false;
    this.waited = 0; this.greeted = new Map(); this.nearT = 0;
    this.chatT = rand(8, 30); this.facing = null; this.leap = 0;
  }

  _enter(mode) {
    const m = this.m, was = this.mode;
    this.mode = mode; this.modeT = 0; this.path.length = 0; this.replan = 0; this.sayT = rand(0.6, 2);
    if (mode === 'call') { this.callT = 0; this.callSaid = 0; }
    if (mode === 'search') { this.dest2 = null; this.lookT = 0; }
    if (mode === 'flee') { this.ducked = false; }
    if (mode === 'wander' && (was === 'flee' || was === 'cower' || was === 'surrender')) { m.ask('relief', 46, { sex: m.threat && m.threat.src && m.threat.src.look ? m.threat.src.look.sex : 'm' }, rand(0.5, 2)); this.pause = rand(1, 3); }
  }

  update(dt) {
    const h = this.h, m = this.m, hh = h.h, it = h.intent, g = this.g;
    it.mx = 0; it.mz = 0; it.run = false; it.crouch = false; it.face = null;
    h.pose.cower = 0; h.pose.handsUp = 0; h.pose.phone = 0; h.pose.call = 0; h.pose.scan = 0; h.pose.ads = 0;
    if (h.state !== ST.RAGDOLL) { h.downAim = null; this.downLimit = 0; }
    this.modeT += dt; this.sayT -= dt; this.attackT -= dt;
    if (h.state !== ST.ANIM) { h.aimYaw = null; }
    if (!hh.alive) { m.doing = 'dead'; h.crawlDir = null; return; }
    if (!hh.conscious) { m.doing = 'unconscious'; h.crawlDir = null; return; }
    if (h.car) { this._inCar(dt); return; }

    // on fire: they run, screaming, and then, if they think of it, drop and roll (and once down, they roll until every
    // last flame is out: up too soon and what is left of it takes hold again)
    if (h.fire && (h.burning > 0.15 || h.state === ST.RAGDOLL)) {
      if (h.state === ST.RAGDOLL) {
        // down while still alight, however they got there: roll
        if (!(h.rollT > 0) && hh.canStand) h.rollT = rand(2.5, 4);
        m.doing = h.rollT > 0 ? 'rolling on the ground to put out the flames' : 'on the ground, on fire';
        h.crawlDir = null; h.stayDown = true;
        if (this.sayT <= 0) { m.ask('onFire', 92); this.sayT = rand(1.1, 2.2); }
        return;
      }
      if (h.state === ST.ANIM) {
        this.burnT = (this.burnT || 0) + dt;
        m.doing = 'on fire, running';
        if (!this.burnDir || chance(dt * 0.7)) { const a = rand(Math.PI * 2); this.burnDir = [Math.sin(a), Math.cos(a)]; }
        it.mx = this.burnDir[0]; it.mz = this.burnDir[1]; it.run = true;
        if (this.sayT <= 0) { m.ask('onFire', 94); this.sayT = rand(1.1, 2); }
        if (!this.burnAfter) this.burnAfter = rand(1.8, 4.5) + (1 - m.p.bravery) * 1.5;
        if (this.burnT > this.burnAfter) { h.toRagdoll(); h.rollT = rand(3.5, 5.5); this.burnT = 0; this.burnAfter = 0; }
        return;
      }
    } else { this.burnT = 0; this.burnAfter = 0; }
    if (h.tased > 0 || (h.state === ST.RAGDOLL && h.dazeT > 0)) { m.doing = h.tased > 0 ? 'rigid on the ground, every muscle locked by a taser' : 'lying stunned'; h.crawlDir = null; h.stayDown = false; h.downAim = null; return; }
    if (h.state === ST.RAGDOLL) {
      // a gun in the hand and somebody to shoot: they shoot from where they lie
      if (this._downShoot(dt)) return;
      const t = m.threat;
      // too frightened to move: lie still and hope
      h.stayDown = !!(t && t.level > 50 && m.emo.fear > 75 && m.p.bravery < 0.4 && Math.hypot(t.x - h.x, t.z - h.z) < 9);
      if (!hh.canStand && t && m.emo.fear > 25) {
        const dx = h.x - t.x, dz = h.z - t.z, d = Math.hypot(dx, dz) || 1;
        h.crawlDir = [dx / d, dz / d];
        m.doing = 'crawling away';
        if (this.sayT <= 0) { m.ask('crawl', 36); this.sayT = rand(5, 9); }
      } else {
        h.crawlDir = null;
        m.doing = h.stayDown ? 'lying still, playing dead' : hh.canStand ? 'on the ground' : 'lying helpless';
        if (this.sayT <= 0 && hh.pain > 35 && !h.stayDown) { m.ask('downPain', 44); this.sayT = rand(4, 9); }
      }
      return;
    }
    h.crawlDir = null; h.stayDown = false;
    if (h.state === ST.STUMBLE) { m.doing = 'staggering'; if (this.sayT <= 0) { m.ask('stumble', 42); this.sayT = 3; } return; }
    if (h.state === ST.GETUP) { m.doing = 'getting up'; if (this.modeT > 0.2 && this.sayT <= 0) { m.ask('getUp', 30); this.sayT = 8; } return; }

    if (h.cuffed) { this._inCuffs(dt); this._traffic(dt); this._unstick(dt); this._look(); return; }
    this.decideT -= dt;
    if (this.decideT <= 0) { this.decideT = 0.35; if (h.officer) this._decideOfficer(); else this._decide(); }
    switch (this.mode) {
      case 'post': this._post(dt); break;
      case 'respond': this._respond(dt); break;
      case 'engage': this._engage(dt); break;
      case 'escort': this._escort(dt); break;
      case 'callout': this._callout(dt); break;
      case 'search': this._search(dt); break;
      case 'call': this._call(dt); break;
      case 'flee': this._flee(dt); break;
      case 'cower': this._cower(dt); break;
      case 'surrender': this._surrender(dt); break;
      case 'fight': this._fight(dt); break;
      case 'gawk': this._gawk(dt); break;
      case 'mourn': this._mourn(dt); break;
      default: this._wander(dt);
    }
    this._traffic(dt);
    this._unstick(dt);
    this._look();
  }

  _decide() {
    const h = this.h, m = this.m, e = m.emo, p = m.p, t = m.threat;
    const danger = t ? t.level : 0;
    let mode = this.mode;
    if (t && danger > 18) {
      const d = Math.hypot(t.x - h.x, t.z - h.z);
      const src = t.src, k = src ? m.known.get(src.id) : null;
      // a gun, or a bow, can reach you from where it is: nobody sensible rushes either
      const gun = k && (isGun(k.armed) || k.armed === 'bow' || k.armed === 'crossbow');
      const blade = k && (k.armed === 'knife' || k.armed === 'machete' || k.armed === 'sword');
      // anger and nerve on one side of the scales, fear on the other
      const urge = e.anger + p.bravery * 30 - e.fear * (blade ? 1.3 : 0.8);
      const willFight = src && src.h.alive && src.h.conscious && !gun && (!blade || p.bravery > 0.85) && p.bravery > 0.3 &&
        urge > (this.mode === 'fight' ? 8 : 20) && (k && (k.hurtMe || p.temper > 0.72)) && h.h.mobility > 0.55 && d < 16;
      const calm = this.mode === 'wander' || this.mode === 'gawk' || this.mode === 'mourn' || this.mode === 'call';
      if (willFight) mode = 'fight';
      // a gun pointed straight at you: most people stop where they are
      else if (m.aimed > 0 && d < 16 && (this.mode === 'surrender' || p.bravery < 0.72 || e.fear > 80)) mode = 'surrender';
      else if (this.mode === 'surrender' && this.modeT < 3) mode = 'surrender';
      else if (e.fear > 26 || danger > 42) {
        // a grenade on the ground: away from it, whoever you are
        if (t.nade) mode = 'flee';
        else if (this.mode === 'cower' && this.modeT < 5 && d < 11) mode = 'cower';
        // the first sight of a weapon close by roots some people to the spot
        else if (calm && (gun || blade) && d < 9 && chance(p.bravery < 0.4 ? 0.55 : 0.22)) mode = gun ? 'surrender' : 'cower';
        else if (this.mode !== 'cower' && e.fear > 84 && d < 6 && p.bravery < 0.33 && chance(0.2)) mode = 'cower';
        else mode = 'flee';
      } else mode = d < 42 ? 'gawk' : 'wander';
    } else if (this.mode !== 'wander' && this.mode !== 'mourn' && this.mode !== 'call') mode = 'wander';
    else if (this.mode === 'wander' && p.empathy > 0.45 && this.modeT > 3 && chance(0.12)) {
      // someone needs help, and nobody is waving a weapon about
      for (const s of m.sees) {
        if (s.d > 16 || s.o.isPlayer) continue;
        if (s.o.state === ST.RAGDOLL && (!s.o.h.alive || !s.o.h.canStand)) { this.subject = s.o; mode = 'mourn'; break; }
      }
    }
    // something they saw, or came across, is a matter for the police: once they are out of harm's way, they ring
    if (m.toCall && this.g.time >= m.callAt && h.state === ST.ANIM && !h.cuffed) {
      const safe = !t || danger < 34 || Math.hypot(t.x - h.x, t.z - h.z) > 20;
      if (safe && (mode === 'wander' || mode === 'gawk' || mode === 'mourn' || mode === 'call')) mode = 'call';
    } else if (mode === 'call' && !m.toCall) mode = 'wander';
    if (mode !== this.mode) this._enter(mode);
  }

  /** On the phone to the police: what has happened, what the one who did it looks like, where. */
  _call(dt) {
    const g = this.g, h = this.h, m = this.m, c = m.toCall;
    if (!c) { this._enter('wander'); return; }
    this.callT += dt;
    const t = this.callT;
    m.doing = t < 2 ? 'dialling 911' : 'on the phone to the police';
    // facing where it happened, a few steps back from it
    const dx = c.x - h.x, dz = c.z - h.z, d = Math.hypot(dx, dz) || 1;
    h.intent.face = Math.atan2(dx, dz);
    if (d < 3.5) this._go(h.x - dx / d * 2, h.z - dz / d * 2, false, 0.5);
    if (t < 1.9) h.pose.phone = 1; else h.pose.call = 1;
    if (t > 2.3 && this.callSaid < 1) { this.callSaid = 1; m.ask('call911', 84); }
    const sex = c.suspect && c.suspect.look ? c.suspect.look.sex : 'm';
    if (t > 5.2 && this.callSaid < 2) { this.callSaid = 2; m.ask(CALL_LINE[c.kind] || 'callBody', 84, { sex }); }
    // who it was, as far as they could see: a description, the car, or that they could not see
    const saw = c.desc ? 'callDesc' : c.carDesc ? 'callCar' : c.suspect && c.look && c.look.face === false ? 'callNoFace' : null;
    if (t > 8.8 && this.callSaid < 3 && saw) { this.callSaid = 3; m.ask(saw, 84, { desc: c.desc || c.carDesc, sex }); }
    if (t > (saw ? 12.2 : 9.4)) {
      g.police?.report(h, c);
      m.called.add(c.key);
      m.note('did', 'called', 'called the police and told them ' + (c.desc ? 'what happened and who did it' : 'what I found'), 0.6);
      m.toCall = null;
      this._enter(m.threat ? 'gawk' : 'wander');
    }
  }

  /* ================================= officers ============================== */

  /** Who, of everyone this officer knows about, most needs dealing with? */
  _decideOfficer() {
    const h = this.h, m = this.m, g = this.g, now = g.time;
    let best = null, bk = null, bs = 0;
    for (const k of m.known.values()) {
      if (!(k.crime > 0)) continue;
      const o = k.o;
      if (!o || o.removed || o.officer || !o.h.alive) { k.crime = 0; continue; }
      // the stranger, wanted but out of sight: nowhere to go but where they were last seen, and that is a search
      if (o.isPlayer && k.wanted && now - k.last > 1 && !(this.g.police && this.g.police.lastSeen && now - this.g.police.lastSeen.t < 12)) continue;
      // nobody can be gone after who is not in sight and has never been seen anywhere
      if (k.x == null && now - k.last > 1) continue;
      // time without a fresh offence, and the count comes down
      if (now - k.crimeT > 9) k.crime = Math.max(0, k.crime - 0.07);
      if (k.crime < 0.9) continue;
      const d = Math.hypot(o.x - h.x, o.z - h.z);
      const sc = k.crime * 10 - d * 0.1 + (k.hurtMe ? 8 : 0);
      if (sc > bs) { bs = sc; best = o; bk = k; }
    }
    if (this.mode === 'escort' && this.detainee && !(best && bk.crime >= 2.5)) { this.suspect = null; this.sk = null; return; }
    const changed = best !== this.suspect;
    this.suspect = best; this.sk = bk;
    let t = m.threat;
    if (t && t.src && !best) { const k = m.known.get(t.src.id); if (t.src.officer || ((!k || k.crime < 0.9) && now - (k ? k.crimeT : 0) > 6)) { m.threat = null; t = null; } }
    // (behind the desk, or at a road block: they stay where they were put until there is somebody to deal with)
    const Pz = this.g.police, desk = this.post && (this.post.kind === 'desk' || this.post.kind === 'block');
    const mode = best ? 'engage' : this.mode === 'escort' && this.detainee ? 'escort' : this.callout && this.callout.status !== 'closed' ? 'callout'
      : Pz && Pz.wanted && !desk ? 'search' : t && t.level > 30 ? 'respond' : 'post';
    if (mode !== this.mode) {
      const was = this.mode;
      this._enter(mode);
      if (mode === 'post' && was !== 'post') { m.ask('copClear', 44, null, rand(0.6, 1.6)); this.calmT = 0; }
    }
    if (best && (changed || this.modeT === 0)) { this.aimT = 0; this.firedAt = false; this.saidDown = false; this.warned = 0; this.saidTaser = 0; this._radio(best, bk.crime); }
  }

  /** What one officer knows, the others on the net know. */
  _radio(suspect, crime) {
    const h = this.h, now = this.g.time;
    for (const o of this.g.humans) {
      if (o === h || !o.officer || !o.mind || !o.h.alive || !o.h.conscious) continue;
      if (Math.hypot(o.x - h.x, o.z - h.z) > 150) continue;
      const k = o.mind._know(suspect, false);
      if (k.crime >= crime) continue;
      k.crime = crime; k.crimeT = now; k.x = suspect.x; k.z = suspect.z;
      o.mind.note('heard', 'radio', `heard over the radio that ${o.mind.name(suspect)} ${crime >= 2.5 ? 'has attacked someone and is dangerous' : 'is causing trouble'}`, 0.7);
    }
  }

  /** Which part of the station a point is in: out of it, the public side of the lobby, or behind the desk. */
  _zone(x, z) {
    const S = this.g.city.police;
    if (!S || x < S.x0 || x > S.x1 || z < S.z0 || z > S.z1) return 'out';
    return z > S.deskZ + 0.3 && x < S.side + 1.6 ? 'back' : 'front';
  }

  /** The next place to walk to on the way to a point, given the door and the desk are in the way. */
  _route(tx, tz) {
    const h = this.h, S = this.g.city.police;
    const a = this._zone(h.x, h.z), b = this._zone(tx, tz);
    if (!S || a === b) { _r[0] = tx; _r[1] = tz; return _r; }
    const cx = S.door.x;
    if (a === 'out') {
      // in through the door: line up with it, then step through
      if (Math.abs(h.x - cx) < 0.9 && h.z > S.door.z - 0.7) { _r[0] = S.inside.x; _r[1] = S.inside.z; } else { _r[0] = S.door.x; _r[1] = S.door.z; }
    } else if (a === 'back') {
      // round the end of the desk
      if (h.x < S.side - 0.4) { _r[0] = S.side; _r[1] = S.deskZ + 1.1; } else { _r[0] = S.side; _r[1] = S.deskZ - 0.7; }
    } else if (b === 'back') {
      if (h.x < S.side - 0.4 || h.z > S.deskZ - 0.5 && h.x > S.side + 0.4) { _r[0] = S.side; _r[1] = S.deskZ - 0.7; } else { _r[0] = S.side; _r[1] = S.deskZ + 1.1; }
    } else {
      // front of the lobby to the street
      if (Math.abs(h.x - cx) < 0.9) { _r[0] = S.door.x; _r[1] = S.door.z - 0.5; } else { _r[0] = S.inside.x; _r[1] = S.inside.z; }
    }
    return _r;
  }

  /** Gets an officer to a point: through the station if need be, along the pavements if it is far. */
  _walkTo(x, z, run) {
    const h = this.h, city = this.g.city, d = Math.hypot(x - h.x, z - h.z);
    const zh = this._zone(h.x, h.z), zt = this._zone(x, z);
    if (d < 17 || zh !== 'out') {
      // close, or still indoors: straight there, by way of the door
      const far = zh !== 'out' && zt === 'out' && d >= 17;
      const r = far ? this._route(city.police.door.x, city.police.door.z - 1.5) : this._route(x, z);
      this.path.length = 0;
      return this._go(r[0], r[1], run, 1);
    }
    // a long way: along the pavements, like anyone else, to the corner nearest it
    this.replan -= 0.016;
    if (!this.dest || Math.hypot(this.dest.x - x, this.dest.z - z) > 8 || !this.path.length || this.replan <= 0) {
      this.replan = 2.5;
      this.dest = { x, z };
      this.at = city.nearestNode(h.x, h.z); this.prev = this.at;
      this.path = city.path(this.at, city.nearestNode(x, z));
      const n0 = city.nodes[this.path[0]];
      if (this.path.length > 1 && n0 && Math.hypot(n0.x - h.x, n0.z - h.z) < 1.2) this.path.shift();
    }
    if (!this._follow(run, 1)) return this._go(x, z, run, 1);
    return d;
  }

  /** Nothing is happening: stand where they are posted, or walk the beat. */
  _post(dt) {
    const h = this.h, m = this.m, g = this.g, post = this.post;
    h.aimYaw = null; h.aimPitch = h.weapon ? -0.85 : 0;
    this.calmT += dt;
    // the pistol goes back in its holster once things have been quiet for a moment
    if (h.weapon && this.calmT > 1.2 && !h.swap && !h.reload) {
      if (h.weapon.def.gun && h.weapon.ammo < h.weapon.def.mag) { g.weapons.reloadFor(h); return; }
      if (this.calmT > 2.2) g.weapons.putAway(h);
    }
    if (h.reload) { m.doing = 'reloading'; return; }
    // anything on the belt that was put away short of full is taken out again and topped up
    if (!h.weapon && !h.swap && this.calmT > 3.2) { const low = (h.kit || NOKIT).find((i) => i.def.gun && i.ammo < i.def.mag); if (low && g.weapons.draw(h, low)) return; }
    if (!post || post.kind === 'beat') { this._wander(dt); return; }
    const d = Math.hypot(post.x - h.x, post.z - h.z);
    if (d > 0.45) { m.doing = 'going back to their post'; this._walkTo(post.x, post.z, false); return; }
    m.doing = post.kind === 'desk' ? 'on duty at the front desk' : post.kind === 'door' ? 'standing guard at the station door' : 'standing guard';
    // facing out, eyes moving
    h.intent.face = post.yaw + Math.sin(g.time * 0.23 + h.id) * 0.45;
    const pl = g.player, dp = Math.hypot(pl.x - h.x, pl.z - h.z);
    if (dp < 2.2 && pl.state === ST.ANIM) { this.nearT += dt; if (this.nearT > 1.5) { m.ask('copGreet', 30); this.nearT = -14; } } else this.nearT = Math.min(0, this.nearT + dt);
    if (this.sayT <= 0 && m.speakCool <= 0) { if (chance(0.5)) m.ask('copIdle', 12); this.sayT = rand(14, 34); }
  }

  /** Trouble somewhere, and nobody yet to hold responsible: go and look. */
  _respond(dt) {
    const h = this.h, m = this.m, g = this.g, t = m.threat;
    if (!t) return;
    this.calmT = 0;
    m.doing = 'going to see what the trouble is';
    const dx = t.x - h.x, dz = t.z - h.z, d = Math.hypot(dx, dz);
    // gunfire: the pistol is out before they get there
    if (t.level > 55 && d < 45 && !h.weapon && !h.swap) g.weapons.draw(h);
    h.aimYaw = null; h.aimPitch = h.weapon ? -0.85 : 0;
    if (d > 5) this._walkTo(t.x, t.z, t.level > 45);
    else h.intent.face = Math.atan2(dx, dz);
    if (this.sayT <= 0) { if (d > 8) m.ask('copRespond', 42); this.sayT = rand(9, 17); }
  }

  /**
   * Someone has to be stopped. What comes off the belt depends on what they
   * are doing: the pistol for anyone using or holding a gun, or who has used a
   * weapon on a person; the taser for anyone else who will not stop; the
   * handcuffs for anyone who is down or has given up and has something to
   * answer for. Nobody who has stopped is shot.
   */
  _engage(dt) {
    const h = this.h, m = this.m, g = this.g, S = this.suspect, k = this.sk, now = g.time, W = g.weapons;
    if (!S || !k || S.removed) return;
    this.calmT = 0;
    if (S.cuffed) { k.crime = 0; return; }
    const c = S.bodies[P.CHEST];
    const seen = m.canSeeHuman(S) > 0;
    if (seen) { k.x = S.x; k.z = S.z; }
    const tx = seen || k.x == null ? S.x : k.x, tz = seen || k.z == null ? S.z : k.z;
    const dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz) || 1;
    const kit = h.kit || NOKIT;
    // a rifle, if they were sent out with one, for anything that is going to need shooting
    const rifle = kit.find((i) => i.def.rifle), pistol = kit.find((i) => i.type === 'm1911') || kit.find((i) => i.def.gun && !i.def.taser && !i.def.rifle) || kit.find((i) => i.def.gun && !i.def.taser), taser = kit.find((i) => i.def.taser), cuffs = kit.find((i) => i.def.cuffs);
    const inHand = h.weapon, gun = !!(inHand && inHand.def.gun && !inHand.def.taser), tas = !!(inHand && inHand.def.taser);
    const sGun = !!(S.weapon && S.weapon.def.gun && !S.weapon.def.taser), sArmed = !!(S.weapon && !S.weapon.def.tool), sBlade = sArmed && !sGun;
    const down = S.state === ST.RAGDOLL || !S.h.conscious || S.tased > 0;
    const quiet = now - k.crimeT;
    // The stranger: whatever this officer has seen, the wanted level says what they are allowed to do. One star is an
    // arrest; two is a fight for their lives, and standing still does not end it. (Anyone else is judged on what this
    // officer knows of them.)
    const wanted = S.isPlayer ? k.wanted || 0 : 0;
    // (nobody in a car is complying: they are in a car)
    const complying = !down && !S.car && wanted < 2 && ((!sArmed && !S.anim.action && quiet > 3.5 && S.speed < 1.2) || S.pose.handsUp > 0.5);
    const lethal = S.isPlayer ? wanted >= 2 || (k.hurtMe && h.h.pain > 42 && !down) || (sBlade && seen && d < 2 && !!S.anim.action)
      : k.crime >= 2.5 || (sGun && k.crime >= 1.6) || (sBlade && seen && d < 3.4 && k.crime >= 1) || (k.hurtMe && h.h.pain > 42 && !down);
    // someone with something to answer for, who is down or has stopped, is arrested
    const arrestable = (S.isPlayer ? wanted >= 1 : k.crime >= 1.9 || k.hurtMe) && S.h.alive && !!cuffs && (W.cuffable(S) || complying);
    // someone who will not stop, and has not got a gun, gets the taser
    // (at one star you are told to stop first: running, fighting on, or ignoring them twice is what gets the taser)
    const stubborn = !lethal && !down && !complying && !sGun && (S.isPlayer ? (wanted >= 1 && (S.speed > 1.6 || !!S.anim.action || this.warned >= 2)) || (sBlade && this.warned >= 2) : k.crime >= 1.9 || (sBlade && this.warned >= 2));
    // told again and again to put it down, and not doing it: that is resisting, and then it is an arrest
    if (S.isPlayer && sArmed && seen && this.warned >= (sGun ? 4 : 3)) this.g.police?.raise(sGun ? 2 : 1, sGun ? 'you would not put the gun down' : 'you would not put the weapon down', { x: S.x, z: S.z }, { kind: 'resisting', key: 'resisting' });

    // one officer makes the arrest; the rest cover
    if (arrestable && (down || complying)) {
      const who = S.arrestBy;
      if (!who || who === h || who.removed || !who.h.alive || !who.h.conscious || who.state !== ST.ANIM || now - (S.arrestT || 0) > 8) {
        if (!who || who === h || d < Math.hypot(who.x - S.x, who.z - S.z) + 2 || now - (S.arrestT || 0) > 8) { S.arrestBy = h; S.arrestT = now; }
      }
    }
    const mine = S.arrestBy === h && arrestable && (down || complying);
    m.doing = mine ? `putting handcuffs on ${m.name(S)}` : down ? `covering ${m.name(S)}, who is down` : complying ? `holding ${m.name(S)} at gunpoint` : lethal ? `in a fight for their life with ${m.name(S)}` : stubborn ? `about to use a taser on ${m.name(S)}` : `ordering ${m.name(S)} to stop`;

    if (mine) {
      S.arrestT = now;
      h.aimYaw = null; h.aimPitch = 0;
      h.intent.face = Math.atan2(S.x - h.x, S.z - h.z);
      if (h.cuffing) { if (this.sayT <= 0) { m.ask('copCuff', 60); this.sayT = rand(3, 5); } return; }
      if (d > 1.15) { this._walkTo(S.x, S.z, d > 5); return; }
      // hands free first
      if (h.weapon && !h.swap && !h.reload) { W.putAway(h); return; }
      if (!h.weapon && !h.swap && W.cuff(h, S, true)) m.ask('copCuff', 62);
      return;
    }

    // what should be in the hand?
    const want = lethal || sGun || !taser || (taser.ammo <= 0 && !taser.wire && !pistol) ? ((lethal || h.swat || h.soldier) && rifle ? rifle : pistol) : taser;
    if (want && inHand !== want && !h.swap && !h.reload && !h.cuffing) W.draw(h, want);
    if (!want && !inHand) {
      // nothing on the belt: fists, or distance
      if (sArmed) { m._threaten(S, 92); this._flee(dt); return; }
      h.intent.face = Math.atan2(dx, dz); h.guardT = 2;
      if (d > 1.05) this._go(tx, tz, d > 4, 1);
      if (d < 1.35 && this.attackT <= 0 && !down && !complying) { W.npcAttack(h, S); this.attackT = rand(0.7, 1.3); }
      return;
    }

    // where to stand: near enough to be heard and to hit, not near enough to be grabbed
    const range = lethal ? 11 : stubborn ? 5 : 6.5;
    if (!seen && d > 2.5) this._walkTo(tx, tz, true);
    else if (d > range + (stubborn ? 1 : 3)) this._walkTo(tx, tz, d > range + 9 || stubborn);
    else if (d < 3 && !down && !complying) this._go(h.x - dx / d * 3, h.z - dz / d * 3, false, 0.75);
    const yaw = Math.atan2(S.x - h.x, S.z - h.z);
    if (seen || d < 14) h.intent.face = yaw;

    // the muzzle follows the suspect while there is one to see; otherwise low and ready
    const eye = h.y + 1.42 * h.scale;
    if (seen && (gun || tas) && !h.reload && !h.swap) { h.aimYaw = yaw; h.aimPitch = Math.atan2(c.py - eye, Math.hypot(S.x - h.x, S.z - h.z)); this.aimT += dt; if (lethal && gun) h.pose.ads = 1; }
    else { h.aimYaw = null; h.aimPitch = gun || tas ? -0.85 : 0; this.aimT = 0; }

    if (down) {
      if (!this.saidDown) { this.saidDown = true; m.ask('copDown', 62, null, rand(0.4, 1.2)); }
      // somebody who cannot get up, and whom nobody is going to arrest, stops being an emergency
      if (quiet > 5 && !arrestable) k.crime = Math.max(0, k.crime - dt * 0.5);
      return;
    }
    this.saidDown = false;
    if (complying) {
      if (this.sayT <= 0) { m.ask('copCalm', 50); this.sayT = rand(4, 7); }
      return;
    }
    if (!seen) return;
    if (stubborn) {
      // the taser: a shouted warning, then the probes
      if (!tas || h.swap) return;
      if (!this.saidTaser) { this.saidTaser = now; m.ask('copTaser', 68); }
      if (now - this.saidTaser < 0.9 || this.aimT < 0.5 || d > 6.8 || h.reload) return;
      const mu = inHand.muzzleWorld || [h.x, eye, h.z];
      const ax = c.px - mu[0], ay = c.py - mu[1], az = c.pz - mu[2], al = Math.hypot(ax, ay, az) || 1;
      const first = g.rayPeople(mu[0], mu[1], mu[2], ax / al, ay / al, az / al, al + 0.4, h, 0.14);
      if (first && first.human !== S) return;
      if (inHand.wire && inHand.wire.hit && inHand.wire.target === S && S.tased <= 0) { W.npcFire(h, [c.px, c.py, c.pz], this.skill); return; }
      if (inHand.cool <= 0) W.npcFire(h, [c.px + S.vx * 0.1, c.py, c.pz + S.vz * 0.1], Math.min(0.95, this.skill + 0.15));
      return;
    }
    this.saidTaser = 0;
    if (!lethal) {
      if (this.sayT <= 0) { m.ask(sArmed ? 'copChallenge' : 'copHalt', 66, { weapon: WORD[sArmed ? S.weapon.def.id : ''] || 'weapon' }); this.sayT = rand(2.6, 4.4); this.warned++; }
      return;
    }
    if (h.reload) { if (!this.saidReload) { this.saidReload = true; m.ask('copReload', 60); } return; }
    this.saidReload = false;
    if (!gun || h.swap || this.aimT < 0.55 || d > 44) return;
    // is anyone else in the way?
    const mu = inHand.muzzleWorld || [h.x, eye, h.z];
    const ax = c.px + S.vx * 0.08 - mu[0], ay = c.py - mu[1], az = c.pz + S.vz * 0.08 - mu[2], al = Math.hypot(ax, ay, az) || 1;
    const first = g.rayPeople(mu[0], mu[1], mu[2], ax / al, ay / al, az / al, al + 0.4, h, 0.14);
    if (first && first.human !== S) {
      // a step to the side for a clear line
      if (chance(dt * 0.6)) this.strafe = -this.strafe;
      this._go(h.x - dz / d * this.strafe * 2, h.z + dx / d * this.strafe * 2, false, 0.7);
      h.intent.face = yaw;
      return;
    }
    if (W.npcFire(h, [c.px + S.vx * 0.08, c.py + rand(-0.14, 0.1), c.pz + S.vz * 0.08], this.skill) && !this.firedAt) {
      this.firedAt = true;
      m.ask('copFire', 70, null, rand(0.2, 0.8));
    }
  }

  /**
   * Down on the ground, awake, a gun in the hand, and somebody to shoot at in sight: they shoot from where they lie,
   * worse than on their feet. An officer shoots at a suspect it has come to shooting with; anybody else at whoever
   * hurt them. A few seconds of it and then they try to get up; somebody who cannot stand keeps at it. True while that
   * is what they are doing.
   */
  _downShoot(dt) {
    const h = this.h, m = this.m, g = this.g, W = g.weapons, e = h.weapon;
    const off = () => { h.downAim = null; return false; };
    if (!W || !e || !e.def.gun || e.def.taser || e.def.hold === 'bow' || e.def.flame || e.def.frost || !h.h.armOk(-1) || h.cuffed || h.frozen || h.handled || h.reload || h.swap) return off();
    if (!this.downLimit) this.downLimit = rand(2.5, 5.5);
    if (h.h.canStand && h.ragT > this.downLimit) return off();
    let S = null;
    if (h.officer) {
      const k = this.sk, T = this.suspect;
      if (T && k && !T.removed && T.h.alive && !T.cuffed && (T.isPlayer ? (k.wanted || 0) >= 2 : k.crime >= 2.5)) S = T;
    } else {
      const t = m.threat, T = t && t.src;
      if (T && T.h && !T.removed && T.h.alive) { const k = m.known.get(T.id); if (k && (k.hurtMe || k.hostile >= 1)) S = T; }
    }
    if (!S) return off();
    // somebody they were fighting a moment ago is somebody they know the whereabouts of, lying down or not: what
    // matters is a clear line from where they lie
    const kn = m.known.get(S.id), seen = m.canSeeHuman(S) > 0;
    if (!seen && !(kn && g.time - (kn.last || -99) < 4)) return off();
    const chest = h.bodies[P.CHEST], c = S.bodies[P.CHEST];
    const dx = c.px - chest.px, dy = c.py - chest.py, dz = c.pz - chest.pz, flat = Math.hypot(dx, dz), dl = Math.hypot(dx, dy, dz) || 1;
    if (dl > 50 || g.world.rayWorld(chest.px, chest.py + 0.15, chest.pz, dx / dl, dy / dl, dz / dl, dl - 0.6) >= 0) return off();
    const yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, flat);
    h.aimYaw = yaw; h.aimPitch = pitch; h.gunLow = 0;
    const A = h.downAim || (h.downAim = { yaw, pitch, two: e.def.hold === 'rifle' || chance(0.6), up: 0 });
    A.yaw = yaw; A.pitch = pitch;
    m.doing = `shooting at ${m.name(S)} from the ground`;
    if (A.up > 0.6 && e.cool <= 0 && flat < 45) {
      // nobody else in the way (the gun stays up on them until there is a clear line)
      const mu = e.muzzleWorld || [chest.px, chest.py + 0.1, chest.pz];
      const ax = c.px - mu[0], ay = c.py - mu[1], az = c.pz - mu[2], al = Math.hypot(ax, ay, az) || 1;
      const first = g.rayPeople(mu[0], mu[1], mu[2], ax / al, ay / al, az / al, al + 0.4, h, 0.14);
      if (first && first.human !== S) return true;
      const shot = W.npcFire(h, [c.px + S.vx * 0.08, c.py + rand(-0.15, 0.1), c.pz + S.vz * 0.08], this.skill * 0.7);
      if (shot && h.officer && !this.firedAt) { this.firedAt = true; m.ask('copFire', 60, null, rand(0.2, 0.6)); }
    }
    return true;
  }

  /** Called when this officer's handcuffs have just gone on somebody. */
  arrested(t) {
    const h = this.h, m = this.m, g = this.g, now = g.time;
    // everyone on the net knows it is over
    for (const o of g.humans) {
      if (!o.officer || !o.mind) continue;
      const k = o.mind.known.get(t.id);
      if (k) { k.crime = 0; k.hostile = 0; k.hurtMe = false; }
      if (o.mind.threat && o.mind.threat.src === t) o.mind.threat = null;
    }
    t.arrestBy = null;
    m.ask('copCustody', 56, null, rand(0.8, 1.6));
    if (!t.isPlayer && g.city.police) { t.custody = { by: h, cell: false }; this.detainee = t; this._enter('escort'); }
  }

  /** The station sends this officer to something a caller reported. */
  dispatch(r) {
    const m = this.m;
    this.callout = r; this.scanT = 0; this.sceneT = 0; this.saidScan = false;
    this._enter('callout');
    m.ask('copDispatch', 50, null, rand(0.5, 1.4));
    m.note('heard', 'radio', `was sent to ${WHAT_WORD[r.kind] || 'a call'} reported ${m.where(r.x, r.z).text}`, 0.6);
  }

  /** Gets to where it was reported; if there is somebody lying there, reads their fingerprints. */
  _callout(dt) {
    const g = this.g, h = this.h, m = this.m, r = this.callout, W = g.weapons, kit = h.kit || NOKIT;
    if (!r || r.status === 'closed') { this.callout = null; this._enter('post'); return; }
    this.calmT = 0;
    const v = r.victim && !r.victim.removed ? r.victim : null;
    const vp = v ? v.bodies[P.PELVIS] : null;
    const tx = vp ? vp.px : r.x, tz = vp ? vp.pz : r.z;
    const dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz);
    h.aimYaw = null; h.aimPitch = h.weapon && h.weapon.def.gun ? -0.85 : 0;
    const armed = r.kind === 'shooting' || r.kind === 'shots' || r.kind === 'murder' || r.kind === 'stabbing';
    // (the prints already read by the other one: straight to the tape)
    if (v && r.scanned && d < 12 && this._scene(dt, r, v, vp)) return;
    if (d > (v ? 1.15 : 3.5)) {
      m.doing = `on the way to ${WHAT_WORD[r.kind] || 'a call'}`;
      // somebody with a gun or a blade may still be there: the pistol comes out on the way (after dark, otherwise,
      // the flashlight)
      if (armed && d < 35 && (!h.weapon || h.weapon.def.torch) && !h.swap) { const pistol = kit.find((i) => i.type === 'm1911'); if (pistol && h.weapon !== pistol) W.draw(h, pistol); }
      else if (!armed) this._torch(true);
      this._walkTo(tx, tz, d > 6);
      return;
    }
    if (h.weapon && h.weapon.def.torch && !r.scanned) this._torch(false);
    this.sceneT += dt;
    if (!v) {
      // nothing to examine: a look round, then back to it
      m.doing = 'looking round where it was reported';
      if (this.sceneT < 0.1) this.look0 = h.yaw;
      h.intent.face = this.look0 + Math.sin(this.sceneT * 0.9) * 1.6;
      if (this.sceneT > 8) { r.status = 'closed'; m.ask('copNothing', 46); this.callout = null; this._enter('post'); }
      return;
    }
    // somebody lying there: down on one knee beside them, scanner to their hand
    const scanner = kit.find((i) => i.def.scanner);
    h.intent.face = Math.atan2(dx, dz);
    h.intent.crouch = true;
    if (!r.scanned && scanner) {
      if (h.weapon !== scanner) { if (!h.swap && !h.reload) { if (h.weapon) W.putAway(h); else W.draw(h, scanner); } return; }
      h.pose.scan = 1;
      m.doing = `reading ${m.name(v)}'s fingerprints`;
      if (!this.saidScan) { this.saidScan = true; m.ask('copScan', 56); }
      this.scanT += dt;
      if (this.scanT > 3.4) {
        r.scanned = true;
        const hit = g.police ? g.police.scan(h, v) : false;
        m.ask(hit ? 'copPrintsHit' : 'copPrintsNone', 72, { desc: g.police.describe(g.player) }, 0.4);
        m.note('did', 'scan', hit ? `found the stranger's fingerprints on ${m.name(v)}` : `found no prints on file on ${m.name(v)}`, 0.8);
        r.status = hit ? 'identified' : 'scanned';
        this.sceneT = 0;
      }
      return;
    }
    // done here: the scanner away; the tape up round them and a while keeping people back; then back to it
    if (h.weapon === scanner && !h.swap) W.putAway(h);
    if (this._scene(dt, r, v, vp)) return;
    if (this.sceneT > 2.5) { if (r.status !== 'identified') r.status = 'closed'; this.callout = null; this.saidScan = false; this._torch(false); this._enter('post'); }
  }

  /**
   * Somebody dead or down at a call: whichever of the officers there gets to it first walks a ring of stakes round
   * them and runs the tape (Scenes), the other keeping people back meanwhile; then both stand at the tape a while,
   * facing out (with a flashlight, after dark). True while that is what this officer is doing.
   */
  _scene(dt, r, v, vp) {
    const g = this.g, h = this.h, m = this.m, S = g.scenes;
    if (!S || !v || (v.h.alive && v.state !== ST.RAGDOLL)) return false;
    if (!r.scene || !S.list.includes(r.scene)) {
      if (r.sceneDone) return false;
      r.scene = S.plan(vp.px, vp.pz); r.scene.by = h; r.scene.victim = v;
      m.ask('copTape', 52, null, rand(0.2, 0.8));
    }
    const sc = r.scene;
    if (sc.by === h && !sc.done) {
      const pt = sc.pts[sc.next];
      m.doing = 'putting crime scene tape up round the body';
      const d = Math.hypot(pt.x - h.x, pt.z - h.z);
      // (something in the way of a stake, a car or the body: it goes in from wherever they have got to)
      if (d < (this.stakeBest ?? 99) - 0.25) { this.stakeBest = d; this.stakeStall = 0; } else this.stakeStall = (this.stakeStall || 0) + dt;
      if (d > 0.6 && this.stakeStall < 2.5) { this._walkTo(pt.x, pt.z, false); this.stakeT = 0; return true; }
      if (d > 0.6) { pt.x = h.x + (pt.x - h.x) * 0.25; pt.z = h.z + (pt.z - h.z) * 0.25; }
      h.intent.face = Math.atan2(pt.x - sc.x, pt.z - sc.z);
      this.stakeT = (this.stakeT || 0) + dt;
      if (this.stakeT > 0.7) { this.stakeT = 0; this.stakeBest = null; this.stakeStall = 0; S.stake(sc, sc.next); }
      return true;
    }
    // at the tape, facing out, for a while
    if (!this.guardUntil) { this.guardUntil = g.time + rand(45, 75); this.guardA = Math.atan2(h.z - sc.z, h.x - sc.x); }
    if (g.time < this.guardUntil) {
      const gx = sc.x + Math.cos(this.guardA) * (sc.r - 0.5), gz = sc.z + Math.sin(this.guardA) * (sc.r - 0.5);
      m.doing = 'keeping people back from the crime scene tape';
      // (the scanner away first: the flashlight, after dark, is what is wanted in the hand now)
      if (h.weapon && h.weapon.def.scanner && !h.swap) g.weapons.putAway(h);
      if (Math.hypot(gx - h.x, gz - h.z) > 0.7) this._walkTo(gx, gz, false);
      else h.intent.face = Math.atan2(gx - sc.x, gz - sc.z);
      this._torch(true);
      if (this.sayT <= 0 && g.humans.some((o) => !o.officer && !o.isPlayer && !o.car && Math.hypot(o.x - sc.x, o.z - sc.z) < sc.r + 3)) { m.ask('copScene', 48); this.sayT = rand(8, 14); }
      return true;
    }
    this.guardUntil = 0; r.sceneDone = true;
    return false;
  }

  /** The flashlight out and on after dark (or away again): for a search, a call, a crime scene. */
  _torch(on) {
    const h = this.h, g = this.g, W = g.weapons, kit = h.kit || NOKIT, t = kit.find((i) => i.def.torch);
    if (!t) return;
    const dark = !!g.daylight && g.daylight.mode !== 'day';
    if (on && dark) {
      if (h.weapon === t) { W.torch(t, true); h.aimPitch = -0.32; }
      else if (!h.weapon && !h.swap && !h.reload) W.draw(h, t);
    } else if (h.weapon === t && !h.swap && !h.reload) { W.torch(t, false); W.putAway(h); }
  }

  /** The stranger is wanted and nobody can see them: go and look. */
  _search(dt) {
    const g = this.g, h = this.h, m = this.m, Pz = g.police, W = g.weapons, kit = h.kit || NOKIT;
    if (!Pz || !Pz.wanted) { this._enter('post'); return; }
    this.calmT = 0;
    m.doing = 'searching for the stranger';
    // whatever they were holding for the last job goes back on the belt
    if (h.weapon && h.weapon.def.tool && !h.swap) { W.putAway(h); return; }
    // at two stars it is in the hand: the rifle if there is one
    if (Pz.wanted >= 2 && (!h.weapon || h.weapon.def.torch) && !h.swap && !h.reload) { const gun = kit.find((i) => i.def.rifle) || kit.find((i) => i.type === 'm1911'); if (gun && h.weapon !== gun) W.draw(h, gun); }
    else if (Pz.wanted < 2) this._torch(true);
    h.aimYaw = null; h.aimPitch = h.weapon && h.weapon.def.gun ? -0.85 : 0;
    if (!this.dest2 || this.lookT > rand(3.5, 5)) { this.dest2 = Pz.searchPoint(h); this.lookT = 0; this.look0 = h.yaw; }
    const d = Math.hypot(this.dest2.x - h.x, this.dest2.z - h.z);
    if (d > 1.6 && this.modeT < 120) { this._walkTo(this.dest2.x, this.dest2.z, Pz.wanted >= 2 || d > 30); this.look0 = h.yaw; return; }
    // there: a good look round
    this.lookT += dt;
    h.intent.face = this.look0 + Math.sin(this.lookT * 1.2) * 1.9;
    if (this.sayT <= 0) { m.ask('copSearch', 32); this.sayT = rand(9, 18); }
  }

  /** Walks a handcuffed prisoner back to the station and into the cell. */
  _escort(dt) {
    const h = this.h, m = this.m, g = this.g, d = this.detainee, S = g.city.police, W = g.weapons;
    if (!d || d.removed || !d.cuffed || !d.h.alive || !S) { this.detainee = null; this._enter('post'); return; }
    this.calmT = 0;
    m.doing = `walking ${m.name(d)} to the station in handcuffs`;
    h.aimYaw = null; h.aimPitch = 0;
    if (h.weapon && !h.swap && !h.reload) W.putAway(h);
    const lag = Math.hypot(d.x - h.x, d.z - h.z);
    // wait for a prisoner who is down, or has fallen behind
    if (d.state !== ST.ANIM || d.tased > 0 || lag > 3.4) {
      h.intent.face = Math.atan2(d.x - h.x, d.z - h.z);
      if (lag > 5) this._walkTo(d.x, d.z, false);
      // standing back a step, so that they have room to get up
      else if (d.state === ST.RAGDOLL && lag < 1.15) { const l = lag || 1; h.intent.mx = (h.x - d.x) / l; h.intent.mz = (h.z - d.z) / l; h.intent.run = false; }
      if (this.modeT > 150) { this.detainee = null; this._enter('post'); }
      return;
    }
    const wait = S.cellWait, dd = Math.hypot(wait.x - h.x, wait.z - h.z);
    if (dd > 0.55) {
      this._walkTo(wait.x, wait.z, false);
      if (this.sayT <= 0) { m.ask('copWalk', 30); this.sayT = rand(9, 16); }
      return;
    }
    // at the cell: in they go
    h.intent.face = Math.atan2(S.cell.x - h.x, S.cell.z - h.z);
    d.custody.cell = true;
    if (Math.hypot(S.cell.x - d.x, S.cell.z - d.z) < 0.9 || this.modeT > 150) { this.detainee = null; this._enter('post'); }
  }

  /** Somebody in handcuffs: a prisoner being walked in, a prisoner in the cell, or just somebody who has been tied up. */
  _inCuffs(dt) {
    const h = this.h, m = this.m, g = this.g, c = h.custody, S = g.city.police;
    if (c && c.cell && S) {
      m.doing = 'locked in the cell at the police station';
      // round to the front of the gap in the bars, straight through it, then to the back of the cell
      const through = h.x > S.cellX0 + 0.25 && h.z > S.cellDoor.z + 0.3;
      let tx = S.cellDoor.x, tz = S.cellDoor.z - 0.8;
      if (through) { tx = S.cell.x; tz = S.cell.z; }
      else if (Math.abs(h.x - S.cellDoor.x) < 0.3 && h.z < S.cellDoor.z + 0.4) tz = S.cellDoor.z + 0.9;
      const d = Math.hypot(tx - h.x, tz - h.z);
      if (d > 0.5 || !through) this._go(tx, tz, false, 0.8); else h.intent.face = Math.PI;
      if (this.sayT <= 0 && through) { m.ask('inCell', 20); this.sayT = rand(14, 30); }
      return;
    }
    const esc = c && c.by;
    if (esc && !esc.removed && esc.h.alive && esc.h.conscious && esc.brain && esc.brain.detainee === h) {
      m.doing = 'being walked to the police station in handcuffs';
      const lag = Math.hypot(esc.x - h.x, esc.z - h.z);
      if (lag > 1.25) this._walkTo(esc.x, esc.z, lag > 4.5); else h.intent.face = esc.yaw;
      return;
    }
    if (c) h.custody = null;
    // tied up and left: stay put while whoever did it is near, then make off
    const by = h.cuffed.by, near = by && !by.removed && Math.hypot(by.x - h.x, by.z - h.z) < 11;
    this.leftT = near ? 0 : (this.leftT || 0) + dt;
    if (near || this.leftT < 4) {
      m.doing = 'standing in handcuffs';
      if (by && near) h.intent.face = Math.atan2(by.x - h.x, by.z - h.z);
      if (this.sayT <= 0) { m.ask('cuffed', 40); this.sayT = rand(6, 12); }
      return;
    }
    this._wander(dt);
    m.doing = 'walking away in handcuffs';
  }

  /* -------------------------------- moving -------------------------------- */

  _go(x, z, run, mag = 1) {
    const h = this.h, it = h.intent;
    let dx = x - h.x, dz = z - h.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return 0;
    dx /= d; dz /= d;
    if (this.dodge > 0) { const k = this.dodgeSide * 0.9; const sx = -dz * k, sz = dx * k; dx = dx * 0.5 + sx; dz = dz * 0.5 + sz; const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
    it.mx = dx * mag; it.mz = dz * mag; it.run = run;
    this.moving = true;
    return d;
  }

  /** Follows the pavement network toward wherever `this.path` leads. */
  _follow(run, mag) {
    const g = this.g, h = this.h, nodes = g.city.nodes;
    if (!this.path.length) return false;
    const n = nodes[this.path[0]], from = nodes[this.prev];
    // keep to one side of the pavement, like everybody else
    let ox = 0, oz = 0;
    const sx = n.x - from.x, sz = n.z - from.z, sl = Math.hypot(sx, sz);
    if (sl > 0.5) { ox = -sz / sl * this.side; oz = sx / sl * this.side; }
    const d = this._go(n.x + ox, n.z + oz, run, mag);
    if (d < 0.75) { this.prev = this.at = this.path.shift(); this.waited = 0; }
    return true;
  }

  /** Is the next stretch a crossing with a car bearing down on it? */
  _mustWait() {
    const g = this.g, h = this.h, nodes = g.city.nodes;
    if (!this.path.length || !g.traffic) return false;
    const link = nodes[this.prev].links.find((l) => l.to === this.path[0]);
    if (!link || !link.cross || onRoad(h.x, h.z)) return false;
    const a = nodes[this.prev], b = nodes[this.path[0]];
    if (Math.hypot(h.x - a.x, h.z - a.z) > 1.6) return false;
    const eta = g.traffic.eta((a.x + b.x) / 2, (a.z + b.z) / 2);
    return eta < 3.6 && this.waited < 9;
  }

  _wander(dt) {
    const g = this.g, h = this.h, m = this.m, e = m.emo, p = m.p, city = g.city;
    m.doing = 'walking, ' + p.errand;
    if (this.facing && this.facing.until > g.time) {
      // somebody spoke: stop and face them for a moment
      h.intent.face = Math.atan2(this.facing.x - h.x, this.facing.z - h.z);
      m.doing = 'talking';
      return;
    }
    if (this.pause > 0) {
      this.pause -= dt;
      m.doing = this.phone > 0 ? 'looking at their phone' : 'standing about';
      if (this.phone > 0) { this.phone -= dt; h.pose.phone = 1; if (this.sayT <= 0 && chance(0.4)) { m.ask('phone', 14); this.sayT = rand(8, 16); } }
      this._small(dt);
      return;
    }
    if (!this.path.length) {
      // wherever the last few minutes left them, the way on starts from their own corner:
      // setting off straight for the next one would take them diagonally through the traffic
      let here = city.nodes[this.at];
      if (Math.hypot(here.x - h.x, here.z - h.z) > 1.6) { this.at = city.nearestNode(h.x, h.z); this.prev = this.at; here = city.nodes[this.at]; }
      const dest = (Math.random() * city.nodes.length) | 0;
      this.path = city.path(this.at, dest);
      if (this.path[0] === this.at && Math.hypot(here.x - h.x, here.z - h.z) <= 1.6) this.path.shift();
      if (!this.path.length) { this.pause = 1; return; }
    }
    if (this._mustWait()) { this.waited += dt; m.doing = 'waiting to cross'; this._small(dt); return; }
    const hurry = m.hurry && m.hurry > g.time;
    this._follow(hurry || onRoad(h.x, h.z) && g.traffic && g.traffic.eta(h.x, h.z) < 4, hurry ? 0.8 : 1);
    if (hurry) h.intent.run = true;
    // now and then: stop, look around, get the phone out
    if (!onRoad(h.x, h.z) && chance(dt * 0.035)) {
      this.pause = rand(2, 6);
      if (e.boredom > 45 || chance(0.35)) this.phone = this.pause;
    }
    this._small(dt);
  }

  /** The small change of a quiet day: greetings, grumbles, staring strangers. */
  _small(dt) {
    const g = this.g, h = this.h, m = this.m, e = m.emo, p = m.p, now = g.time;
    if (m.threat) return;
    // passing somebody
    for (const s of m.sees) {
      if (s.d > 2.4) break;
      const o = s.o;
      if (!o.h.alive || o.state !== ST.ANIM) continue;
      const last = this.greeted.get(o.id) || -99;
      if (now - last < 50) continue;
      this.greeted.set(o.id, now);
      if (chance(0.25 + p.chatty * 0.5)) {
        if (!o.isPlayer && this.chatT <= 0 && chance(0.5)) { m.ask('chatA', 26); this.chatT = rand(25, 60); this.pause = rand(3, 5); this.facing = { x: o.x, z: o.z, until: now + 4 }; }
        else m.ask('greet', 22);
      }
    }
    this.chatT -= dt;
    // the stranger, standing far too close for far too long
    const pl = g.player, dp = Math.hypot(pl.x - h.x, pl.z - h.z);
    if (dp < 1.5 && pl.state === ST.ANIM) { this.nearT += dt; if (this.nearT > 2.8) { m.ask('playerNear', 30); this.nearT = -12; } } else this.nearT = Math.min(0, this.nearT + dt);
    if (this.sayT <= 0 && m.speakCool <= 0) {
      if (e.boredom > 62 && chance(0.5)) { m.ask('bored', 15); this.sayT = rand(9, 20); }
      else if (chance(0.25 * p.chatty)) { m.ask('idle', 10); this.sayT = rand(12, 30); }
      else this.sayT = rand(4, 9);
    }
  }

  _flee(dt) {
    const g = this.g, h = this.h, m = this.m, t = m.threat, city = g.city;
    if (!t) return;
    m.doing = 'running from ' + (t.src ? m.name(t.src) : 'the shooting');
    if (this.duck <= 0 && this.modeT > 1 && this._toCar(dt)) return;
    // the first reaction to a bang is to duck
    if (m.startle > 0.4 && !this.ducked) { this.ducked = true; this.duck = rand(0.35, 0.9); if (m.p.jumpy > 0.55 && chance(0.5)) h.intent.jump = true; m.ask('startle', 50); }
    if (this.duck > 0) { this.duck -= dt; h.intent.crouch = true; h.pose.cower = 0.6; return; }
    this.replan -= dt;
    if (this.replan <= 0 || !this.path.length) {
      this.replan = rand(1.4, 2.4);
      this.at = city.nearestNode(h.x, h.z); this.prev = this.at;
      // the node that is furthest from the danger without being a marathon away
      let best = this.at, score = -Infinity;
      for (const n of city.nodes) {
        const away = Math.hypot(n.x - t.x, n.z - t.z), mine = Math.hypot(n.x - h.x, n.z - h.z);
        // do not run past the thing we are running from
        const through = ((n.x - h.x) * (t.x - h.x) + (n.z - h.z) * (t.z - h.z)) / (mine + 0.1);
        const s = away - mine * 0.55 - Math.max(0, through) * 1.2 + rand(0, 6);
        if (s > score) { score = s; best = n.id; }
      }
      this.path = city.path(this.at, best, { x: t.x, z: t.z, r: 24 });
      if (this.path[0] === this.at && this.path.length > 1) {
        // if the first node is behind us, toward the danger, skip it
        const n0 = city.nodes[this.path[0]];
        if ((n0.x - h.x) * (t.x - h.x) + (n0.z - h.z) * (t.z - h.z) > 0 || Math.hypot(n0.x - h.x, n0.z - h.z) < 1) this.path.shift();
      }
    }
    if (!this._follow(true, 1)) {
      // nowhere on the map to go: straight away from it
      const dx = h.x - t.x, dz = h.z - t.z, d = Math.hypot(dx, dz) || 1;
      this._go(h.x + dx / d * 5, h.z + dz / d * 5, true, 1);
    }
    if (this.sayT <= 0) { m.ask('flee', 54, { sex: m.threat && m.threat.src && m.threat.src.look ? m.threat.src.look.sex : 'm' }); this.sayT = rand(3, 7); }
  }

  /** Sitting in a car: driving it, riding in it, or getting out of it. */
  _inCar(dt) {
    const h = this.h, m = this.m, g = this.g, car = h.car, T = g.traffic, t = m.threat;
    const it = h.intent; it.mx = 0; it.mz = 0; it.face = null; it.run = false;
    // a helicopter's crew have their own work (see Air)
    if (car.heli) { g.air?.crew(h, this, dt); return; }
    const driver = car.seats[0] === h, sp = Math.hypot(car.vx, car.vz);
    // the car is burning, or they are: out, now
    if ((h.fire && h.burning > 0.1) || car.fire >= 0 || !car.drivable) {
      if (!driver || sp < 3) {
        T.unseat(h);
        m.stir('fear', 60);
        if (car.fire >= 0) { m.ask('carFire', 84, null, rand(0.2, 0.7)); m.note('felt', 'carFire', 'got out of a car that was on fire', 1); }
        this.mode = 'flee'; this.modeT = 0;
        m.threat = m.threat || { x: car.x, z: car.z, level: 70, src: null };
        return;
      }
      m.doing = 'trying to stop a burning car';
      return;
    }
    if (h.officer && car.unit) { this._unitRide(dt); return; }
    if (driver) m.doing = car.mode === 'rail' ? (car.panic > 0 ? 'driving away fast' : 'driving') : car.ai && car.ai.state === 'stop' ? 'sitting at the wheel, shaken' : car.ai && car.ai.state === 'flee' ? 'driving away as fast as the car will go' : 'driving';
    else m.doing = 'riding in a car';
    // somebody dangerous close by: a driver puts their foot down; a passenger in a car that is not going anywhere gets out and runs
    const near = t && Math.hypot(t.x - h.x, t.z - h.z) < 14;
    if (driver && near && t.level > 30) car.panic = Math.max(car.panic || 0, 3);
    if (!driver && near && t.level > 45 && sp < 1 && chance(dt * 0.9)) { T.unseat(h); this.mode = 'flee'; this.modeT = 0; m.stir('fear', 30); return; }
    if (this.sayT <= 0 && near && t.level > 55 && chance(0.4)) { m.ask('flee', 44, { sex: t.src && t.src.look ? t.src.look.sex : 'm' }); this.sayT = rand(4, 8); }
    this._look();
  }

  /**
   * On the way to you in a patrol car or a S.W.A.T. van, the siren going. Once it has stopped where it was going (or
   * nobody is driving it any more), out, one after another as the doors open; those on the van's steps jump down as
   * it slows. Then it is the work they came for (see _decideOfficer).
   */
  _unitRide(dt) {
    const h = this.h, m = this.m, g = this.g, car = h.car, T = g.traffic;
    const driver = car.seats[0] === h, sp = Math.hypot(car.vx, car.vz);
    const K = car.seatKind && car.seatKind[h.seat];
    // the army's crews stay with what they crew while it still goes: a jeep's driver and gunner, a tank's three
    if (((K && K.stay) || (driver && car.unit === 'gunjeep')) && car.drivable) {
      m.doing = K && K.hatch ? 'commanding the tank, head and shoulders out of the hatch' : K && K.gunner ? 'on the jeep\'s machine gun' : car.kind === 'tank' ? (driver ? 'driving the tank' : 'laying the tank\'s gun') : 'driving the jeep';
      this.outT = null;
      return;
    }
    const there = car.ai && car.ai.state === 'arrived';
    const nobody = !car.seats[0] || !T._fit(car.seats[0]);
    // in a car chase, close behind somebody driving: the one beside the driver shoots at their tyres from the window
    const Pz = g.police, p = g.player;
    const chase = !driver && !K && !there && car.hunting && Pz && Pz.hunted && Pz.wanted >= 2 && p && p.car && !p.car.heli && car.ai && car.ai.state === 'pursue';
    if (chase) { this._carShoot(dt); m.doing = 'leaning out of the car window, shooting at the suspect\'s tyres'; return; }
    if (h.carShoot) { h.carShoot = false; h.aimYaw = null; if (h.weapon && !h.swap && !h.reload) g.weapons.putAway(h); }
    m.doing = there ? 'getting out to deal with the suspect' : driver ? 'driving to the suspect, lights and siren going' : K && K.hang ? 'riding on the side of the van' : 'riding to the suspect, lights and siren going';
    if (!(there || nobody || !car.drivable) || sp > (K && K.hang ? 3.2 : 1.2)) { this.outT = null; return; }
    if (this.outT == null) this.outT = g.time + (K && K.hang ? rand(0, 0.25) : rand(0.25, 1.1));
    if (g.time < this.outT) return;
    this.outT = null;
    T.unseat(h);
    this.mode = 'post'; this.modeT = 0; this.decideT = 0;
    // (sent to a call: on to it, on foot)
    const r = h.sceneCall;
    if (r && r.status !== 'closed') { if (!r.assigned.includes(h)) r.assigned.push(h); this.dispatch(r); return; }
    if (this.sayT <= 0 && chance(0.6)) { m.ask('copHalt', 60); this.sayT = rand(2, 4); }
  }

  /**
   * Out of a car window with a pistol, in a chase: at the nearest of your tyres that is still up (a moment to aim,
   * then a round now and then); from three stars, now and then at whoever is driving.
   */
  _carShoot(dt) {
    const h = this.h, g = this.g, W = g.weapons, p = g.player, T = p.car, Pz = g.police;
    const kit = h.kit || NOKIT, gun = kit.find((i) => i.type === 'm1911') || kit.find((i) => i.def.gun && !i.def.taser && !i.def.flame && !i.def.frost && i.def.hold !== 'bow');
    if (!gun) return;
    const d = Math.hypot(T.x - h.x, T.z - h.z);
    if (d > 34) { h.carShoot = false; this.aimT = 0; return; }
    if (h.weapon !== gun) { if (!h.swap && !h.reload) W.draw(h, gun); return; }
    if (!h.carShoot) { h.carShoot = true; this.aimT = 0; h.car.lowerWindow?.(h.car.windowFor(h.seat)); }
    if (!this.tyreT || g.time > this.tyreT) {
      this.tyreT = g.time + rand(2, 4);
      let best = -1, bd = Infinity;
      for (let k = 0; k < T.wheelPos.length; k++) {
        if (T.flat && T.flat[k]) continue;
        const wp = T.wheelPos[k];
        T.toWorld(wp[0], wp[1], wp[2], _w);
        const dd = Math.hypot(_w[0] - h.x, _w[2] - h.z);
        if (dd < bd) { bd = dd; best = k; }
      }
      this.tyre = best;
      this.atDriver = Pz.wanted >= 3 && (best < 0 || chance(0.35));
    }
    let tx, ty, tz;
    if (this.atDriver || this.tyre < 0 || this.tyre == null) { const c = p.bodies[P.CHEST]; tx = c.px; ty = c.py; tz = c.pz; }
    else { const wp = T.wheelPos[this.tyre]; T.toWorld(wp[0] * 1.08, wp[1], wp[2], _w); tx = _w[0]; ty = _w[1]; tz = _w[2]; }
    // (leading it a little: it is moving)
    tx += T.vx * 0.08; tz += T.vz * 0.08;
    const hd = h.bodies[P.HEAD];
    h.aimYaw = Math.atan2(tx - h.x, tz - h.z);
    h.aimPitch = Math.atan2(ty - hd.py, Math.hypot(tx - hd.px, tz - hd.pz));
    this.aimT += dt;
    if (this.aimT > 0.7 && gun.cool <= 0 && (!this.shotT || g.time > this.shotT)) {
      this.shotT = g.time + rand(0.7, 1.5);
      W.npcFire(h, [tx, ty, tz], this.skill * 0.8);
      if (this.sayT <= 0 && chance(0.3)) { this.m.ask('copFire', 70); this.sayT = rand(4, 7); }
    }
  }

  /** Running away, an empty car close by: get in it and drive. Returns true while that is the plan. */
  _toCar(dt) {
    const g = this.g, h = this.h, T = g.traffic;
    if (!T || h.officer || h.cuffed || h.isPlayer) return false;
    let c = this.carGoal;
    if (c && (!c.drivable || c.seats[0] || c.removed || !T.cars.includes(c))) { c = this.carGoal = null; }
    if (!c) {
      this.carLook = (this.carLook || 0) - dt;
      if (this.carLook > 0) return false;
      this.carLook = rand(1.5, 3);
      const t = this.m.threat;
      let best = null, bd = 10;
      for (const o of T.cars) {
        if (!o.drivable || o.seats[0] || o.hp < 40 || o.locked || o.army) continue;
        const d = Math.hypot(o.x - h.x, o.z - h.z);
        // not toward whatever they are running from
        if (t && Math.hypot(o.x - t.x, o.z - t.z) < Math.hypot(h.x - t.x, h.z - t.z) - 1) continue;
        if (d < bd) { bd = d; best = o; }
      }
      // one right there is the obvious way out; one further off, they may not think of
      if (!best || (bd > 6 && chance(0.45))) return false;
      c = this.carGoal = best;
    }
    // whichever front door is on this side of it (from the far one, they climb across)
    const sp = c.seatAt[0];
    c.toWorld(sp[0] + 0.85, 0, sp[2] + 0.1, _door);
    c.toWorld(-sp[0] - 0.85, 0, sp[2] + 0.1, _door2);
    if (Math.hypot(_door2[0] - h.x, _door2[2] - h.z) < Math.hypot(_door[0] - h.x, _door[2] - h.z)) { _door[0] = _door2[0]; _door[2] = _door2[2]; }
    const d = Math.hypot(_door[0] - h.x, _door[2] - h.z);
    if (d < 0.9) {
      this.carGoal = null;
      if (T.seat(h, c, 0)) {
        c.mode = 'loose'; c.traffic = false; c.hand = 0;
        c.ai = { state: 'flee', t: 0, stuck: 0 };
        this.m.note('felt', 'tookCar', 'got into an empty car and drove off', 0.8);
        return true;
      }
      return false;
    }
    this.m.doing = 'running for a car';
    this._go(_door[0], _door[2], true, 1);
    return true;
  }

  _cower(dt) {
    const h = this.h, m = this.m, t = m.threat;
    m.doing = 'cowering';
    h.intent.crouch = true; h.pose.cower = 1;
    if (t) h.intent.face = Math.atan2(h.x - t.x, h.z - t.z);
    if (this.sayT <= 0) { m.ask('cower', 50); this.sayT = rand(3, 6); }
  }

  _surrender(dt) {
    const h = this.h, m = this.m, t = m.threat;
    m.doing = 'standing with hands raised';
    h.pose.handsUp = 1;
    if (t) h.intent.face = Math.atan2(t.x - h.x, t.z - h.z);
    if (this.sayT <= 0) { m.ask(m.aimed > 0 ? 'aimedAt' : 'surrender', 60); this.sayT = rand(3, 6); }
  }

  _fight(dt) {
    const g = this.g, h = this.h, m = this.m, t = m.threat;
    const o = t && t.src;
    if (!o || o.removed || !o.h.alive || !o.h.conscious) {
      if (o && (!o.h.alive || !o.h.conscious)) m.ask('fightWin', 50);
      m.threat = null; this._enter('wander'); return;
    }
    m.doing = 'fighting ' + m.name(o);
    const dx = o.x - h.x, dz = o.z - h.z, d = Math.hypot(dx, dz);
    h.intent.face = Math.atan2(dx, dz);
    h.guardT = 2;
    if (o.state === ST.RAGDOLL && d < 1.6) { if (this.attackT <= 0 && chance(0.4)) { g.weapons.npcAttack(h, o); this.attackT = rand(0.9, 1.6); } return; }
    if (d > 1.0) this._go(o.x, o.z, d > 3, d > 3 ? 0.85 : 1);
    if (d < 1.35 && this.attackT <= 0) { g.weapons.npcAttack(h, o); this.attackT = rand(0.55, 1.2); }
    if (this.sayT <= 0) { m.ask('fight', 52); this.sayT = rand(3, 6); }
  }

  _gawk(dt) {
    const h = this.h, m = this.m, t = m.threat;
    m.doing = 'watching from a distance';
    if (t) h.intent.face = Math.atan2(t.x - h.x, t.z - h.z);
    if (this.sayT <= 0) { m.ask('gawk', 24); this.sayT = rand(5, 10); }
  }

  _mourn(dt) {
    const h = this.h, m = this.m, o = this.subject;
    if (!o || o.removed || this.modeT > 16 || (o.state !== ST.RAGDOLL)) { this.subject = null; this._enter('wander'); return; }
    const c = o.bodies[o.gone[P.CHEST] ? P.PELVIS : P.CHEST];
    const dx = c.px - h.x, dz = c.pz - h.z, d = Math.hypot(dx, dz);
    if (d > 1.25) { m.doing = 'going to help ' + m.name(o); this._go(c.px, c.pz, d > 5, 1); return; }
    m.doing = 'kneeling beside ' + m.name(o);
    h.intent.face = Math.atan2(dx, dz);
    h.intent.crouch = true; h.pose.kneel = 1;
    if (this.sayT <= 0) { m.ask('mourn', 42); this.sayT = rand(3, 6); m.stir('sadness', 6); }
  }

  /* ----------------------------- staying alive ---------------------------- */

  /** A car is about to arrive where this person is standing. */
  _traffic(dt) {
    const g = this.g, h = this.h, m = this.m;
    this.leap = Math.max(0, this.leap - dt);
    if (!g.traffic || this.leap > 0 || !onRoad(h.x, h.z)) return;
    for (const c of g.traffic.cars) {
      if (c.speed < 3.5) continue;
      const ex = h.x - c.x, ez = h.z - c.z;
      const along = ex * c.dx + ez * c.dz, side = ex * -c.dz + ez * c.dx;
      if (along < 0 || along > c.speed * 0.9 + 2.5 || Math.abs(side) > 1.5) continue;
      // out of the way, by whichever side is nearer
      const s = side >= 0 ? 1 : -1;
      h.intent.mx = -c.dz * s; h.intent.mz = c.dx * s; h.intent.run = true; h.intent.jump = true;
      this.leap = 1.2;
      m.stir('fear', 30); m.stir('surprise', 40); m.stir('anger', 14);
      m.note('saw', 'car', 'a car nearly hit me', 0.8);
      m.ask('carNear', 62, null, 0.4);
      return;
    }
  }

  /** Walking into something and getting nowhere. */
  _unstick(dt) {
    const g = this.g, h = this.h, it = h.intent;
    this.dodge = Math.max(0, this.dodge - dt);
    const wants = Math.hypot(it.mx, it.mz) > 0.3;
    this.stuckT += dt;
    if (this.stuckT < 0.5) return;
    const moved = Math.hypot(h.x - this.lx, h.z - this.lz);
    this.lx = h.x; this.lz = h.z; this.stuckT = 0;
    if (!wants || moved > 0.22) { this.stuck = 0; return; }
    this.stuck++;
    // a crate in the way is something to go over; anything else, round
    let low = false;
    for (const o of g.props) {
      if (o.kind !== 'crate' && o.kind !== 'beam') continue;
      const b = o.body;
      if (Math.hypot(b.px - h.x, b.pz - h.z) < 1.3 && b.py + b.hy - h.y < 1.05 && (b.px - h.x) * it.mx + (b.pz - h.z) * it.mz > 0) { low = true; break; }
    }
    if (low && (this.mode === 'flee' || this.stuck > 1)) { it.jump = true; return; }
    this.dodge = 0.9; this.dodgeSide = this.stuck % 2 ? 1 : -1;
    if (this.stuck > 4) { this.path.length = 0; this.replan = 0; this.at = g.city.nearestNode(h.x, h.z); this.prev = this.at; this.stuck = 0; }
  }

  /** Where the head turns. */
  _look() {
    const g = this.g, h = this.h, m = this.m;
    let x, y, z, has = false;
    if (m.lookAt && m.lookAt.until > g.time) { x = m.lookAt.x; y = m.lookAt.y; z = m.lookAt.z; has = true; }
    else if (m.threat && this.mode !== 'flee') { x = m.threat.x; y = h.y + 1.5; z = m.threat.z; has = true; }
    else if (m.sees.length && m.sees[0].d < 5) { const o = m.sees[0].o; x = o.x; z = o.z; y = o.bodies[P.CHEST].py + 0.3; has = true; }
    if (!has) { h.lookYaw = 0; h.lookPitch = 0; return; }
    const dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz) || 1;
    h.lookYaw = clamp(wrapAngle(Math.atan2(dx, dz) - h.yaw), -1.2, 1.2);
    h.lookPitch = clamp(Math.atan2(y - (h.y + 1.65 * h.scale), d), -0.6, 0.5);
  }
}

/** Keeps the pavements populated: new faces arrive where you are not looking. */
export function populate(game, target) {
  let living = 0;
  for (const h of game.humans) if (!h.isPlayer && h.h.alive && !h.officer && !h.puppet && !h.bot) living++;
  if (living >= target || game.humans.length >= game.maxPeople) return null;
  const p = game.player;
  for (let i = 0; i < 12; i++) {
    const s = game.city.randomPavement();
    if (Math.hypot(s.x - p.x, s.z - p.z) < 32) continue;
    if (!game.city.isClear(s.x, s.z, 0.5)) continue;
    return game.spawnHuman(s.x, s.z);
  }
  return null;
}
