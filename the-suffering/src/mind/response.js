/* =============================================================================
   Who the police send after you, and in what.

   The station's own officers, and more of them on foot while you are wanted
   (S.W.A.T. from two stars), come out of the station door, as they always
   have. On top of that, by the stars:

     two stars    patrol cars: two officers, lights and siren, sent from out
                  of your sight to wherever you are; they follow you if you
                  drive, and get out when they reach you
     three stars  a helicopter: either two S.W.A.T. in its doors with rifles,
                  or four who go down ropes to the ground before it leaves
     four stars   black S.W.A.T. vans (two in the cab, two on the steps), and
                  S.W.A.T. teams coming on foot from out of sight
     five stars   all of it, more often and more of it, and two helicopters
     six stars    the army: army trucks with soldiers in the back, who get
                  down and come for you; jeeps with a gunner on a machine
                  gun, which stop where they can see you and open up; attack
                  helicopters with a chin gun and missiles; tanks, whose
                  turret turns to you and whose gun fires shells that burst;
                  and soldiers on foot. The police hang back

   Driving, you get a car chase: a patrol car even at one star (another on
   top of the others from two), and from two stars road blocks across the
   street ahead of you, two patrol cars nose to nose across it with officers
   behind them and a stinger laid in front to take your tyres.

   Everything comes from somewhere you cannot see, a fair way off, and goes
   home the same way once it is over: whatever is out of your sight when you
   are no longer wanted is quietly taken away.
   ========================================================================== */
import { ST } from '../human/human.js';
import { rand, chance, pick, clamp } from '../core/util.js';
import { ROADS, ROAD_W, LANE, groundHeight } from '../world/city.js';

/** Seconds between road blocks, by the stars (none at one, or with the army out). */
const BLOCK_GAP = [0, 0, 34, 28, 24, 18, 0];

/**
 * By the stars: how many officers on foot from the station, how many patrol cars, helicopters, S.W.A.T. vans and
 * S.W.A.T. on foot at once, how long between one being sent and the next, and how many police in all.
 */
const LEVELS = [
  null,
  { foot: 6, cap: 10 },
  { foot: 8, cars: 1, carGap: 26, cap: 13 },
  { foot: 6, cars: 2, carGap: 22, helis: 1, heliGap: 28, cap: 18 },
  { foot: 6, cars: 2, carGap: 20, helis: 1, heliGap: 24, vans: 1, vanGap: 30, swat: 4, swatGap: 22, cap: 22 },
  { foot: 6, cars: 3, carGap: 12, helis: 2, heliGap: 14, vans: 2, vanGap: 16, swat: 6, swatGap: 12, cap: 28 },
  // the army, with the police hanging back: trucks, jeeps, tanks and attack helicopters, and soldiers on foot
  { foot: 3, cars: 1, carGap: 26, helis: 1, heliGap: 30, vans: 1, vanGap: 34, swat: 3, swatGap: 26,
    trucks: 1, truckGap: 30, jeeps: 2, jeepGap: 20, tanks: 1, tankGap: 45, attack: 2, attackGap: 40, troops: 6, troopGap: 18, cap: 40 },
];
/** How much of the usual traffic is left on the streets at each level (a city clears its streets for this). */
const TRAFFIC = [1, 1, 1, 1, 0.6, 0.4, 0.25];
/** How many people the city can hold at six stars (the army takes room). */
const ARMY_PEOPLE = 42;
/** What each unit is called, in the police log. */
const WORD = { police: 'a patrol car', swatvan: 'a S.W.A.T. van', armytruck: 'an army truck', gunjeep: 'a gun jeep', tank: 'a tank' };

export class Response {
  constructor(police) {
    this.P = police;
    this.g = police.g;
    this.reinT = 0;
    this.t = { car: 0, heli: 0, van: 0, swat: 0, truck: 0, jeep: 0, tank: 0, attack: 0, troops: 0, block: 12 };
    this.level = 0;
    this.calmT = 0;
    this.block = null;               // the road block out ahead of you, if there is one
    this.stats = { cars: 0, helis: 0, vans: 0, swat: 0, foot: 0, home: 0, trucks: 0, jeeps: 0, tanks: 0, attack: 0, troops: 0, blocks: 0 };
  }

  get cfg() { return LEVELS[this.P.wanted] || null; }

  /** Everyone police and on their feet or in a seat: what the force has out. */
  get force() { return this.g.humans.filter((h) => h.officer && !h.removed && h.h.alive && h.h.conscious && !h.puppet).length; }

  /** Units on the go: patrol cars and vans still running, helicopters still flying. */
  units(kind) {
    const T = this.g.traffic, A = this.g.air;
    if (kind === 'heli' || kind === 'attack') return A ? A.list.filter((x) => x.sent && !x.down && x.state !== 'leave' && (x.kind === 'attack') === (kind === 'attack')).length : 0;
    return T ? T.cars.filter((c) => c.unit === kind && c.drivable && c.seats.some((h) => h && h.officer)).length : 0;
  }

  update(dt) {
    const g = this.g, P = this.P, p = g.player;
    if (!p) return;
    const n = P.wanted, C = this.cfg;
    // a new star: the first of whatever it brings is not long coming
    if (n > this.level) {
      if (n >= 2) this.t.car = Math.min(this.t.car, rand(5, 9));
      if (n >= 3) this.t.heli = Math.min(this.t.heli, rand(8, 13));
      if (n >= 4) { this.t.van = Math.min(this.t.van, rand(7, 12)); this.t.swat = Math.min(this.t.swat, rand(4, 8)); }
      if (n >= 6 && this.level < 6) {
        // the army, one after another: soldiers first, then a truck of them, the jeeps, a helicopter, a tank
        const T = this.t;
        T.troops = rand(2, 4); T.truck = rand(4, 7); T.jeep = rand(9, 13); T.attack = rand(12, 17); T.tank = rand(17, 24);
        g.ui?.toast('SIX STARS. The army is coming: soldiers, army trucks, jeeps with machine guns, attack helicopters, tanks.', 4.5);
      }
    }
    this.level = n;
    // room for the army in the city while it is here
    if (n >= 6 && g.maxPeople < ARMY_PEOPLE && g.maxPeople > 0) { this.basePeople = g.maxPeople; g.maxPeople = ARMY_PEOPLE; }
    else if (n < 6 && this.basePeople && g.maxPeople === ARMY_PEOPLE) { g.maxPeople = this.basePeople; this.basePeople = 0; }
    for (const k in this.t) this.t[k] -= dt;
    // the streets clear at four and five stars, and fill again after (to what they were, unless that was changed meanwhile)
    const T = g.traffic;
    if (T) {
      const thin = TRAFFIC[n];
      if (thin < 1) {
        if (this.thinned == null) this.baseCars = T.want;
        const want = Math.round(this.baseCars * thin);
        if (this.thinned !== want) { T.setCount(want); this.thinned = want; }
      } else if (this.thinned != null) {
        if (T.want === this.thinned) T.setCount(this.baseCars);
        this.thinned = null;
      }
    }
    // nobody is sent while there is no room for anybody (a test may close the city to newcomers)
    const room = g.maxPeople > 0;

    // you in a car they know is yours: a car chase (patrol cars at one star too, one more from two)
    const driving = !!(p.car && !p.car.heli && P.hunted);
    if (n && C && room) {
      const force = this.force, cap = C.cap;
      const cars = (C.cars || 0) + (driving ? 1 : 0), carGap = (C.carGap || 26) * (driving ? 0.6 : 1);
      // on foot, from the station (at two stars and up it is S.W.A.T. who come out of it)
      this._station(dt, C, force);
      // a road block across the street ahead of you
      if (driving && BLOCK_GAP[n] && !this.block && this.t.block <= 0 && Math.hypot(p.car.vx, p.car.vz) > 5 && force + 3 <= cap + 2) {
        this.t.block = BLOCK_GAP[n] * rand(0.8, 1.2);
        if (this._roadblock()) this.stats.blocks++; else this.t.block = 3;
      }
      if (force < cap) {
        if (cars && this.t.car <= 0 && this.units('police') < cars) { this.t.car = carGap * rand(0.8, 1.2); if (this._car('police')) this.stats.cars++; }
        else if (C.helis && this.t.heli <= 0 && this.units('heli') < C.helis) { this.t.heli = C.heliGap * rand(0.8, 1.2); if (this._heli()) this.stats.helis++; }
        else if (C.vans && this.t.van <= 0 && this.units('swatvan') < C.vans && force + 4 <= cap + 2) { this.t.van = C.vanGap * rand(0.8, 1.2); if (this._car('swatvan')) this.stats.vans++; }
        else if (C.swat && this.t.swat <= 0 && this._swatOnFoot() < C.swat) { this.t.swat = C.swatGap * rand(0.8, 1.2); if (this._swatTeam()) this.stats.swat++; }
        // the army
        else if (C.troops && this.t.troops <= 0 && this._troopsOnFoot() < C.troops) { this.t.troops = C.troopGap * rand(0.8, 1.2); if (this._troops()) this.stats.troops++; }
        else if (C.trucks && this.t.truck <= 0 && this.units('armytruck') < C.trucks && force + 8 <= cap + 4) { this.t.truck = C.truckGap * rand(0.8, 1.2); if (this._car('armytruck')) this.stats.trucks++; }
        else if (C.jeeps && this.t.jeep <= 0 && this.units('gunjeep') < C.jeeps) { this.t.jeep = C.jeepGap * rand(0.8, 1.2); if (this._car('gunjeep')) this.stats.jeeps++; }
        else if (C.attack && this.t.attack <= 0 && this.units('attack') < C.attack) { this.t.attack = C.attackGap * rand(0.8, 1.2); if (this._heli('attack')) this.stats.attack++; }
        else if (C.tanks && this.t.tank <= 0 && this.units('tank') < C.tanks) { this.t.tank = C.tankGap * rand(0.8, 1.2); if (this._car('tank')) this.stats.tanks++; }
      }
    }
    // the helicopters stay while it is a helicopter's business, and go home when it is not
    if (g.air) for (const hl of g.air.list) if (hl.sent && !hl.down && hl.state !== 'leave' && (n < 3 || (hl.kind === 'attack' && n < 6) || (hl.kind === 'gunner' && this.units('heli') > (C && C.helis || 0)))) hl.leave();
    this._home(dt);
  }

  /** More officers out of the station door when it is serious. */
  _station(dt, C, force) {
    const g = this.g, P = this.P, p = g.player, S = g.city.police;
    const onFoot = g.humans.filter((o) => o.officer && o.h.alive && o.h.conscious && !o.removed && !o.cuffed && !o.car && !o.unit);
    this.reinT -= dt;
    if (!S || onFoot.length >= C.foot || force >= C.cap || this.reinT > 0 || g.humans.length >= g.maxPeople - 1) return;
    this.reinT = 4;
    const nearDoor = Math.hypot(p.x - S.door.x, p.z - S.door.z) < 12;
    const at = nearDoor ? S.inside : S.door;
    const post = { x: at.x, z: at.z, yaw: Math.PI, kind: 'beat' };
    const o = P.wanted >= 2 && g.spawnSwat ? g.spawnSwat(at.x + rand(-0.6, 0.6), at.z + rand(-0.3, 0.3), Math.PI, post) : g.spawnOfficer(at.x + rand(-0.6, 0.6), at.z + rand(-0.3, 0.3), Math.PI, post);
    P.extra.add(o);
    P.stats.reinforcements++;
    this.stats.foot++;
    P.note('reinforcement');
  }

  /* ------------------------------ where from ------------------------------ */

  /** Can you see this point (from your eyes, past the buildings)? */
  _inSight(x, y, z) {
    const g = this.g, p = g.player, ey = p.y + 1.55;
    const dx = x - p.x, dy = y - ey, dz = z - p.z, d = Math.hypot(dx, dy, dz) || 1;
    const t = g.world.rayWorld(p.x, ey, p.z, dx / d, dy / d, dz / d, d);
    return t < 0;
  }

  /**
   * A point on a street, in its right hand lane and facing along it, between `min` and `max` metres from you, out of
   * your sight if there is one, with no car on it. Null if there is nowhere.
   */
  streetSpot(min = 45, max = 95, room = 9, from = null) {
    const g = this.g, p = from || g.player, J = g.city.junctions, T = g.traffic;
    const best = [];
    for (const a of J) for (const id of a.out) {
      const b = J[id];
      const L = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
      for (let k = 1; k <= 3; k++) {
        const s = ROAD_W / 2 + (L - ROAD_W) * k / 4;
        const x = a.x + dx * s - dz * LANE, z = a.z + dz * s + dx * LANE;
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < min || d > max) continue;
        if (T && T.cars.some((c) => Math.hypot(c.x - x, c.z - z) < room + (c.hl || 2.15) - 2.15)) continue;
        const seen = this._inSight(x, 1.2, z);
        // (heading your way, if it can: a truck or a tank cannot turn round in a street)
        const toward = (p.x - x) * dx + (p.z - z) * dz > 0;
        best.push({ x, z, yaw: Math.atan2(dx, dz), score: (seen ? 0 : 100) + (toward ? 25 : 0) + rand(0, 30) - Math.abs(d - (min + max) / 2) * 0.3 });
      }
    }
    if (!best.length) return null;
    best.sort((u, v) => v.score - u.score);
    return pick(best.slice(0, 3));
  }

  /** A pavement out of your sight, `min`..`max` metres off, with room for a few people. */
  _footSpot(min = 32, max = 60) {
    const g = this.g, p = g.player, city = g.city;
    let best = null, bs = -Infinity;
    for (let k = 0; k < 24; k++) {
      const s = city.randomPavement();
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < min || d > max || !city.isClear(s.x, s.z, 0.6)) continue;
      const sc = (this._inSight(s.x, 1.2, s.z) ? 0 : 100) + rand(0, 20);
      if (sc > bs) { bs = sc; best = s; }
    }
    return best;
  }

  /* ------------------------------- sending -------------------------------- */

  /** A patrol car (two officers) or a S.W.A.T. van (four), sent on its way to you. */
  _car(kind) {
    const g = this.g, T = g.traffic;
    if (!T || !T.spawnUnit) return null;
    // (the army's, bigger, with more room round them)
    const at = this.streetSpot(45, 95, kind === 'tank' ? 16 : kind === 'armytruck' ? 13 : 9);
    if (!at) return null;
    const car = T.spawnUnit(kind, at);
    if (!car) return null;
    car.cameSeen = this._inSight(at.x, 1.2, at.z);
    for (const h of car.seats) if (h) this.P.extra.add(h);
    this.P.note(WORD[kind] ? WORD[kind] + ' sent' : 'a patrol car sent');
    return car;
  }

  /**
   * A helicopter: two door gunners, or four to go down the ropes (at five stars the second is the other kind); or,
   * asked for, the army's attack helicopter.
   */
  _heli(want = null) {
    const g = this.g, A = g.air;
    if (!A) return null;
    const other = A.list.find((x) => x.sent && !x.down && x.state !== 'leave' && x.kind !== 'attack');
    const kind = want || (other ? (other.kind === 'gunner' ? 'drop' : 'gunner') : chance(0.5) ? 'gunner' : 'drop');
    const hl = A.spawn(kind);
    if (!hl) return null;
    for (const h of hl.seats) if (h) this.P.extra.add(h);
    this.P.note(kind === 'attack' ? 'an attack helicopter sent' : `a helicopter sent (${kind === 'gunner' ? 'door gunners' : 'to rope a team down'})`);
    return hl;
  }

  _troopsOnFoot() { return this.g.humans.filter((h) => h.soldier && h.footTeam && !h.removed && !h.car && h.h.alive && h.h.conscious).length; }

  /** Three soldiers on foot, from somewhere you cannot see. */
  _troops() {
    const g = this.g, at = this._footSpot(34, 64);
    if (!at || !g.spawnSoldier) return null;
    const out = [], yaw = Math.atan2(g.player.x - at.x, g.player.z - at.z);
    for (let i = 0; i < 3; i++) {
      const x = at.x + Math.sin(yaw + Math.PI / 2) * (i - 1) * 0.9, z = at.z + Math.cos(yaw + Math.PI / 2) * (i - 1) * 0.9;
      if (!g.city.isClear(x, z, 0.35)) continue;
      const h = g.spawnSoldier(x, z, yaw, { x, z, yaw, kind: 'beat' });
      h.footTeam = true; h.armyTeam = true;
      this.P.extra.add(h);
      out.push(h);
    }
    if (out.length) this.P.note('soldiers on foot');
    return out.length ? out : null;
  }

  _swatOnFoot() { return this.g.humans.filter((h) => h.swat && h.footTeam && !h.removed && h.h.alive && h.h.conscious).length; }

  /** Two or three S.W.A.T. on foot, from somewhere you cannot see. */
  _swatTeam() {
    const g = this.g, at = this._footSpot();
    if (!at) return null;
    const n = this.P.wanted >= 5 ? 3 : 2, out = [];
    const yaw = Math.atan2(g.player.x - at.x, g.player.z - at.z);
    for (let i = 0; i < n; i++) {
      const x = at.x + Math.sin(yaw + Math.PI / 2) * (i - (n - 1) / 2) * 0.9, z = at.z + Math.cos(yaw + Math.PI / 2) * (i - (n - 1) / 2) * 0.9;
      if (!g.city.isClear(x, z, 0.35)) continue;
      const h = g.spawnSwat(x, z, yaw, { x, z, yaw, kind: 'beat' });
      h.footTeam = true;
      this.P.extra.add(h);
      out.push(h);
    }
    if (out.length) this.P.note('a S.W.A.T. team on foot');
    return out.length ? out : null;
  }

  /* -------------------------------- home ---------------------------------- */

  /** It is over (or this much of it is): whatever is out of your sight goes home. */
  _home(dt) {
    const g = this.g, P = this.P, p = g.player, T = g.traffic;
    this.calmT = P.wanted ? 0 : this.calmT + dt;
    // the road block, once you are well past it, or it is over, and nobody can see it go
    const B = this.block;
    if (B) {
      B.t += dt;
      const d = Math.hypot(B.x - p.x, B.z - p.z);
      if ((P.wanted < 2 || d > 110 || B.t > 150) && d > 40 && !this._inSight(B.x, 1.2, B.z)) this.clearBlock();
    }
    // the officers called in go back, once nobody is wanted and they are well away from you
    if (!P.wanted && this.calmT > 40) for (const o of [...P.extra]) {
      if (o.removed || !o.h.alive) { P.extra.delete(o); continue; }
      if (o.car) continue;        // (in a car or a helicopter, they go with it)
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      const busy = o.brain && (o.brain.mode === 'engage' || o.brain.mode === 'escort' || o.brain.mode === 'callout' || o.cuffing);
      if (!busy && d > 40) { g.removeHuman(o); P.extra.delete(o); }
    }
    if (!T) return;
    for (const c of T.cars.slice()) {
      if (!c.unit) continue;
      // a unit nobody is in any more, or one sent for more stars than there are now, once you cannot see it
      const empty = !c.seats.some((h) => h && h.officer && h.h.alive);
      // (a car somebody drove to a crime scene stays while its two are still about)
      if (c.unit === 'scene' && g.humans.some((h) => h.sceneCall === c.scene && !h.removed && h.h.alive && !h.car)) continue;
      const done = (c.unit === 'police' && P.wanted < 2) || (c.unit === 'swatvan' && P.wanted < 4) || (c.army && P.wanted < 6);
      if (!(done && (this.calmT > 15 || P.wanted)) && !(empty && this.calmT > 30)) continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < 40 || this._inSight(c.x, 1.2, c.z)) continue;
      T.remove(c);
      this.stats.home++;
    }
  }

  /* ----------------------------- crime scenes ----------------------------- */

  /**
   * A patrol car to a call (a body, somebody hurt, shots): two officers, from a street out of your sight a block or
   * two from it, there with the lights going; they park, get out and deal with it (Brain._callout), and tape it off.
   */
  sceneCar(r) {
    const g = this.g, T = g.traffic;
    if (!T || !T.spawnUnit || g.maxPeople <= 0 || g.humans.length >= g.maxPeople - 2) return null;
    const at = this.streetSpot(35, 90, 9, { x: r.x, z: r.z });
    if (!at) return null;
    const car = T.spawnUnit('police', at);
    if (!car) return null;
    car.unit = 'scene'; car.scene = r;
    car.ai = { state: 'scene', goal: { x: r.x, z: r.z }, t: 0, stuck: 0 };
    car.crew = car.seats.filter(Boolean);
    for (const h of car.crew) { this.P.extra.add(h); h.sceneCall = r; }
    this.stats.scenes = (this.stats.scenes || 0) + 1;
    this.P.note('a patrol car sent to the scene');
    return car;
  }

  /* ------------------------------ road blocks ----------------------------- */

  /**
   * Across the street ahead of you: further along this one if there is room, or round the junction ahead on the street
   * that goes on most nearly the way you are going. Two patrol cars nose to nose across it, angled a little; two or
   * three officers behind them (S.W.A.T. from three stars), who stay there; and a stinger across the road ten metres
   * short of them. Null if there is nowhere for one.
   */
  _roadblock() {
    const g = this.g, T = g.traffic, car = g.player.car;
    if (!T || !car || !T.addStinger) return null;
    const at = this._blockSpot(car);
    if (!at) return null;
    const { x, z, yaw } = at, fx = Math.sin(yaw), fz = Math.cos(yaw), lx = Math.cos(yaw), lz = -Math.sin(yaw);
    const cars = [];
    for (const k of [-1, 1]) {
      const c = T.spawnParked('police', x + lx * k * 2.25, z + lz * k * 2.25, yaw + Math.PI / 2 + k * 0.2);
      c.unit = 'block'; c.siren = true; c.quiet = false;
      cars.push(c);
    }
    const swat = this.P.wanted >= 3 && g.spawnSwat, cops = [];
    for (const k of this.P.wanted >= 3 ? [-1.5, 0, 1.5] : [-1.3, 1.3]) {
      const ox = x + fx * 3.4 + lx * k * 1.5, oz = z + fz * 3.4 + lz * k * 1.5;
      const post = { x: ox, z: oz, yaw: yaw + Math.PI, kind: 'block' };
      const h = swat ? g.spawnSwat(ox, oz, yaw + Math.PI, post) : g.spawnOfficer(ox, oz, yaw + Math.PI, post);
      if (!h) continue;
      h.blockTeam = true;
      this.P.extra.add(h);
      cops.push(h);
    }
    const stinger = T.addStinger(x - fx * 10.5, z - fz * 10.5, yaw, ROAD_W / 2 - 0.6);
    this.block = { cars, cops, stinger, t: 0, x, z, yaw };
    this.P.note('a road block');
    return this.block;
  }

  /** Where a road block goes: the middle of a street ahead of you (see _roadblock), and which way the street runs. */
  _blockSpot(car) {
    const g = this.g, T = g.traffic, J = g.city.junctions;
    const L = T._nearestLane(car.x, car.z, car.yaw);
    if (!L || Math.abs(L.side) > 5) return null;
    let a, b, s;
    const left = L.len - L.s;
    if (left > 62) { a = J[L.from]; b = J[L.to]; s = L.s + rand(44, Math.min(62, left - 8)); }
    else {
      const j = J[L.to];
      let best = null, bd = 0.3;
      for (const id of j.out) {
        const n = J[id];
        if (n === J[L.from]) continue;
        const D = Math.hypot(n.x - j.x, n.z - j.z), dot = ((n.x - j.x) * L.dx + (n.z - j.z) * L.dz) / D;
        if (dot > bd) { bd = dot; best = n; }
      }
      if (!best) return null;
      a = j; b = best;
      s = Math.min(Math.hypot(b.x - a.x, b.z - a.z) - ROAD_W - 8, rand(12, 24));
      if (s < 6) return null;
    }
    const D = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / D, dz = (b.z - a.z) / D;
    const x = a.x + dx * (ROAD_W / 2 + s), z = a.z + dz * (ROAD_W / 2 + s);
    if (Math.hypot(x - car.x, z - car.z) < 30) return null;
    if (T.cars.some((c) => c !== car && Math.hypot(c.x - x, c.z - z) < 7)) return null;
    if (g.humans.some((h) => !h.isPlayer && Math.hypot(h.x - x, h.z - z) < 4)) return null;
    return { x, z, yaw: Math.atan2(dx, dz) };
  }

  /** The road block taken down: its cars, its officers, its stinger. */
  clearBlock() {
    const B = this.block, g = this.g, T = g.traffic;
    if (!B) return;
    this.block = null;
    for (const c of B.cars) if (T && T.cars.includes(c) && !c.seats.some((h) => h && h.isPlayer)) T.remove(c);
    for (const h of B.cops) { if (!h.removed && !h.car) g.removeHuman(h); this.P.extra.delete(h); }
    if (B.stinger && T) T.removeStinger(B.stinger);
  }

  /** Everything sent, gone at once: for a fresh start (a respawn, a test). */
  reset() {
    const g = this.g, T = g.traffic;
    this.clearBlock();
    if (T) for (const c of T.cars.slice()) if (c.unit) T.remove(c);
    if (T && this.thinned != null) { if (T.want === this.thinned) T.setCount(this.baseCars); this.thinned = null; }
    g.air?.clear();
    g.army?.clear();
    this.t = { car: 0, heli: 0, van: 0, swat: 0, truck: 0, jeep: 0, tank: 0, attack: 0, troops: 0, block: 12 };
    this.level = 0; this.calmT = 0;
    if (this.basePeople && g.maxPeople === ARMY_PEOPLE) { g.maxPeople = this.basePeople; this.basePeople = 0; }
  }
}
