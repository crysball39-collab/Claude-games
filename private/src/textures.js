/* =============================================================================
   Procedural pixel textures. Everything is painted pixel by pixel at load, at
   16-64 px, and shown with nearest filtering so the pixels stay chunky.
   ========================================================================== */
import * as THREE from 'three';
import { seeded, CANVAS_2D } from './util.js';
import { drawText, measure } from './pixelfont.js';

export function canvasTexture(w, h, paint, { repeat = true, mip = true, smooth = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', CANVAS_2D);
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

  // Every block is 1 m and 16 px. The ground, road and walls are painted block
  // by block, each a slightly different shade with a faint seam, so the world
  // reads as built from cubes.
  const blocks = (ctx, n, r, paint) => {
    for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++) {
      const tone = (r() - 0.5) * 0.14;
      paint(bx * 16, by * 16, tone);
    }
  };
  const seam = (ctx, ox, oy, color) => {
    for (let i = 0; i < 16; i++) { px(ctx, ox + i, oy, color); px(ctx, ox, oy + i, color); }
  };

  // 64 px = 4 x 4 grass blocks
  T.grass = canvasTexture(64, 64, (ctx) => {
    const r = seeded(11);
    const pal = ['#3f7a2e', '#4a8a34', '#4a8a34', '#55973a', '#3b722b'];
    blocks(ctx, 4, r, (ox, oy, tone) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(ctx, ox + x, oy + y, shade(pal[(r() * pal.length) | 0], tone));
      for (let i = 0; i < 16; i++) {
        const x = ox + ((r() * 16) | 0), y = oy + 1 + ((r() * 14) | 0);
        px(ctx, x, y, shade('#2f5e22', tone)); px(ctx, x, y + 1, shade('#2f5e22', tone));
        if (r() < 0.4) px(ctx, x, y - 1, shade('#6fb04a', tone));
      }
      seam(ctx, ox, oy, shade('#3b722b', tone - 0.12));
      if (r() < 0.25) px(ctx, ox + 2 + ((r() * 12) | 0), oy + 2 + ((r() * 12) | 0), r() < 0.5 ? '#e8e070' : '#d8d8f0');
    });
  });

  // 32 px = 2 x 2 gravel blocks
  T.road = canvasTexture(32, 32, (ctx) => {
    const r = seeded(23);
    const pal = ['#6e6656', '#655d4e', '#7a7262', '#5e5748'];
    blocks(ctx, 2, r, (ox, oy, tone) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(ctx, ox + x, oy + y, shade(pal[(r() * pal.length) | 0], tone));
      for (let i = 0; i < 6; i++) { const x = ox + 1 + ((r() * 13) | 0), y = oy + 1 + ((r() * 14) | 0); px(ctx, x, y, '#8d877a'); px(ctx, x + 1, y, '#504a3e'); }
      seam(ctx, ox, oy, shade('#5e5748', tone - 0.15));
    });
  });

  T.dirt = canvasTexture(32, 32, (ctx) => {
    const r = seeded(29);
    const pal = ['#6b5236', '#5e472e', '#73593b', '#54402a'];
    blocks(ctx, 2, r, (ox, oy, tone) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(ctx, ox + x, oy + y, shade(pal[(r() * pal.length) | 0], tone));
      for (let i = 0; i < 4; i++) px(ctx, ox + ((r() * 16) | 0), oy + ((r() * 16) | 0), '#8a8070');
      seam(ctx, ox, oy, shade('#54402a', tone - 0.15));
    });
  });

  // 32 px = a 2 m x 2 m patch of wall: four 1 m concrete blocks
  T.concrete = canvasTexture(32, 32, (ctx) => {
    const r = seeded(31);
    blocks(ctx, 2, r, (ox, oy, tone) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(ctx, ox + x, oy + y, shade('#8b8e93', tone + (r() - 0.5) * 0.12));
      seam(ctx, ox, oy, '#62656a');
      for (let i = 0; i < 15; i++) { px(ctx, ox + 1 + i, oy + 15, shade('#8b8e93', tone - 0.12)); px(ctx, ox + 15, oy + 1 + i, shade('#8b8e93', tone - 0.12)); }
      for (let i = 1; i < 15; i++) px(ctx, ox + i, oy + 1, shade('#8b8e93', tone + 0.1));
      if (r() < 0.6) {
        let x = ox + 3 + ((r() * 9) | 0), y = oy + 2 + ((r() * 5) | 0);
        for (let k = 0; k < 6; k++) { px(ctx, x, y, '#5d6065'); x += r() < 0.5 ? 1 : 0; y += 1; }
      }
    });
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

  // barbed wire as square coils
  T.wire = canvasTexture(64, 16, (ctx) => {
    ctx.clearRect(0, 0, 64, 16);
    for (let i = 0; i < 8; i++) {
      const x0 = i * 8, c = '#9aa0a8';
      for (let k = 0; k < 9; k++) { px(ctx, (x0 + k) % 64, 4, c); px(ctx, (x0 + k) % 64, 13, c); }
      for (let k = 4; k <= 13; k++) { px(ctx, x0, k, c); px(ctx, (x0 + 8) % 64, k, c); }
      px(ctx, x0 + 4, 3, '#c0c6cc'); px(ctx, x0 + 4, 14, '#c0c6cc'); px(ctx, x0 + 2, 8, '#c0c6cc');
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

  // the helipad: a 10 x 10 slab of concrete blocks, a white block border and
  // a big yellow H laid out in whole blocks
  T.helipad = canvasTexture(160, 160, (ctx) => {
    const r = seeded(107);
    const H = [
      'WWWWWWWWWW',
      'W........W',
      'W.Y....Y.W',
      'W.Y....Y.W',
      'W.YYYYYY.W',
      'W.YYYYYY.W',
      'W.Y....Y.W',
      'W.Y....Y.W',
      'W........W',
      'WWWWWWWWWW',
    ];
    for (let by = 0; by < 10; by++) for (let bx = 0; bx < 10; bx++) {
      const kind = H[by][bx];
      const base = kind === 'W' ? '#e3dfd2' : kind === 'Y' ? '#e8c020' : '#77797d';
      const tone = (r() - 0.5) * 0.1;
      const ox = bx * 16, oy = by * 16;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(ctx, ox + x, oy + y, shade(base, tone + (r() - 0.5) * 0.08));
      seam(ctx, ox, oy, shade(base, tone - 0.22));
    }
  }, { repeat: false });

  T.needles = canvasTexture(16, 16, (ctx) => {
    paletteRect(ctx, 0, 0, 16, 16, ['#1e3a24', '#244429', '#18301d'], seeded(109));
  });

  T.bark = canvasTexture(8, 8, (ctx) => {
    paletteRect(ctx, 0, 0, 8, 8, ['#3d2a1a', '#4a3320', '#33231a'], seeded(113));
  });

  // a square, blocky moon
  T.moon = canvasTexture(16, 16, (ctx) => {
    const r = seeded(127);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      px(ctx, x, y, edge ? '#cfcca8' : shade('#f2f0d6', (r() - 0.5) * 0.06));
    }
    for (const [x, y, w, h] of [[3, 3, 3, 3], [10, 8, 3, 2], [5, 11, 2, 2], [11, 3, 2, 2], [8, 6, 1, 1]]) {
      ctx.fillStyle = '#d4d0ae'; ctx.fillRect(x, y, w, h);
    }
  }, { repeat: false, mip: false });

  // glows are squares too: rings of falling brightness, one step per ring
  T.glow = canvasTexture(16, 16, (ctx) => {
    ctx.clearRect(0, 0, 16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      const a = d < 2 ? 1 : d < 4 ? 0.55 : d < 6 ? 0.25 : 0.08;
      px(ctx, x, y, `rgba(255,255,255,${a})`);
    }
  }, { repeat: false, mip: false });

  // light beams fade along their length in hard steps
  T.beam = canvasTexture(4, 16, (ctx) => {
    ctx.clearRect(0, 0, 4, 16);
    const steps = [0.55, 0.44, 0.34, 0.26, 0.19, 0.13, 0.08, 0.04];
    for (let y = 0; y < 16; y++) { ctx.fillStyle = `rgba(255,255,255,${steps[y >> 1]})`; ctx.fillRect(0, y, 4, 1); }
  }, { repeat: false, mip: false });

  T.sky = canvasTexture(1, 32, (ctx) => {
    // v = 1 (top of the dome) is row 0; the lower half of the dome is all horizon
    const bands = ['#02040b', '#04081a', '#070d24', '#0a122e', '#0d1838', '#111e42', '#15254c', '#1a2b52'];
    for (let y = 0; y < 32; y++) { ctx.fillStyle = bands[Math.min(7, y >> 1)]; ctx.fillRect(0, y, 1, 1); }
  }, { repeat: false, mip: false });

  T.lamp = canvasTexture(8, 8, (ctx) => {
    ctx.fillStyle = '#fff6d0'; ctx.fillRect(0, 0, 8, 8);
    ctx.fillStyle = '#ffe9a0'; ctx.fillRect(1, 1, 6, 6);
  }, { mip: false });

  // splats are chunky: a solid square middle with a few square bits around it
  T.decal = canvasTexture(8, 8, (ctx) => {
    ctx.clearRect(0, 0, 8, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(2, 2, 4, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const [x, y] of [[1, 3], [6, 2], [3, 6], [5, 1], [0, 0], [7, 6], [2, 1], [6, 5]]) ctx.fillRect(x, y, 1, 1);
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
