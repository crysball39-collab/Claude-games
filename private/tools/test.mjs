/* =============================================================================
   Smoke test: opens the game in headless Chromium, unlocks it, plays a bit
   with every gun against every zombie type, takes screenshots and fails on
   any page error.

     PRIVATE_CODE=xxxxxx node tools/test.mjs            # source over http
     PRIVATE_CODE=xxxxxx MODE=file node tools/test.mjs  # the single-file build
     TOUCH=1 ...                                        # as a phone

   The code is read from the environment so it never has to be written down.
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

const browser = await chromium.launch({
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({
  viewport: TOUCH ? { width: 844, height: 390 } : { width: 1100, height: 640 },
  deviceScaleFactor: SCALE, hasTouch: TOUCH, isMobile: TOUCH,
});
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const shot = async (name) => {
  const file = path.join(SHOTS, `${TOUCH ? 'touch-' : ''}${name}.png`);
  await page.screenshot({ path: file });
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
  const pl = window.__private.G.player;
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
  await page.waitForFunction(() => window.__private && window.__private.state === 'menu', null, { timeout: 30000 });
  await sleep(1500);
  await shot('02-menu');
});

await step('settings', async () => {
  await ev(() => document.querySelector('.screen-menu .pbtn-steel').click());
  await sleep(400);
  await shot('03-settings');
  await ev(() => document.querySelector('.screen-settings .panel-back').click());
  await sleep(200);
});

await step('start', async () => {
  await ev(() => document.querySelector('.screen-menu .pbtn-orange').click());
  await page.waitForFunction(() => window.__private.state === 'playing');
  await ev(() => { window.__private.god(true); });
  await sleep(1500);
  await shot('04-play');
});

await step('zombies', async () => {
  await ev(() => {
    const P = window.__private;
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
  await ev(() => { window.__private.G.player.pitch = -0.08; });
  await sleep(800);
  await shot('05-zombie-lineup');
  // the red hit flash
  await ev(() => { for (const z of window.__private.G.zombies.list) z.flash = 5; });
  await sleep(300);
  await shot('06-zombie-flash');
  await ev(() => { for (const z of window.__private.G.zombies.list) z.flash = 0; });
  // close-ups of the bigger ones
  for (const [type, d] of [['tank', 5], ['spider', 3.2], ['slug', 3.4], ['pigeon', 2.2], ['crawler', 2.6]]) {
    const pos = await ev((t) => { const z = window.__private.G.zombies.list.find((q) => q.type === t); return [z.x, z.y + (t === 'tank' ? 1.5 : t === 'pigeon' ? 0 : 0.5), z.z]; }, type);
    await ev(([x, zz, dist]) => { window.__private.G.player.pos.set(x + 0.01, 0, zz + dist); }, [pos[0], pos[2], d]);
    await aimAt(pos);
    await sleep(500);
    await shot('07-close-' + type);
  }
});

await step('deaths', async () => {
  await ev(() => { window.__private.G.player.pos.set(0, 0, 6); });
  await aimAt([0, 1.1, -3]);
  await ev(() => { window.__private.G.player.pitch = -0.1; });
  await ev(() => {
    const Z = window.__private.G.zombies;
    for (const z of Z.list) Z.damage(z, 99999, { dir: { x: 0, z: -1 }, point: { x: z.x, y: z.y + 1, z: z.z } });
  });
  await sleep(250);
  await shot('08-death-early');
  await sleep(900);
  await shot('09-death-down');
  const dead = await ev(() => window.__private.G.zombies.list.filter((z) => !z.alive).length);
  if (dead < 8) throw new Error('only ' + dead + ' zombies died');
  // bodies sink away after a few seconds of game time (slow software GL runs slower than real time)
  try {
    await page.waitForFunction(() => window.__private.G.zombies.list.length === 0, null, { timeout: 40000 });
  } catch (e) {
    const left = await ev(() => window.__private.G.zombies.list.map((z) => z.type + ':' + z.deathT.toFixed(2)).join(' '));
    throw new Error('bodies never cleaned up: ' + left);
  }
});

await step('weapons', async () => {
  await ev(() => {
    const P = window.__private;
    P.G.zombies.frozen = false;
    P.G.player.pos.set(0, 0, 6);
    for (let i = 0; i < 5; i++) P.spawn('normal', -4 + i * 2, -6);
  });
  const ids = await ev(() => window.__private.G.weapons.constructor.name && ['smg', 'voxelgun', 'knife', 'flamethrower', 'sniper', 'flaregun']);
  for (let i = 0; i < ids.length; i++) {
    await ev((k) => window.__private.select(k), i);
    await sleep(600);
    await aimAt([0, 1.0, -6]);
    await ev(() => { window.__private.G.input.fireHeld = true; });
    await sleep(i === 5 ? 200 : 450);
    await shot(`10-weapon-${i + 1}-${ids[i]}`);
    await sleep(500);
    await ev(() => { window.__private.G.input.fireHeld = false; });
    const st = await ev(() => { const w = window.__private.G.weapons; return { idx: w.index, mag: w.state[w.index].mag, id: w.def.id }; });
    if (st.id !== ids[i]) throw new Error(`expected ${ids[i]} got ${st.id}`);
    console.log('   ', st.id, 'mag', typeof st.mag === 'number' ? Math.round(st.mag) : st.mag);
  }
  await sleep(1200);
  await shot('11-after-flare');
  const kills = await ev(() => window.__private.G.zombies.list.filter((z) => !z.alive).length);
  console.log('    dead after shooting:', kills);
});

await step('scope', async () => {
  await ev(() => { window.__private.select(4); });
  await sleep(600);
  await ev(() => { window.__private.G.weapons.aimToggle = true; window.__private.G.input.press('noop'); });
  await sleep(900);
  await shot('12-scope');
  await ev(() => { window.__private.G.weapons.aimToggle = false; });
});

await step('wave', async () => {
  await ev(() => {
    const P = window.__private;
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
  const st = await ev(() => ({ alive: window.__private.G.zombies.alive, wave: window.__private.G.arena.wave, hp: window.__private.G.player.health }));
  console.log('   ', JSON.stringify(st));
});

await step('pause', async () => {
  await ev(() => window.__private.pause());
  await sleep(300);
  await shot('14-pause');
  await ev(() => window.__private.resume());
});

await step('death', async () => {
  await ev(() => { window.__private.god(false); window.__private.G.player.damage(999, null); });
  // the game over panel comes up after a couple of seconds of game time
  await page.waitForFunction(() => window.__private.state === 'over', null, { timeout: 60000 });
  await sleep(400);
  await shot('15-game-over');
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
