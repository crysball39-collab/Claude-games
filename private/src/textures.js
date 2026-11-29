/* =============================================================================
   Procedural pixel textures. Everything is painted pixel by pixel at load, at
   16-64 px, and shown with nearest filtering so the pixels stay chunky.
   ========================================================================== */
import * as THREE from 'three';
import { seeded } from './util.js';
import { drawText, measure } from './pixelfont.js';

export function canvasTexture(w, h, paint, { repeat = true, mip = true, smooth = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  paint(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (smooth) {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  } else {
    t.magFilter = THREE.NearestFilter;
    t.minFilter = mip ? THREE.NearestMipmapLinearFilter : THREE.NearestFilter;
    t.generateMipmaps = mip;
  }
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/* --------------------------------- colour --------------------------------- */

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function shade(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** Fills a rectangle with per-pixel jitter around a base colour. */
export function noiseRect(ctx, x, y, w, h, base, amount, rnd) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    ctx.fillStyle = shade(base, (rnd() - 0.5) * 2 * amount);
    ctx.fillRect(x + i, y + j, 1, 1);
  }
}

/** Fills a rectangle picking each pixel from a palette. */
export function paletteRect(ctx, x, y, w, h, colors, rnd) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.fillRect(x + i, y + j, 1, 1);
  }
}

const px = (ctx, x, y, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); };

/* -------------------------------- the map --------------------------------- */

export function makeMapTextures() {
  const T = {};

  T.grass = canvasTexture(32, 32, (ctx) => {
    const r = seeded(11);
    paletteRect(ctx, 0, 0, 32, 32, ['#3f7a2e', '#4a8a34', '#4a8a34', '#55973a', '#3b722b'], r);
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(r() * 32), y = Math.floor(r() * 32);
      px(ctx, x, y, '#2f5e22'); px(ctx, x, (y + 1) % 32, '#2f5e22');
      if (r() < 0.4) px(ctx, x, (y + 31) % 32, '#6fb04a');
    }
    for (let i = 0; i < 4; i++) px(ctx, Math.floor(r() * 32), Math.floor(r() * 32), r() < 0.5 ? '#e8e070' : '#d8d8f0');
  });

  T.road = canvasTexture(32, 32, (ctx) => {
    const r = seeded(23);
    paletteRect(ctx, 0, 0, 32, 32, ['#6e6656', '#655d4e', '#7a7262', '#5e5748'], r);
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(r() * 31), y = Math.floor(r() * 31);
      px(ctx, x, y, '#8d877a'); px(ctx, x + 1, y, '#504a3e');
    }
  });

  T.dirt = canvasTexture(32, 32, (ctx) => {
    const r = seeded(29);
    paletteRect(ctx, 0, 0, 32, 32, ['#6b5236', '#5e472e', '#73593b', '#54402a'], r);
    for (let i = 0; i < 18; i++) px(ctx, Math.floor(r() * 32), Math.floor(r() * 32), '#8a8070');
  });

  // 32 px covers a 2 m x 2 m panel of wall
  T.concrete = canvasTexture(32, 32, (ctx) => {
    const r = seeded(31);
    noiseRect(ctx, 0, 0, 32, 32, '#8b8e93', 0.07, r);
    for (let x = 0; x < 32; x++) { px(ctx, x, 0, '#686b70'); px(ctx, x, 16, '#6c6f74'); }
    for (let y = 0; y < 32; y++) px(ctx, 0, y, '#64676c');
    for (let i = 0; i < 3; i++) {
      let x = 4 + Math.floor(r() * 24), y = 2 + Math.floor(r() * 12);
      for (let k = 0; k < 7; k++) { px(ctx, x, y, '#5d6065'); x += r() < 0.5 ? 1 : 0; y += 1; }
    }
    for (let i = 0; i < 4; i++) {
      const x = Math.floor(r() * 32);
      for (let y = 1; y < 6 + r() * 8; y++) px(ctx, x, y, shade('#8b8e93', -0.18));
    }
  });

  T.concreteTop = canvasTexture(16, 16, (ctx) => {
    noiseRect(ctx, 0, 0, 16, 16, '#6f7277', 0.08, seeded(37));
  });

  T.sandbag = canvasTexture(32, 16, (ctx) => {
    const r = seeded(41);
    ctx.fillStyle = '#6f6243'; ctx.fillRect(0, 0, 32, 16);
    for (let row = 0; row < 2; row++) {
      const off = row ? 8 : 0;
      for (let b = -1; b < 3; b++) {
        const x0 = b * 16 + off, y0 = row * 8;
        for (let j = 0; j < 7; j++) for (let i = 0; i < 15; i++) {
          const edge = (i === 0 || i === 14) && (j === 0 || j === 6);
          if (edge) continue;
          let c = j < 2 ? '#cbb98d' : j > 4 ? '#9a8960' : '#b5a476';
          if (r() < 0.15) c = shade('#b5a476', -0.1);
          const xx = ((x0 + i) % 32 + 32) % 32;
          px(ctx, xx, y0 + j, c);
        }
      }
    }
  });

  const crate = (stencil) => canvasTexture(32, 32, (ctx) => {
    const r = seeded(stencil === 'AMMO' ? 43 : 47);
    noiseRect(ctx, 0, 0, 32, 32, '#5b6b34', 0.06, r);
    for (let y = 0; y < 32; y += 6) for (let x = 0; x < 32; x++) px(ctx, x, y, '#3b4621');
    ctx.fillStyle = '#46532a';
    ctx.fillRect(0, 0, 32, 3); ctx.fillRect(0, 29, 32, 3); ctx.fillRect(0, 0, 3, 32); ctx.fillRect(29, 0, 3, 32);
    ctx.fillStyle = '#2e3619';
    for (const [x, y] of [[1, 1], [30, 1], [1, 30], [30, 30]]) ctx.fillRect(x, y, 1, 1);
    if (stencil === 'AMMO') {
      drawText(ctx, 'AMMO', 16 - Math.floor(measure('AMMO') / 2), 12, 1, '#d9d2a0');
    } else {
      // stencilled star
      const cx = 16, cy = 16;
      for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
        const a = Math.atan2(y, x), d = Math.hypot(x, y);
        const rr = 2.6 + 3.4 * Math.pow(Math.max(0, Math.cos(2.5 * (a + Math.PI / 2))), 3);
        if (d <= rr) px(ctx, cx + x, cy + y, '#d9d2a0');
      }
    }
  });
  T.crateAmmo = crate('AMMO');
  T.crateStar = crate('STAR');

  T.crateTop = canvasTexture(32, 32, (ctx) => {
    const r = seeded(53);
    noiseRect(ctx, 0, 0, 32, 32, '#55642f', 0.06, r);
    for (let x = 0; x < 32; x += 8) for (let y = 0; y < 32; y++) px(ctx, x, y, '#3b4621');
    ctx.fillStyle = '#46532a';
    ctx.fillRect(0, 0, 32, 2); ctx.fillRect(0, 30, 32, 2);
  });

  const barrel = (base, seed) => canvasTexture(16, 32, (ctx) => {
    const r = seeded(seed);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) {
      px(ctx, x, y, shade(base, (x % 4 === 0 ? 0.1 : 0) + (r() - 0.5) * 0.1));
    }
    for (const y of [3, 4, 15, 16, 27, 28]) for (let x = 0; x < 16; x++) px(ctx, x, y, shade(base, y % 2 ? 0.18 : -0.25));
    for (let i = 0; i < 5; i++) px(ctx, Math.floor(r() * 16), Math.floor(r() * 32), '#6b4423');
  });
  T.barrelGreen = barrel('#3d4f2a', 59);
  T.barrelRed = barrel('#8e2a1e', 61);
  T.barrelTop = canvasTexture(16, 16, (ctx) => {
    noiseRect(ctx, 0, 0, 16, 16, '#3a3f36', 0.08, seeded(67));
    for (let i = 0; i < 16; i++) { px(ctx, i, 0, '#22261f'); px(ctx, i, 15, '#22261f'); px(ctx, 0, i, '#22261f'); px(ctx, 15, i, '#22261f'); }
    ctx.fillStyle = '#22261f'; ctx.fillRect(10, 4, 3, 3);
  });

  T.tent = canvasTexture(32, 32, (ctx) => {
    const r = seeded(71);
    noiseRect(ctx, 0, 0, 32, 32, '#5a6236', 0.06, r);
    for (let x = 0; x < 32; x++) { px(ctx, x, 10, '#474e2a'); px(ctx, x, 22, '#474e2a'); }
    ctx.fillStyle = '#4f5630'; ctx.fillRect(18, 3, 7, 5);
  });

  T.tentDoor = canvasTexture(32, 32, (ctx) => {
    const r = seeded(73);
    noiseRect(ctx, 0, 0, 32, 32, '#5a6236', 0.06, r);
    ctx.fillStyle = '#1b1f12';
    for (let y = 6; y < 32; y++) { const hw = Math.floor((y - 6) * 0.45); ctx.fillRect(16 - hw, y, hw * 2, 1); }
  });

  T.wood = canvasTexture(16, 16, (ctx) => {
    const r = seeded(79);
    noiseRect(ctx, 0, 0, 16, 16, '#6a4a2c', 0.08, r);
    for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x++) px(ctx, x, y, '#4a321c');
  });

  T.metal = canvasTexture(16, 16, (ctx) => {
    const r = seeded(83);
    noiseRect(ctx, 0, 0, 16, 16, '#5d6670', 0.06, r);
    for (let i = 0; i < 16; i += 4) for (let j = 0; j < 16; j++) px(ctx, i, j, '#4a525b');
  });

  T.grate = canvasTexture(16, 16, (ctx) => {
    ctx.fillStyle = '#3e454d'; ctx.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 16; i += 2) for (let j = 0; j < 16; j++) { px(ctx, i, j, '#59626c'); px(ctx, j, i, '#59626c'); }
  });

  T.olive = canvasTexture(32, 32, (ctx) => {
    const r = seeded(89);
    noiseRect(ctx, 0, 0, 32, 32, '#4f5a2d', 0.05, r);
    for (let x = 0; x < 32; x++) px(ctx, x, 15, '#3a4320');
    for (const [x, y] of [[3, 3], [28, 3], [3, 28], [28, 28]]) px(ctx, x, y, '#7c8656');
  });

  T.camo = canvasTexture(32, 32, (ctx) => {
    const r = seeded(97);
    const cols = ['#4f5a2d', '#3a4220', '#6e6a3e', '#5b4a30'];
    ctx.fillStyle = cols[0]; ctx.fillRect(0, 0, 32, 32);
    for (let i = 0; i < 14; i++) {
      const cx = r() * 32, cy = r() * 32, rr = 2 + r() * 4, c = cols[1 + Math.floor(r() * 3)];
      for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
        if (x * x + y * y * 1.6 < rr * rr) px(ctx, ((Math.floor(cx + x) % 32) + 32) % 32, ((Math.floor(cy + y) % 32) + 32) % 32, c);
      }
    }
  });

  T.tire = canvasTexture(16, 16, (ctx) => {
    noiseRect(ctx, 0, 0, 16, 16, '#1f2023', 0.1, seeded(101));
    for (let i = 0; i < 16; i += 3) for (let j = 0; j < 16; j++) px(ctx, i, j, '#141517');
  });

  T.glass = canvasTexture(16, 16, (ctx) => {
    ctx.fillStyle = '#1c2a38'; ctx.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 6; i++) px(ctx, 3 + i, 2 + i, '#4b6a86');
    for (let i = 0; i < 4; i++) px(ctx, 9 + i, 2 + i, '#3a5570');
  });

  T.hazard = canvasTexture(16, 16, (ctx) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      px(ctx, x, y, ((x + y) % 16) < 8 ? '#e8c020' : '#1d1d1d');
    }
  });

  // the hangar door is 12 m x 5.4 m, so this texture is about twice as wide as tall
  T.hangarDoor = canvasTexture(128, 64, (ctx) => {
    const r = seeded(103);
    for (let x = 0; x < 128; x++) {
      const ridge = x % 4;
      const base = ridge === 0 ? '#4a525b' : ridge === 1 ? '#6b7580' : '#5d6670';
      for (let y = 0; y < 64; y++) px(ctx, x, y, shade(base, (r() - 0.5) * 0.06));
    }
    for (let y = 0; y < 64; y++) { px(ctx, 63, y, '#2a3036'); px(ctx, 64, y, '#2a3036'); }
    for (let y = 55; y < 64; y++) for (let x = 0; x < 128; x++) px(ctx, x, y, ((x + y) % 8) < 4 ? '#e8c020' : '#1d1d1d');
    const w = measure('07') * 3;
    ctx.fillStyle = '#2a3036';
    ctx.fillRect(64 - w / 2 - 5, 12, w + 10, 7 * 3 + 8);
    drawText(ctx, '07', 64 - w / 2, 16, 3, '#e8e4d8');
  }, { repeat: false });

  T.wire = canvasTexture(64, 16, (ctx) => {
    ctx.clearRect(0, 0, 64, 16);
    for (let i = 0; i < 8; i++) {
      const cx = i * 8 + 4;
      for (let a = 0; a < Math.PI * 2; a += 0.12) {
        const x = Math.round(cx + Math.cos(a) * 5), y = Math.round(9 + Math.sin(a) * 5);
        px(ctx, ((x % 64) + 64) % 64, y, '#9aa0a8');
      }
      px(ctx, cx, 3, '#c0c6cc'); px(ctx, cx + 4, 14, '#c0c6cc');
    }
  }, { mip: false });

  const sign = (text, bg, fg) => canvasTexture(48, 16, (ctx) => {
    ctx.fillStyle = '#1d1d1d'; ctx.fillRect(0, 0, 48, 16);
    ctx.fillStyle = bg; ctx.fillRect(1, 1, 46, 14);
    drawText(ctx, text, 24 - Math.ceil(measure(text) / 2), 5, 1, fg);
  }, { repeat: false, mip: false });
  T.signDanger = sign('DANGER', '#e8c020', '#1d1d1d');
  T.signZone = sign('ZONE 7', '#b8342a', '#f2efe6');
  T.signKeep = sign('KEEP OUT', '#e8c020', '#1d1d1d');

  T.helipad = canvasTexture(128, 128, (ctx) => {
    const r = seeded(107);
    ctx.clearRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const d = Math.hypot(x - 63.5, y - 63.5);
      if (d > 63) continue;
      let c = shade('#77797d', (r() - 0.5) * 0.1);
      if (d > 50 && d < 56) c = '#e8e4d8';
      px(ctx, x, y, c);
    }
    ctx.fillStyle = '#e8c020';
    ctx.fillRect(40, 34, 12, 60); ctx.fillRect(76, 34, 12, 60); ctx.fillRect(52, 58, 24, 12);
  }, { repeat: false });

  T.needles = canvasTexture(16, 16, (ctx) => {
    paletteRect(ctx, 0, 0, 16, 16, ['#1e3a24', '#244429', '#18301d'], seeded(109));
  });

  T.bark = canvasTexture(8, 8, (ctx) => {
    paletteRect(ctx, 0, 0, 8, 8, ['#3d2a1a', '#4a3320', '#33231a'], seeded(113));
  });

  T.moon = canvasTexture(32, 32, (ctx) => {
    ctx.clearRect(0, 0, 32, 32);
    const r = seeded(127);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5);
      if (d > 13) continue;
      px(ctx, x, y, d > 11.5 ? '#d8d6b8' : shade('#f2f0d6', (r() - 0.5) * 0.06));
    }
    for (const [cx, cy, rr] of [[11, 11, 3], [20, 17, 2.4], [13, 21, 1.8], [21, 9, 1.4]]) {
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
        if (x * x + y * y <= rr * rr) px(ctx, cx + x, cy + y, '#cfccad');
      }
    }
  }, { repeat: false, mip: false });

  T.glow = canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  }, { repeat: false, smooth: true });

  T.beam = canvasTexture(16, 64, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 64);
  }, { repeat: false, smooth: true });

  T.lamp = canvasTexture(8, 8, (ctx) => {
    ctx.fillStyle = '#fff6d0'; ctx.fillRect(0, 0, 8, 8);
    ctx.fillStyle = '#ffe9a0'; ctx.fillRect(1, 1, 6, 6);
  }, { mip: false });

  T.decal = canvasTexture(16, 16, (ctx) => {
    ctx.clearRect(0, 0, 16, 16);
    const r = seeded(131);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5) + r() * 2.5;
      if (d < 7) px(ctx, x, y, d < 4 ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0.75)');
    }
  }, { repeat: false, mip: false });

  T.noise = canvasTexture(16, 16, (ctx) => {
    const r = seeded(137);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const v = 205 + Math.floor(r() * 50);
      px(ctx, x, y, `rgb(${v},${v},${v})`);
    }
  });

  return T;
}
