/* =============================================================================
   Smoke test: opens the game in headless Chromium, unlocks it, plays a bit
   with every gun against every zombie type, takes screenshots and fails on
   any page error.

     PRIVATE_CODE=xxxxxx node tools/test.mjs            # source over http
     PRIVATE_CODE=xxxxxx MODE=file node tools/test.mjs  # the single-file build
     TOUCH=1 ...                                        # as a phone
     QUALITY=medium ...                                 # graphics (default low)

   The code is read from the environment so it never has to be written down.
   Graphics default to Low: the headless browser draws everything in software,
   and a long run at higher settings can use up the machine's memory.
   ========================================================================== */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(HERE, '..');
const CODE = process.env.PRIVATE_CODE;
if (!CODE) { console.error('Set PRIVATE_CODE to the access code.'); process.exit(2); }
const MODE = process.env.MODE || 'dev';
const TOUCH = process.env.TOUCH === '1';
const SHOTS = process.env.SHOTS || path.join(HERE, '.shots');
const SCALE = Number(process.env.SCALE || 1);
const ONLY = process.env.ONLY || '';
const QUALITY = process.env.QUALITY || 'low';
fs.mkdirSync(SHOTS, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
function serve() {
  return http.createServer((req, res) => {
    let rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
}

const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = serve();
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const url = MODE === 'file'
  ? pathToFileURL(path.join(ROOT, 'dist/Private.html')).href + (TOUCH ? '?touch=1' : '')
  : `http://localhost:${port}/private/index.html${TOUCH ? '?touch=1' : ''}`;

// The page's 2D canvases stay off the (software) GPU here: with them on it, the
// headless browser's memory can balloon over a long run on a small machine.
const browser = await chromium.launch({
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
    '--autoplay-policy=no-user-gesture-required', '--disable-accelerated-2d-canvas'],
});
const ctx = await browser.newContext({
  viewport: TOUCH ? { width: 844, height: 390 } : { width: 1100, height: 640 },
  deviceScaleFactor: SCALE, hasTouch: TOUCH, isMobile: TOUCH,
});
await ctx.addInitScript((q) => {
  try {
    const s = JSON.parse(localStorage.getItem('private.settings') || '{}');
    if (!s.quality) localStorage.setItem('private.settings', JSON.stringify({ ...s, quality: q }));
  } catch (e) { /* storage blocked */ }
}, QUALITY);
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const shot = async (name) => {
  const file = path.join(SHOTS, `${TOUCH ? 'touch-' : ''}${name}.png`);
  // a frame can take a while in software rendering (an explosion right after a big scene change)
  await page.screenshot({ path: file, timeout: 120000 });
  console.log('  shot', path.relative(HERE, file));
};
const ev = (fn, arg) => page.evaluate(fn, arg);
const step = async (label, fn) => {
  if (ONLY && !label.startsWith(ONLY) && label !== 'unlock' && label !== 'start') return;
  process.stdout.write(label + '\n');
  try { await fn(); } catch (e) { errors.push(label + ': ' + (e.stack || e.message)); console.log('  FAILED', e.message); }
};

// helper installed in the page: aim the player at a world point
const aimAt = (p) => ev(([x, y, z]) => {
  const pl = window.__vg3d.G.player;
  const dx = x - pl.pos.x, dz = z - pl.pos.z, dy = y - (pl.pos.y + 1.62);
  pl.yaw = Math.atan2(-dx, -dz);
  pl.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}, p);

await page.goto(url);

await step('unlock', async () => {
  await page.waitForSelector('.screen-lock.on', { timeout: 10000 });
  await shot('01-lock');
  for (const d of '000000') await page.keyboard.press(d);
  await sleep(300);
  const denied = await ev(() => document.querySelector('.screen-lock').classList.contains('denied'));
  if (!denied) throw new Error('wrong code was not rejected');
  await sleep(700);
  for (const d of CODE) await page.keyboard.press(d);

  // a fresh browser has no accounts, so the sign up form comes up
  await page.waitForSelector('.screen-account.on', { timeout: 15000 });
  await sleep(300);
  await shot('02a-signup');
  // sign up: name, Gmail, password, confirm. Log in: name or Gmail, password.
  const fill = async (name, pw, confirm, gmail) => {
    await page.locator('.screen-account .acc-in-name').fill(name);
    if (gmail != null) await page.locator('.screen-account .acc-in-mail').fill(gmail);
    await page.locator('.screen-account .acc-in-pass').fill(pw);
    if (confirm != null) await page.locator('.screen-account .acc-in-conf').fill(confirm);
    await ev(() => document.querySelector('.screen-account .acc-submit').click());
    await sleep(350);
  };
  const GMAIL = 'tester.vg3d@gmail.com';
  const onAccount = () => ev(() => document.querySelector('.screen-account').classList.contains('on'));
  await fill('ab', 'test1234', 'test1234', GMAIL);
  if (!(await onAccount())) throw new Error('a 2 letter name was accepted');
  await fill('Tester', 'test1234', 'test1234', 'tester@yahoo.com');
  if (!(await onAccount())) throw new Error('a non-Gmail address was accepted');
  await fill('Tester', 'test1234', 'nope1234', GMAIL);
  if (!(await onAccount())) throw new Error('mismatched passwords were accepted');
  await shot('02b-signup-error');
  await fill('Tester', 'test1234', 'test1234', GMAIL);
  await page.waitForFunction(() => window.__vg3d && window.__vg3d.state === 'menu', null, { timeout: 30000 });
  const stored = await ev(() => localStorage.getItem('private.accounts') || '');
  if (!stored.includes('Tester')) throw new Error('the account was not saved');
  if (stored.includes('test1234')) throw new Error('the password was stored as plain text');
  if (stored.includes(GMAIL)) throw new Error('the Gmail address was stored as plain text');
  await sleep(1500);
  await shot('02-menu');

  // log out, get refused with a wrong password, then log back in
  await ev(() => document.querySelector('.menu-profile .pbtn').click());
  await page.waitForSelector('.screen-account.on');
  await fill('tester', 'wrong-one');
  if (!(await onAccount())) throw new Error('a wrong password was accepted');
  await shot('02c-login-error');
  // a second account can't reuse the same Gmail
  await ev(() => document.querySelectorAll('.screen-account .acc-tab')[1].click());
  await fill('Other', 'test1234', 'test1234', GMAIL);
  if (!(await onAccount())) throw new Error('a Gmail was used twice');
  await ev(() => document.querySelectorAll('.screen-account .acc-tab')[0].click());
  // log in with the Gmail address instead of the name
  await fill(GMAIL.toUpperCase(), 'test1234');
  await page.waitForFunction(() => document.querySelector('.screen-menu').classList.contains('on'), null, { timeout: 15000 });
  await sleep(300);
});

await step('settings', async () => {
  await ev(() => document.querySelector('.screen-menu .pbtn-steel').click());
  await sleep(400);
  await shot('03-settings');
  await ev(() => document.querySelector('.screen-settings .panel-back').click());
  await sleep(200);
});

const me = () => ev(() => {
  const d = JSON.parse(localStorage.getItem('private.accounts') || '{}');
  return d.users && d.current ? d.users[d.current] : null;
});

await step('armory', async () => {
  await ev(() => document.querySelector('.screen-menu .menu-armory').click());
  await page.waitForFunction(() => window.__vg3d.state === 'armory', null, { timeout: 15000 });
  await sleep(1500);
  await shot('03b-armory');
  // a new player has no coins, so the upgrade is refused
  await ev(() => document.querySelector('.arm-up').click());
  await sleep(250);
  let u = await me();
  if ((u.stars && u.stars.smg || 1) !== 1) throw new Error('upgraded with no coins');
  // with coins: SMG to 2 stars, then 3
  await ev(() => window.__vg3d.coins(1000));
  await ev(() => document.querySelector('.arm-up').click());
  await sleep(300);
  await ev(() => document.querySelector('.arm-up').click());
  await sleep(500);
  await shot('03c-armory-smg-3-stars');
  u = await me();
  if (u.stars.smg !== 3) throw new Error('SMG should be 3 stars, is ' + u.stars.smg);
  if (u.coins !== 1000 - 150 - 400) throw new Error('coins should be 450, are ' + u.coins);
  // a fourth star is not possible
  await ev(() => document.querySelector('.arm-up').click());
  await sleep(250);
  u = await me();
  if (u.stars.smg !== 3 || u.coins !== 450) throw new Error('upgraded past 3 stars');
  // the soldier swaps to whatever gun is picked
  for (const want of ['sniper', 'flamethrower', 'shotgun', 'voxelgun']) {
    await ev((id) => document.querySelector(`.arm-gun[data-gun="${id}"]`).click(), want);
    await sleep(700);
    const shown = await ev(() => {
      const A = window.__vg3d.G.armory;
      return Object.entries(A.guns).filter(([, m]) => m.g.visible).map(([id]) => id);
    });
    if (shown.length !== 1 || shown[0] !== want) throw new Error('soldier holds ' + shown + ', wanted ' + want);
    if (want === 'sniper') await shot('03d-armory-sniper');
    if (want === 'shotgun') await shot('03e-armory-shotgun');
  }
  // every card says which slot its gun goes in, and has a rarity
  const tags = await ev(() => document.querySelectorAll('.arm-gun .arm-tag').length);
  const cards = await ev(() => document.querySelectorAll('.arm-gun').length);
  if (!cards || tags !== cards) throw new Error('slot tags missing: ' + tags + ' of ' + cards);
  const rar = await ev(() => Object.fromEntries([...document.querySelectorAll('.arm-gun')].map((b) => [b.dataset.gun, b.dataset.rarity])));
  for (const id of ['smg', 'shotgun', 'voxelgun', 'revolver', 'knife', 'flamethrower', 'sniper', 'flaregun']) {
    if (rar[id] !== 'COMMON') throw new Error(id + ' should be COMMON, is ' + rar[id]);
  }
  const ownedIds = await ev(() => [...document.querySelectorAll('.arm-gun')].map((b) => b.dataset.gun).join());
  if (ownedIds !== 'smg,shotgun,voxelgun,revolver,knife,flamethrower,sniper,flaregun') throw new Error('available guns: ' + ownedIds);
  // the Gun Shop sells the Assault Rifle for 300 coins
  await ev(() => document.querySelectorAll('.arm-tab')[1].click());
  await sleep(700);
  await shot('03f-gun-shop');
  const shopIds = await ev(() => [...document.querySelectorAll('.arm-gun')].map((b) => b.dataset.gun));
  if (shopIds.join() !== 'assault,combat,ak,swat,fastdeath,shovel,pickaxe,bow,hydra') throw new Error('shop shows ' + shopIds);
  const shopRar = await ev(() => [...document.querySelectorAll('.arm-gun')].map((b) => b.dataset.rarity).join());
  if (shopRar !== 'UNCOMMON,UNCOMMON,RARE,RARE,RARE,UNCOMMON,UNCOMMON,UNCOMMON,RARE') throw new Error('shop rarities: ' + shopRar);
  const locks = await ev(() => [...document.querySelectorAll('.arm-gun')].map((b) => (b.classList.contains('locked') ? 1 : 0)).join(''));
  if (locks !== '011111111') throw new Error('at level 1 only the assault rifle should be unlocked in the shop: ' + locks);
  // the Battle Shovel sits in the shop locked until level 2: it can't be bought yet, even with the coins
  const shovelLocked = await ev(() => document.querySelector('.arm-gun[data-gun="shovel"]').classList.contains('locked'));
  if (!shovelLocked) throw new Error('battle shovel is not locked at level 1');
  await ev(() => document.querySelector('.arm-gun[data-gun="shovel"]').click());
  await sleep(600);
  await ev(() => document.querySelector('.arm-up').click());
  await sleep(300);
  await shot('03f2-shop-shovel-locked');
  u = await me();
  if ((u.owned && u.owned.shovel) || u.coins !== 450) throw new Error('a locked shovel was bought: coins ' + u.coins);
  await ev(() => document.querySelector('.arm-gun[data-gun="assault"]').click());
  await sleep(500);
  await ev(() => document.querySelector('.arm-up').click());
  await sleep(500);
  u = await me();
  if (!(u.owned && u.owned.assault)) throw new Error('assault rifle not bought');
  if (u.coins !== 450 - 300) throw new Error('coins after buying should be 150, are ' + u.coins);
  if (u.equipped.PRIMARY !== 'assault') throw new Error('bought rifle not equipped');
  await shot('03g-bought-assault');
  // equip the shotgun as the primary instead
  await ev(() => document.querySelector('.arm-gun[data-gun="shotgun"]').click());
  await sleep(500);
  await ev(() => document.querySelector('.arm-equip').click());
  await sleep(300);
  u = await me();
  if (u.equipped.PRIMARY !== 'shotgun') throw new Error('shotgun not equipped, primary is ' + u.equipped.PRIMARY);
  // the gadgets: a grenade for the Throwable slot and a medkit for the Tool slot
  await ev(() => document.querySelectorAll('.arm-tab')[2].click());
  await sleep(700);
  const gad = await ev(() => [...document.querySelectorAll('.arm-gun')].map((b) => b.dataset.gun + ':' + b.dataset.rarity).join());
  if (gad !== 'grenade:COMMON,medkit:COMMON') throw new Error('gadgets tab shows ' + gad);
  await shot('03h-gadgets-grenade');
  // gadgets upgrade like guns: the grenade to 2 stars for 150 coins
  await ev(() => document.querySelector('.arm-up').click());
  await sleep(500);
  u = await me();
  if (u.stars.grenade !== 2 || u.coins !== 0) throw new Error('grenade upgrade wrong: stars ' + u.stars.grenade + ', coins ' + u.coins);
  const gStars = await ev(() => document.querySelectorAll('.arm-gun[data-gun="grenade"] .arm-mini canvas').length);
  if (gStars !== 3) throw new Error('gadget cards should show 3 stars, grenade shows ' + gStars);
  await shot('03h2-grenade-2-stars');
  await ev(() => document.querySelector('.arm-gun[data-gun="medkit"]').click());
  await sleep(700);
  const held = await ev(() => Object.entries(window.__vg3d.G.armory.guns).filter(([, m]) => m.g.visible).map(([id]) => id).join());
  if (held !== 'medkit') throw new Error('soldier holds ' + held + ', wanted medkit');
  await shot('03i-gadgets-medkit');
  await ev(() => document.querySelector('.arm-equip').click());
  await sleep(300);
  u = await me();
  if (u.gadgets.THROWABLE !== 'grenade' || u.gadgets.TOOL !== 'medkit') throw new Error('gadget loadout: ' + JSON.stringify(u.gadgets));
  await ev(() => document.querySelectorAll('.arm-tab')[0].click());
  await sleep(300);
  await ev(() => document.querySelector('.arm-back').click());
  await page.waitForFunction(() => window.__vg3d.state === 'menu');
  await sleep(300);
});

await step('start', async () => {
  await ev(() => document.querySelector('.screen-menu .pbtn-orange').click());
  await page.waitForFunction(() => window.__vg3d.state === 'playing');
  await ev(() => { window.__vg3d.god(true); });
  const prim = await ev(() => { const W = window.__vg3d.G.weapons; return { id: W.defs[0].id, pellets: W.defs[0].pellets, mag: W.state[0].mag }; });
  if (!ONLY && (prim.id !== 'shotgun' || prim.pellets !== 8 || prim.mag !== 6)) throw new Error('equipped shotgun not used in game: ' + JSON.stringify(prim));
  // levels: enough XP for one level pays 100 coins
  const lv = await ev(() => {
    const d = () => JSON.parse(localStorage.getItem('private.accounts')).users.tester;
    const before = d();
    window.__vg3d.xp(300 + 150 * ((before.level || 1) - 1));
    const after = d();
    const H = window.__vg3d.G.hud;
    return { from: before.level || 1, to: after.level, coins: after.coins - (before.coins || 0), popup: H.lvlUpT > 0 || H.popQueue.length > 0, unlocked: H.lvlUpEl.dataset.unlocked };
  });
  if (!ONLY && (lv.to !== lv.from + 1 || lv.coins !== 100 || !lv.popup)) throw new Error('level up wrong: ' + JSON.stringify(lv));
  if (!ONLY && lv.to === 2 && lv.unlocked !== 'combat,shovel,pickaxe,bow') throw new Error('level 2 unlocked ' + lv.unlocked);
  const hud = await ev(() => { const P = window.__vg3d.G; return { armor: P.player.armor, max: P.player.maxArmor, bar: P.hud.armorFill.style.width }; });
  if (hud.armor !== 100 || hud.max !== 100 || parseFloat(hud.bar) !== 100) throw new Error('armor does not start full: ' + JSON.stringify(hud));
  // no tree inside the walls
  const badTrees = await ev(() => window.__vg3d.G.map.trees.filter((t) => Math.max(Math.abs(t.x), Math.abs(t.z)) - t.half < 31.2).length);
  if (badTrees) throw new Error(badTrees + ' trees inside or touching the walls');
  await sleep(1500);
  await shot('04-play');
});

await step('shovel', async () => {
  // level 2 unlocked the Battle Shovel: equip it in the Armory and take it into a game
  await ev(() => window.__vg3d.quitToMenu());
  await page.waitForFunction(() => window.__vg3d.state === 'menu');
  // quitting a game shows what it earned on the menu straight away
  const badge = await ev(() => { const U = window.__vg3d.G.armory.ui; return { coins: U.profileCoins.text.split('|')[0], level: U.profileLevel.text.split('|')[0] }; });
  const mine = await me();
  if (badge.coins !== String(mine.coins) || badge.level !== 'LV ' + mine.level) throw new Error('menu shows ' + JSON.stringify(badge) + ', account has ' + mine.coins + ' coins, level ' + mine.level);
  await ev(() => document.querySelector('.screen-menu .menu-armory').click());
  await page.waitForFunction(() => window.__vg3d.state === 'armory', null, { timeout: 15000 });
  await ev(() => document.querySelectorAll('.arm-tab')[1].click());
  await sleep(500);
  const card = await ev(() => { const b = document.querySelector('.arm-gun[data-gun="shovel"]'); return b && { locked: b.classList.contains('locked'), rarity: b.dataset.rarity }; });
  if (!card || card.locked) throw new Error('battle shovel still locked at level 2: ' + JSON.stringify(card));
  // level 2 lets you buy it for 200 coins
  await ev(() => window.__vg3d.coins(150));
  const before = (await me()).coins;
  await ev(() => document.querySelector('.arm-gun[data-gun="shovel"]').click());
  await sleep(500);
  await ev(() => document.querySelector('.arm-up').click());
  await sleep(800);
  await shot('03j-armory-shovel');
  const u = await me();
  if (!(u.owned && u.owned.shovel)) throw new Error('battle shovel not bought');
  if (u.coins !== before - 200) throw new Error('battle shovel should cost 200: ' + before + ' -> ' + u.coins);
  if (u.equipped.MELEE !== 'shovel') throw new Error('shovel not equipped, melee is ' + u.equipped.MELEE);
  await ev(() => document.querySelector('.arm-back').click());
  await page.waitForFunction(() => window.__vg3d.state === 'menu');
  await ev(() => document.querySelector('.screen-menu .menu-play').click());
  await page.waitForFunction(() => window.__vg3d.state === 'playing');
  await ev(() => {
    const P = window.__vg3d;
    P.god(true);
    P.G.arena.stop();
    P.G.zombies.clear();
    P.G.zombies.frozen = true;
    P.G.player.pos.set(0, 0, 6);
    P.G.player.yaw = 0; P.G.player.pitch = 0;
    // two zombies close together, right in front
    window.__pair = [P.spawn('normal', -0.35, 4.3), P.spawn('normal', 0.45, 4.0)];
    for (const z of window.__pair) z.yaw = 0;
    window.__pairHp = window.__pair.map((z) => z.hp);
    P.select(2);
  });
  await page.waitForFunction(() => { const W = window.__vg3d.G.weapons; return W.index === 2 && W.pending < 0; }, null, { timeout: 30000 });
  const melee = await ev(() => window.__vg3d.G.weapons.def.id);
  if (melee !== 'shovel') throw new Error('melee slot holds ' + melee);
  await aimAt([0.05, 1.1, 4.1]);
  await ev(() => { window.__vg3d.G.input.fireHeld = true; });
  await page.waitForFunction(() => window.__vg3d.G.weapons.swingT > 0.3, null, { timeout: 30000 });
  await shot('16-shovel-chop');
  await ev(() => { window.__vg3d.G.input.fireHeld = false; });
  await page.waitForFunction(() => window.__vg3d.G.weapons.meleePending < 0, null, { timeout: 30000 });
  const hit = await ev(() => window.__pair.map((z, i) => window.__pairHp[i] - (z.alive ? z.hp : 0)));
  console.log('    shovel damage to the two zombies:', hit.map(Math.round).join(', '));
  if (!(hit[0] > 0 && hit[1] > 0)) throw new Error('one chop should hit both zombies: ' + hit);
});

await step('gadgets', async () => {
  // armor takes the damage before health does
  const ar = await ev(() => {
    const p = window.__vg3d.G.player;
    p.godMode = false; p.health = 100; p.armor = 100;
    p.damage(30, null);
    const a1 = [p.armor, p.health];
    p.damage(90, null);
    const a2 = [p.armor, p.health];
    p.godMode = true; p.health = 100; p.armor = 60;
    return { a1, a2 };
  });
  if (ar.a1.join() !== '70,100' || ar.a2.join() !== '0,80') throw new Error('armor did not soak damage first: ' + JSON.stringify(ar));
  // the 2-star grenade from the Armory, and the 1-star medkit
  const defs = await ev(() => window.__vg3d.G.gadgets.defs.map((d) => ({ id: d.id, stars: d.stars, damage: d.damage, radius: d.radius, heal: d.heal, cd: d.cooldown })));
  if (defs[0].stars !== 2 || defs[0].damage !== 175 || defs[0].radius !== 5) throw new Error('upgraded grenade not used in game: ' + JSON.stringify(defs[0]));
  if (defs[1].stars !== 1 || defs[1].heal !== 50 || defs[1].cd !== 25) throw new Error('medkit stats wrong: ' + JSON.stringify(defs[1]));
  // the medkit: refused at full health, heals 50, then recharges
  const med = await ev(() => {
    const P = window.__vg3d, p = P.G.player, g = P.G.gadgets;
    p.health = 100;
    const full = P.gadget(1), cdFull = g.cd[1];
    p.health = 40;
    const used = P.gadget(1), hp = p.health, cd = g.cd[1];
    const again = P.gadget(1);
    return { full, cdFull, used, hp, cd, again };
  });
  if (med.full || med.cdFull !== 0 || !med.used || med.hp !== 90 || med.cd !== 25 || med.again) throw new Error('medkit wrong: ' + JSON.stringify(med));
  // the grenade: thrown at a tank, it blows up and hurts it, then recharges
  await ev(() => {
    const P = window.__vg3d;
    P.G.zombies.clear();
    P.G.player.pos.set(0, 0, 6);
    window.__gz = P.spawn('tank', 0, -1);
    window.__gzHp = window.__gz.hp;
  });
  await aimAt([0, 1.2, -1]);
  const thrown = await ev(() => window.__vg3d.gadget(0));
  if (!thrown) throw new Error('grenade was not thrown');
  await page.waitForFunction(() => window.__vg3d.G.gadgets.live.length === 0, null, { timeout: 60000 });
  await sleep(300);
  await shot('17-grenade');
  const gr = await ev(() => ({ lost: window.__gzHp - window.__gz.hp, cd: window.__vg3d.G.gadgets.cd[0], again: window.__vg3d.gadget(0) }));
  console.log('    grenade took', Math.round(gr.lost), 'health off the tank');
  if (!(gr.lost > 0) || !(gr.cd > 0) || gr.again) throw new Error('grenade wrong: ' + JSON.stringify(gr));
  await shot('18-gadgets-recharging');
  await ev(() => { const P = window.__vg3d; P.G.zombies.clear(); P.G.zombies.frozen = false; P.G.player.health = 100; });
});

await step('newguns', async () => {
  // try the new guns in a game: carry them straight away (the Armory flow is tested above)
  await ev(() => {
    const P = window.__vg3d, G = P.G;
    P.god(true);
    G.arena.stop();
    G.zombies.clear();
    G.zombies.frozen = true;
    G.player.pos.set(0, 0, 6);
    G.player.yaw = 0; G.player.pitch = 0;
    G.weapons.reset({ PRIMARY: 'ak', BACKUP: 'revolver', MELEE: 'pickaxe', SPECIAL: 'flamethrower', SNIPER: 'bow', HEAVY: 'hydra' }, { pickaxe: 3 });
    window.__fireballs = 0;
    const W = G.weapons, orig = W._fireFireball.bind(W);
    W._fireFireball = (w, k) => { window.__fireballs++; orig(w, k); };
  });
  const look = await ev(() => {
    const W = window.__vg3d.G.weapons;
    return { revolverMag: W.state[1].mag, pickColor: W.models.pickaxe.skin[0][0].material.color.getHexString(), icon: document.querySelectorAll('.hud-slot')[2].dataset.icon };
  });
  if (look.revolverMag !== 6) throw new Error('revolver should hold 6, holds ' + look.revolverMag);
  if (look.pickColor !== '4ff0e8' || look.icon !== 'pickaxe_diamond') throw new Error('3-star pickaxe should be diamond: ' + JSON.stringify(look));
  // the Hydra: one pull fires three fireballs and uses one round
  await ev(() => { const P = window.__vg3d; window.__hz = P.spawn('tank', 0, -3); window.__hzHp = window.__hz.hp; P.select(5); });
  await page.waitForFunction(() => { const W = window.__vg3d.G.weapons; return W.index === 5 && W.pending < 0; }, null, { timeout: 30000 });
  await aimAt([0, 1.4, -3]);
  await ev(() => { window.__vg3d.G.input.fireHeld = true; });
  await page.waitForFunction(() => window.__vg3d.G.weapons.state[5].mag < 6, null, { timeout: 30000 });
  await ev(() => { window.__vg3d.G.input.fireHeld = false; });
  await page.waitForFunction(() => window.__vg3d.G.weapons.burstLeft === 0 && window.__fireballs >= 3, null, { timeout: 30000 });
  await shot('20-hydra');
  await page.waitForFunction(() => window.__vg3d.G.weapons.fireballs.length === 0, null, { timeout: 60000 });
  const hy = await ev(() => ({ mag: window.__vg3d.G.weapons.state[5].mag, balls: window.__fireballs, lost: window.__hzHp - window.__hz.hp }));
  console.log('    hydra: ' + hy.balls + ' fireballs for one round, tank lost ' + Math.round(hy.lost));
  if (hy.mag !== 5 || hy.balls !== 3 || !(hy.lost > 0)) throw new Error('hydra burst wrong: ' + JSON.stringify(hy));
  // the Hunger Bow: hold to draw, let go to shoot; it never reloads
  await ev(() => { const P = window.__vg3d; P.G.zombies.clear(); window.__bz = P.spawn('normal', 0, 0); window.__bz.yaw = 0; window.__bzHp = window.__bz.hp; P.select(4); });
  await page.waitForFunction(() => { const W = window.__vg3d.G.weapons; return W.index === 4 && W.pending < 0; }, null, { timeout: 30000 });
  await aimAt([0, 1.0, 0]);
  await ev(() => { window.__vg3d.G.input.fireHeld = true; });
  await page.waitForFunction(() => window.__vg3d.G.weapons.drawT >= 1, null, { timeout: 30000 });
  await shot('21-bow-drawn');
  await ev(() => { window.__vg3d.G.input.fireHeld = false; });
  await page.waitForFunction(() => !window.__bz.alive || window.__bz.hp < window.__bzHp, null, { timeout: 30000 });
  const bw = await ev(() => { const W = window.__vg3d.G.weapons; return { mag: W.state[4].mag, reloading: W.reloading, lost: window.__bzHp - (window.__bz.alive ? window.__bz.hp : 0) }; });
  console.log('    bow: a full draw took ' + Math.round(bw.lost) + ' health');
  if (bw.mag !== Infinity || bw.reloading || !(bw.lost > 0)) throw new Error('bow wrong: ' + JSON.stringify(bw));
  // the diamond Pickaxe in hand
  await ev(() => { const P = window.__vg3d; P.G.zombies.clear(); P.select(2); });
  await page.waitForFunction(() => { const W = window.__vg3d.G.weapons; return W.index === 2 && W.pending < 0; }, null, { timeout: 30000 });
  await sleep(500);
  await shot('22-pickaxe-diamond');
  await ev(() => { window.__vg3d.select(0); window.__vg3d.G.zombies.frozen = false; });
});

if (TOUCH) await step('layout', async () => {
  // no on-screen control may overlap another, on any of these phone screens
  // (the game went fullscreen when it started on a touch screen; leave that to resize)
  await ev(() => document.fullscreenElement && document.exitFullscreen().catch(() => {}));
  await sleep(300);
  for (const [w, h] of [[568, 320], [640, 360], [667, 375], [740, 360], [780, 360], [844, 390], [915, 412], [960, 540], [1024, 600], [1280, 720]]) {
    await page.setViewportSize({ width: w, height: h });
    await sleep(400);
    const rects = await ev(() => {
      const H = window.__vg3d.G.hud;
      H.aimBtn.classList.remove('off');
      H.reloadBtn.classList.remove('off');
      const items = {
        fire: H.fireBtn, jump: H.jumpBtn, reload: H.reloadBtn, aim: H.aimBtn, ammo: H.ammoEl, stick: H.stickZone, xp: H.xpEl,
        armor: H.armorEl, grenade: H.gadgets[0].b, medkit: H.gadgets[1].b,
        topright: document.querySelector('.hud-tr'), hp: document.querySelector('.hud-hp'),
        wave: document.querySelector('.hud-mid'), name: document.querySelector('.hud-wname'),
      };
      H.slots.forEach((b, i) => { items['slot' + (i + 1)] = b; });
      const out = {};
      for (const [k, e] of Object.entries(items)) { const b = e.getBoundingClientRect(); out[k] = [b.left, b.top, b.right, b.bottom]; }
      return out;
    });
    const keys = Object.keys(rects), bad = [];
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const a = rects[keys[i]], b = rects[keys[j]];
      if (a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1) bad.push(keys[i] + '+' + keys[j]);
    }
    for (const k of keys) { const a = rects[k]; if (a[0] < -1 || a[1] < -1 || a[2] > w + 1 || a[3] > h + 1) bad.push(k + ' off screen'); }
    console.log(`    ${w}x${h}: ${bad.length ? 'OVERLAP ' + bad.join(', ') : 'nothing overlaps'}`);
    if (bad.length) errors.push(`layout ${w}x${h}: ${bad.join(', ')}`);
    if (w === 667) await shot('04b-layout-667x375');
    if (w === 568) await shot('04c-layout-568x320');
    // the menu and the Armory, laid over the game for measuring
    const ARM = ['.arm-back', '.arm-panel', '.arm-coins-float', '.arm-buttons'];
    for (const [screen, sel, tab] of [['menu', ['.menu-profile', '.menu-top', '.menu-play', '.menu-armory', '.menu-settings', '.menu-ver']],
      ['armory', ARM, 'owned'], ['armory', ARM, 'shop'], ['armory', ARM, 'gadgets']]) {
      const r2 = await ev(([name, list, tab]) => {
        const P = window.__vg3d;
        if (name === 'armory') { const A = P.G.armory; A.tab = tab; A.refresh(); }
        P.G.armory.ui.show(name);
        const out = {};
        for (const q of list) { const b = document.querySelector('.screen-' + name + ' ' + q).getBoundingClientRect(); out[q] = [b.left, b.top, b.right, b.bottom]; }
        if (name === 'armory') {
          // the gun cards must not be squashed, and the tab names must fit
          const g = document.querySelector('.arm-guns').getBoundingClientRect();
          out.guns = g.height;
          out.tabs = [...document.querySelectorAll('.arm-tab')].every((t) => t.scrollWidth <= t.clientWidth + 1);
        }
        return out;
      }, [screen, sel, tab]);
      const extra = {};
      for (const k of ['guns', 'tabs']) if (k in r2) { extra[k] = r2[k]; delete r2[k]; }
      const k2 = Object.keys(r2), bad2 = [];
      for (let i = 0; i < k2.length; i++) for (let j = i + 1; j < k2.length; j++) {
        if (k2[i] === '.arm-panel' && k2[j] === '.arm-buttons') {
          // the buttons belong inside the panel: check they are not scrolled out of it
          const p = r2[k2[i]], b = r2[k2[j]];
          if (b[3] > p[3] + 1) bad2.push('.arm-buttons below the panel');
          continue;
        }
        const a = r2[k2[i]], b = r2[k2[j]];
        if (a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1) bad2.push(k2[i] + '+' + k2[j]);
      }
      for (const k of k2) { const a = r2[k]; if (a[0] < -1 || a[1] < -1 || a[2] > w + 1 || a[3] > h + 1) bad2.push(k + ' off screen'); }
      if ('guns' in extra && extra.guns < 40) bad2.push('gun cards squashed to ' + Math.round(extra.guns) + 'px');
      if ('tabs' in extra && !extra.tabs) bad2.push('tab names do not fit');
      const label = screen + (tab ? '/' + tab : '');
      if (bad2.length) { errors.push(`${label} ${w}x${h}: ${bad2.join(', ')}`); console.log(`    ${label} ${w}x${h}: OVERLAP ${bad2.join(', ')}`); }
      if (w === 667 || w === 568) await shot(`04d-${screen}${tab ? '-' + tab : ''}-${w}x${h}`);
    }
    await ev(() => { const A = window.__vg3d.G.armory; A.tab = 'owned'; A.ui.show(null); });
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(300);
  await ev(() => window.__vg3d.G.hud.selectWeapon(window.__vg3d.G.weapons.index));
});

if (TOUCH) await step('slot-taps', async () => {
  // tapping the weapon bar with a finger switches guns and never grabs the stick
  await ev(() => {
    window.__stickHits = 0;
    window.__vg3d.G.hud.stickZone.addEventListener('pointerdown', () => { window.__stickHits++; });
  });
  for (const i of [1, 0, 1, 2, 0]) {
    const box = await page.locator('.hud-slot').nth(i).boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(600);
    const st = await ev(() => {
      const W = window.__vg3d.G.weapons;
      return { idx: W.pending >= 0 ? W.pending : W.index, stickHits: window.__stickHits };
    });
    if (st.idx !== i) throw new Error(`tapping slot ${i + 1} gave weapon ${st.idx + 1}`);
    if (st.stickHits) throw new Error('the joystick grabbed a weapon tap');
  }
  console.log('    slot taps: weapons switch, joystick untouched');
});

await step('zombies', async () => {
  await ev(() => {
    const P = window.__vg3d;
    P.G.arena.stop();
    P.G.zombies.clear();
    P.G.zombies.frozen = true;
    P.G.player.pos.set(0, 0, 6);
    const types = P.types;
    types.forEach((t, i) => {
      const x = (i - (types.length - 1) / 2) * 2.3;
      const z = P.spawn(t, x, -3);
      z.yaw = 0;
      if (t === 'pigeon') { z.y = 1.6; z.rig.root.position.y = 1.6; }
    });
  });
  await aimAt([0, 1.1, -3]);
  await ev(() => { window.__vg3d.G.player.pitch = -0.08; });
  await sleep(800);
  await shot('05-zombie-lineup');
  // the red hit flash
  await ev(() => { for (const z of window.__vg3d.G.zombies.list) z.flash = 5; });
  await sleep(300);
  await shot('06-zombie-flash');
  await ev(() => { for (const z of window.__vg3d.G.zombies.list) z.flash = 0; });
  // close-ups of the bigger ones
  for (const [type, d] of [['tank', 5], ['spider', 3.2], ['slug', 3.4], ['pigeon', 2.2], ['crawler', 2.6]]) {
    const pos = await ev((t) => { const z = window.__vg3d.G.zombies.list.find((q) => q.type === t); return [z.x, z.y + (t === 'tank' ? 1.5 : t === 'pigeon' ? 0 : 0.5), z.z]; }, type);
    await ev(([x, zz, dist]) => { window.__vg3d.G.player.pos.set(x + 0.01, 0, zz + dist); }, [pos[0], pos[2], d]);
    await aimAt(pos);
    await sleep(500);
    await shot('07-close-' + type);
  }
});

await step('deaths', async () => {
  await ev(() => { window.__vg3d.G.player.pos.set(0, 0, 6); });
  await aimAt([0, 1.1, -3]);
  await ev(() => { window.__vg3d.G.player.pitch = -0.1; });
  await ev(() => {
    const Z = window.__vg3d.G.zombies;
    for (const z of Z.list) Z.damage(z, 99999, { dir: { x: 0, z: -1 }, point: { x: z.x, y: z.y + 1, z: z.z } });
  });
  await sleep(250);
  await shot('08-death-early');
  await sleep(900);
  await shot('09-death-down');
  const dead = await ev(() => window.__vg3d.G.zombies.list.filter((z) => !z.alive).length);
  if (dead < 8) throw new Error('only ' + dead + ' zombies died');
  // bodies sink away after a few seconds of game time (slow software GL runs slower than real time)
  try {
    await page.waitForFunction(() => window.__vg3d.G.zombies.list.length === 0, null, { timeout: 120000 });
  } catch (e) {
    const left = await ev(() => window.__vg3d.G.zombies.list.map((z) => z.type + ':' + z.deathT.toFixed(2)).join(' '));
    throw new Error('bodies never cleaned up: ' + left);
  }
});

await step('weapons', async () => {
  await ev(() => {
    const P = window.__vg3d;
    P.G.zombies.frozen = false;
    P.G.player.pos.set(0, 0, 6);
    for (let i = 0; i < 5; i++) P.spawn('normal', -4 + i * 2, -6);
  });
  const ids = await ev(() => window.__vg3d.G.weapons.defs.map((d) => d.id));
  for (let i = 0; i < ids.length; i++) {
    await ev((k) => window.__vg3d.select(k), i);
    await sleep(600);
    await aimAt([0, 1.0, -6]);
    await ev(() => { window.__vg3d.G.input.fireHeld = true; });
    await sleep(i === 5 ? 200 : 450);
    await shot(`10-weapon-${i + 1}-${ids[i]}`);
    await sleep(500);
    await ev(() => { window.__vg3d.G.input.fireHeld = false; });
    const st = await ev(() => { const w = window.__vg3d.G.weapons; return { idx: w.index, mag: w.state[w.index].mag, id: w.def.id }; });
    if (st.id !== ids[i]) throw new Error(`expected ${ids[i]} got ${st.id}`);
    console.log('   ', st.id, 'mag', typeof st.mag === 'number' ? Math.round(st.mag) : st.mag);
  }
  await sleep(1200);
  await shot('11-after-flare');
  const kills = await ev(() => window.__vg3d.G.zombies.list.filter((z) => !z.alive).length);
  console.log('    dead after shooting:', kills);
});

await step('scope', async () => {
  await ev(() => { window.__vg3d.select(4); });
  await sleep(600);
  await ev(() => { window.__vg3d.G.weapons.aimToggle = true; window.__vg3d.G.input.press('noop'); });
  await sleep(900);
  await shot('12-scope');
  await ev(() => { window.__vg3d.G.weapons.aimToggle = false; });
});

await step('wave', async () => {
  await ev(() => {
    const P = window.__vg3d;
    P.G.zombies.clear();
    P.G.player.pos.set(0, 0, 5);
    P.G.player.yaw = 0; P.G.player.pitch = 0;
    P.G.arena.start();
    P.G.arena.running = true;
    P.wave(3);
    P.select(0);
  });
  await sleep(9000);
  await shot('13-wave3');
  const before = (await me()).coins || 0;
  await ev(() => {
    const P = window.__vg3d;
    P.G.player.armor = 50;
    P.G.arena.queue = [];
    for (const z of P.G.zombies.list) if (z.alive) P.G.zombies.damage(z, 99999, {});
  });
  await page.waitForFunction(() => window.__vg3d.G.arena.breakT > 0, null, { timeout: 30000 });
  const after = (await me()).coins || 0;
  const wave = await ev(() => window.__vg3d.G.arena.wave);
  if (after - before !== 20 + 5 * wave) throw new Error(`wave ${wave} paid ${after - before} coins`);
  const armor = await ev(() => window.__vg3d.G.player.armor);
  if (armor !== 75) throw new Error('clearing a wave should give 25 armor: 50 -> ' + armor);
  console.log(`    wave ${wave} cleared: +${after - before} coins`);
  await sleep(600);
  await shot('13b-wave-cleared');
  const st = await ev(() => ({ alive: window.__vg3d.G.zombies.alive, wave: window.__vg3d.G.arena.wave, hp: window.__vg3d.G.player.health }));
  console.log('   ', JSON.stringify(st));
});

await step('pause', async () => {
  await ev(() => window.__vg3d.pause());
  await sleep(300);
  await shot('14-pause');
  await ev(() => window.__vg3d.resume());
});

await step('secret', async () => {
  // the codepad beside the 07 gate: 25 hits with any gun break it, the gate opens and the waves stop
  const coins0 = (await me()).coins || 0;
  await ev(() => {
    const P = window.__vg3d;
    P.god(true);
    P.G.hud.clearPopups();
    P.G.weapons.reset();
    P.G.zombies.frozen = true;
    P.G.player.pos.set(7.1, 0, -16.5);
    P.select(0);
  });
  await page.waitForFunction(() => window.__vg3d.G.weapons.pending < 0, null, { timeout: 30000 });
  await aimAt([7.25, 1.6, -21.9]);
  await shot('16-codepad');
  await ev(() => { window.__vg3d.G.input.fireHeld = true; });
  const t0 = Date.now();
  while ((await ev(() => window.__vg3d.G.secret.state)) === 'idle') {
    if (Date.now() - t0 > 150000) throw new Error('the codepad never broke: ' + (await ev(() => window.__vg3d.G.secret.hits)) + ' hits');
    await aimAt([7.25, 1.6, -21.9]);
    await sleep(100);
  }
  await ev(() => { window.__vg3d.G.input.fireHeld = false; window.__vg3d.G.zombies.frozen = false; });
  const hits = await ev(() => window.__vg3d.G.secret.hits);
  if (hits !== 25) throw new Error('the codepad broke after ' + hits + ' hits');
  if (await ev(() => window.__vg3d.G.arena.running)) throw new Error('the waves did not stop');
  await page.waitForFunction(() => window.__vg3d.G.secret.state === 'open', null, { timeout: 90000 });
  const alive = await ev(() => window.__vg3d.G.zombies.alive);
  if (alive !== 0) throw new Error(alive + ' zombies still standing after the codepad broke');
  await ev(() => { const p = window.__vg3d.G.player; p.pos.set(0, 0, -12); p.yaw = 0; p.pitch = 0.05; });
  await sleep(600);
  await shot('17-gate-open');
  // through the gate: the trail in the rain
  await ev(() => { window.__vg3d.G.player.pos.set(0, 0, -23.6); });
  await page.waitForFunction(() => window.__vg3d.G.secret.state === 'trail', null, { timeout: 60000 });
  const OZ = await ev(() => window.__vg3d.G.secret.OZ);
  const Z = await ev(() => window.__vg3d.G.secret.Z);
  await sleep(2500);
  await shot('18-trail');
  // the clearing: the path round the circle, the lamppost and the log, the door beyond
  await ev((z) => { const p = window.__vg3d.G.player; p.pos.set(0, 0, z); p.yaw = 0; p.pitch = -0.05; }, OZ - 63);
  await sleep(1200);
  await shot('19-clearing');
  // the log wakes
  await ev((z) => { const p = window.__vg3d.G.player; p.pos.set(0, 0, z); p.yaw = 0; p.pitch = 0; }, OZ + Z.CLEAR_END + 2.8);
  await page.waitForFunction(() => window.__vg3d.G.secret.state === 'rise', null, { timeout: 30000 });
  if (!(await ev(() => window.__vg3d.G.secret.music.on || !window.__vg3d.G.secret.sound.ok))) throw new Error('no chase music');
  await page.waitForFunction(() => window.__vg3d.G.secret.riseT > 5.8, null, { timeout: 90000 });
  await shot('20-log-wakes');
  await page.waitForFunction(() => window.__vg3d.G.secret.state === 'chase', null, { timeout: 60000 });
  // through the eight rooms (god mode keeps it from catching us)
  for (let i = 0; i < Z.ROOMS; i++) {
    const z = OZ + Z.ROOM0 - (i + 0.5) * Z.ROOM_LEN;
    await ev((z) => { window.__vg3d.G.player.pos.set(0, 0, z); }, z);
    await page.waitForFunction((n) => window.__vg3d.G.secret.room === n, i + 1, { timeout: 30000 });
    if (i === 5) {
      await ev(() => { const p = window.__vg3d.G.player; p.yaw = Math.PI; p.pitch = 0.1; window.__vg3d.G.secret.monster.z = p.pos.z - window.__vg3d.G.secret.OZ + 7; });
      await sleep(700);
      await shot('21-chase');
      await ev(() => { const p = window.__vg3d.G.player; p.yaw = 0; p.pitch = 0; });
    }
  }
  // over the broken bridge: it follows and falls
  await ev((z) => { window.__vg3d.G.player.pos.set(0, 0, z); }, OZ + Z.LEDGE - 4.4);
  await page.waitForFunction(() => window.__vg3d.G.secret.state === 'bridge', null, { timeout: 30000 });
  await page.waitForFunction(() => window.__vg3d.G.secret.bridgeT > 3.1, null, { timeout: 90000 });
  await shot('22-bridge');
  await page.waitForFunction(() => window.__vg3d.G.secret.state === 'after', null, { timeout: 90000 });
  // the white door: 1000 coins and back to the arena
  await ev((z) => { const p = window.__vg3d.G.player; p.pos.set(0, 0, z); p.yaw = 0; p.pitch = 0.05; }, OZ + Z.WHITE_DOOR + 6);
  await sleep(1000);
  await shot('23-white-door');
  await ev((z) => { window.__vg3d.G.player.pos.set(0, 0, z); }, OZ + Z.WHITE_DOOR + 0.2);
  await page.waitForFunction(() => window.__vg3d.G.secret.done && window.__vg3d.G.secret.state === 'idle', null, { timeout: 60000 });
  await sleep(1200);
  await shot('24-secret-found');
  const coins1 = (await me()).coins || 0;
  const back = await ev(() => {
    const G = window.__vg3d.G;
    return {
      running: G.arena.running, z: G.player.pos.z, inWorld: G.secret.inWorld, gate: G.map.gate.door.scale.y,
      hangar: G.map.colliders.filter((c) => c.kind === 'hangar').length, mapBack: G.player.map === G.map && G.weapons.map === G.map,
    };
  });
  console.log(`    secret: ${hits} hits, +${coins1 - coins0} coins, ` + JSON.stringify(back));
  if (coins1 - coins0 !== 1000) throw new Error('the white door paid ' + (coins1 - coins0) + ' coins');
  if (!back.running || back.inWorld || back.z > 10 || back.z < 0 || back.gate !== 1 || back.hangar !== 1 || !back.mapBack) {
    throw new Error('not back in the arena properly: ' + JSON.stringify(back));
  }
});

await step('death', async () => {
  await ev(() => { window.__vg3d.god(false); window.__vg3d.G.player.damage(999, null); });
  // the game over panel comes up after a couple of seconds of game time
  await page.waitForFunction(() => window.__vg3d.state === 'over', null, { timeout: 60000 });
  await sleep(400);
  await shot('15-game-over');
});

await step('nosave', async () => {
  // a browser that blocks saving (a phone opening the downloaded file from its Files app):
  // coins and XP must still add up for the whole visit, and the game says it can't keep them
  const ctx2 = await browser.newContext({
    viewport: TOUCH ? { width: 844, height: 390 } : { width: 1100, height: 640 }, hasTouch: TOUCH, isMobile: TOUCH,
  });
  await ctx2.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); },
    });
  });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => errors.push('nosave pageerror: ' + (e.stack || e.message)));
  const ev2 = (fn, arg) => p2.evaluate(fn, arg);
  await p2.goto(url);
  await p2.waitForSelector('.screen-lock.on', { timeout: 10000 });
  for (const d of CODE) await p2.keyboard.press(d);
  await p2.waitForSelector('.screen-account.on', { timeout: 15000 });
  await p2.locator('.screen-account .acc-in-name').fill('Nosave');
  await p2.locator('.screen-account .acc-in-mail').fill('nosave.vg3d@gmail.com');
  await p2.locator('.screen-account .acc-in-pass').fill('test1234');
  await p2.locator('.screen-account .acc-in-conf').fill('test1234');
  await ev2(() => document.querySelector('.screen-account .acc-submit').click());
  await p2.waitForFunction(() => window.__vg3d && window.__vg3d.state === 'menu', null, { timeout: 60000 });
  await sleep(500);
  if (!(await ev2(() => !!document.querySelector('.menu-notice.on')))) throw new Error('no notice that saving is off');
  await p2.screenshot({ path: path.join(SHOTS, (TOUCH ? 'touch-' : '') + '19-saving-off.png'), timeout: 120000 });
  await ev2(() => document.querySelector('.notice-ok').click());
  await sleep(200);
  // play: kills give XP, clearing a wave gives coins
  await ev2(() => window.__vg3d.startGame());
  await p2.waitForFunction(() => window.__vg3d.state === 'playing');
  await ev2(() => {
    const P = window.__vg3d;
    P.god(true);
    P.G.arena.stop();
    P.G.arena.running = true;
    P.G.zombies.clear();
    for (let i = 0; i < 6; i++) P.spawn('normal', -3 + i, -4);
  });
  await ev2(() => { const Z = window.__vg3d.G.zombies; for (const z of Z.list) Z.damage(z, 99999, { dir: { x: 0, z: -1 } }); });
  const xp = await ev2(() => parseFloat(window.__vg3d.G.hud.xpFill.style.width) || 0);
  if (!(xp > 0)) throw new Error('kills gave no XP with saving blocked');
  await ev2(() => { const A = window.__vg3d.G.arena; A.wave = 1; A.queue = []; A.breakT = 0; });
  await p2.waitForFunction(() => window.__vg3d.G.arena.breakT > 0, null, { timeout: 60000 });
  await ev2(() => window.__vg3d.quitToMenu());
  await p2.waitForFunction(() => window.__vg3d.state === 'menu');
  const shown = await ev2(() => window.__vg3d.G.armory.ui.profileCoins.text.split('|')[0]);
  console.log('    saving blocked: XP bar at ' + xp + '%, menu shows ' + shown + ' coins');
  if (shown !== '25') throw new Error('clearing wave 1 should show 25 coins on the menu, shows ' + shown);
  await ctx2.close();
});

const fps = await ev(() => {
  return new Promise((res) => {
    let n = 0; const t0 = performance.now();
    const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(Math.round(n / ((performance.now() - t0) / 1000))); };
    requestAnimationFrame(f);
  });
});
console.log('headless fps (software GL):', fps);

await browser.close();
server.close();
if (errors.length) {
  console.log('\nERRORS:');
  for (const e of errors) console.log(' -', e);
  process.exit(1);
}
console.log('\nOK - no errors');
