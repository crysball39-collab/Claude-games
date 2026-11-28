/* =============================================================================
   Bots: other players in the city, played by Claude.

   SPAWN BOT, in the abilities menu, brings one in, once you have accepted
   what it means (the warning in hud.js): a player of its own, with a
   gamertag over its head and a bar for how it is, a playstyle, a body
   dressed like a player's, and the same body, health and abilities as you.
   It plays (botbrain.js), decided for by Claude Haiku 5.5 at medium effort
   (botminds.js) or, where Claude cannot be asked, by itself. It goes in the
   kill feed when it kills or dies, its chat goes in the feed, and a few
   seconds after it dies it is back, somewhere else, the way a player is.
   Up to six at a time; REMOVE in the same menu sends one away.

   On a server the host's bots are in everybody's game: a name over each,
   in the feed, heard by all; only the host can bring bots in.
   ========================================================================== */
import { BotBrain, PERSONAS, SPAWNABLE } from './botbrain.js';
import { Brain } from './brain.js';
import { BotMinds } from './botminds.js';
import { playerLook } from '../human/looks.js';
import { WEAPONS } from '../combat/weapons.js';
import { groundHeight } from '../world/city.js';
import { rand, randInt, pick, chance } from '../core/util.js';

export const MAX_BOTS = 6;
/** Seconds dead before a bot is back. */
const RESPAWN = 8;
/** What a bot may start with, by playstyle (a player picks something up early). */
const START = { aggressive: ['glock', 'm1911', 'knife'], camper: ['m1911', 'glock'], griefer: ['knife', 'crowbar'], chaotic: ['crowbar', 'machete'], friendly: ['m1911'], newbie: [] };
const TAG_A = ['tired', 'sneaky', 'quiet', 'salty', 'crispy', 'lazy', 'grumpy', 'lucky', 'feral', 'velvet', 'turbo', 'mild', 'spicy', 'soggy', 'cosmic', 'rusty', 'pocket', 'midnight', 'doctor', 'captain', 'lil', 'big', 'zero', 'neon'];
const TAG_B = ['otter', 'pigeon', 'toast', 'bean', 'crate', 'ragdoll', 'goblin', 'noodle', 'wizard', 'moth', 'brick', 'soup', 'gecko', 'badger', 'pickle', 'raven', 'nugget', 'spoon', 'yeti', 'ferret', 'waffle', 'leopard', 'tank', 'rotor'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const VEHICLE = { tank: 'tank', armytruck: 'army truck', gunjeep: 'gun jeep', police: 'police car', swatvan: 'S.W.A.T. van', van: 'van', taxi: 'taxi' };
const POWER_WORD = { hulkpunch: 'Hulk Punch', hulksmash: 'Hulk Smash', tempest: 'Tempest Kick', fingerpistol: 'Finger Pistol', flame: "Leo's Flame", swirl: 'Swirling Kick', crash: 'Car', car: 'Car', explosion: 'Explosion', shrapnel: 'Explosion', fists: 'Fists', mg: 'Machine gun', cannon: 'Tank', missile: 'Missile' };
const weaponWord = (id) => (!id ? '' : POWER_WORD[id] || (WEAPONS[id] ? WEAPONS[id].name : String(id)[0].toUpperCase() + String(id).slice(1)));

/** A made-up gamertag nobody here has. */
export function gamertag(used = new Set()) {
  for (let k = 0; k < 40; k++) {
    const a = pick(TAG_A), b = pick(TAG_B), r = Math.random();
    const n = r < 0.25 ? a + '_' + b : r < 0.5 ? cap(a) + cap(b) : r < 0.7 ? a + b + randInt(1, 99) : r < 0.88 ? cap(b) + randInt(2, 2009) : 'xX' + cap(b) + 'Xx';
    if (n.length <= 16 && !used.has(n.toLowerCase())) return n;
  }
  return 'player' + randInt(100, 999);
}

/** One bot: who it is (a name, a playstyle, a score), and whichever body it has at the moment. */
export class Bot {
  constructor(bots, name, persona, seed) {
    this.bots = bots; this.id = ++bots.seq;
    this.name = name; this.persona = persona; this.seed = seed;
    this.h = null; this.brain = null;
    this.kills = 0; this.deaths = 0; this.skill = rand(0.62, 0.86);
    this.hurtBy = new Map();
    this.thinkT = rand(0.4, 1.2); this.asking = false; this.waitT = 0; this.again = false;
    this.lastDecision = null; this.said = null; this.lastObs = '';
    this.diedAt = null; this.outT = 0; this.cuffT = 0; this.goneT = 0; this.memT = 0; this.chatT = -99; this.eventT = -99;
    this.claude = 0; this.self = 0; this.latency = 0;
  }
  /** Something happened: decide again within `t` seconds. */
  wantThink(t) { if (this.asking) this.again = true; else this.thinkT = Math.min(this.thinkT, t); }
}

export class Bots {
  constructor(game, voices, settings) {
    this.g = game; this.settings = settings;
    this.list = []; this.seq = 0; this.uid = 0; this.chat = [];
    this.minds = new BotMinds(game, voices, settings);
    this.stats = { spawned: 0, respawns: 0, removed: 0, kills: 0, deaths: 0, claude: 0, self: 0, things: 0 };
    this.onChange = null;
  }

  get count() { return this.list.length; }
  nextUid() { return ++this.uid; }
  /** On somebody else's server, whose city it is: bots are theirs to bring in. */
  get locked() { const mp = this.g.mp; return !!(mp && mp.server && mp.shared && mp.shared.mode === 'mirror'); }

  /* ------------------------------- who is who ------------------------------- */

  /** Everyone playing: you, the bots, and on a server everyone else (and their bots). */
  players() {
    const g = this.g, out = [g.player];
    for (const b of this.list) if (b.h && !b.h.removed) out.push(b.h);
    const mp = g.mp;
    if (mp && mp.remotes) for (const r of mp.remotes.values()) if (r.h && !r.h.removed) out.push(r.h);
    for (const h of g.humans) if (h.botTag && !h.removed) out.push(h);
    return out;
  }
  /** The human at this keyboard. */
  you() { return this.g.player; }

  /** How a bot is told about somebody: players by name, everybody else by what they are. */
  label(o, long = false) {
    const g = this.g;
    if (!o) return 'somebody';
    if (o === g.player) return (g.playerName ? g.playerName + ', ' : '') + 'the human player';
    if (o.bot) return o.bot.name + (long ? ' (a bot player)' : '');
    if (o.botTag) return o.botTag + (long ? ' (a bot player)' : '');
    if (o.puppet && o.remote && o.remote.peer) return (o.remote.name || 'a player') + (long ? ' (a player on the server)' : '');
    const L = o.look || {};
    const what = o.soldier ? 'a soldier' : o.swat ? 'a S.W.A.T. officer' : o.officer ? 'a police officer' : 'a ' + (L.noun || 'person');
    return long && L.desc && !o.officer && !o.soldier && !o.swat ? `${what} (${L.desc})` : what;
  }

  vehicleName(v) {
    if (!v) return 'vehicle';
    if (v.heli) return v.kind === 'attack' ? 'attack helicopter' : 'police helicopter';
    return VEHICLE[v.kind] || (v.van ? 'van' : 'car');
  }

  /* ------------------------------- what is said ------------------------------ */

  /** Anybody said anything: kept a little while, for the bots who were near enough to hear it. */
  heardSay(src, text) {
    if (!this.list.length || !src || !text) return;
    const g = this.g;
    this.chat.push({ t: g.time, src, who: this.label(src), text: String(text).slice(0, 140), x: src.x, z: src.z });
    if (this.chat.length > 40) this.chat.shift();
  }

  /** What was said near this person in the last `secs` seconds, not counting their own words. */
  recentChat(h, secs) {
    const now = this.g.time, out = [];
    for (const c of this.chat) if (c.src !== h && now - c.t < secs && Math.hypot(c.x - h.x, c.z - h.z) < 30) out.push(c);
    return out.slice(-6);
  }

  /** A bot said something: in the feed, as a line of chat (its bubble is Speech's). */
  onSay(bot, text) { this._feed('chat', bot.name, '', text, { bot: true }); }

  _feed(kind, a, w = '', v = '', o = {}) {
    const mp = this.g.mp;
    if (!mp) return;
    mp._feed?.(kind, a, w, v, o);
    // the others on the server see it too (a bot's chat they get with its words)
    if (kind !== 'chat') mp._fx?.('bf', kind, String(a).slice(0, 24), String(w).slice(0, 24), String(v).slice(0, 24));
  }

  /* ------------------------------ coming and going ----------------------------- */

  /** A new bot, in front of you. Returns it, or { error } if it cannot be. */
  spawn(opts = {}) {
    const g = this.g;
    if (this.locked) return { error: 'On a server, only the host brings bots in.' };
    if (this.list.length >= MAX_BOTS) return { error: `There can be ${MAX_BOTS} bots at most. Remove one first.` };
    const used = new Set(this.players().map((h) => this.label(h).toLowerCase()));
    if (g.playerName) used.add(g.playerName.toLowerCase());
    const persona = PERSONAS.find((p) => p.id === opts.persona) || pick(PERSONAS);
    const b = new Bot(this, opts.name || gamertag(used), persona, randInt(1, 2147483646));
    this.list.push(b);
    this._body(b, true);
    this.stats.spawned++;
    this._feed('sys', `${b.name} joined`);
    this.onChange?.();
    return b;
  }

  /** A body in the city for a bot to play: in front of you the first time, out of the way after that. */
  _body(b, first = false) {
    const g = this.g, p = g.player;
    let at = null;
    // (in front of you, somewhere nobody is already standing)
    for (let k = 0; first && k < 10 && !at; k++) {
      const [x, z] = g.spotAhead(3 + k * 0.6, k ? 1.1 : 0);
      if (!g.humans.some((o) => !o.removed && Math.hypot(o.x - x, o.z - z) < 1.1)) at = { x, z };
    }
    for (let k = 0; k < 24 && !at; k++) {
      const s = g.city.randomPavement();
      if (Math.hypot(s.x - p.x, s.z - p.z) < 18 || !g.city.isClear(s.x, s.z, 0.5)) continue;
      if (this.list.some((o) => o.h && !o.h.removed && Math.hypot(o.h.x - s.x, o.h.z - s.z) < 6)) continue;
      at = s;
    }
    at = at || g.city.randomPavement();
    const yaw = first ? Math.atan2(p.x - at.x, p.z - at.z) : rand(-Math.PI, Math.PI);
    const h = g.spawnHuman(at.x, at.z, yaw, playerLook(b.seed, b.name));
    h.bot = b; b.h = h;
    h.brain = b.brain = new BotBrain(h, g, b);
    if (h.mind) { h.mind.p.errand = 'playing'; h.mind.note('felt', 'arrive', first ? 'spawned into the city' : 'respawned', 0.5); }
    const kit = START[b.persona.id];
    if (kit && kit.length && chance(0.7)) g.weapons.give(h, pick(kit));
    b.diedAt = null; b.outT = 0; b.cuffT = 0; b.goneT = 0; b.memT = g.time; b.hurtBy.clear();
    b.thinkT = rand(0.3, 1.2); b.waitT = 0;
    if (first) g.minds?.witness({ kind: 'spawn', what: h.look.desc, x: h.x, y: h.y + 1.4, z: h.z });
    return h;
  }

  /** Back again, somewhere else, with a new body; a dead one stays where it fell, with what it carried beside it. */
  _respawn(b, why = 'dead') {
    const g = this.g, old = b.h;
    if (old && !old.removed) {
      old.bot = null;
      if (old.car) { if (old.car.heli) g.air?.getOut(old); else g.traffic?.exit(old); }
      if (old.h.alive) g.removeHuman(old);
      else { g.weapons.dropFrom(old, true); old.brain = new Brain(old, g); }   // (a body: nobody plays it now)
    }
    b.h = null; b.brain = null;
    if (!this.list.includes(b)) return;
    this._body(b);
    this.stats.respawns++;
    if (why !== 'dead' && why !== 'gone') this._feed('sys', `${b.name} respawned`);
  }

  /** Sends a bot away: out of the city, off the list. */
  remove(b) {
    const g = this.g, i = this.list.indexOf(b);
    if (i < 0) return false;
    this.list.splice(i, 1);
    const h = b.h;
    if (h && !h.removed) {
      if (h.car) { if (h.car.heli) g.air?.getOut(h); else g.traffic?.exit(h); }
      g.removeHuman(h);
    }
    b.h = null; b.brain = null;
    this.stats.removed++;
    this._feed('sys', `${b.name} left`);
    this.onChange?.();
    return true;
  }

  /** Every bot gone (the city reset, or a server's city taking over this one). */
  clear() { for (const b of this.list.slice()) this.remove(b); this.chat.length = 0; }

  /* ---------------------------------- events --------------------------------- */

  /** Somebody was hurt: a bot that was hurt knows who did it, and thinks again. */
  onHit(h, info) {
    const b = h && h.bot;
    if (!b) return;
    const by = info && info.attacker && typeof info.attacker === 'object' ? info.attacker : null;
    if (by && by !== h) { b.hurtBy.set(by.id, this.g.time); b.wantThink(0.25); }
  }

  /** Somebody died: a bot, or at a bot's hands, goes in the feed and on the scores. */
  onDeath(h) {
    const g = this.g;
    const by = h.lastAttacker && typeof h.lastAttacker === 'object' ? h.lastAttacker : null;
    const victim = h.bot || null, killer = by && by !== h ? by.bot || null : null;
    if (victim) { victim.deaths++; victim.diedAt = g.time; this.stats.deaths++; }
    if (killer) { killer.kills++; this.stats.kills++; }
    if (victim || killer) {
      const name = (o) => (o === g.player ? g.mp?._name?.() || g.playerName || 'You' : o.bot ? o.bot.name : o.botTag || (o.remote && o.remote.peer ? o.remote.name : this.label(o)));
      // (your own death is the server's to tell; a bot's death at your hands, or anybody's at a bot's, is ours)
      if (!(h === g.player && g.mp?.server)) this._feed('kill', by && by !== h ? name(by) : '', weaponWord(h.lastWeapon), name(h), { mine: by === g.player || h === g.player });
      this.onChange?.();
    }
    // whoever saw it has something to say about it
    for (const b of this.list) if (b.h && b !== victim && b.h.h.conscious && Math.hypot(b.h.x - h.x, b.h.z - h.z) < 30) b.wantThink(rand(0.4, 1.4));
  }

  /** A bot makes something appear in front of it, as you can from the sandbox. Returns what came of it, in words. */
  spawnFor(h, what) {
    const g = this.g;
    what = String(what || '').trim();
    if (!SPAWNABLE.includes(what)) return 'tried to spawn something that is not on the list';
    if (this.locked) return 'tried to spawn something, but only the host can on this server';
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    const spot = (d) => {
      for (let k = 0; k < 6; k++) { const x = h.x + fx * (d + k * 0.5), z = h.z + fz * (d + k * 0.5); if (g.city.isClear(x, z, 0.45)) return [x, z]; }
      return [h.x + fx * 1.2, h.z + fz * 1.2];
    };
    let x, z, word;
    if (what === 'crate') { [x, z] = spot(2.2); g.spawnCrate(x, groundHeight(x, z) + 1.3, z); word = 'a crate'; }
    else if (what === 'car' || what === 'armytruck' || what === 'gunjeep' || what === 'tank') {
      [x, z] = spot(what === 'tank' || what === 'armytruck' ? 7 : 5);
      g.traffic.spawnParked(what === 'car' ? 'sedan' : what, x, z, h.yaw + Math.PI / 2);
      word = what === 'car' ? 'a car' : 'a ' + VEHICLE[what];
    } else { [x, z] = spot(1.4); g.weapons.spawn(what, x, groundHeight(x, z) + 1.1, z); word = (/^[aeiou]/i.test(WEAPONS[what].name) ? 'an ' : 'a ') + WEAPONS[what].name; }
    g.minds?.witness({ kind: 'spawn', what: word, x, y: 1, z });
    this.stats.things++;
    return `spawned ${word} in front of you`;
  }

  /* ---------------------------------- frame ---------------------------------- */

  update(dt) {
    if (!this.list.length) return;
    for (const b of this.list.slice()) this._tick(b, dt);
    this._think(dt);
  }

  _tick(b, dt) {
    const g = this.g, h = b.h;
    b.thinkT -= dt;
    if (!h || h.removed) {
      // cleared away by the sandbox, or lost somehow: back in a moment
      b.goneT += dt;
      if (b.goneT > 3) this._respawn(b, 'gone');
      return;
    }
    if (!h.h.alive) {
      if (b.diedAt == null) b.diedAt = g.time;
      if (g.time - b.diedAt > RESPAWN) this._respawn(b, 'dead');
      return;
    }
    // out cold for too long, or in cuffs for too long: back in the game elsewhere, as a player would choose to be
    if (!h.h.conscious) { b.outT += dt; if (b.outT > 30) this._respawn(b, 'out'); return; }
    b.outT = 0;
    if (h.cuffed) { b.cuffT += dt; if (b.cuffT > 45) { this._respawn(b, 'cuffed'); return; } } else b.cuffT = 0;
    // something it saw, heard or felt just now worth thinking about: a player talking to it, at once; another
    // bot talking, now and then (or the bots would only ever talk to each other); anything that matters, soon
    const m = h.mind, now = g.time;
    if (m && m.memory.length) {
      const last = m.memory[m.memory.length - 1];
      if (last.t > b.memT) {
        for (const x of m.memory) {
          if (x.t <= b.memT) continue;
          const src = x.kind === 'speech' && x.data ? x.data.src : null;
          if (src && (src.isPlayer || (src.puppet && src.remote && src.remote.peer))) { b.wantThink(0.3); break; }
          if (src && (src.bot || src.botTag)) { if (now - b.chatT > 8 && chance(0.35)) { b.chatT = now; b.wantThink(0.8); } continue; }
          if (x.sal >= 0.6 && now - b.eventT > 2) { b.eventT = now; b.wantThink(0.6); break; }
        }
        b.memT = last.t;
      }
    }
    // hurt while waiting on Claude: it does not stand there and take it
    if (b.asking) {
      for (const [, t] of b.hurtBy) if (now - t < 0.6 && b.brain && b.brain.plan.action !== 'attack' && b.brain.plan.action !== 'flee') { this._self(b, false); break; }
    }
  }

  /** Whoever is due to decide, decides: by Claude where it can, by itself where it cannot. */
  _think(dt) {
    const M = this.minds;
    let due = null;
    for (const b of this.list) {
      const h = b.h;
      if (!h || h.removed || b.asking || b.thinkT > 0 || !h.h.alive || !h.h.conscious || !b.brain) { if (!b.asking) b.waitT = 0; continue; }
      b.waitT += dt;
      if (!M.usable) { this._self(b); continue; }
      if (!due || b.thinkT < due.thinkT) due = b;
      // waiting its turn for Claude (or for Claude to be free again) with nothing to do: something of its own meanwhile
      if (b.waitT > 4 && b.brain.plan.idle) { this._self(b, false); b.waitT = 0; }
    }
    if (due && M.ready()) this._ask(due);
  }

  _self(b, schedule = true) {
    if (!b.brain) return;
    const d = b.brain.decideHere();
    if (d) { b.brain.setPlan(d, 'self'); this.stats.self++; b.self++; }
    if (schedule) { b.thinkT = rand(2.5, 4.5); b.waitT = 0; }
  }

  async _ask(b) {
    b.thinkT = 99; b.again = false;
    const d = await this.minds.decide(b);
    if (!this.list.includes(b) || !b.h || b.h.removed || !b.brain) return;
    if (d) { b.brain.setPlan(d, 'claude'); this.stats.claude++; b.claude++; }
    else this._self(b, false);
    b.thinkT = b.again ? 1 : rand(6, 9); b.again = false; b.waitT = 0;
    this.onChange?.();
  }
}
