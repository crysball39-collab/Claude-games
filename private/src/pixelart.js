/* =============================================================================
   Pixel art: the weapon icons, HUD icons, the logo and the app icon. Each
   sprite is a small grid painted with rectangles, string rows or a function,
   then given a dark outline automatically - the chunky outlined look of old
   mobile game icons. Every sprite here is an original design.
   ========================================================================== */
import { forEachPixel, measure, GLYPH_H } from './pixelfont.js';
import { CANVAS_2D } from './util.js';

const OUTLINE = '#14161a';

/**
 * Builds a sprite. `ops` entries are:
 *   [x, y, w, h, color]           a filled rectangle
 *   { rows: [...], pal: {...}, x, y }  string rows, one palette letter per pixel
 *   (set) => { ... }              a function that calls set(x, y, color)
 * The grid is padded by one pixel on every side so the outline always fits.
 */
export function sprite(w, h, ops, { outline = OUTLINE } = {}) {
  const W = w + 2, H = h + 2;
  const grid = new Array(W * H).fill(null);
  const set = (x, y, c) => {
    x = Math.round(x) + 1; y = Math.round(y) + 1;
    if (x >= 0 && y >= 0 && x < W && y < H) grid[y * W + x] = c;
  };
  for (const op of ops) {
    if (typeof op === 'function') op(set);
    else if (Array.isArray(op)) {
      const [x, y, rw, rh, c] = op;
      for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) set(x + i, y + j, c);
    } else if (op.rows) {
      const ox = op.x || 0, oy = op.y || 0;
      op.rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const c = op.pal[row[i]];
          if (c) set(ox + i, oy + j, c);
        }
      });
    }
  }
  const px = grid.slice();
  if (outline) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (grid[y * W + x]) continue;
        const n = (dx, dy) => {
          const xx = x + dx, yy = y + dy;
          return xx >= 0 && yy >= 0 && xx < W && yy < H && grid[yy * W + xx];
        };
        if (n(1, 0) || n(-1, 0) || n(0, 1) || n(0, -1)) px[y * W + x] = outline;
      }
    }
  }
  return { w: W, h: H, px };
}

/** Paints a sprite onto a 2D context at a pixel scale. */
export function paintSprite(ctx, spr, x, y, scale) {
  for (let j = 0; j < spr.h; j++) {
    for (let i = 0; i < spr.w; i++) {
      const c = spr.px[j * spr.w + i];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x + i * scale, y + j * scale, scale, scale);
    }
  }
}

/** A canvas showing one sprite, CSS-sized 1:1 with its pixels. */
export function spriteCanvas(spr, scale = 3) {
  const c = document.createElement('canvas');
  c.width = spr.w * scale;
  c.height = spr.h * scale;
  paintSprite(c.getContext('2d', CANVAS_2D), spr, 0, 0, scale);
  c.className = 'picon';
  c.style.width = c.width + 'px';
  c.style.height = c.height + 'px';
  return c;
}

/* --------------------------------- palette -------------------------------- */

const P = {
  K: '#23272e', D: '#3a4049', M: '#59616d', L: '#8a94a3', W: '#e3e7ee',
  S: '#c7d0da', Sd: '#8d98a6',
  O: '#f08a24', Ol: '#ffb867', Od: '#b85f12',
  R: '#d23a2c', Rl: '#f2705f', Rd: '#8e2219',
  Y: '#ffd23f', C: '#3ff0ff', Cl: '#c4ffff', Cd: '#18a8c0',
  G: '#5f7f3a', Gl: '#80a04e', Gd: '#3f5726',
  B: '#4fa8ff',
};

/* ------------------------------ weapon icons ------------------------------ */

export const ICONS = {};

ICONS.smg = sprite(30, 14, [
  [1, 5, 6, 1, P.D], [1, 8, 6, 1, P.D], [1, 5, 1, 4, P.D],      // folding stock
  [7, 4, 13, 5, P.M], [7, 4, 13, 1, P.L], [7, 8, 13, 1, P.D],    // receiver
  [20, 5, 6, 3, P.D], [20, 5, 6, 1, P.M], [26, 6, 2, 1, P.K],    // shroud + muzzle
  [9, 3, 9, 1, P.K], [8, 2, 1, 1, P.K], [19, 2, 1, 2, P.K],      // rail + sights
  [11, 6, 4, 1, P.O],                                            // accent
  [9, 9, 3, 2, P.K], [8, 11, 3, 2, P.K],                         // grip
  [15, 9, 3, 3, P.D], [16, 12, 3, 2, P.D], [15, 9, 1, 3, P.M],   // magazine
  [13, 9, 1, 2, P.K],                                            // trigger
]);

ICONS.shotgun = sprite(34, 12, [
  [1, 5, 9, 3, '#7a4a26'], [1, 5, 9, 1, '#9a6a3e'], [1, 5, 1, 4, P.K],          // wooden stock
  [10, 4, 8, 4, P.M], [10, 4, 8, 1, P.L],                                      // receiver
  [18, 4, 14, 2, P.D], [18, 4, 14, 1, P.M], [18, 6, 12, 1, P.K],               // barrel + tube
  [20, 6, 6, 2, '#7a4a26'], [21, 6, 1, 2, '#5e3a1e'], [23, 6, 1, 2, '#5e3a1e'], // pump
  [11, 8, 3, 3, '#6a3e20'], [14, 8, 1, 2, P.K],                                // grip + trigger
  [31, 3, 1, 1, '#e8e8e8'], [12, 5, 2, 1, P.R],                                // bead + shell
]);

ICONS.assault = sprite(36, 14, [
  [1, 5, 8, 3, P.G], [1, 5, 8, 1, P.Gl], [1, 4, 1, 5, P.K],                    // stock
  [9, 4, 12, 4, P.D], [9, 4, 12, 1, P.M],                                      // receiver
  [21, 4, 8, 3, P.G], [21, 4, 8, 1, P.Gl], [23, 5, 1, 1, P.Gd], [25, 5, 1, 1, P.Gd], [27, 5, 1, 1, P.Gd],
  [29, 5, 5, 1, P.K], [34, 4, 2, 3, P.K],                                      // barrel + muzzle
  [11, 3, 9, 1, P.K], [14, 1, 4, 2, P.K], [15, 1, 1, 1, P.R],                  // rail + sight
  [15, 8, 3, 3, P.K], [16, 11, 3, 2, P.K], [15, 8, 1, 3, P.D],                 // curved mag
  [11, 8, 3, 3, P.K], [14, 8, 1, 2, P.K],                                      // grip + trigger
]);

ICONS.voxelgun = sprite(24, 16, [
  [3, 4, 13, 5, P.W], [3, 8, 13, 1, P.Sd], [3, 4, 13, 1, '#ffffff'],
  [4, 6, 10, 1, P.C],
  [16, 3, 5, 6, P.L], [16, 3, 5, 1, P.W], [20, 5, 1, 2, P.K],    // muzzle cube
  [6, 1, 4, 3, P.C], [6, 1, 2, 1, P.Cl], [6, 3, 4, 1, P.Cd],     // glowing core
  [5, 9, 4, 3, P.Sd], [4, 12, 4, 2, P.Sd], [5, 10, 4, 1, P.M],   // grip
  [9, 9, 4, 1, P.M], [12, 9, 1, 3, P.M], [10, 9, 1, 2, P.K],     // guard + trigger
  [22, 1, 1, 1, P.C], [23, 6, 1, 1, P.C],                        // stray voxels
]);

ICONS.knife = sprite(26, 9, [
  [11, 3, 11, 1, P.W], [11, 4, 13, 1, P.S], [11, 5, 14, 1, P.Sd],
  [13, 3, 1, 1, P.Sd], [15, 3, 1, 1, P.Sd], [17, 3, 1, 1, P.Sd],
  [9, 2, 2, 5, P.K],
  [2, 3, 7, 3, P.D], [3, 3, 1, 3, P.K], [5, 3, 1, 3, P.K], [7, 3, 1, 3, P.K],
  [1, 3, 1, 3, P.M],
]);

ICONS.flamethrower = sprite(32, 16, [
  [2, 5, 4, 2, P.D],                                             // stock
  [6, 4, 16, 4, P.D], [6, 4, 16, 1, P.M], [14, 5, 4, 1, P.Y],    // body + stripe
  [12, 8, 10, 5, P.R], [12, 8, 10, 1, P.Rl], [12, 12, 10, 1, P.Rd],
  [16, 8, 1, 5, P.Rd], [11, 9, 1, 3, P.M],                       // fuel tank
  [7, 8, 3, 4, P.K],                                             // grip
  [22, 5, 7, 2, P.M], [22, 5, 7, 1, P.L], [29, 4, 2, 4, P.K],    // nozzle
  [31, 5, 1, 2, P.B],                                            // pilot light
]);

ICONS.sniper = sprite(40, 12, [
  [1, 5, 9, 3, P.G], [1, 5, 9, 1, P.Gl], [1, 5, 1, 4, P.K], [4, 4, 5, 1, P.G],
  [8, 8, 2, 2, P.G],
  [10, 5, 12, 3, P.D], [10, 5, 12, 1, P.M],
  [22, 6, 15, 1, P.K], [36, 5, 3, 3, P.K],
  [13, 2, 9, 2, P.K], [11, 1, 2, 4, P.K], [22, 1, 3, 4, P.K], [24, 2, 1, 2, '#5fd0ff'],
  [14, 4, 1, 1, P.K], [20, 4, 1, 1, P.K],
  [18, 8, 1, 1, P.M], [18, 9, 2, 1, P.M],
  [14, 8, 3, 2, P.K], [11, 8, 1, 2, P.K],
]);

ICONS.flaregun = sprite(24, 16, [
  [4, 4, 12, 5, P.O], [4, 4, 12, 1, P.Ol], [4, 8, 12, 1, P.Od],
  [16, 3, 6, 6, P.O], [16, 3, 6, 1, P.Ol], [16, 8, 6, 1, P.Od], [21, 4, 1, 4, P.K],
  [15, 7, 1, 1, P.K],
  [3, 2, 2, 3, P.K],
  [5, 9, 4, 5, P.O], [5, 13, 4, 1, P.Od], [6, 10, 2, 1, P.Od], [6, 12, 2, 1, P.Od],
  [9, 9, 3, 1, P.Od], [11, 9, 1, 3, P.Od], [10, 9, 1, 2, P.K],
]);

ICONS.shovel = sprite(32, 11, [
  [0, 2, 1, 7, '#2a2a2a'], [1, 2, 1, 1, '#2a2a2a'], [2, 3, 1, 1, '#2a2a2a'], [3, 4, 1, 1, '#2a2a2a'],  // D-grip
  [1, 8, 1, 1, '#2a2a2a'], [2, 7, 1, 1, '#2a2a2a'], [3, 6, 1, 1, '#2a2a2a'], [1, 3, 1, 5, '#4a4a4a'],
  [4, 4, 15, 3, '#7a4a26'], [4, 4, 15, 1, '#9a6a3e'], [4, 6, 15, 1, '#5e3a1e'],                      // shaft
  [9, 4, 4, 3, '#2b2d2a'], [9, 4, 4, 1, '#454943'],                                                  // grip wrap
  [19, 3, 3, 5, P.M], [19, 3, 3, 1, P.L],                                                            // socket
  [22, 1, 7, 9, P.Sd], [29, 2, 1, 7, P.Sd], [30, 3, 1, 5, P.Sd], [31, 4, 1, 3, P.Sd],                // blade
  [22, 1, 8, 1, P.W], [29, 2, 1, 1, P.W], [30, 3, 1, 1, P.W],                                        // sharp edge
  [22, 5, 8, 1, '#6a7380'], [22, 4, 2, 3, P.M],                                                      // ridge
  [23, 9, 1, 1, P.S], [25, 9, 1, 1, P.S], [27, 9, 1, 1, P.S], [24, 9, 1, 1, P.M], [26, 9, 1, 1, P.M], // sawtooth
]);

ICONS.combat = sprite(36, 13, [
  [1, 4, 8, 3, P.K], [1, 4, 8, 1, P.D], [1, 3, 1, 5, P.K],                    // stock
  [9, 4, 11, 4, P.D], [9, 4, 11, 1, P.M],                                     // receiver
  [11, 1, 8, 2, P.K], [11, 3, 1, 1, P.K], [18, 3, 1, 1, P.K],                 // carry handle
  [20, 4, 8, 3, P.M], [21, 4, 1, 3, P.D], [23, 4, 1, 3, P.D], [25, 4, 1, 3, P.D], // ribbed handguard
  [28, 5, 6, 1, P.K], [27, 2, 1, 3, P.K], [34, 4, 2, 3, P.K],                 // barrel, front sight, flash hider
  [14, 8, 3, 4, P.K], [14, 8, 1, 4, P.D],                                     // straight mag
  [10, 8, 3, 3, P.K], [13, 8, 1, 2, P.K],                                     // grip, trigger
]);

ICONS.ak = sprite(36, 15, [
  [1, 5, 8, 3, '#8a4f22'], [1, 5, 8, 1, '#a8693a'], [1, 4, 1, 5, '#6a3a18'],  // wooden stock
  [9, 4, 10, 4, P.D], [9, 4, 10, 1, P.M],                                     // receiver
  [19, 5, 6, 3, '#8a4f22'], [19, 5, 6, 1, '#a8693a'], [19, 3, 8, 1, P.M],     // handguard, gas tube
  [25, 6, 8, 1, P.K], [27, 2, 1, 2, P.K], [33, 5, 2, 3, P.K],                 // barrel, sight, muzzle brake
  [14, 8, 3, 2, P.K], [15, 10, 3, 2, P.K], [16, 12, 3, 2, P.K],               // curved mag
  [10, 8, 3, 3, '#6a3a18'], [13, 8, 1, 2, P.K],                               // grip, trigger
]);

ICONS.swat = sprite(38, 12, [
  [1, 3, 20, 5, '#1a1d22'], [1, 3, 20, 1, '#3a4049'], [3, 5, 16, 1, '#3f5f8a'], // body, navy stripe
  [12, 1, 5, 2, '#1a1d22'], [16, 1, 1, 1, '#ff3020'],                           // red-dot sight
  [21, 4, 4, 2, P.K], [25, 3, 11, 4, P.D], [25, 3, 11, 1, P.M],                 // barrel, suppressor
  [3, 8, 3, 3, P.K],                                                            // mag behind the grip
  [9, 8, 3, 3, P.K], [8, 8, 1, 2, P.K],                                         // grip
]);

ICONS.revolver = sprite(24, 14, [
  [7, 3, 6, 5, P.L], [7, 3, 6, 1, P.W], [8, 4, 1, 3, P.D], [10, 4, 1, 3, P.D], // cylinder
  [13, 3, 9, 3, P.S], [13, 3, 9, 1, P.W], [21, 2, 1, 1, P.K],                  // barrel, sight
  [4, 3, 3, 4, P.M], [5, 1, 2, 2, P.K],                                        // frame, hammer
  [2, 7, 5, 5, '#7a4a26'], [1, 10, 4, 3, '#7a4a26'], [2, 7, 5, 1, '#9a6a3e'],  // wooden grip
  [7, 8, 3, 1, P.M], [9, 8, 1, 2, P.M],                                        // trigger guard
]);

// Fast Death: steel, gold, diamond
const pistolIcon = (c) => sprite(24, 17, [
  [4, 2, 17, 4, c.body], [4, 2, 17, 1, c.light], [15, 3, 1, 2, c.dark], [17, 3, 1, 2, c.dark], // slide, grip lines
  [20, 1, 1, 1, P.K],                                                                       // front sight
  [5, 6, 4, 4, c.grip], [4, 9, 4, 3, c.grip],                                               // grip
  [4, 12, 4, 4, P.K], [5, 16, 3, 1, P.K],                                                   // long magazine
  [9, 6, 4, 1, P.K], [12, 6, 1, 2, P.K],                                                    // trigger guard
]);
ICONS.fastdeath = pistolIcon({ body: '#2a2e34', light: '#4a515c', dark: '#16181b', grip: '#23272e' });
ICONS.fastdeath_gold = pistolIcon({ body: '#e0a81a', light: '#ffe27a', dark: '#a87812', grip: '#c98b12' });
ICONS.fastdeath_diamond = pistolIcon({ body: '#2fc8d8', light: '#b8fbff', dark: '#1a8a98', grip: '#24a8b8' });

// Pickaxe: iron, gold, diamond
const pickIcon = (c) => sprite(26, 18, [
  [1, 8, 19, 3, '#7a4a26'], [1, 8, 19, 1, '#9a6a3e'], [1, 10, 19, 1, '#5e3a1e'],           // handle
  [19, 2, 4, 14, c.mid], [20, 2, 1, 14, c.light], [22, 2, 1, 14, c.dark],                    // head
  [17, 0, 3, 2, c.mid], [16, 0, 1, 1, c.light], [17, 16, 3, 2, c.mid], [16, 17, 1, 1, c.light], // points
  [18, 7, 5, 5, c.mid], [19, 8, 2, 1, c.light],                                              // socket
]);
ICONS.pickaxe = pickIcon({ mid: '#b8c0cc', light: '#e3e7ee', dark: '#8d98a6' });
ICONS.pickaxe_gold = pickIcon({ mid: '#ffd23f', light: '#fff4b0', dark: '#d99a12' });
ICONS.pickaxe_diamond = pickIcon({ mid: '#4ff0e8', light: '#c4ffff', dark: '#1fb8c8' });

ICONS.bow = sprite(30, 19, [
  [6, 0, 2, 2, '#b07a40'], [8, 2, 2, 3, '#8a5a2b'], [10, 5, 2, 3, '#8a5a2b'], [11, 8, 2, 3, '#3a2a1c'], // bow
  [10, 11, 2, 3, '#8a5a2b'], [8, 14, 2, 3, '#8a5a2b'], [6, 17, 2, 2, '#b07a40'],
  [6, 1, 1, 17, '#e8e2cc'],                                                                 // string
  [3, 9, 24, 1, '#c9a46a'], [27, 8, 2, 3, P.S], [29, 9, 1, 1, P.L],                          // arrow
  [3, 8, 3, 1, '#d23a2c'], [3, 10, 3, 1, '#d23a2c'],                                         // fletching
]);

ICONS.hydra = sprite(36, 18, [
  [6, 6, 16, 6, '#9a6a2a'], [6, 6, 16, 1, '#b8863a'], [6, 11, 16, 1, '#6e4a1c'],           // bronze body
  [8, 4, 3, 2, '#8e2219'], [12, 4, 3, 2, '#8e2219'], [16, 4, 3, 2, '#8e2219'], [11, 2, 6, 2, '#c8382b'], // crimson scales
  [1, 8, 5, 3, '#9a6a2a'], [0, 9, 1, 2, '#8e2219'], [9, 12, 3, 4, '#6e4a1c'],              // tail, grip
  [22, 4, 4, 2, '#4f6b2a'], [26, 2, 6, 4, '#4f6b2a'], [26, 2, 6, 1, '#3a5220'], [29, 3, 1, 1, '#ffb020'], [32, 4, 2, 1, '#ff7030'], [27, 1, 1, 1, '#ffd23f'],
  [22, 8, 5, 2, '#4f6b2a'], [27, 7, 6, 4, '#4f6b2a'], [27, 7, 6, 1, '#3a5220'], [30, 8, 1, 1, '#ffb020'], [33, 9, 2, 1, '#ff7030'], [28, 6, 1, 1, '#ffd23f'],
  [22, 11, 3, 2, '#4f6b2a'], [25, 12, 6, 4, '#4f6b2a'], [25, 12, 6, 1, '#3a5220'], [28, 13, 1, 1, '#ffb020'], [31, 14, 2, 1, '#ff7030'],
]);

/* --------------------------------- gadgets -------------------------------- */

ICONS.grenade = sprite(13, 15, [
  [2, 5, 9, 9, P.G], [1, 6, 11, 7, P.G], [3, 14, 7, 1, P.Gd],                                       // body
  [1, 8, 11, 1, P.Gd], [1, 11, 11, 1, P.Gd], [4, 5, 1, 9, P.Gd], [8, 5, 1, 9, P.Gd],                // grooves
  [2, 6, 2, 2, P.Gl], [5, 6, 2, 1, P.Gl],                                                           // shine
  [4, 2, 5, 3, P.M], [4, 2, 5, 1, P.L],                                                             // fuse cap
  [8, 1, 4, 1, P.L], [11, 2, 1, 5, P.S], [11, 7, 1, 1, P.Sd],                                       // lever
  [1, 0, 3, 1, P.Y], [0, 1, 1, 2, P.Y], [1, 3, 2, 1, P.Y], [3, 1, 1, 1, '#c9a020'],                  // pin ring
]);

ICONS.medkit = sprite(16, 13, [
  [5, 0, 6, 1, P.D], [5, 0, 1, 3, P.D], [10, 0, 1, 3, P.D],                                         // handle
  [0, 3, 16, 10, '#eef0ea'], [0, 3, 16, 1, '#ffffff'], [0, 12, 16, 1, '#c9ccc4'], [15, 4, 1, 8, '#d8dbd3'],
  [7, 5, 2, 6, '#2fae4a'], [5, 7, 6, 2, '#2fae4a'], [7, 5, 2, 1, '#5fd06a'], [5, 7, 2, 1, '#5fd06a'],  // green cross
  [0, 7, 1, 2, '#a8aca2'], [15, 7, 1, 2, '#a8aca2'],                                                // latches
]);

/* -------------------------------- HUD icons ------------------------------- */

// armor: a blocky blue shield
ICONS.shield = sprite(7, 8, [{
  pal: { B: '#4fa8ff', L: '#b8e4ff', d: '#2a6ab8' },
  rows: ['BBBBBBd', 'BLLBBBd', 'BLBBBBd', 'BBBBBBd', 'BBBBBBd', '.BBBBd.', '..BBd..', '...d...'],
}]);

ICONS.heart = sprite(7, 7, [{
  pal: { R: P.R, W: '#ffb3a8', d: P.Rd },
  rows: ['.RR.RR.', 'RWRRRRR', 'RRRRRRR', 'RRRRRRd', '.RRRRd.', '..RRd..', '...d...'],
}]);

ICONS.skull = sprite(9, 9, [{
  pal: { W: '#f1efe6', s: '#c9c4b3', K: '#1a1a1a' },
  rows: ['..WWWWW..', '.WWWWWWW.', 'WWWWWWWWW', 'WKKWWWKKW', 'WKKWsWKKW',
    'WWWWKWWWs', '.sWWWWWs.', '..WKWKW..', '..sWWWs..'],
}]);

ICONS.zombie = sprite(10, 10, [{
  pal: { d: '#3d5a2c', G: '#79a35a', g: '#5d8443', K: '#1a1f14', R: '#ff3b30', W: '#e8e4cf', m: '#5a1414' },
  rows: ['dddddddddd', 'dGGGGGGGGd', 'GGGGGGGGGg', 'GKKGGGGKKg', 'GKRGGGGRKg',
    'GGGGggGGGg', 'GGGGGGGGGg', 'GmmmmmmmmG', 'GmWmWmWmmg', 'gggggggggg'],
}]);

// the player's badge: a blocky soldier's head in an army helmet
ICONS.player = sprite(10, 10, [{
  pal: { h: '#5d6b34', H: '#7d8c48', s: '#e0b48a', S: '#c99a6e', K: '#1a1a1a', m: '#8a4a3a', b: '#3d4822' },
  rows: ['.HHHHHHHH.', 'HHhhhhhhhH', 'bbbbbbbbbb', 'ssssssssss', 'sKKssssKKs', 'ssssssssss', 'sssSSSsssS', 'ssmmmmmssS', 'SsssssssSS', '.SSSSSSSS.'],
}]);

// a blocky gold coin with corners knocked off and a stamped square in the middle
ICONS.coin = sprite(9, 9, [(set) => {
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
    const ax = Math.abs(x - 4), ay = Math.abs(y - 4);
    if (ax + ay > 6) continue;
    let c = '#ffd23f';
    if (Math.max(ax, ay) === 2) c = '#d99a12';
    if (x + y >= 10 && Math.max(ax, ay) > 2) c = '#e0a81a';
    if ((x === 2 && y < 4) || (y === 2 && x < 4)) c = '#fff4b0';
    set(x, y, c);
  }
}]);

const STAR_ROWS = ['....Y....', '...YYY...', 'YYYYYYYYY', '.YYYYYYY.', '..YYYYY..', '..YY.YY..', '.YY...YY.'];
ICONS.star = sprite(9, 7, [{ pal: { Y: '#ffd23f' }, rows: STAR_ROWS }, [4, 0, 1, 1, '#fff4b0'], [3, 1, 1, 1, '#fff4b0'], [1, 2, 3, 1, '#ffe27a']]);
ICONS.starOff = sprite(9, 7, [{ pal: { Y: '#3a4049' }, rows: STAR_ROWS }, [4, 0, 1, 2, '#4a515c']]);

ICONS.ammo = sprite(11, 9, [
  ...[0, 4, 8].map((x) => (set) => {
    for (let y = 2; y < 9; y++) set(x, y, '#c98b2a'); set(x + 1, 2, '#e8b04a');
    for (let y = 3; y < 9; y++) set(x + 1, y, '#e8b04a'); set(x + 2, 2, '#c98b2a');
    for (let y = 3; y < 9; y++) set(x + 2, y, '#a06a1a');
    set(x + 1, 0, '#d6d9de'); set(x, 1, '#b8bcc4'); set(x + 1, 1, '#d6d9de'); set(x + 2, 1, '#9aa0aa');
  }),
]);

function polar(fn) {
  return (set) => {
    for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
      const c = fn(x, y, Math.hypot(x, y), Math.atan2(y, x));
      if (c) set(x + 8, y + 8, c);
    }
  };
}

ICONS.gear = sprite(17, 17, [polar((x, y, r, a) => {
  const tooth = Math.cos(a * 8) > 0.35;
  if (r < 2.6) return null;
  if (r < 5.4) return y < -1 ? '#e3e7ee' : '#b8c0cc';
  if (r < 7.4 && tooth) return y < 0 ? '#c7d0da' : '#8d98a6';
  return null;
})]);

ICONS.play = sprite(12, 14, [(set) => {
  for (let x = 0; x < 12; x++) {
    const half = 7 - x * 0.58;
    for (let y = 0; y < 14; y++) if (Math.abs(y - 6.5) <= half) set(x, y, y < 6 ? '#ffffff' : '#dfe6ee');
  }
}]);

ICONS.pause = sprite(10, 12, [[0, 0, 3, 12, '#ffffff'], [6, 0, 3, 12, '#ffffff'], [0, 6, 3, 6, '#d6dde6'], [6, 6, 3, 6, '#d6dde6']]);

ICONS.back = sprite(12, 12, [(set) => {
  for (let x = 0; x < 6; x++) for (let y = 0; y < 12; y++) if (Math.abs(y - 5.5) <= x) set(x, y, '#ffffff');
  for (let x = 5; x < 12; x++) for (let y = 4; y < 8; y++) set(x, y, '#ffffff');
}]);

ICONS.crosshair = sprite(17, 17, [polar((x, y) => {
  const m = Math.max(Math.abs(x), Math.abs(y));
  if (m >= 6 && m <= 7 && Math.min(Math.abs(x), Math.abs(y)) > 1) return '#ffffff';
  if ((x === 0 || y === 0) && m >= 3 && m <= 8) return '#ffffff';
  if (m === 0) return '#ff5040';
  return null;
})]);

ICONS.reload = sprite(17, 17, [polar((x, y, r, a) => {
  const deg = (a * 180 / Math.PI + 360) % 360;
  if (r > 4.6 && r < 7.2 && deg > 40) return '#ffffff';
  return null;
}), (set) => {
  // arrow head at the start of the ring (pointing clockwise)
  const pts = [[13, 9], [14, 9], [15, 9], [16, 9], [12, 9], [14, 10], [15, 10], [13, 10], [14, 11]];
  for (const [x, y] of pts) set(x, y, '#ffffff');
  for (const [x, y] of [[11, 8], [12, 8], [13, 8], [14, 8], [15, 8], [16, 8], [17, 8]]) set(x, y, '#ffffff');
}]);

ICONS.jump = sprite(14, 14, [(set) => {
  for (let y = 0; y < 7; y++) for (let x = 0; x < 14; x++) if (Math.abs(x - 6.5) <= y) set(x, y, '#ffffff');
  for (let y = 7; y < 14; y++) for (let x = 4; x < 10; x++) set(x, y, y > 10 ? '#d6dde6' : '#ffffff');
}]);

ICONS.scope = sprite(17, 17, [polar((x, y) => {
  const m = Math.max(Math.abs(x), Math.abs(y));
  if (m >= 7 && m <= 8) return '#ffffff';
  if ((x === 0 || y === 0) && m < 6) return m === 0 ? '#ff5040' : '#ffffff';
  return null;
})]);

ICONS.arrowUp = sprite(13, 8, [(set) => {
  for (let y = 0; y < 8; y++) for (let x = 0; x < 13; x++) {
    if (Math.abs(x - 6) <= Math.floor(y * 0.85)) set(x, y, y < 4 ? '#ff5a40' : '#d2281c');
  }
}]);

ICONS.lock = sprite(12, 14, [
  [2, 0, 8, 2, '#c7d0da'], [2, 0, 2, 6, '#c7d0da'], [8, 0, 2, 6, '#c7d0da'], [4, 0, 4, 1, '#e3e7ee'],
  [0, 6, 12, 8, '#f0b400'], [0, 6, 12, 1, '#ffd84a'], [0, 13, 12, 1, '#b07800'],
  [5, 8, 2, 2, '#3a2a00'], [5, 10, 2, 2, '#3a2a00'],
]);

/* ---------------------------------- logo ---------------------------------- */

/** Small value-noise for the camo pattern. */
function camoNoise(seed) {
  const h = (x, y) => {
    let n = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const v = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  return (x, y) => v(x / 9, y / 9) * 0.65 + v(x / 4, y / 4) * 0.35;
}

/**
 * The title: chunky letters filled with a pixel camouflage pattern, extruded
 * downward, with a thick dark outline. Drawn on a grid of "sub pixels" (each
 * font pixel is B x B of them), then blown up by `scale`.
 */
export function logoCanvas(text, scale = 3) {
  const B = 4, DEPTH = 5, OUT = 2;
  const pad = OUT + DEPTH + 2;
  const W = measure(text) * B + pad * 2, H = GLYPH_H * B + pad * 2;
  const face = new Uint8Array(W * H);
  forEachPixel(text, 0, 0, (px, py) => {
    for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      face[(pad - DEPTH + py * B + j) * W + (pad - DEPTH + px * B + i)] = 1;
    }
  });
  const ext = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!face[y * W + x]) continue;
    for (let k = 1; k <= DEPTH; k++) {
      const xx = x + Math.round(k * 0.5), yy = y + k;
      if (xx < W && yy < H) ext[yy * W + xx] = Math.max(ext[yy * W + xx], k);
    }
  }
  const body = (x, y) => x >= 0 && y >= 0 && x < W && y < H && (face[y * W + x] || ext[y * W + x]);
  const camo = camoNoise(7), camo2 = camoNoise(19);
  const CAMO = ['#3b4424', '#6f7d3c', '#a89a5e', '#7a5a36'];

  const c = document.createElement('canvas');
  c.width = W * scale;
  c.height = H * scale;
  const ctx = c.getContext('2d', CANVAS_2D);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let col = null;
      if (face[y * W + x]) {
        const n = camo(x, y), n2 = camo2(x + 40, y);
        col = n > 0.62 ? CAMO[0] : n > 0.47 ? CAMO[1] : n2 > 0.55 ? CAMO[3] : CAMO[2];
        if (!face[(y - 1) * W + x] || !face[y * W + x - 1]) col = '#d8cc8a';
      } else if (ext[y * W + x]) {
        col = ext[y * W + x] <= 2 ? '#2f3a1a' : '#1f2712';
      } else {
        for (let j = -OUT; j <= OUT && !col; j++) {
          for (let i = -OUT; i <= OUT; i++) if (body(x + i, y + j)) { col = '#0c0e08'; break; }
        }
      }
      if (col) { ctx.fillStyle = col; ctx.fillRect(x * scale, y * scale, scale, scale); }
    }
  }
  c.className = 'plogo';
  c.style.width = c.width + 'px';
  c.style.height = c.height + 'px';
  return c;
}

/* -------------------------------- app icon -------------------------------- */

/** A 32x32 pixel icon: a helmeted zombie under the moon. Also the favicon. */
export function appIconSprite() {
  return sprite(30, 30, [
    // night background with rounded corners
    (set) => {
      for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) {
        const cx = Math.min(x, 29 - x), cy = Math.min(y, 29 - y);
        if (cx + cy < 3) continue;
        const t = y / 29;
        set(x, y, t < 0.33 ? '#22366b' : t < 0.66 ? '#182852' : '#101c3a');
      }
      for (const [x, y] of [[3, 4], [9, 2], [14, 5], [4, 12], [27, 14], [2, 20]]) set(x, y, '#cfd8ff');
    },
    // moon
    (set) => {
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
        if (x * x + y * y <= 17) set(23 + x, 6 + y, (x + y > 2) ? '#d8d3a0' : '#f6f2cf');
      }
      set(21, 5, '#cfc993'); set(24, 8, '#cfc993');
    },
    // zombie face
    { x: 6, y: 11, pal: { G: '#79a35a', g: '#5d8443', K: '#141a10', R: '#ff3b30', m: '#5a1414', W: '#ece6cc', s: '#2e3b22' },
      rows: [
        'GGGGGGGGGGGGGGGGg',
        'GGGGGGGGGGGGGGGGg',
        'GKKKGGGGGGGGKKKKg',
        'GKKRGGGGGGGGKRKKg',
        'GKKKGGGGGsGGKKKKg',
        'GGGGGGGGGsGGGGGGg',
        'GGGGGGGgggGGGGGGg',
        'GGsGsGGGGGGGGGGGg',
        'GGGsGGGGGGGGGGGGg',
        'GGmmmmmmmmmmmmGGg',
        'GGmWmWmmWmWmWmGGg',
        'GGmmmmmmmmmmmmGGg',
        'GGGGGGGGGGGGGGGGg',
        'gggggggggggggggggg',
      ] },
    // a blocky army helmet: stacked slabs, each a little wider than the last
    (set) => {
      const rows = [[9, 20, '#a3b468'], [7, 22, '#8a9a52'], [6, 23, '#7d8c48'], [5, 24, '#64733a'], [5, 24, '#5a6833'], [4, 25, '#4a5729']];
      rows.forEach(([x0, x1, c], i) => { for (let x = x0; x <= x1; x++) set(x, 5 + i, c); });
      for (let x = 3; x < 27; x++) set(x, 11, '#3d4822');
      for (let x = 10; x <= 12; x++) set(x, 6, '#b8c87a');
    },
    // red crosshair in the corner
    (set) => {
      for (let a = 0; a < Math.PI * 2; a += 0.15) set(24 + Math.cos(a) * 3.2, 24 + Math.sin(a) * 3.2, '#ff4030');
      for (let i = -5; i <= 5; i++) if (Math.abs(i) > 1) { set(24 + i, 24, '#ff4030'); set(24, 24 + i, '#ff4030'); }
    },
  ]);
}

export function appIconCanvas(size) {
  const spr = appIconSprite();
  const scale = Math.max(1, Math.floor(size / spr.w));
  const c = document.createElement('canvas');
  c.width = c.height = spr.w * scale;
  paintSprite(c.getContext('2d', CANVAS_2D), spr, 0, 0, scale);
  return c;
}
