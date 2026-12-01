/* =============================================================================
   The zombies. Eight original blocky designs, each with its own pixel skin,
   walk cycle, attack and death animation:

     normal            shambles at you with its arms out
     headless          faster, flails wildly, no head to shoot
     crawler           drags itself along the ground on its arms
     headlessCrawler   a quicker crawler with nothing above the shoulders
     slug              a glowing slime slug that spits slime from range
     spider            fast, and pounces from a few metres away
     pigeon            a black pigeon that circles overhead and dive-bombs
     tank              huge, two heads, slams the ground; heads can be shot off

   Every zombie flashes red for a split second when it is hit.
   ========================================================================== */
import * as THREE from 'three';
import { SkinAtlas, atlasBox } from './voxel.js';
import { shade } from './textures.js';
import { seeded, rand, pick, clamp, turnToward, chance, easeInQuad, easeOutCubic, smooth } from './util.js';

/* --------------------------------- the types -------------------------------- */

export const TYPES = {
  normal: {
    label: 'ZOMBIE', hp: 100, speed: 2.1, damage: 10, radius: 0.4, points: 10, height: 1.85,
    reach: 1.45, windup: 0.42, cooldown: 1.1, scale: 0.95, blood: 0x7a1410,
    boxes: [
      { min: [-0.3, 0, -0.18], max: [0.3, 1.45, 0.18] },
      { min: [-0.5, 1.12, -0.1], max: [0.5, 1.5, 0.82] },
      { min: [-0.27, 1.45, -0.27], max: [0.27, 1.97, 0.27], head: 1 },
    ],
  },
  headless: {
    label: 'HEADLESS', hp: 85, speed: 2.75, damage: 12, radius: 0.4, points: 12, height: 1.5,
    reach: 1.45, windup: 0.3, cooldown: 0.9, scale: 0.95, blood: 0x7a1410,
    boxes: [
      { min: [-0.3, 0, -0.18], max: [0.3, 1.55, 0.18] },
      { min: [-0.55, 0.9, -0.35], max: [0.55, 1.55, 0.75] },
    ],
  },
  crawler: {
    label: 'CRAWLER', hp: 70, speed: 1.55, damage: 8, radius: 0.42, points: 12, height: 0.65,
    reach: 1.3, windup: 0.35, cooldown: 1.0, scale: 1, blood: 0x7a1410,
    boxes: [
      { min: [-0.34, 0, -0.5], max: [0.34, 0.4, 0.42] },
      { min: [-0.42, 0, 0.2], max: [0.42, 0.36, 0.88] },
      { min: [-0.24, 0.16, 0.32], max: [0.24, 0.66, 0.82], head: 1 },
    ],
  },
  headlessCrawler: {
    label: 'HEADLESS CRAWLER', hp: 55, speed: 2.05, damage: 8, radius: 0.42, points: 14, height: 0.45,
    reach: 1.3, windup: 0.3, cooldown: 0.9, scale: 1, blood: 0x7a1410,
    boxes: [
      { min: [-0.34, 0, -0.5], max: [0.34, 0.42, 0.48] },
      { min: [-0.42, 0, 0.2], max: [0.42, 0.36, 0.88] },
    ],
  },
  slug: {
    label: 'SLIME SLUG', hp: 160, speed: 1.1, damage: 10, radius: 0.6, points: 20, height: 1.0,
    reach: 1.55, windup: 0.5, cooldown: 1.3, scale: 1, blood: 0x58d040,
    spitRange: 13, spitCooldown: 3.4, spitDamage: 9,
    boxes: [
      { min: [-0.42, 0, -1.45], max: [0.42, 0.72, 0.92] },
      { min: [-0.3, 0.5, 0.55], max: [0.3, 1.0, 0.86], head: 1 },
    ],
  },
  spider: {
    label: 'SPIDER', hp: 55, speed: 4.6, damage: 12, radius: 0.55, points: 18, height: 1.0,
    reach: 1.35, windup: 0.18, cooldown: 0.9, scale: 1, blood: 0x5a8a2a,
    boxes: [
      { min: [-0.6, 0.25, -0.95], max: [0.6, 1.0, 0.55] },
      { min: [-0.3, 0.42, 0.0], max: [0.3, 0.86, 0.52], head: 1 },
    ],
  },
  pigeon: {
    label: 'BLACK PIGEON', hp: 30, speed: 7.5, damage: 6, radius: 0.35, points: 16, height: 0.5,
    scale: 1.25, blood: 0x6a1010, flying: true,
    boxes: [
      { min: [-0.36, -0.22, -0.38], max: [0.36, 0.24, 0.38] },
      { min: [-0.15, 0.1, 0.18], max: [0.15, 0.4, 0.46], head: 1 },
    ],
  },
  tank: {
    label: 'DOUBLE HEAD TANK', hp: 700, speed: 1.4, damage: 22, radius: 0.85, points: 120, height: 2.75,
    reach: 2.6, windup: 0.8, cooldown: 2.2, scale: 1.1, blood: 0x7a1410, headHp: 180,
    boxes: [
      { min: [-0.7, 0, -0.45], max: [0.7, 2.05, 0.5] },
      { min: [-1.15, 0.4, -0.32], max: [1.15, 1.98, 0.38] },
      { min: [-0.6, 1.95, -0.22], max: [-0.02, 2.58, 0.45], head: 1, index: 0 },
      { min: [0.02, 1.95, -0.22], max: [0.6, 2.58, 0.45], head: 1, index: 1 },
    ],
  },
};

export const TYPE_IDS = Object.keys(TYPES);

/* ---------------------------------- skins ----------------------------------- */

function px(ctx, r, x, y, c) {
  if (x < 0 || y < 0 || x >= r.w || y >= r.h) return;
  ctx.fillStyle = c; ctx.fillRect(r.x + x, r.y + y, 1, 1);
}
function box(ctx, r, x, y, w, h, c) {
  ctx.fillStyle = c;
  ctx.fillRect(r.x + Math.max(0, x), r.y + Math.max(0, y), Math.min(w, r.w - x), Math.min(h, r.h - y));
}
function noise(ctx, r, base, amt, rnd) {
  for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) px(ctx, r, i, j, shade(base, (rnd() - 0.5) * 2 * amt));
}
function speckle(ctx, r, colors, n, rnd) {
  for (let k = 0; k < n; k++) px(ctx, r, (rnd() * r.w) | 0, (rnd() * r.h) | 0, colors[(rnd() * colors.length) | 0]);
}

/** A zombie face on an 8x8 (or larger) front face. */
function face(ctx, r, P, rnd, style = 0) {
  const w = r.w, h = r.h;
  const ex = Math.max(1, Math.round(w * 0.12)), ey = Math.round(h * 0.38);
  box(ctx, r, ex, ey, 2, 2, P.socket);
  box(ctx, r, w - ex - 2, ey, 2, 2, P.socket);
  if (style === 1) {
    // one eye stitched shut
    px(ctx, r, ex, ey, P.socket); box(ctx, r, ex, ey + 1, 2, 1, P.scar);
    box(ctx, r, w - ex - 3, ey - 1, 3, 3, P.socket); px(ctx, r, w - ex - 2, ey, P.eye);
  } else {
    px(ctx, r, ex + 1, ey + 1, P.eye);
    px(ctx, r, w - ex - 2, ey + 1, P.eye);
  }
  box(ctx, r, ex, ey - 1, 2, 1, shade(P.skin, -0.3));
  box(ctx, r, w - ex - 2, ey - 1, 2, 1, shade(P.skin, -0.3));
  const cx = Math.floor(w / 2);
  px(ctx, r, cx - 1, ey + 2, shade(P.skin, -0.35)); px(ctx, r, cx, ey + 2, shade(P.skin, -0.35));
  const my = Math.min(h - 2, ey + 4);
  box(ctx, r, ex, my, w - ex * 2, 1, P.mouth);
  px(ctx, r, ex + 1, my + 1, P.mouth); px(ctx, r, w - ex - 3, my + 1, P.mouth);
  for (let x = ex + 1; x < w - ex - 1; x += 2) px(ctx, r, x, my, P.tooth);
  if (style === 2) { box(ctx, r, cx - 1, my + 1, 2, 2, P.tongue || '#b04050'); }
  // a scar
  px(ctx, r, w - 2, 1, P.scar); px(ctx, r, w - 1, 2, P.scar); px(ctx, r, w - 2, 3, P.scar);
}

const BASE_PAL = {
  socket: '#151a10', eye: '#ff3b2a', mouth: '#4a1010', tooth: '#d8d2b0', scar: '#3a2418',
  blood: '#6e1a14', boots: '#2a2520', bone: '#e8e2c8', flesh: '#7a1612',
};

/** Shared painter for the walking humanoids. */
function paintHumanoid(atlas, P, rnd, opts = {}) {
  const parts = {};
  if (!opts.headless) {
    parts.head = atlas.part(0.5, 0.5, 0.5, (ctx, r, f) => {
      noise(ctx, r, P.skin, 0.07, rnd);
      if (f === 'py') speckle(ctx, r, [P.hair, shade(P.hair, 0.15)], 26, rnd);
      else if (f === 'ny') noise(ctx, r, shade(P.skin, -0.2), 0.05, rnd);
      else {
        box(ctx, r, 0, 0, r.w, 1, P.hair);
        for (let x = 0; x < r.w; x++) if (rnd() < 0.5) px(ctx, r, x, 1, P.hair);
        if (f === 'pz') face(ctx, r, P, rnd, opts.faceStyle || 0);
        if (f === 'nz') { box(ctx, r, 0, 0, r.w, 3, P.hair); px(ctx, r, 2, 5, P.blood); }
      }
    });
  } else {
    parts.stump = atlas.part(0.28, 0.08, 0.26, (ctx, r, f) => {
      noise(ctx, r, P.flesh, 0.12, rnd);
      if (f === 'py') { px(ctx, r, (r.w / 2) | 0, (r.h / 2) | 0, P.bone); px(ctx, r, (r.w / 2 | 0) - 1, (r.h / 2) | 0, '#4a0a08'); }
    });
  }
  parts.torso = atlas.part(0.52, 0.7, 0.28, (ctx, r, f) => {
    noise(ctx, r, P.shirt, 0.07, rnd);
    if (f === 'py') { noise(ctx, r, P.skin, 0.06, rnd); box(ctx, r, 1, 0, 2, r.h, P.shirt); box(ctx, r, r.w - 3, 0, 2, r.h, P.shirt); }
    if (f === 'pz' || f === 'nz') {
      if (opts.overalls) {
        box(ctx, r, 0, 0, 2, 3, P.skin); box(ctx, r, r.w - 2, 0, 2, 3, P.skin);
        box(ctx, r, 2, 0, 1, 4, P.shirtDark); box(ctx, r, r.w - 3, 0, 1, 4, P.shirtDark);
        if (f === 'pz') { box(ctx, r, 2, 4, 3, 2, P.patch); px(ctx, r, 3, 5, '#c0302a'); }
        if (opts.headless && f === 'pz') { box(ctx, r, 3, 0, 2, 4, P.blood); px(ctx, r, 4, 4, P.blood); px(ctx, r, 3, 6, P.blood); }
      } else {
        box(ctx, r, 0, 0, 2, 2, P.skin); box(ctx, r, r.w - 2, 0, 2, 2, P.skin);
        box(ctx, r, 3, 0, 2, 1, P.skin);
      }
      for (let k = 0; k < 4; k++) { const x = (rnd() * (r.w - 1)) | 0, y = 2 + ((rnd() * (r.h - 4)) | 0); box(ctx, r, x, y, 1 + (rnd() < 0.5 ? 1 : 0), 1, P.skin); }
      for (let k = 0; k < 5; k++) px(ctx, r, (rnd() * r.w) | 0, r.h - 3 + ((rnd() * 2) | 0), P.blood);
    }
    if (f !== 'py' && f !== 'ny') box(ctx, r, 0, r.h - 1, r.w, 1, P.belt || '#3a2a1a');
  });
  const arm = (sleeve) => atlas.part(0.24, 0.7, 0.24, (ctx, r, f) => {
    noise(ctx, r, P.skin, 0.08, rnd);
    if (f === 'ny') { noise(ctx, r, shade(P.skin, -0.18), 0.05, rnd); return; }
    if (f === 'py') return;
    if (sleeve) box(ctx, r, 0, 0, r.w, 5, P.shirt);
    box(ctx, r, 0, r.h - 2, r.w, 2, shade(P.skin, -0.15));
    speckle(ctx, r, [shade(P.skin, -0.25), P.blood], 3, rnd);
  });
  parts.arm = arm(opts.overalls);
  const leg = (torn) => atlas.part(0.25, 0.75, 0.25, (ctx, r, f) => {
    noise(ctx, r, P.pants, 0.06, rnd);
    if (f === 'ny') { noise(ctx, r, P.boots, 0.05, rnd); return; }
    if (f === 'py') return;
    if (P.camo) speckle(ctx, r, P.camo, 10, rnd);
    box(ctx, r, 0, r.h - 2, r.w, 2, P.boots);
    if (torn) { box(ctx, r, 1, r.h - 4, 2, 2, P.skin); px(ctx, r, 0, r.h - 5, P.skin); }
  });
  parts.legL = leg(false);
  parts.legR = leg(true);
  return parts;
}

function makeSkins() {
  const S = {};
  const geos = (atlas, parts) => {
    const g = {};
    for (const [k, p] of Object.entries(parts)) g[k] = atlasBox(atlas, p);
    return g;
  };

  // NORMAL - a soldier who did not make it: olive vest, camo trousers
  {
    const rnd = seeded(201), atlas = new SkinAtlas(128, 128);
    const P = { ...BASE_PAL, skin: '#6f9a52', hair: '#2f3a22', shirt: '#5b6a3a', shirtDark: '#46532c', pants: '#4f5a32', camo: ['#3b4424', '#6e6a3e', '#5b4a30'] };
    S.normal = { atlas, geo: geos(atlas, paintHumanoid(atlas, P, rnd)) };
  }
  // HEADLESS - mechanic's overalls, blood down the front
  {
    const rnd = seeded(202), atlas = new SkinAtlas(128, 128);
    const P = { ...BASE_PAL, skin: '#7f9c6c', hair: '#2f3a22', shirt: '#4a5a6e', shirtDark: '#33404f', pants: '#465568', patch: '#e8e4d8', belt: '#2a3340' };
    S.headless = { atlas, geo: geos(atlas, paintHumanoid(atlas, P, rnd, { headless: true, overalls: true })) };
  }
  // CRAWLERS
  const crawler = (seed, P, headless) => {
    const rnd = seeded(seed), atlas = new SkinAtlas(128, 128);
    const parts = {};
    parts.torso = atlas.part(0.5, 0.3, 0.72, (ctx, r, f) => {
      noise(ctx, r, P.shirt, 0.08, rnd);
      if (P.checks) for (let y = 0; y < r.h; y += 3) for (let x = 0; x < r.w; x++) if ((x + y) % 4 === 0) px(ctx, r, x, y, P.checks);
      if (f === 'nz') { noise(ctx, r, P.flesh, 0.12, rnd); px(ctx, r, (r.w / 2) | 0, (r.h / 2) | 0, P.bone); }
      if (f === 'pz') { box(ctx, r, (r.w / 2 | 0) - 1, 0, 3, r.h, P.skin); }
      speckle(ctx, r, [P.skin, P.blood, P.blood], 8, rnd);
    });
    if (!headless) {
      parts.head = atlas.part(0.44, 0.44, 0.44, (ctx, r, f) => {
        noise(ctx, r, P.skin, 0.07, rnd);
        if (f === 'py') speckle(ctx, r, [P.hair], 18, rnd);
        else if (f === 'pz') { box(ctx, r, 0, 0, r.w, 1, P.hair); face(ctx, r, P, rnd, 1); }
        else if (f !== 'ny') box(ctx, r, 0, 0, r.w, 2, P.hair);
      });
    } else {
      parts.stump = atlas.part(0.26, 0.24, 0.08, (ctx, r, f) => {
        noise(ctx, r, P.flesh, 0.12, rnd);
        if (f === 'pz') px(ctx, r, (r.w / 2) | 0, (r.h / 2) | 0, P.bone);
      });
    }
    parts.arm = atlas.part(0.2, 0.62, 0.2, (ctx, r, f) => {
      noise(ctx, r, P.skin, 0.08, rnd);
      if (f !== 'py' && f !== 'ny') { box(ctx, r, 0, 0, r.w, 3, P.shirt); box(ctx, r, 0, r.h - 2, r.w, 2, shade(P.skin, -0.2)); }
    });
    parts.leg = atlas.part(0.22, 0.18, 0.2, (ctx, r, f) => {
      noise(ctx, r, P.pants, 0.06, rnd);
      if (f === 'nz') { noise(ctx, r, P.flesh, 0.1, rnd); px(ctx, r, 1, 1, P.bone); }
    });
    return { atlas, geo: geos(atlas, parts) };
  };
  S.crawler = crawler(203, { ...BASE_PAL, skin: '#6a8f58', hair: '#3a2a1a', shirt: '#7a2a22', checks: '#4a1c16', pants: '#3a3f4a' }, false);
  S.headlessCrawler = crawler(204, { ...BASE_PAL, skin: '#79976b', hair: '#2f3a22', shirt: '#b8b29a', pants: '#4b4236' }, true);

  // SLIME SLUG - translucent glowing green
  {
    const rnd = seeded(205), atlas = new SkinAtlas(128, 128);
    const G = '#5fd04a', L = '#a6f27e', D = '#3a9a2e';
    const slime = (mouth) => (ctx, r, f) => {
      noise(ctx, r, G, 0.08, rnd);
      speckle(ctx, r, [L, L, D], Math.max(3, (r.w * r.h / 8) | 0), rnd);
      if (f === 'py') box(ctx, r, 1, 1, Math.max(1, r.w - 3), 1, '#d8ffc0');
      if (mouth && f === 'pz') { box(ctx, r, 2, r.h - 3, r.w - 4, 1, '#1f4a18'); px(ctx, r, 3, r.h - 2, '#1f4a18'); }
    };
    const parts = {
      s0: atlas.part(0.62, 0.5, 0.55, slime(true)), s1: atlas.part(0.78, 0.66, 0.6, slime(false)),
      s2: atlas.part(0.68, 0.56, 0.55, slime(false)), s3: atlas.part(0.5, 0.4, 0.5, slime(false)),
      s4: atlas.part(0.3, 0.22, 0.35, slime(false)), stalk: atlas.part(0.07, 0.36, 0.07, slime(false)),
      eye: atlas.part(0.15, 0.15, 0.15, (ctx, r, f) => {
        noise(ctx, r, '#f2f6e8', 0.04, rnd);
        if (f === 'pz') { box(ctx, r, 0, 0, 2, 2, '#101010'); }
      }),
    };
    S.slug = { atlas, geo: geos(atlas, parts) };
  }
  // SPIDER - black with purple speckle and a red mark on its back
  {
    const rnd = seeded(206), atlas = new SkinAtlas(128, 128);
    const B = '#1c1a22';
    const parts = {
      abdomen: atlas.part(0.78, 0.58, 0.85, (ctx, r, f) => {
        noise(ctx, r, B, 0.1, rnd);
        speckle(ctx, r, ['#3a2a4a', '#2c2636', '#4a3a5a'], 22, rnd);
        if (f === 'py') {
          const cx = (r.w / 2) | 0, cy = (r.h / 2) | 0;
          for (let k = 0; k < 4; k++) { box(ctx, r, cx - k, cy - 4 + k, k * 2 + 1, 1, '#c8202a'); box(ctx, r, cx - k, cy + 4 - k, k * 2 + 1, 1, '#c8202a'); }
          box(ctx, r, cx, cy, 1, 1, '#8a1018');
        }
      }),
      thorax: atlas.part(0.55, 0.38, 0.5, (ctx, r, f) => {
        noise(ctx, r, '#24212b', 0.1, rnd);
        speckle(ctx, r, ['#3a2a4a'], 8, rnd);
      }),
      upper: atlas.part(0.5, 0.07, 0.07, (ctx, r) => { noise(ctx, r, '#2a2630', 0.12, rnd); px(ctx, r, r.w - 1, 0, '#4a4552'); }),
      lower: atlas.part(0.85, 0.06, 0.06, (ctx, r) => { noise(ctx, r, '#2a2630', 0.12, rnd); px(ctx, r, 0, 0, '#4a4552'); }),
      fang: atlas.part(0.05, 0.11, 0.05, (ctx, r) => noise(ctx, r, '#ddd6c0', 0.05, rnd)),
    };
    S.spider = { atlas, geo: geos(atlas, parts) };
  }
  // BLACK PIGEON - dark feathers, a purple-green sheen on the neck
  {
    const rnd = seeded(207), atlas = new SkinAtlas(128, 64, 24);
    const parts = {
      body: atlas.part(0.32, 0.3, 0.52, (ctx, r, f) => {
        noise(ctx, r, '#1d1d24', 0.12, rnd);
        if (f !== 'ny') speckle(ctx, r, ['#33333d', '#2a2a33'], 12, rnd);
        if (f === 'pz') { box(ctx, r, 0, 0, r.w, 3, '#5a2a7a'); box(ctx, r, 1, 1, r.w - 2, 1, '#1f6a4a'); }
      }),
      head: atlas.part(0.22, 0.22, 0.22, (ctx, r, f) => {
        noise(ctx, r, '#202028', 0.1, rnd);
        if (f !== 'py' && f !== 'ny') { box(ctx, r, 0, r.h - 2, r.w, 2, '#5a2a7a'); px(ctx, r, 1, r.h - 2, '#1f6a4a'); px(ctx, r, r.w - 2, r.h - 1, '#1f6a4a'); }
      }),
      beak: atlas.part(0.07, 0.05, 0.11, (ctx, r, f) => { noise(ctx, r, '#8a8a90', 0.05, rnd); if (f === 'nz') noise(ctx, r, '#d8d8d8', 0.03, rnd); }),
      wing: atlas.part(0.48, 0.04, 0.32, (ctx, r, f) => {
        noise(ctx, r, '#25252d', 0.1, rnd);
        if (f === 'py') { box(ctx, r, 2, 2, r.w - 4, 1, '#45454f'); box(ctx, r, 2, 4, r.w - 4, 1, '#45454f'); box(ctx, r, r.w - 3, 0, 3, r.h, '#15151a'); }
      }),
      tail: atlas.part(0.22, 0.03, 0.28, (ctx, r) => { noise(ctx, r, '#22222a', 0.1, rnd); box(ctx, r, 0, r.h - 2, r.w, 1, '#0e0e12'); }),
      leg: atlas.part(0.03, 0.1, 0.03, (ctx, r) => noise(ctx, r, '#c0505a', 0.05, rnd)),
    };
    S.pigeon = { atlas, geo: geos(atlas, parts) };
  }
  // DOUBLE HEAD TANK - armoured vest, bandaged fists, two different faces
  {
    const rnd = seeded(208), atlas = new SkinAtlas(128, 192);
    const P = { ...BASE_PAL, skin: '#5f8048', hair: '#232b19', tongue: '#c05060' };
    const parts = {
      torso: atlas.part(1.25, 1.05, 0.75, (ctx, r, f) => {
        noise(ctx, r, '#3f4a2a', 0.07, rnd);
        if (f === 'py') { noise(ctx, r, P.skin, 0.07, rnd); box(ctx, r, 2, 0, 3, r.h, '#3f4a2a'); box(ctx, r, r.w - 5, 0, 3, r.h, '#3f4a2a'); }
        if (f === 'pz' || f === 'nz') {
          box(ctx, r, 2, 3, r.w - 4, 5, '#6f7478'); box(ctx, r, 2, 3, r.w - 4, 1, '#8a9094');
          box(ctx, r, 3, 10, r.w - 6, 4, '#6f7478'); box(ctx, r, 3, 10, r.w - 6, 1, '#8a9094');
          box(ctx, r, 0, 8, r.w, 1, '#2a2418'); box(ctx, r, 0, 15, r.w, 1, '#2a2418');
          box(ctx, r, 0, 0, 3, 2, P.skin); box(ctx, r, r.w - 3, 0, 3, 2, P.skin);
          speckle(ctx, r, [P.blood, '#2a2418'], 10, rnd);
        }
      }),
      arm: atlas.part(0.46, 1.0, 0.46, (ctx, r, f) => {
        noise(ctx, r, P.skin, 0.08, rnd);
        speckle(ctx, r, [shade(P.skin, -0.25), '#4a6638'], 10, rnd);
        if (f !== 'py' && f !== 'ny') { box(ctx, r, 0, r.h - 5, r.w, 2, '#d8d2b8'); box(ctx, r, 0, r.h - 2, r.w, 1, '#d8d2b8'); px(ctx, r, 2, r.h - 4, P.blood); }
      }),
      fist: atlas.part(0.56, 0.42, 0.56, (ctx, r, f) => {
        noise(ctx, r, shade(P.skin, -0.05), 0.08, rnd);
        if (f === 'pz') for (let x = 1; x < r.w - 1; x += 2) px(ctx, r, x, 1, shade(P.skin, -0.3));
        speckle(ctx, r, [P.blood], 3, rnd);
      }),
      leg: atlas.part(0.48, 0.95, 0.48, (ctx, r, f) => {
        noise(ctx, r, '#3a3530', 0.07, rnd);
        if (f !== 'py' && f !== 'ny') { box(ctx, r, 0, r.h - 3, r.w, 3, '#221e1a'); speckle(ctx, r, [P.skin, '#2a2520'], 6, rnd); }
      }),
      headA: atlas.part(0.5, 0.5, 0.5, (ctx, r, f) => {
        noise(ctx, r, P.skin, 0.07, rnd);
        if (f === 'py') speckle(ctx, r, [P.hair], 20, rnd);
        if (f === 'pz') { face(ctx, r, P, rnd, 0); box(ctx, r, 0, 2, r.w, 1, shade(P.skin, -0.35)); }
      }),
      headB: atlas.part(0.5, 0.5, 0.5, (ctx, r, f) => {
        noise(ctx, r, shade(P.skin, 0.06), 0.07, rnd);
        if (f === 'pz') face(ctx, r, P, rnd, 1);
        if (f === 'pz') box(ctx, r, 3, r.h - 2, 2, 2, P.tongue);
      }),
      neck: atlas.part(0.95, 0.14, 0.5, (ctx, r) => noise(ctx, r, P.skin, 0.06, rnd)),
    };
    S.tank = { atlas, geo: geos(atlas, parts) };
  }
  return S;
}

let SKINS = null;
const EYE_GEO = new THREE.BoxGeometry(1, 1, 1);
const EYE_MAT = new THREE.MeshBasicMaterial({ color: 0xff3a2a });
const EYE_MAT_ORANGE = new THREE.MeshBasicMaterial({ color: 0xff7a20 });

/* ---------------------------------- rigs ------------------------------------ */

function limb(geo, mat, x, y, z, ox, oy, oz) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(ox, oy, oz);
  g.add(m);
  return g;
}

function buildRig(type, mat) {
  const S = SKINS[type];
  const g = S.geo;
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);
  const R = { root, pivot, eyes: [] };
  const M = (geo) => new THREE.Mesh(geo, mat);

  if (type === 'normal' || type === 'headless') {
    const body = new THREE.Group();
    pivot.add(body);
    R.body = body;
    R.legL = limb(g.legL, mat, 0.13, 0.75, 0, 0, -0.375, 0);
    R.legR = limb(g.legR, mat, -0.13, 0.75, 0, 0, -0.375, 0);
    pivot.add(R.legL, R.legR);
    const torso = M(g.torso); torso.position.y = 1.1; body.add(torso);
    R.armL = limb(g.arm, mat, 0.38, 1.4, 0, 0, -0.31, 0);
    R.armR = limb(g.arm, mat, -0.38, 1.4, 0, 0, -0.31, 0);
    body.add(R.armL, R.armR);
    if (type === 'normal') {
      R.head = limb(g.head, mat, 0, 1.45, 0, 0, 0.25, 0);
      body.add(R.head);
    } else {
      const st = M(g.stump); st.position.set(0, 1.49, 0); body.add(st);
    }
  } else if (type === 'crawler' || type === 'headlessCrawler') {
    const torso = M(g.torso); torso.position.set(0, 0.2, 0); pivot.add(torso);
    R.torso = torso;
    if (g.head) { R.head = limb(g.head, mat, 0, 0.3, 0.36, 0, 0.1, 0.2); pivot.add(R.head); }
    else { const st = M(g.stump); st.position.set(0, 0.22, 0.4); pivot.add(st); }
    R.armL = limb(g.arm, mat, 0.3, 0.3, 0.25, 0, -0.29, 0);
    R.armR = limb(g.arm, mat, -0.3, 0.3, 0.25, 0, -0.29, 0);
    pivot.add(R.armL, R.armR);
    for (const x of [0.13, -0.13]) { const l = M(g.leg); l.position.set(x, 0.13, -0.44); pivot.add(l); }
  } else if (type === 'slug') {
    R.segs = [];
    [['s0', 0.62, 0.25], ['s1', 0.08, 0.33], ['s2', -0.45, 0.28], ['s3', -0.92, 0.2], ['s4', -1.28, 0.11]].forEach(([k, z, y]) => {
      const m = M(g[k]); m.position.set(0, y, z); pivot.add(m); R.segs.push({ m, y, z });
    });
    R.stalks = [];
    for (const x of [0.17, -0.17]) {
      const s = new THREE.Group(); s.position.set(x, 0.46, 0.72);
      const st = M(g.stalk); st.position.y = 0.18; s.add(st);
      const eye = M(g.eye); eye.position.set(0, 0.4, 0.02); s.add(eye);
      pivot.add(s); R.stalks.push(s);
    }
  } else if (type === 'spider') {
    const body = new THREE.Group(); body.position.y = 0.62; pivot.add(body); R.body = body;
    const th = M(g.thorax); th.position.set(0, 0, 0.22); body.add(th);
    const ab = M(g.abdomen); ab.position.set(0, 0.08, -0.48); body.add(ab);
    for (const [x, y, s] of [[0.08, 0.1, 0.07], [-0.08, 0.1, 0.07], [0.17, 0.05, 0.055], [-0.17, 0.05, 0.055], [0.05, -0.02, 0.045], [-0.05, -0.02, 0.045]]) {
      const e = new THREE.Mesh(EYE_GEO, EYE_MAT); e.scale.setScalar(s); e.position.set(x, y, 0.48); body.add(e); R.eyes.push(e);
    }
    for (const x of [0.07, -0.07]) { const f = M(g.fang); f.position.set(x, -0.2, 0.44); body.add(f); }
    R.legs = [];
    for (const s of [1, -1]) for (let k = 0; k < 4; k++) {
      const base = new THREE.Group(); base.position.set(s * 0.26, 0, 0.36 - k * 0.16);
      const yaw0 = (k - 1.5) * 0.42 * s;
      base.rotation.y = yaw0;
      const upper = new THREE.Group(); upper.rotation.z = s * 0.75; base.add(upper);
      const um = M(g.upper); um.position.x = s * 0.25; upper.add(um);
      const knee = new THREE.Group(); knee.position.x = s * 0.5; knee.rotation.z = -s * 2.25; upper.add(knee);
      const lm = M(g.lower); lm.position.x = s * 0.42; knee.add(lm);
      body.add(base);
      R.legs.push({ base, upper, knee, s, yaw0, off: ((k + (s > 0 ? 0 : 1)) % 2) * Math.PI });
    }
  } else if (type === 'pigeon') {
    const body = M(g.body); pivot.add(body);
    R.head = new THREE.Group(); R.head.position.set(0, 0.16, 0.24); pivot.add(R.head);
    const hm = M(g.head); hm.position.set(0, 0.06, 0.08); R.head.add(hm);
    const bk = M(g.beak); bk.position.set(0, 0.04, 0.24); R.head.add(bk);
    for (const x of [0.115, -0.115]) { const e = new THREE.Mesh(EYE_GEO, EYE_MAT_ORANGE); e.scale.setScalar(0.045); e.position.set(x, 0.1, 0.14); R.head.add(e); R.eyes.push(e); }
    R.wingL = limb(g.wing, mat, 0.15, 0.08, 0.02, 0.24, 0, 0);
    R.wingR = limb(g.wing, mat, -0.15, 0.08, 0.02, -0.24, 0, 0);
    pivot.add(R.wingL, R.wingR);
    const tail = M(g.tail); tail.position.set(0, 0.04, -0.37); tail.rotation.x = -0.2; pivot.add(tail);
    for (const x of [0.07, -0.07]) { const l = M(g.leg); l.position.set(x, -0.19, 0.02); pivot.add(l); }
  } else if (type === 'tank') {
    R.legL = limb(g.leg, mat, 0.33, 0.95, 0, 0, -0.475, 0);
    R.legR = limb(g.leg, mat, -0.33, 0.95, 0, 0, -0.475, 0);
    pivot.add(R.legL, R.legR);
    const body = new THREE.Group(); body.position.y = 0.95; body.rotation.x = 0.15; pivot.add(body); R.body = body;
    const torso = M(g.torso); torso.position.y = 0.525; body.add(torso);
    R.armL = new THREE.Group(); R.armL.position.set(0.86, 0.95, 0);
    R.armR = new THREE.Group(); R.armR.position.set(-0.86, 0.95, 0);
    for (const a of [R.armL, R.armR]) {
      const am = M(g.arm); am.position.y = -0.45; a.add(am);
      const fm = M(g.fist); fm.position.y = -1.0; a.add(fm);
      body.add(a);
    }
    const neck = M(g.neck); neck.position.set(0, 1.08, 0.05); body.add(neck);
    R.heads = [];
    [[0.3, 'headA'], [-0.3, 'headB']].forEach(([x, k]) => {
      const h = limb(g[k], mat, x, 1.12, 0.08, 0, 0.25, 0);
      body.add(h);
      R.heads.push(h);
    });
  }
  root.scale.setScalar(TYPES[type].scale);
  return R;
}

/* ------------------------------- the manager -------------------------------- */

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _dir = { x: 0, z: 0 };
const UP = new THREE.Vector3(0, 1, 0);

let nextId = 1;

export class Zombies {
  constructor(scene, effects, sound, map) {
    if (!SKINS) SKINS = makeSkins();
    this.scene = scene;
    this.effects = effects;
    this.sound = sound;
    this.map = map;
    this.list = [];
    this.globs = [];
    this.flowT = 0;
    this.onKill = null;
    this.ambient = false;
    this.time = 0;
    this.globGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    // every zombie casts a square, blocky shadow on the ground
    this.shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    this.globMat = new THREE.MeshBasicMaterial({ color: 0x7af05a });
  }

  get alive() { let n = 0; for (const z of this.list) if (z.alive) n++; return n; }

  clear() {
    for (const z of this.list) this._dispose(z);
    this.list.length = 0;
    for (const g of this.globs) this.scene.remove(g.mesh);
    this.globs.length = 0;
  }

  _dispose(z) {
    this.scene.remove(z.rig.root);
    this.scene.remove(z.shadow);
    z.mat.dispose();
  }

  _shadow(z) {
    const s = z.shadow;
    if (z.def.flying) {
      const k = Math.max(0.35, 1 - z.y / 14);
      s.position.set(z.x, 0.03, z.z);
      s.scale.setScalar(0.75 * k);
    } else {
      const sink = !z.alive && z.deathT > 3.1 ? Math.max(0, 1 - (z.deathT - 3.1) / 1.4) : 1;
      const lying = !z.alive && z.type !== 'slug' ? 1.35 : 1;
      s.position.set(z.x, 0.03, z.z);
      s.scale.set(z.def.radius * 2.3 * sink, 1, z.def.radius * 2.3 * lying * sink);
    }
    s.rotation.y = z.yaw;
  }

  spawn(type, x, z, mods = {}) {
    const def = TYPES[type];
    const mat = new THREE.MeshLambertMaterial({ map: SKINS[type].atlas.texture() });
    if (type === 'slug') {
      mat.transparent = true;
      mat.opacity = 0.9;
      mat.emissive.setHex(0x2a8a1a);
      mat.emissiveIntensity = 0.45;
    }
    const rig = buildRig(type, mat);
    const hp = def.hp * (mods.hpMul || 1);
    const zb = {
      id: nextId++, type, def, rig, mat, hp, maxHp: hp,
      speed: def.speed * (mods.speedMul || 1) * rand(0.92, 1.08),
      x, z, y: 0, yaw: rand(0, Math.PI * 2), vx: 0, vz: 0, vy: 0,
      alive: true, state: def.flying ? 'enter' : 'rise', stateT: 0, cooldown: rand(0.2, 0.6),
      flash: 0, burnT: 0, burnDps: 0, stagger: 0, phase: rand(0, 6), deathT: 0,
      groanT: rand(1.5, 6), leapCd: rand(0.15, 0.7), spitCd: rand(1.5, 3), struck: false,
      baseEmissive: mat.emissive.clone(), baseEmissiveI: mat.emissiveIntensity,
      heads: def.headHp ? [{ hp: def.headHp, alive: true }, { hp: def.headHp, alive: true }] : null,
      circleA: rand(0, Math.PI * 2), circleDir: chance(0.5) ? 1 : -1, wander: null,
    };
    if (def.flying) {
      zb.y = rand(8, 11);
      zb.vx = 0; zb.vz = 0;
      if (mods.risen) { zb.y = rand(4, 6); zb.state = 'circle'; }
    } else if (mods.risen) {
      zb.y = 0;
      zb.state = 'chase';
    } else {
      zb.y = -def.height * def.scale - 0.1;
      this.effects.dirt({ x, y: 0.1, z }, UP);
      this.effects.decal({ x, y: 0.015, z }, UP, 1.6, 0x2a2018, 14, 0.9);
    }
    rig.root.position.set(x, zb.y, z);
    rig.root.rotation.y = zb.yaw;
    this.scene.add(rig.root);
    zb.shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    zb.shadow.renderOrder = 1;
    this.scene.add(zb.shadow);
    this._shadow(zb);
    this.list.push(zb);
    return zb;
  }

  /* -------------------------------- updates -------------------------------- */

  update(dt, player) {
    this.time += dt;
    const ambient = this.ambient;
    if (!ambient && player) {
      this.flowT -= dt;
      const cell = this.map.nav.cellOf(player.pos.x, player.pos.z);
      if (this.flowT <= 0 || cell !== this.map.nav.target) {
        this.map.nav.compute(player.pos.x, player.pos.z);
        this.flowT = 0.3;
      }
    }
    for (const z of this.list) {
      if (z.alive) this._think(z, dt, player);
      else this._dying(z, dt);
      this._timers(z, dt);
      this._shadow(z);
    }
    this._separate(player);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const z = this.list[i];
      if (!z.alive && z.deathT > 4.6) { this._dispose(z); this.list.splice(i, 1); }
    }
    this._updateGlobs(dt, player);
  }

  _timers(z, dt) {
    if (z.flash > 0) {
      z.flash -= dt;
      z.mat.emissive.setRGB(1, 0.06, 0.04);
      z.mat.emissiveIntensity = 0.95;
    } else if (z.burnT > 0 && z.alive) {
      z.mat.emissive.setRGB(1, 0.35, 0.05);
      z.mat.emissiveIntensity = 0.25 + Math.sin(this.time * 30 + z.id) * 0.12;
    } else {
      z.mat.emissive.copy(z.baseEmissive);
      z.mat.emissiveIntensity = z.baseEmissiveI;
    }
    if (z.burnT > 0) {
      z.burnT -= dt;
      const h = z.def.flying ? 0 : z.def.height * 0.5;
      if (Math.random() < dt * 22 * this.effects.density) {
        this.effects.flame(
          { x: z.x + rand(-0.3, 0.3), y: z.y + h + rand(-0.4, 0.4), z: z.z + rand(-0.3, 0.3) },
          rand(-0.3, 0.3), rand(1.2, 2.2), rand(-0.3, 0.3), 0.22, 0.45,
        );
      }
      if (z.alive) {
        z.burnTick = (z.burnTick || 0) + dt;
        if (z.burnTick >= 0.25) {
          this.damage(z, z.burnDps * z.burnTick, { fire: true, silent: true });
          z.burnTick = 0;
        }
      }
    }
  }

  _toPlayer(z, player) {
    const dx = player.pos.x - z.x, dz = player.pos.z - z.z;
    return { dx, dz, dist: Math.hypot(dx, dz) };
  }

  _think(z, dt, player) {
    const def = z.def;
    const r = z.rig;
    z.stateT += dt;
    z.cooldown -= dt;
    z.stagger = Math.max(0, z.stagger - dt);
    z.groanT -= dt;
    if (z.groanT <= 0) {
      z.groanT = rand(3.5, 8);
      this.sound.groan(z.type, z, 'idle');
    }

    if (this.frozen) {
      // test/screenshot mode: stand still and idle
      this._animate(z, dt, 0);
      if (!def.flying) this._place(z);
      return;
    }

    if (def.flying) { this._pigeon(z, dt, player); return; }

    // climbing out of the ground
    if (z.state === 'rise') {
      const k = Math.min(1, z.stateT / 1.0);
      z.y = (-def.height * def.scale - 0.1) * (1 - easeOutCubic(k));
      if (Math.random() < dt * 14) this.effects.dirt({ x: z.x + rand(-0.4, 0.4), y: 0.05, z: z.z + rand(-0.4, 0.4) }, UP);
      if (k >= 1) { z.y = 0; z.state = 'chase'; z.stateT = 0; }
      this._face(z, player, dt, 3);
      this._animate(z, dt, 0.3);
      this._place(z);
      return;
    }

    let speed = 0;
    if (this.ambient || !player || player.dead) {
      // wander about (menu background, or after the player died)
      if (!z.wander || Math.hypot(z.wander.x - z.x, z.wander.z - z.z) < 1.2 || z.stateT > 12) {
        z.wander = pick(this.map.spawnCells) || { x: 0, z: 0 };
        z.wander = { x: z.wander.x * rand(0.2, 0.9), z: z.wander.z * rand(0.2, 0.9) };
        z.stateT = 0;
      }
      const dx = z.wander.x - z.x, dz = z.wander.z - z.z;
      z.yaw = turnToward(z.yaw, Math.atan2(dx, dz), dt * 2);
      speed = z.speed * 0.45;
      if (z.state !== 'chase') { z.state = 'chase'; z.stateT = 0; }
      this._step(z, Math.sin(z.yaw), Math.cos(z.yaw), speed, dt);
      this._animate(z, dt, speed / z.speed);
      this._place(z);
      return;
    }

    const { dx, dz, dist } = this._toPlayer(z, player);
    const vert = player.pos.y - z.y;
    const reachable = vert < 2.3;

    switch (z.state) {
      case 'chase': {
        // special moves first
        if (z.type === 'spider') {
          z.leapCd -= dt;
          if (z.leapCd <= 0 && dist > 2.4 && dist < 6.5 && reachable && this.map.segmentClear(z.x, z.z, player.pos.x, player.pos.z, 0.5, 0.2)) {
            z.state = 'crouch'; z.stateT = 0; break;
          }
        }
        if (z.type === 'slug') {
          z.spitCd -= dt;
          if (z.spitCd <= 0 && dist > 3 && dist < def.spitRange && this.map.segmentClear(z.x, z.z, player.pos.x, player.pos.z, 1.3, 0)) {
            z.state = 'spit'; z.stateT = 0; z.struck = false; break;
          }
        }
        if (dist < def.reach + player.radius && reachable && z.cooldown <= 0) {
          z.state = 'attack'; z.stateT = 0; z.struck = false;
          this.sound.groan(z.type, z, 'attack');
          break;
        }
        // route: straight at the player when nothing is in the way, else the flow field
        let mx = dx / (dist || 1), mz = dz / (dist || 1);
        if (dist > 1.2 && !(dist < 4 && this.map.segmentClear(z.x, z.z, player.pos.x, player.pos.z, 0, def.radius * 0.8))) {
          if (this.map.nav.direction(z.x, z.z, _dir)) { mx = _dir.x; mz = _dir.z; }
        }
        z.yaw = turnToward(z.yaw, Math.atan2(mx, mz), dt * (z.type === 'tank' ? 2.2 : 4.5));
        speed = z.speed * (z.stagger > 0 ? 0.35 : 1);
        if (z.type === 'crawler' || z.type === 'headlessCrawler') speed *= 0.65 + 0.55 * Math.max(0, Math.sin(z.phase));
        if (z.burnT > 0 && z.type !== 'tank') speed *= 1.15;
        if (dist > def.reach * 0.7) this._step(z, mx, mz, speed, dt);
        break;
      }
      case 'attack': {
        this._face(z, player, dt, 6);
        if (!z.struck && z.stateT >= def.windup) {
          z.struck = true;
          if (z.type === 'tank') {
            this.sound.slam(z);
            this.effects.shake(0.6);
            this._shockwave(z.x + Math.sin(z.yaw) * 1.2, z.z + Math.cos(z.yaw) * 1.2);
            if (dist < 3.4 && vert < 1.6) {
              player.damage(def.damage, z);
              player.knock(z.x, z.z, 8);
            }
          } else if (dist < def.reach + player.radius + 0.45 && reachable) {
            player.damage(def.damage, z);
            this.effects.shake(0.15);
          }
        }
        if (z.stateT >= def.windup + (z.type === 'tank' ? 0.7 : 0.35)) {
          z.state = 'chase'; z.stateT = 0; z.cooldown = def.cooldown;
        }
        break;
      }
      case 'crouch': {
        this._face(z, player, dt, 8);
        if (z.stateT > 0.32) {
          const T = 0.55;
          let tx = player.pos.x - z.x, tz = player.pos.z - z.z;
          const l = Math.hypot(tx, tz) || 1;
          const reach = Math.min(l - 0.6, 7.5);
          tx = (tx / l) * reach; tz = (tz / l) * reach;
          z.vx = tx / T; z.vz = tz / T; z.vy = 0.5 * 22 * T;
          z.state = 'leap'; z.stateT = 0; z.struck = false;
          this.sound.groan('spider', z, 'attack');
        }
        break;
      }
      case 'leap': {
        z.vy -= 22 * dt;
        z.x += z.vx * dt; z.z += z.vz * dt; z.y += z.vy * dt;
        this._pushOut(z);
        const d3 = Math.hypot(player.pos.x - z.x, player.pos.z - z.z, (player.pos.y + 0.9) - (z.y + 0.6));
        if (!z.struck && d3 < 1.25) {
          z.struck = true;
          player.damage(def.damage, z);
          player.knock(z.x, z.z, 3);
          this.effects.shake(0.2);
        }
        if (z.y <= 0) {
          z.y = 0; z.vy = 0; z.state = 'land'; z.stateT = 0;
          this.effects.dirt({ x: z.x, y: 0.05, z: z.z }, UP);
        }
        break;
      }
      case 'land': {
        if (z.stateT > 0.3) { z.state = 'chase'; z.stateT = 0; z.leapCd = rand(2.2, 3.5); z.cooldown = 0.4; }
        break;
      }
      case 'spit': {
        this._face(z, player, dt, 5);
        if (!z.struck && z.stateT >= 0.6) {
          z.struck = true;
          this._spit(z, player);
        }
        if (z.stateT >= 1.0) { z.state = 'chase'; z.stateT = 0; z.spitCd = def.spitCooldown * rand(0.85, 1.2); }
        break;
      }
      default: z.state = 'chase';
    }

    this._animate(z, dt, speed / z.speed);
    this._place(z);
  }

  _face(z, player, dt, rate) {
    if (!player) return;
    z.yaw = turnToward(z.yaw, Math.atan2(player.pos.x - z.x, player.pos.z - z.z), dt * rate);
  }

  _step(z, mx, mz, speed, dt) {
    z.x += mx * speed * dt;
    z.z += mz * speed * dt;
    this._pushOut(z);
    z.phase += dt * speed * (z.type === 'tank' ? 2.2 : z.type === 'spider' ? 3.2 : 3.4);
  }

  /** Keeps a zombie out of crates, walls and everything else solid. */
  _pushOut(z) {
    const r = z.def.radius;
    for (const c of this.map.colliders) {
      const cx = clamp(z.x, c.minX, c.maxX), cz = clamp(z.z, c.minZ, c.maxZ);
      const dx = z.x - cx, dz = z.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (z.y > c.top) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        z.x += (dx / d) * (r - d); z.z += (dz / d) * (r - d);
      } else {
        const l = z.x - c.minX, rr = c.maxX - z.x, b = z.z - c.minZ, f = c.maxZ - z.z;
        const m = Math.min(l, rr, b, f);
        if (m === l) z.x = c.minX - r; else if (m === rr) z.x = c.maxX + r;
        else if (m === b) z.z = c.minZ - r; else z.z = c.maxZ + r;
      }
    }
    const lim = this.map.bounds - r;
    z.x = clamp(z.x, -lim, lim); z.z = clamp(z.z, -lim, lim);
  }

  _separate(player) {
    const L = this.list;
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (!a.alive || a.def.flying || a.state === 'rise') continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j];
        if (!b.alive || b.def.flying || b.state === 'rise') continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const min = a.def.radius + b.def.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (min - d) / 2;
        const wa = a.type === 'tank' ? 0.2 : b.type === 'tank' ? 1.8 : 1;
        a.x -= (dx / d) * push * wa; a.z -= (dz / d) * push * wa;
        b.x += (dx / d) * push * (2 - wa); b.z += (dz / d) * push * (2 - wa);
      }
      // keep them from walking into the player's face
      if (player && !player.dead) {
        const dx = player.pos.x - a.x, dz = player.pos.z - a.z;
        const min = a.def.radius + player.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min && d2 > 1e-6 && player.pos.y < a.y + a.def.height * 0.8) {
          const d = Math.sqrt(d2), push = min - d;
          player.pos.x += (dx / d) * push * 0.7; player.pos.z += (dz / d) * push * 0.7;
          a.x -= (dx / d) * push * 0.3; a.z -= (dz / d) * push * 0.3;
        }
      }
      a.rig.root.position.x = a.x; a.rig.root.position.z = a.z;
    }
  }

  _place(z) {
    const root = z.rig.root;
    root.position.set(z.x, z.y, z.z);
    root.rotation.y = z.yaw;
  }

  /* ------------------------------ pigeon flight ---------------------------- */

  _pigeon(z, dt, player) {
    const r = z.rig;
    const target = { x: 0, y: 4.5, z: 0 };
    const px = player && !player.dead && !this.ambient ? player.pos.x : 0;
    const pz = player && !player.dead && !this.ambient ? player.pos.z : 0;
    const py = player && !player.dead && !this.ambient ? player.pos.y + 1.5 : 1.5;
    let speed = z.speed;
    if (this.ambient || !player || player.dead) { if (z.state === 'dive') z.state = 'climb'; }

    if (z.state === 'enter' || z.state === 'circle' || z.state === 'climb') {
      z.circleA += dt * 0.85 * z.circleDir;
      const R = z.state === 'climb' ? 9 : 7.5;
      target.x = px + Math.cos(z.circleA) * R;
      target.z = pz + Math.sin(z.circleA) * R;
      target.y = 4.6 + Math.sin(this.time * 1.3 + z.id) * 0.7;
      if (z.state === 'enter' && Math.hypot(target.x - z.x, target.z - z.z) < 3) { z.state = 'circle'; z.stateT = 0; }
      if (z.state === 'climb' && z.stateT > 1.3) { z.state = 'circle'; z.stateT = 0; }
      if (z.state === 'circle' && z.stateT > (z.diveAt || (z.diveAt = rand(2.2, 4.5))) && !this.ambient && player && !player.dead) {
        z.state = 'dive'; z.stateT = 0; z.struck = false; z.diveAt = 0;
        this.sound.groan('pigeon', z, 'attack');
      }
      if (z.state === 'enter') speed *= 1.1;
    }
    if (z.state === 'dive') {
      target.x = px; target.y = py; target.z = pz;
      speed = z.speed * 1.45;
      const d3 = Math.hypot(px - z.x, py - z.y, pz - z.z);
      if (!z.struck && d3 < 1.0) {
        z.struck = true;
        player.damage(z.def.damage, z);
        this.effects.shake(0.12);
        z.state = 'climb'; z.stateT = 0;
      }
      if (z.stateT > 2.2 || z.y < 0.8) { z.state = 'climb'; z.stateT = 0; }
    }
    // steer toward the target
    let dx = target.x - z.x, dy = target.y - z.y, dz = target.z - z.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    const turn = Math.min(1, dt * (z.state === 'dive' ? 3.2 : 2.2));
    z.vx += (dx * speed - z.vx) * turn;
    z.vy += (dy * speed - z.vy) * turn;
    z.vz += (dz * speed - z.vz) * turn;
    z.x += z.vx * dt; z.y += z.vy * dt; z.z += z.vz * dt;
    const lim = this.map.bounds + (z.state === 'enter' ? 30 : 0);
    z.x = clamp(z.x, -lim, lim); z.z = clamp(z.z, -lim, lim);
    z.y = Math.max(0.5, z.y);
    z.yaw = Math.atan2(z.vx, z.vz);
    const h = Math.hypot(z.vx, z.vz);
    r.root.position.set(z.x, z.y, z.z);
    r.root.rotation.set(0, z.yaw, 0);
    r.pivot.rotation.x = clamp(-Math.atan2(z.vy, h), -1.1, 1.1);
    const flap = z.state === 'dive' ? 0.25 : Math.sin(this.time * 17 + z.id) * 0.9;
    r.wingL.rotation.z = flap + (z.state === 'dive' ? 0.2 : 0);
    r.wingR.rotation.z = -flap - (z.state === 'dive' ? 0.2 : 0);
    r.wingL.rotation.y = z.state === 'dive' ? -0.9 : 0;
    r.wingR.rotation.y = z.state === 'dive' ? 0.9 : 0;
    if (z.state !== 'dive' && Math.sin(this.time * 17 + z.id) > 0.97) this.sound.flap(z);
    z.stateT += 0;
  }

  /* ------------------------------- animation ------------------------------- */

  _animate(z, dt, move) {
    const r = z.rig, t = this.time, p = z.phase;
    const st = z.state, k = z.stateT, def = z.def;
    const stag = z.stagger > 0 ? z.stagger / 0.15 : 0;
    switch (z.type) {
      case 'normal':
      case 'headless': {
        const sw = Math.sin(p) * 0.6 * move;
        r.legL.rotation.x = sw; r.legR.rotation.x = -sw;
        r.body.position.y = Math.abs(Math.sin(p)) * 0.035 * move;
        let ax = -1.45, az = 0;
        if (z.type === 'headless') {
          ax = -1.15 + Math.sin(t * 7.3 + z.id) * 0.45;
          az = 0.25 + Math.sin(t * 5.1 + z.id) * 0.3;
        }
        if (st === 'attack') {
          const w = def.windup;
          ax = k < w ? -1.45 - (k / w) * 0.95 : -2.4 + Math.min(1, (k - w) / 0.12) * 1.5;
        }
        r.armL.rotation.x = ax + Math.sin(p) * 0.12; r.armR.rotation.x = ax - Math.sin(p) * 0.12;
        r.armL.rotation.z = az; r.armR.rotation.z = -az;
        if (r.head) { r.head.rotation.z = Math.sin(t * 1.3 + z.id) * 0.18; r.head.rotation.x = Math.sin(t * 0.9 + z.id) * 0.1; }
        r.pivot.rotation.x = -stag * 0.22;
        break;
      }
      case 'crawler':
      case 'headlessCrawler': {
        let a = Math.sin(p);
        if (st === 'attack') a = k < def.windup ? -1 : 1.4;
        r.armL.rotation.x = -1.1 + a * 0.55;
        r.armR.rotation.x = -1.1 - (st === 'attack' ? -a : a) * 0.55;
        r.pivot.rotation.z = Math.sin(p) * 0.08;
        r.pivot.position.y = Math.max(0, Math.sin(p)) * 0.04;
        if (r.head) r.head.rotation.x = -0.25 + Math.sin(t * 2 + z.id) * 0.12;
        r.pivot.rotation.x = -stag * 0.15;
        break;
      }
      case 'slug': {
        r.segs.forEach((s, i) => {
          const w = Math.sin(t * 4 - i * 0.9) * 0.12 * (0.4 + move);
          s.m.scale.set(1 - w * 0.4, 1 + w, 1 - w * 0.5);
          s.m.position.y = s.y * (1 + w);
        });
        let lift = 0;
        if (st === 'spit') lift = k < 0.6 ? (k / 0.6) * 0.5 : Math.max(0, 0.5 - (k - 0.6) * 2);
        r.pivot.rotation.x = -lift * 0.6;
        r.stalks.forEach((s, i) => { s.rotation.x = Math.sin(t * 2.2 + i) * 0.18 - lift * 0.3; s.rotation.z = Math.sin(t * 1.7 + i * 2) * 0.15; });
        break;
      }
      case 'spider': {
        let crouch = 0, splay = 0;
        if (st === 'crouch') crouch = Math.min(1, k / 0.25);
        if (st === 'leap') splay = 1;
        if (st === 'land') crouch = 1 - Math.min(1, k / 0.3);
        r.body.position.y = 0.62 - crouch * 0.22 + Math.abs(Math.sin(p * 2)) * 0.03 * move;
        r.body.rotation.x = st === 'leap' ? -0.35 : crouch * 0.1;
        for (const L of r.legs) {
          const ph = p + L.off;
          L.base.rotation.y = L.yaw0 + Math.sin(ph) * 0.32 * L.s * move;
          L.upper.rotation.z = L.s * (0.75 + Math.max(0, Math.cos(ph)) * 0.35 * move + crouch * 0.3 - splay * 0.4);
          L.knee.rotation.z = -L.s * (2.25 - splay * 0.9);
        }
        if (st === 'attack') r.body.rotation.x = -0.25;
        break;
      }
      case 'tank': {
        const sw = Math.sin(p) * 0.45 * move;
        r.legL.rotation.x = sw; r.legR.rotation.x = -sw;
        r.body.position.y = 0.95 + Math.abs(Math.sin(p)) * 0.05 * move;
        r.body.rotation.z = Math.sin(p) * 0.06 * move;
        let ax = -0.35, lean = 0.15;
        if (st === 'attack') {
          const w = def.windup;
          if (k < w) { ax = -0.35 - (k / w) * 2.6; lean = 0.15 - (k / w) * 0.2; }
          else { const q = Math.min(1, (k - w) / 0.1); ax = -2.95 + q * 2.9; lean = -0.05 + q * 0.45; }
        }
        r.armL.rotation.x = ax + Math.sin(p) * 0.15 * move; r.armR.rotation.x = ax - Math.sin(p) * 0.15 * move;
        r.armL.rotation.z = 0.12; r.armR.rotation.z = -0.12;
        r.body.rotation.x = lean;
        r.heads[0].rotation.z = 0.15 + Math.sin(t * 1.1) * 0.1;
        r.heads[1].rotation.z = -0.2 + Math.sin(t * 1.4 + 1) * 0.12;
        break;
      }
      default: break;
    }
  }

  /* -------------------------------- damage --------------------------------- */

  /**
   * info: { head, index, dir: {x, z}, weapon, explosive, fire, burn, silent, point }
   * Returns true if this hit killed it.
   */
  damage(z, amount, info = {}) {
    if (!z.alive) return false;
    z.hp -= amount;
    z.flash = 0.13;
    if (!info.fire) z.stagger = z.type === 'tank' ? 0.05 : 0.15;
    if (info.burn) { z.burnT = Math.max(z.burnT, info.burn); z.burnDps = Math.max(z.burnDps, info.burnDps || 12); }
    if (z.heads && info.head && info.index != null && z.heads[info.index].alive) {
      const h = z.heads[info.index];
      h.hp -= amount;
      if (h.hp <= 0) {
        h.alive = false;
        const m = z.rig.heads[info.index];
        m.visible = false;
        const wp = new THREE.Vector3();
        m.getWorldPosition(wp);
        this.effects.blood(wp, UP, z.def.blood, 2.5);
        this.sound.splat(wp);
      }
    }
    if (!info.silent && info.point) {
      this.effects.blood(info.point, info.normal || UP, z.def.blood, info.head ? 1.6 : 1);
    }
    if (z.hp <= 0) { this._kill(z, info); return true; }
    if (!info.silent && chance(0.25)) this.sound.groan(z.type, z, 'hurt');
    return false;
  }

  _kill(z, info) {
    z.alive = false;
    z.state = 'dead';
    z.deathT = 0;
    z.flash = 0.13;
    const fx = Math.sin(z.yaw), fz = Math.cos(z.yaw);
    const d = info.dir || { x: -fx, z: -fz };
    z.fallSign = (fx * d.x + fz * d.z) < 0 ? -1 : 1;   // hit from the front: fall backward
    z.fallSide = chance(0.5) ? 1 : -1;
    this.sound.groan(z.type, z, 'die');
    const mid = { x: z.x, y: z.y + (z.def.flying ? 0 : z.def.height * 0.5), z: z.z };
    this.effects.blood(mid, UP, z.def.blood, 1.5);
    if (z.type === 'slug') {
      this.effects.burst(mid, { count: 40, colors: [0x5fd04a, 0xa6f27e, 0x3a9a2e], speed: 4.5, up: 0.6, gravity: 12, size: 0.1, life: 0.8, bounce: true });
      this.sound.splat(mid);
    }
    if (z.type === 'pigeon') {
      this.effects.burst(mid, { count: 22, colors: [0x1d1d24, 0x33333d, 0x5a2a7a], speed: 2.5, gravity: 1.2, drag: 3, size: 0.09, life: 1.6 });
    }
    // a headshot with something heavy pops the head clean off
    if (info.head && (info.weapon === 'sniper' || info.explosive) && z.rig.head && (z.type === 'normal' || z.type === 'crawler')) {
      const wp = new THREE.Vector3();
      z.rig.head.getWorldPosition(wp);
      z.rig.head.visible = false;
      this.effects.blood(wp, UP, z.def.blood, 3);
      this.effects.burst(wp, { count: 12, colors: [0x6f9a52, 0x557a3e, 0x2f3a22], speed: 4, up: 0.8, gravity: 12, size: 0.09, life: 0.9, bounce: true });
    }
    z.vy = z.def.flying ? Math.min(0, z.vy) : 0;
    if (this.onKill) this.onKill(z, info);
  }

  _dying(z, dt) {
    z.deathT += dt;
    const t = z.deathT, r = z.rig, def = z.def;
    const thud = (k) => {
      if (!z.thudded && t >= k) {
        z.thudded = true;
        this.sound.thud(z);
        this.effects.dirt({ x: z.x, y: 0.05, z: z.z }, UP);
        const col = z.type === 'slug' ? 0x3a9a2e : z.type === 'spider' ? 0x2a3a14 : 0x4a0c08;
        this.effects.decal({ x: z.x, y: 0.016, z: z.z }, UP, z.type === 'tank' ? 2.6 : 1.4, col, 16, 0.85);
      }
    };
    switch (z.type) {
      case 'normal':
      case 'headless': {
        const buckle = Math.min(1, t / 0.2);
        const f = clamp((t - 0.12) / 0.62, 0, 1);
        const ang = easeInQuad(f) * (Math.PI / 2 - 0.04);
        const bounce = t > 0.74 ? Math.sin(Math.min(1, (t - 0.74) / 0.25) * Math.PI) * 0.07 : 0;
        r.pivot.rotation.x = z.fallSign * (ang - bounce);
        r.pivot.rotation.z = z.fallSide * f * 0.15;
        r.pivot.position.y = Math.sin(ang) * 0.16 - buckle * 0.08 * (1 - f);
        r.legL.rotation.x = buckle * 0.35 * (1 - f);
        r.legR.rotation.x = -buckle * 0.2 * (1 - f);
        const flop = z.fallSign < 0 ? -2.6 : -0.4;
        r.armL.rotation.x += (flop - r.armL.rotation.x) * Math.min(1, dt * 7);
        r.armR.rotation.x += (flop + 0.3 - r.armR.rotation.x) * Math.min(1, dt * 7);
        r.armL.rotation.z += (0.5 - r.armL.rotation.z) * Math.min(1, dt * 5);
        r.armR.rotation.z += (-0.5 - r.armR.rotation.z) * Math.min(1, dt * 5);
        if (r.head) r.head.rotation.x += (0.5 * -z.fallSign - r.head.rotation.x) * Math.min(1, dt * 6);
        thud(0.74);
        break;
      }
      case 'crawler':
      case 'headlessCrawler': {
        const f = smooth(Math.min(1, t / 0.5));
        r.armL.rotation.x = -1.1 + f * 0.8; r.armR.rotation.x = -1.1 + f * 0.8;
        r.armL.rotation.z = f * 1.1; r.armR.rotation.z = -f * 1.1;
        r.pivot.rotation.z = z.fallSide * f * 0.45;
        r.pivot.position.y = -f * 0.06;
        if (r.head) r.head.rotation.x = -0.25 + f * 1.0;
        thud(0.35);
        break;
      }
      case 'slug': {
        const f = smooth(Math.min(1, t / 0.6));
        r.segs.forEach((s, i) => {
          s.m.scale.set(1 + f * 0.5, 1 - f * 0.78, 1 + f * 0.25);
          s.m.position.y = s.y * (1 - f * 0.78);
        });
        r.stalks.forEach((s) => { s.rotation.x = f * 1.3; s.position.y = 0.46 - f * 0.3; });
        z.mat.opacity = Math.max(0, 0.9 - Math.max(0, t - 1.6) * 0.5);
        thud(0.3);
        break;
      }
      case 'spider': {
        const f = smooth(Math.min(1, t / 0.45));
        r.body.position.y = 0.62 + Math.sin(Math.min(1, t / 0.45) * Math.PI) * 0.45 - f * 0.3;
        r.body.rotation.z = f * Math.PI;
        const tw = Math.max(0, 1 - t / 1.8);
        for (const L of r.legs) {
          L.upper.rotation.z = L.s * (0.75 - f * 1.4 + Math.sin(t * 34 + L.off * 3) * 0.12 * tw);
          L.knee.rotation.z = -L.s * (2.25 + f * 0.5);
        }
        thud(0.45);
        break;
      }
      case 'pigeon': {
        if (z.y > 0.16) {
          z.vy -= 20 * dt;
          z.y = Math.max(0.16, z.y + z.vy * dt);
          z.x += z.vx * dt * 0.5; z.z += z.vz * dt * 0.5;
          r.root.rotation.z += dt * 9;
          r.pivot.rotation.x += dt * 4;
          r.wingL.rotation.z = Math.sin(t * 30) * 0.8; r.wingR.rotation.z = -Math.sin(t * 30) * 0.8;
          if (z.y <= 0.16) {
            this.effects.burst({ x: z.x, y: 0.2, z: z.z }, { count: 10, colors: [0x1d1d24, 0x33333d], speed: 1.5, gravity: 1, drag: 3, size: 0.08, life: 1.3 });
            this.sound.thud(z);
          }
        } else {
          r.root.rotation.z = Math.PI / 2;
          r.pivot.rotation.x = 0;
          r.wingL.rotation.z = 1.2; r.wingR.rotation.z = -0.2;
        }
        r.root.position.set(z.x, z.y, z.z);
        break;
      }
      case 'tank': {
        const kneel = smooth(Math.min(1, t / 0.6));
        const f = clamp((t - 0.6) / 0.75, 0, 1);
        const ang = easeInQuad(f) * (Math.PI / 2 - 0.08);
        r.legL.rotation.x = -kneel * 1.2; r.legR.rotation.x = -kneel * 1.1;
        r.pivot.position.y = -kneel * 0.5 + Math.sin(ang) * 0.4;
        r.pivot.rotation.x = ang;
        r.armL.rotation.x = -0.35 - kneel * 0.4 - f * 2.2; r.armR.rotation.x = -0.35 - kneel * 0.3 - f * 2.0;
        r.body.rotation.x = 0.15 + kneel * 0.3;
        if (!z.thudded && t >= 1.35) { this.effects.shake(0.55); this._shockwave(z.x + Math.sin(z.yaw) * 2, z.z + Math.cos(z.yaw) * 2, true); }
        thud(1.35);
        break;
      }
      default: break;
    }
    if (t > 3.1 && z.type !== 'pigeon') r.root.position.y = z.y - (t - 3.1) * 0.45;
    else if (t > 3.1) r.root.position.y = z.y - (t - 3.1) * 0.2;
  }

  _shockwave(x, z, quiet = false) {
    for (let i = 0; i < 26 * this.effects.density; i++) {
      const a = (i / 26) * Math.PI * 2;
      this.effects.burst({ x: x + Math.cos(a) * 0.4, y: 0.1, z: z + Math.sin(a) * 0.4 }, {
        count: 1, noScale: true, colors: [0x6b5236, 0x8a8070, 0x5e472e], dir: { x: Math.cos(a), y: 0.15, z: Math.sin(a) },
        spread: 0.15, speed: 6, gravity: 4, size: 0.18, size1: 0.45, life: 0.7, kind: 2, alpha: 0.8,
      });
    }
    this.effects.dirt({ x, y: 0.1, z }, UP);
    if (!quiet) this.effects.decal({ x, y: 0.017, z }, UP, 3, 0x2a2018, 10, 0.7);
  }

  /* -------------------------------- slime ---------------------------------- */

  _spit(z, player) {
    const mx = z.x + Math.sin(z.yaw) * 0.9, mz = z.z + Math.cos(z.yaw) * 0.9, my = 0.75;
    const tx = player.pos.x + player.vel.x * 0.25, tz = player.pos.z + player.vel.z * 0.25, ty = player.pos.y + 1.1;
    const dist = Math.hypot(tx - mx, tz - mz);
    const T = 0.35 + dist / 16;
    const G = 12;
    const mesh = new THREE.Mesh(this.globGeo, this.globMat);
    mesh.position.set(mx, my, mz);
    this.scene.add(mesh);
    this.globs.push({
      mesh, x: mx, y: my, z: mz,
      vx: (tx - mx) / T, vz: (tz - mz) / T, vy: (ty - my + 0.5 * G * T * T) / T, life: 3, g: G, dmg: z.def.spitDamage,
    });
    this.sound.spit(z);
  }

  _updateGlobs(dt, player) {
    for (let i = this.globs.length - 1; i >= 0; i--) {
      const b = this.globs[i];
      b.life -= dt;
      const ox = b.x, oy = b.y, oz = b.z;
      b.vy -= b.g * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z);
      b.mesh.rotation.x += dt * 8; b.mesh.rotation.y += dt * 6;
      if (Math.random() < 0.6) this.effects.burst(b.mesh.position, { count: 1, noScale: true, colors: [0x7af05a, 0x3a9a2e], speed: 0.4, gravity: 4, size: 0.06, life: 0.4 });
      let hit = false;
      if (player && !player.dead) {
        const dx = b.x - player.pos.x, dz = b.z - player.pos.z;
        if (dx * dx + dz * dz < 0.5 * 0.5 && b.y > player.pos.y && b.y < player.pos.y + 1.9) {
          hit = true;
          player.damage(b.dmg, { x: ox, z: oz });
          player.slowT = 1.2;
          player.slimeT = 2.2;
        }
      }
      _o.set(ox, oy, oz);
      _d.set(b.x - ox, b.y - oy, b.z - oz);
      const seg = _d.length();
      if (!hit && seg > 0) {
        _d.divideScalar(seg);
        const wh = this.map.raycast(_o, _d, seg);
        if (wh) { hit = true; b.x = wh.x; b.y = wh.y; b.z = wh.z; this.effects.decal(wh, { x: wh.nx, y: wh.ny, z: wh.nz }, 0.9, 0x3a9a2e, 8, 0.9); }
      }
      if (hit || b.life <= 0) {
        this.effects.burst({ x: b.x, y: b.y, z: b.z }, { count: 16, colors: [0x7af05a, 0x5fd04a, 0x3a9a2e], speed: 3, up: 0.5, gravity: 12, size: 0.08, life: 0.6, bounce: true });
        this.sound.splat(b);
        this.scene.remove(b.mesh);
        this.globs.splice(i, 1);
      }
    }
  }

  /* ------------------------------ hit testing ------------------------------ */

  /** Every zombie a ray passes through before maxT, nearest first. */
  raycast(o, d, maxT) {
    const hits = [];
    for (const z of this.list) {
      if (!z.alive) continue;
      const s = z.def.scale;
      const cy = z.y + (z.def.flying ? 0 : z.def.height * 0.5);
      // quick sphere reject
      const ox = o.x - z.x, oy = o.y - cy, oz = o.z - z.z;
      const R = z.def.height * 0.5 + 1.2;
      const b = ox * d.x + oy * d.y + oz * d.z;
      const c = ox * ox + oy * oy + oz * oz - R * R;
      if (c > 0 && b > 0) continue;
      if (b * b - c < 0) continue;
      // into the zombie's own space
      const cs = Math.cos(-z.yaw), sn = Math.sin(-z.yaw);
      const lx = ((o.x - z.x) * cs + (o.z - z.z) * sn) / s;
      const lz = (-(o.x - z.x) * sn + (o.z - z.z) * cs) / s;
      const ly = (o.y - z.y) / s;
      const dx = d.x * cs + d.z * sn, dz = -d.x * sn + d.z * cs, dy = d.y;
      let best = Infinity, bestBox = null;
      for (const bx of z.def.boxes) {
        if (bx.index != null && z.heads && !z.heads[bx.index].alive) continue;
        if (bx.head && z.type === 'normal' && z.rig.head && !z.rig.head.visible) continue;
        const t = slab(lx, ly, lz, dx, dy, dz, bx.min, bx.max);
        if (t != null && t < best) { best = t; bestBox = bx; }
      }
      if (!bestBox) continue;
      const tw = best * s;
      if (tw > maxT) continue;
      hits.push({ z, t: tw, head: !!bestBox.head, index: bestBox.index, point: { x: o.x + d.x * tw, y: o.y + d.y * tw, z: o.z + d.z * tw } });
    }
    hits.sort((a, b) => a.t - b.t);
    return hits;
  }

  /** Zombies inside a cone (for the flamethrower), with their distance. */
  cone(o, d, range, cosA) {
    const out = [];
    for (const z of this.list) {
      if (!z.alive) continue;
      const cy = z.y + (z.def.flying ? 0 : z.def.height * 0.45);
      const dx = z.x - o.x, dy = cy - o.y, dz = z.z - o.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > range + z.def.radius) continue;
      const along = (dx * d.x + dy * d.y + dz * d.z) / (dist || 1);
      const slack = Math.min(0.35, z.def.radius / Math.max(dist, 0.5));
      if (along < cosA - slack) continue;
      out.push({ z, dist });
    }
    return out;
  }

  /** Splash damage with falloff. Returns how many zombies it hit. */
  blast(p, radius, damage, info = {}) {
    let n = 0;
    for (const z of this.list) {
      if (!z.alive) continue;
      const cy = z.y + (z.def.flying ? 0 : z.def.height * 0.4);
      const d = Math.hypot(z.x - p.x, cy - p.y, z.z - p.z) - z.def.radius;
      if (d > radius) continue;
      const k = 1 - Math.max(0, d) / radius;
      this.damage(z, damage * (0.35 + 0.65 * k), { ...info, dir: { x: z.x - p.x, z: z.z - p.z }, point: { x: z.x, y: cy, z: z.z } });
      n++;
    }
    return n;
  }

  /** First zombie whose body contains point p (for projectiles). */
  touching(p, pad = 0.15) {
    for (const z of this.list) {
      if (!z.alive) continue;
      if (z.def.flying) {
        if (Math.hypot(p.x - z.x, p.y - z.y, p.z - z.z) < 0.55 + pad) return z;
        continue;
      }
      const dx = p.x - z.x, dz = p.z - z.z;
      const r = z.def.radius + pad;
      if (dx * dx + dz * dz < r * r && p.y > z.y - 0.1 && p.y < z.y + z.def.height + 0.1) return z;
    }
    return null;
  }
}

function slab(ox, oy, oz, dx, dy, dz, min, max) {
  let tmin = 0, tmax = Infinity;
  const O = [ox, oy, oz], D = [dx, dy, dz];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(D[a]) < 1e-9) {
      if (O[a] < min[a] || O[a] > max[a]) return null;
      continue;
    }
    let t1 = (min[a] - O[a]) / D[a], t2 = (max[a] - O[a]) / D[a];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  return tmin;
}
