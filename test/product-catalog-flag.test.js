// «Κατάλογος προϊόντων» κρυφός μέχρι τις άδειες προμηθευτών (απόφαση Άγγελου 3/12): PRODUCT_CATALOG_ENABLED.
// Με false: το κουμπί κρυφό, η οθόνη δεν ανοίγει, και το src/product-catalog.json.gz (~3,3 MB) δεν κατεβαίνει ποτέ.
// Σε πραγματικό browser, και με false και με true: tests/browser/product-catalog-flag.e2e.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as CONFIG from '../src/config.js';
import { buildManifest, EXCLUDE } from '../tools/sw-manifest.mjs';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const GZ = 'src/product-catalog.json.gz';

test('config: PRODUCT_CATALOG_ENABLED = false, με την αιτία', () => {
  assert.equal(CONFIG.PRODUCT_CATALOG_ENABLED, false);
  assert.match(read('src/config.js'), /Κρυφό μέχρι να έχουμε άδειες προμηθευτών \(απόφαση Άγγελου 3\/12\)[\s\S]*export const PRODUCT_CATALOG_ENABLED = false;/);
});

test('το product-catalog.json.gz ΔΕΝ είναι στο precache του sw.js (στο sw.js που ανεβαίνει: τελευταίο test)', () => {
  assert.ok(EXCLUDE.has(GZ), 'tools/sw-manifest.mjs: λείπει από το EXCLUDE');
  const {files} = buildManifest();
  assert.ok(!files.includes(GZ));
  assert.ok(fs.statSync(new URL(`../${GZ}`, import.meta.url)).size > 2_000_000, 'το αρχείο υπάρχει ακόμα (ο κώδικας μένει)');
});

test('κανένα import του καταλόγου: το .gz το ζητά μόνο το open() της οθόνης', () => {
  for(const f of ['src/app.js', 'src/product-catalog-ui.js', 'index.html']){
    assert.doesNotMatch(read(f), /import[^;]*product-catalog\.json/, f);
  }
  const ui = read('src/product-catalog-ui.js');
  assert.equal(ui.match(/(?<!function )readCatalog\(\)/g).length, 1, 'μία μόνο κλήση του readCatalog');
  assert.match(ui.slice(ui.indexOf('async function open(')), /^async function open\(\)\{[\s\S]*?load \?\?= readCatalog\(\);/);
  assert.doesNotMatch(read('index.html'), /preload[^>]*product-catalog|prefetch[^>]*product-catalog/);
});

test('η εφαρμογή: με false ο κατάλογος δεν στήνεται, το κουμπί κρύβεται, και το show() δεν ανοίγει την οθόνη', () => {
  const app = read('src/app.js');
  assert.match(app, /const PRODUCT_CATALOG_ENABLED = CONFIG\.PRODUCT_CATALOG_ENABLED === true;/);
  assert.match(app, /const productCatalog = PRODUCT_CATALOG_ENABLED \? mountProductCatalog\(/);
  assert.match(app, /\$\('productCatalogRow'\)\.hidden = \$\('productCatalogOpen'\)\.hidden = !productCatalog;/);
  const show = app.slice(app.indexOf('function show(id, step){'));
  assert.match(show.split('\n').slice(0, 4).join('\n'), /if\(id === 's-product-catalog' && !PRODUCT_CATALOG_ENABLED\)\{ id = 's-start';/);
  // Το κουμπί είναι κρυφό ήδη στο HTML: δεν φαίνεται ούτε για μια στιγμή πριν τρέξει η εφαρμογή.
  assert.match(read('index.html'), /<div class="alt" id="productCatalogRow" hidden><button class="ghost" id="productCatalogOpen" type="button" hidden>/);
});

test('τα «📊 Στατιστικά επιχείρησης» δεν επηρεάζονται', () => {
  assert.match(read('index.html'), /<div class="alt"><button class="ghost" id="statsOpen">📊 Στατιστικά επιχείρησης<\/button><\/div>/);
  assert.doesNotMatch(read('src/app.js'), /PRODUCT_CATALOG_ENABLED[^\n]*stats/i);
});

test('το site που ανεβαίνει ΔΕΝ έχει τον κατάλογο των καταστημάτων, ούτε στο /app/ ούτε στο /max/, ούτε στη λίστα του sw.js τους', async t => {
  const {build} = await import('../tools/build-pages.mjs'), os = await import('node:os'), path = await import('node:path'), files = await import('node:fs');
  const out = files.mkdtempSync(path.join(os.tmpdir(), 'ergolav-site-')); t.after(() => files.rmSync(out, {recursive: true, force: true}));
  build({out: path.join(out, 'site')});
  const all = files.readdirSync(path.join(out, 'site'), {recursive: true}).map(String);
  assert.ok(all.includes(path.join('app', 'src', 'app.js')) && all.includes(path.join('max', 'src', 'app.js')));
  assert.deepEqual(all.filter(f => /product-catalog\.json|\.gz$/.test(f)), []);
  for(const d of ['app', 'max']) assert.ok(!files.readFileSync(path.join(out, 'site', d, 'sw.js'), 'utf8').includes(GZ), d);
});
