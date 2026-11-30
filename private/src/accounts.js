/* =============================================================================
   Player accounts: sign up, log in, log out, and a best score per player.

   There is no server - the game is one file that works offline - so accounts
   live in this browser's storage on this device. Passwords are never kept:
   only a salted, repeatedly-hashed fingerprint of each one.
   ========================================================================== */
import { store } from './util.js';
import { sha256Hex } from './sha256.js';

const KEY = 'accounts';
const NAME_RE = /^[A-Za-z0-9_]{3,12}$/;
const MIN_PW = 4;
const MAX_PW = 32;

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

export const accounts = {
  /** The logged-in player, or null. */
  current() {
    const d = load();
    const u = d.current && d.users[d.current];
    return u ? { ...u } : null;
  },

  count() { return Object.keys(load().users).length; },

  signUp(name, password, confirm) {
    name = String(name || '').trim();
    if (!NAME_RE.test(name)) return { ok: false, error: 'NAME: 3-12 LETTERS OR NUMBERS' };
    if (!password || password.length < MIN_PW) return { ok: false, error: 'PASSWORD: AT LEAST ' + MIN_PW + ' CHARACTERS' };
    if (password.length > MAX_PW) return { ok: false, error: 'PASSWORD IS TOO LONG' };
    if (password !== confirm) return { ok: false, error: "PASSWORDS DON'T MATCH" };
    const d = load();
    const k = key(name);
    if (d.users[k]) return { ok: false, error: 'THAT NAME IS TAKEN' };
    const s = salt();
    d.users[k] = {
      name, salt: s, hash: fingerprint(s, password), created: Date.now(),
      best: { score: 0, wave: 0 }, kills: 0, games: 0,
    };
    d.current = k;
    save(d);
    return { ok: true, user: { ...d.users[k] } };
  },

  logIn(name, password) {
    const d = load();
    const u = d.users[key(name)];
    if (!u) return { ok: false, error: 'NO PLAYER WITH THAT NAME' };
    if (fingerprint(u.salt, password || '') !== u.hash) return { ok: false, error: 'WRONG PASSWORD' };
    d.current = key(name);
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

  /** Records a finished game for the current player. Returns true on a new best score. */
  record({ score, wave, kills }) {
    const d = load();
    const u = d.current && d.users[d.current];
    if (!u) return false;
    const beat = score > (u.best?.score || 0);
    u.best = { score: Math.max(score, u.best?.score || 0), wave: Math.max(wave, u.best?.wave || 0) };
    u.kills = (u.kills || 0) + (kills || 0);
    u.games = (u.games || 0) + 1;
    save(d);
    return beat;
  },
};
