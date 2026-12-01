/* =============================================================================
   A tiny 5x7 bitmap font, drawn pixel by pixel onto canvases. Every piece of
   text in the game goes through here so the whole thing keeps one chunky look.
   ========================================================================== */

import { CANVAS_2D } from './util.js';

const G = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  ',': ['..', '..', '..', '..', '..', '.#', '#.'],
  ':': ['.', '.', '#', '.', '.', '#', '.'],
  '!': ['#', '#', '#', '#', '#', '.', '#'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '-': ['...', '...', '...', '###', '...', '...', '...'],
  '+': ['...', '...', '.#.', '###', '.#.', '...', '...'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '.#.##', '#..##'],
  "'": ['#', '#', '.', '.', '.', '.', '.'],
  '(': ['.#', '#.', '#.', '#.', '#.', '#.', '.#'],
  ')': ['#.', '.#', '.#', '.#', '.#', '.#', '#.'],
  '<': ['...#', '..#.', '.#..', '#...', '.#..', '..#.', '...#'],
  '>': ['#...', '.#..', '..#.', '...#', '..#.', '.#..', '#...'],
  '~': ['.......', '.##.##.', '#..#..#', '#..#..#', '.##.##.', '.......', '.......'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
  '#': ['.#.#.', '#####', '.#.#.', '.#.#.', '.#.#.', '#####', '.#.#.'],
  ' ': ['...', '...', '...', '...', '...', '...', '...'],
  '_': ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
};

export const GLYPH_H = 7;
const SPACING = 1;

// Pre-split each glyph into a list of lit pixels.
const GLYPHS = {};
for (const [ch, rows] of Object.entries(G)) {
  const pts = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#') pts.push(x, y);
  });
  GLYPHS[ch] = { w: rows[0].length, pts };
}

const glyphFor = (ch) => GLYPHS[ch] || GLYPHS[ch.toUpperCase()] || GLYPHS['?'];

/** Width of a line of text in font pixels. */
export function measure(text) {
  let w = 0;
  for (const ch of String(text)) w += glyphFor(ch).w + SPACING;
  return Math.max(0, w - SPACING);
}

/**
 * Calls plot(x, y) for every lit pixel of `text`, in font pixels, starting at
 * (ox, oy). Shared by the plain renderer and the logo renderer.
 */
export function forEachPixel(text, ox, oy, plot) {
  let x = ox;
  for (const ch of String(text)) {
    const g = glyphFor(ch);
    for (let i = 0; i < g.pts.length; i += 2) plot(x + g.pts[i], oy + g.pts[i + 1]);
    x += g.w + SPACING;
  }
}

/** Draws text in one colour at a pixel scale. */
export function drawText(ctx, text, x, y, scale, color) {
  ctx.fillStyle = color;
  forEachPixel(text, 0, 0, (px, py) => ctx.fillRect(x + px * scale, y + py * scale, scale, scale));
}

/**
 * Draws text with an optional outline and drop shadow, the way every label in
 * the game is drawn. Returns the size used, in canvas pixels.
 */
export function drawStyledText(ctx, text, x, y, opts = {}) {
  const {
    scale = 3, color = '#ffffff', outline = '#111111', shadow = 'rgba(0,0,0,0.45)',
    shade = null,
  } = opts;
  const s = scale;
  if (shadow) {
    ctx.fillStyle = shadow;
    forEachPixel(text, 0, 0, (px, py) => ctx.fillRect(x + (px + 1) * s, y + (py + 2) * s, s * 2, s * 2));
  }
  if (outline) {
    ctx.fillStyle = outline;
    forEachPixel(text, 0, 0, (px, py) => ctx.fillRect(x + (px - 1) * s + s, y + (py - 1) * s + s, s * 3, s * 3));
  }
  forEachPixel(text, 0, 0, (px, py) => {
    ctx.fillStyle = shade && py >= 4 ? shade : color;
    ctx.fillRect(x + (px + 1) * s, y + (py + 1) * s, s, s);
  });
  return { w: (measure(text) + 3) * s, h: (GLYPH_H + 4) * s };
}

/**
 * A canvas holding one label, sized so CSS can show it 1:1 with
 * image-rendering: pixelated.
 */
export function textCanvas(text, opts = {}) {
  const scale = opts.scale || 3;
  const c = document.createElement('canvas');
  c.width = Math.max(1, (measure(text) + 3) * scale);
  c.height = (GLYPH_H + 4) * scale;
  const ctx = c.getContext('2d', CANVAS_2D);
  drawStyledText(ctx, text, 0, 0, opts);
  c.className = 'ptext';
  c.style.width = c.width + 'px';
  c.style.height = c.height + 'px';
  return c;
}

/**
 * A label that can change. Redraws only when the text actually changes, which
 * matters for HUD numbers that are set every frame.
 */
export class PixelLabel {
  constructor(text = '', opts = {}) {
    this.opts = opts;
    this.text = null;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'ptext';
    this.ctx = this.canvas.getContext('2d', CANVAS_2D);
    this.set(text);
  }

  set(text, color) {
    text = String(text);
    const key = text + '|' + (color || '');
    if (key === this.text) return;
    this.text = key;
    const opts = color ? { ...this.opts, color } : this.opts;
    const s = opts.scale || 3;
    const w = Math.max(1, (measure(text) + 3) * s);
    const h = (GLYPH_H + 4) * s;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
    } else {
      this.ctx.clearRect(0, 0, w, h);
    }
    drawStyledText(this.ctx, text, 0, 0, opts);
  }
}
