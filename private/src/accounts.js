/* =============================================================================
   Player accounts: sign up (player name + Gmail + password), log in with the
   name or the Gmail, log out. Each player keeps a best score, coins, a level
   and XP, the guns they own (some unlock by level), which gun sits in each
   loadout slot, which gadget sits in each gadget slot, and how many stars each
   gun has been upgraded to.

   There is no server - the game is one file that works offline - so accounts
   live in this browser's storage on this device. Nothing is sent anywhere.
   Passwords are never kept, only a salted, repeatedly-hashed fingerprint; the
   Gmail address is kept only as a hash (to find the account) plus a masked
   hint like "ja****@gmail.com" to show on screen.
   ========================================================================== */
import { store } from './util.js';
import { sha256Hex } from './sha256.js';
import { GUNS, STARTER_GUNS, DEFAULT_LOADOUT, SLOTS } from './weapons.js';
import { GADGETS, DEFAULT_GADGETS, GADGET_SLOTS } from './gadgets.js';

const KEY = 'accounts';
const NAME_RE = /^[A-Za-z0-9_]{3,12}$/;
const GMAIL_RE = /^[a-z0-9][a-z0-9._+-]{0,62}@gmail\.com$/i;
const MIN_PW = 4;
const MAX_PW = 32;

/** Coins paid for every level gained. */
export const LEVEL_COINS = 100;
/** XP needed to get from `level` to the next one. */
export const xpToNext = (level) => 300 + 150 * (level - 1);

function load() {
  const d = store.get(KEY, null);
  if (d && typeof d === 'object' && d.users && typeof d.users === 'object') return d;
  return { users: {}, current: null };
}

function save(d) { store.set(KEY, d); }

function salt() {
  const b = new Uint8Array(8);
  (window.crypto || window.msCrypto).getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** A slow-ish salted hash, so a stored fingerprint is not trivial to reverse. */
function fingerprint(s, password) {
  let h = sha256Hex(s + ':' + password);
  for (let i = 0; i < 400; i++) h = sha256Hex(s + h);
  return h;
}

const key = (name) => String(name).trim().toLowerCase();
const gmailKey = (email) => sha256Hex('vg3d-gmail:' + String(email).trim().toLowerCase());
function maskGmail(email) {
  const user = String(email).trim().toLowerCase().split('@')[0];
  return user.slice(0, 2) + '*'.repeat(Math.max(1, Math.min(6, user.length - 2))) + '@gmail.com';
}

/** The logged-in player's stored record (live, for changing), with its data object. */
function me() {
  const d = load();
  const u = d.current && d.users[d.current];
  return u ? { d, u } : null;
}

export const accounts = {
  /** The logged-in player, or null. */
  current() {
    const m = me();
    return m ? { ...m.u } : null;
  },

  count() { return Object.keys(load().users).length; },

  signUp(name, gmail, password, confirm) {
    name = String(name || '').trim();
    gmail = String(gmail || '').trim();
    if (!NAME_RE.test(name)) return { ok: false, error: 'NAME: 3-12 LETTERS OR NUMBERS' };
    if (!GMAIL_RE.test(gmail)) return { ok: false, error: 'ENTER A GMAIL.COM ADDRESS' };
    if (!password || password.length < MIN_PW) return { ok: false, error: 'PASSWORD: AT LEAST ' + MIN_PW + ' CHARACTERS' };
    if (password.length > MAX_PW) return { ok: false, error: 'PASSWORD IS TOO LONG' };
    if (password !== confirm) return { ok: false, error: "PASSWORDS DON'T MATCH" };
    const d = load();
    const k = key(name);
    if (d.users[k]) return { ok: false, error: 'THAT NAME IS TAKEN' };
    const gk = gmailKey(gmail);
    if (Object.values(d.users).some((u) => u.gmailKey === gk)) return { ok: false, error: 'THAT GMAIL HAS AN ACCOUNT' };
    const s = salt();
    d.users[k] = {
      name, salt: s, hash: fingerprint(s, password), gmailKey: gk, gmailHint: maskGmail(gmail),
      created: Date.now(), best: { score: 0, wave: 0 }, kills: 0, games: 0,
      coins: 0, level: 1, xp: 0, stars: {}, owned: {}, equipped: { ...DEFAULT_LOADOUT },
      gadgets: { ...DEFAULT_GADGETS },
    };
    d.current = k;
    save(d);
    return { ok: true, user: { ...d.users[k] } };
  },

  /** Logs in with a player name or a Gmail address. */
  logIn(id, password) {
    const d = load();
    id = String(id || '').trim();
    let k = key(id);
    if (id.includes('@')) {
      const gk = gmailKey(id);
      k = Object.keys(d.users).find((n) => d.users[n].gmailKey === gk);
      if (!k) return { ok: false, error: 'NO ACCOUNT WITH THAT GMAIL' };
    }
    const u = d.users[k];
    if (!u) return { ok: false, error: 'NO PLAYER WITH THAT NAME' };
    if (fingerprint(u.salt, password || '') !== u.hash) return { ok: false, error: 'WRONG PASSWORD' };
    d.current = k;
    save(d);
    return { ok: true, user: { ...u } };
  },

  logOut() {
    const d = load();
    d.current = null;
    save(d);
  },

  best() {
    const u = this.current();
    return u && u.best ? { ...u.best } : { score: 0, wave: 0 };
  },

  /* ---------------------------------- coins ---------------------------------- */

  coins() {
    const u = this.current();
    return u ? (u.coins || 0) : 0;
  },

  addCoins(n) {
    const m = me();
    if (!m) return 0;
    m.u.coins = Math.max(0, (m.u.coins || 0) + Math.round(n));
    save(m.d);
    return m.u.coins;
  },

  /* ------------------------------ level and XP ------------------------------- */

  level() {
    const u = this.current();
    const level = (u && u.level) || 1;
    return { level, xp: (u && u.xp) || 0, need: xpToNext(level) };
  },

  /** Adds XP; every level gained pays LEVEL_COINS. Returns { ups, level, xp, need }. */
  addXp(n) {
    const m = me();
    if (!m) return { ups: 0, level: 1, xp: 0, need: xpToNext(1) };
    const u = m.u;
    u.level = u.level || 1;
    u.xp = (u.xp || 0) + Math.max(0, Math.round(n));
    let ups = 0;
    while (u.xp >= xpToNext(u.level)) {
      u.xp -= xpToNext(u.level);
      u.level++;
      ups++;
      u.coins = (u.coins || 0) + LEVEL_COINS;
    }
    save(m.d);
    return { ups, level: u.level, xp: u.xp, need: xpToNext(u.level) };
  },

  /* ---------------------------------- guns ----------------------------------- */

  /** { gunId: stars } - guns not listed are at 1 star. */
  stars() {
    const u = this.current();
    return { ...((u && u.stars) || {}) };
  },

  /** Every gun this player can use: the starters, anything bought, and guns their level has unlocked. */
  owned() {
    const u = this.current();
    const set = new Set(STARTER_GUNS);
    for (const [id, yes] of Object.entries((u && u.owned) || {})) if (yes && GUNS[id]) set.add(id);
    const level = (u && u.level) || 1;
    for (const id of Object.keys(GUNS)) if (GUNS[id].unlockLevel && level >= GUNS[id].unlockLevel) set.add(id);
    return set;
  },

  /** { SLOT: gunId } - which owned gun sits in each loadout slot. */
  loadout() {
    const u = this.current();
    const owned = this.owned();
    const out = { ...DEFAULT_LOADOUT };
    for (const slot of SLOTS) {
      const id = u && u.equipped && u.equipped[slot];
      if (id && GUNS[id] && GUNS[id].slot === slot && owned.has(id)) out[slot] = id;
    }
    return out;
  },

  /** Puts an owned gun into its slot. */
  equip(id) {
    const m = me();
    if (!m || !GUNS[id]) return { ok: false, error: 'LOG IN FIRST' };
    if (!this.owned().has(id)) {
      const lv = GUNS[id].unlockLevel;
      return { ok: false, error: lv ? 'REACH LEVEL ' + lv + ' TO UNLOCK IT' : 'BUY IT IN THE GUN SHOP FIRST' };
    }
    m.u.equipped = { ...DEFAULT_LOADOUT, ...(m.u.equipped || {}), [GUNS[id].slot]: id };
    save(m.d);
    return { ok: true };
  },

  /** Buys a gun from the shop and equips it. */
  buy(id, price) {
    const m = me();
    if (!m || !GUNS[id]) return { ok: false, error: 'LOG IN FIRST' };
    if (this.owned().has(id)) return { ok: false, error: 'YOU ALREADY OWN IT' };
    if ((m.u.coins || 0) < price) return { ok: false, error: 'NOT ENOUGH COINS' };
    m.u.coins -= price;
    m.u.owned = { ...(m.u.owned || {}), [id]: true };
    m.u.equipped = { ...DEFAULT_LOADOUT, ...(m.u.equipped || {}), [GUNS[id].slot]: id };
    save(m.d);
    return { ok: true, coins: m.u.coins };
  },

  /* --------------------------------- gadgets --------------------------------- */

  /** { GADGET_SLOT: gadgetId } - which gadget sits in each gadget slot. */
  gadgets() {
    const u = this.current();
    const out = { ...DEFAULT_GADGETS };
    for (const slot of GADGET_SLOTS) {
      const id = u && u.gadgets && u.gadgets[slot];
      if (id && GADGETS[id] && GADGETS[id].slot === slot) out[slot] = id;
    }
    return out;
  },

  /** Puts a gadget into its gadget slot. */
  equipGadget(id) {
    const m = me();
    if (!m || !GADGETS[id]) return { ok: false, error: 'LOG IN FIRST' };
    m.u.gadgets = { ...DEFAULT_GADGETS, ...(m.u.gadgets || {}), [GADGETS[id].slot]: id };
    save(m.d);
    return { ok: true };
  },

  /** Spends coins on one more star for a gun. */
  upgrade(gunId, cost, maxStars) {
    const m = me();
    if (!m) return { ok: false, error: 'LOG IN FIRST' };
    if (!this.owned().has(gunId)) {
      const lv = GUNS[gunId] && GUNS[gunId].unlockLevel;
      return { ok: false, error: lv ? 'REACH LEVEL ' + lv + ' TO UNLOCK IT' : 'BUY IT IN THE GUN SHOP FIRST' };
    }
    const u = m.u;
    u.stars = u.stars || {};
    const now = u.stars[gunId] || 1;
    if (now >= maxStars) return { ok: false, error: 'ALREADY FULLY UPGRADED' };
    if ((u.coins || 0) < cost) return { ok: false, error: 'NOT ENOUGH COINS' };
    u.coins -= cost;
    u.stars[gunId] = now + 1;
    save(m.d);
    return { ok: true, stars: now + 1, coins: u.coins };
  },

  /** Records a finished game for the current player. Returns true on a new best score. */
  record({ score, wave, kills }) {
    const m = me();
    if (!m) return false;
    const u = m.u;
    const beat = score > (u.best?.score || 0);
    u.best = { score: Math.max(score, u.best?.score || 0), wave: Math.max(wave, u.best?.wave || 0) };
    u.kills = (u.kills || 0) + (kills || 0);
    u.games = (u.games || 0) + 1;
    save(m.d);
    return beat;
  },
};
