/* =============================================================================
   Geometry helpers for a world made of boxes:
     tiledBox      a box whose texture repeats every `tile` metres
     SkinAtlas     paints each face of a body part into one character texture
     atlasBox      a box whose six faces point into a SkinAtlas
     MeshBucket    merges many static boxes into one mesh per material
   ========================================================================== */
import * as THREE from 'three';
import { CANVAS_2D } from './util.js';

// BoxGeometry face order: +x, -x, +y, -y, +z, -z (four vertices each).
export const FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

/** A box whose UVs are scaled to world size, so a repeating texture tiles evenly. */
export function tiledBox(w, h, d, tile = 1, tileY = tile) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = sizes[f];
    const ty = f === 2 || f === 3 ? tile : tileY;
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * fw / tile, uv.getY(i) * fh / ty);
    }
  }
  return g;
}

/**
 * One canvas that holds the skin of a whole character. Each box face gets its
 * own rectangle, sized from the face's real dimensions at `ppm` pixels per
 * metre, and is painted by a callback.
 */
export class SkinAtlas {
  constructor(width = 128, height = 128, ppm = 16) {
    this.W = width;
    this.H = height;
    this.ppm = ppm;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d', CANVAS_2D);
    this.ctx.imageSmoothingEnabled = false;
    this._x = 0; this._y = 0; this._row = 0;
    this._tex = null;
  }

  alloc(w, h) {
    if (this._x + w > this.W) { this._x = 0; this._y += this._row + 1; this._row = 0; }
    if (this._y + h > this.H) throw new Error('skin atlas full');
    const r = { x: this._x, y: this._y, w, h };
    this._x += w + 1;
    this._row = Math.max(this._row, h);
    return r;
  }

  /**
   * Allocates and paints the six faces of a w x h x d box.
   * paint(ctx, rect, face) is called once per face; face is one of FACES.
   */
  part(w, h, d, paint) {
    const p = (m) => Math.max(1, Math.round(m * this.ppm));
    const dims = [[p(d), p(h)], [p(d), p(h)], [p(w), p(d)], [p(w), p(d)], [p(w), p(h)], [p(w), p(h)]];
    const rects = dims.map(([pw, ph], f) => {
      const r = this.alloc(pw, ph);
      paint(this.ctx, r, FACES[f]);
      return r;
    });
    return { w, h, d, rects };
  }

  texture() {
    if (!this._tex) {
      const t = new THREE.CanvasTexture(this.canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      this._tex = t;
    }
    return this._tex;
  }
}

/** A box whose faces sample the rectangles a SkinAtlas handed out. */
export function atlasBox(atlas, part) {
  const g = new THREE.BoxGeometry(part.w, part.h, part.d);
  const uv = g.attributes.uv;
  const e = 0.02;
  for (let f = 0; f < 6; f++) {
    const r = part.rects[f];
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      const u0 = uv.getX(i), v0 = uv.getY(i);
      const px = r.x + e + u0 * (r.w - 2 * e);
      const py = r.y + e + (1 - v0) * (r.h - 2 * e);
      uv.setXY(i, px / atlas.W, 1 - py / atlas.H);
    }
  }
  return g;
}

/* ------------------------------ block lighting ---------------------------- */

const BLOCK_POSITION = 'vec3 geometryPosition = ( viewMatrix * vec4( floor( vBlockPos ) + 0.5, 1.0 ) ).xyz;';

/**
 * Makes a Lambert material light itself block by block: every point light is
 * worked out once per 1 m block instead of per pixel, so a floodlight lands on
 * the ground as a stepped square of lit blocks rather than a smooth circle.
 */
export function blockLit(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBlockPos;')
      .replace('#include <project_vertex>', [
        '#include <project_vertex>',
        'vec4 blkWorld = modelMatrix * vec4( transformed, 1.0 );',
        'vec3 blkNormal = normalize( mat3( modelMatrix ) * objectNormal );',
        'vBlockPos = blkWorld.xyz - blkNormal * 0.05;',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBlockPos;')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
        .replace('vec3 geometryPosition = - vViewPosition;', BLOCK_POSITION));
  };
  material.customProgramCacheKey = () => 'block-lit';
  return material;
}

/* ------------------------------ static merging ---------------------------- */

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m3 = new THREE.Matrix3();

/**
 * Collects transformed copies of geometries, sorted by material key, and
 * builds one mesh per key. A whole map made of hundreds of boxes ends up as a
 * dozen draw calls.
 */
export class MeshBucket {
  constructor() { this.buckets = new Map(); }

  _get(key) {
    let b = this.buckets.get(key);
    if (!b) { b = { pos: [], nor: [], uv: [] }; this.buckets.set(key, b); }
    return b;
  }

  /**
   * keys: a material key for the whole geometry, or an array indexed by the
   * geometry's group materialIndex (null skips that group).
   */
  add(geo, matrix, keys) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
    const index = geo.index;
    _m3.getNormalMatrix(matrix);
    const count = index ? index.count : pos.count;
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const grp of groups) {
      const key = Array.isArray(keys) ? keys[grp.materialIndex] : keys;
      if (key == null) continue;
      const b = this._get(key);
      for (let i = grp.start; i < grp.start + grp.count; i++) {
        const vi = index ? index.getX(i) : i;
        _v.fromBufferAttribute(pos, vi).applyMatrix4(matrix);
        b.pos.push(_v.x, _v.y, _v.z);
        _n.fromBufferAttribute(nor, vi).applyMatrix3(_m3).normalize();
        b.nor.push(_n.x, _n.y, _n.z);
        if (uv) b.uv.push(uv.getX(vi), uv.getY(vi)); else b.uv.push(0, 0);
      }
    }
  }

  /** Adds a box centred at (x, y, z), rotated by ry around Y. */
  box(geo, x, y, z, keys, ry = 0) {
    const m = new THREE.Matrix4().makeRotationY(ry);
    m.setPosition(x, y, z);
    this.add(geo, m, keys);
  }

  build(materials, parent) {
    const meshes = [];
    for (const [key, b] of this.buckets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.computeBoundingSphere();
      const mat = materials[key];
      if (!mat) throw new Error('no material for ' + key);
      const mesh = new THREE.Mesh(g, mat);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      parent.add(mesh);
      meshes.push(mesh);
    }
    return meshes;
  }
}
