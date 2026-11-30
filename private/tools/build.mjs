/* =============================================================================
   Builds dist/Private.html, the VG3D game: everything in one file - markup, styles,
   three.js and every module - so it can be downloaded onto a phone and
   opened straight from the files app, with no server and no network.

     cd private && npm install && npm run build
   ========================================================================== */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(HERE, '..');
const OUT_DIR = path.join(ROOT, 'dist');
const OUT_FILE = path.join(OUT_DIR, 'Private.html');

const result = await build({
  entryPoints: [path.join(HERE, 'src/main.js')],
  bundle: true,
  write: false,
  format: 'iife',            // a classic script, so file:// has nothing to fetch
  target: ['es2020'],
  minify: true,
  legalComments: 'none',
  banner: { js: '/* three.js - MIT License - Copyright (c) 2010-2024 three.js authors */' },
  alias: { three: path.join(ROOT, 'vendor/three.module.js') },
  logLevel: 'warning',
});
const js = result.outputFiles[0].text;

for (const bad of ['</script', '<!--']) {
  if (js.includes(bad)) throw new Error(`bundle contains ${bad}, which would break the inline script`);
}

const css = fs.readFileSync(path.join(HERE, 'styles/private.css'), 'utf8');
let html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
html = html
  .replace(/\n?\s*<link rel="stylesheet" href="styles\/private\.css" \/>/, '')
  .replace(/\n?\s*<script type="importmap">[\s\S]*?<\/script>/, '')
  .replace(/\n?\s*<script type="module" src="src\/main\.js"><\/script>/, '');

const inject = (marker, block) => {
  if (!html.includes(marker)) throw new Error('cannot find ' + marker + ' in index.html');
  // a replacer function: minified code is full of $ sequences String.replace would expand
  html = html.replace(marker, () => block + marker);
};
inject('</head>', `<style>\n${css}\n</style>\n`);
inject('</body>', `<script>\n${js}\n</script>\n`);
html = html.replace('<!DOCTYPE html>', () => '<!DOCTYPE html>\n<!-- VG3D (Voxel Gun 3D) - single file build. Open it in a browser. -->');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT_FILE, html);
const kb = (n) => (n / 1024).toFixed(0) + ' KB';
console.log(`wrote ${path.relative(ROOT, OUT_FILE)}  (${kb(html.length)}; script ${kb(js.length)}, styles ${kb(css.length)})`);
