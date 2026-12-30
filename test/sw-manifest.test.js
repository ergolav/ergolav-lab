// Service worker: η λίστα και το VERSION μπαίνουν στο sw.js στο χτίσιμο (tools/build-pages.mjs), από τα αρχεία που ανεβαίνουν. Στο repo μένουν
// άδεια, ώστε δύο PR να μη συγκρούονται εκεί. Με cache-first, ένα παλιό VERSION σημαίνει ότι οι τεχνίτες μένουν στην παλιά έκδοση χωρίς να το
// καταλάβει κανείς (βλ. docs/offline.md). Σε αληθινό browser: tests/new-version.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, MAX_BYTES, EXCLUDE, buildManifest, readSw, deployed, isOff, OFF_MARK } from '../tools/sw-manifest.mjs';
import { APP_FILES, ROOT_FILES } from '../tools/build-pages.mjs';
import { createService } from '../server/app.mjs';
import { SW_ENABLED } from '../src/offline.js';

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
// Διακόπτης ανάγκης (tools/sw-off.js στη θέση του sw.js): τα tests της λίστας δεν ισχύουν, ισχύει το «μαζί».
const OFF = isOff(read('sw.js'));
const on = OFF ? test.skip : test;

test('διακόπτης ανάγκης: sw.js και SW_ENABLED (src/offline.js) αλλάζουν ΜΑΖΙ', () => {
  assert.equal(SW_ENABLED, !OFF, OFF ? 'το sw.js είναι το tools/sw-off.js: βάλε SW_ENABLED = false' : 'SW_ENABLED = false θέλει και cp tools/sw-off.js sw.js');
  const off = read('tools/sw-off.js');
  assert.ok(off.startsWith(OFF_MARK));
  assert.match(off, /const prefix = `ergolav-\$\{new URL\(self\.registration\.scope\)\.pathname\}-`;/, 'σβήνει μόνο τις caches αυτού του scope');
  assert.match(off, /registration\.unregister\(\)/);
  assert.ok(!/localStorage|indexedDB/.test(off.replace(/^\/\/.*$/gm, '')), 'τα δεδομένα της εφαρμογής δεν αγγίζονται');
});

on('repo: άδειο μπλοκ <precache>. Καμία αλλαγή σε αρχείο δεν αγγίζει το sw.js, άρα δύο PR δεν συγκρούονται εκεί', () => {
  assert.deepEqual(readSw(read('sw.js')), {version: 'dev', files: []}, 'sw.js: κράτα το μπλοκ <precache> όπως είναι στο lab. Τη λίστα και το VERSION τα γράφει το χτίσιμο');
});

// ── Το χτίσιμο, με την εντολή του pages.yml, σε αντίγραφο ώστε να αλλάζουν αρχεία χωρίς να πειράζεται το repo ──
function copy(t){
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swb-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  for(const f of [...APP_FILES, ...ROOT_FILES, 'landing', 'max-only', 'tools/build-pages.mjs', 'tools/sw-manifest.mjs']) fs.cpSync(path.join(ROOT, f), path.join(dir, f), {recursive: true});
  return dir;
}
const pages = (dir, commit = 'abc1234') => spawnSync(process.execPath, ['tools/build-pages.mjs', '--out', '_site', '--version', commit], {cwd: dir, encoding: 'utf8'});
/** Τα δύο sw.js όπως ανεβαίνουν. */
function deploy(dir, commit){
  const r = pages(dir, commit); assert.equal(r.status, 0, r.stderr);
  return Object.fromEntries(['app', 'max'].map(d => { const text = fs.readFileSync(path.join(dir, '_site', d, 'sw.js'), 'utf8'); return [d, {text, files: readSw(text).files, version: /^const VERSION = '(.*)';$/m.exec(text)?.[1]}]; }));
}
const edit = (dir, f, change = s => s + '\n// άλλαξε\n') => fs.writeFileSync(path.join(dir, f), change(fs.readFileSync(path.join(dir, f), 'utf8')));

on('χτίσιμο: κάθε αρχείο που ανεβαίνει είναι στη λίστα, ή έχει γραμμένο λόγο που δεν είναι· το /max/ έχει δύο παραπάνω', t => {
  const dir = copy(t), {app, max} = deploy(dir);
  // Τα δύο εικονίδια της δοκιμής τα ζητά μόνο η εγκατάσταση στην αρχική οθόνη, που θέλει σήμα.
  const known = new Set(['sw.js', 'manifest-play.webmanifest', 'manifest-trial.webmanifest']);
  for(const [d, sw] of [['app', app], ['max', max]]){
    const root = path.join(dir, '_site', d), all = fs.readdirSync(root, {recursive: true}).map(f => f.split(path.sep).join('/')).filter(f => !/(^|\/)\./.test(f) && fs.statSync(path.join(root, f)).isFile());
    assert.ok(all.length > 130, `${d}: ${all.length} αρχεία`);
    assert.deepEqual(all.filter(f => !sw.files.includes(f) && !EXCLUDE.has(f) && !known.has(f)), [], `${d}: ανεβαίνουν και δεν κρατιούνται. Αν είναι επίτηδες, γράψε τον λόγο στο EXCLUDE (tools/sw-manifest.mjs)`);
    assert.deepEqual(sw.files.filter(f => !all.includes(f)), [], `${d}: στη λίστα χωρίς να ανεβαίνουν, άρα δεν θα γινόταν ποτέ η εγκατάσταση`);
  }
  assert.deepEqual(max.files.filter(f => !app.files.includes(f)), ['src/max-contact.js', 'src/qr-2.0.4.js']);
  assert.deepEqual(app.files.filter(f => !max.files.includes(f)), []);
});

on('χτίσιμο: δικό του VERSION στο /app/ και στο /max/, που αλλάζει όταν αλλάξει αρχείο της λίστας και μόνο τότε', t => {
  const dir = copy(t), was = deploy(dir), same = (now, why) => assert.deepEqual([now.app.version, now.max.version], [was.app.version, was.max.version], why);
  assert.match(was.app.version, /^[0-9a-f]{12}$/);
  assert.match(was.max.version, new RegExp(`^${was.app.version}-max[0-9a-f]{6}$`));
  // Τίποτα δεν άλλαξε για το κινητό: ούτε ένα byte διαφορετικό, αλλιώς θα τα κατέβαζε όλα ξανά χωρίς λόγο.
  const other = deploy(dir, 'def5678'); same(other, 'άλλο commit, ίδια αρχεία'); assert.deepEqual([other.app.text, other.max.text], [was.app.text, was.max.text]);
  edit(dir, 'src/material-keys.json'); edit(dir, 'landing/landing.js'); edit(dir, 'sw.js'); same(deploy(dir), 'άλλαξαν μόνο αρχεία έξω από τη λίστα');
  // Ένα αρχείο της λίστας: νέο VERSION και στα δύο. Όπως ήταν: το παλιό VERSION (επιστροφή σε προηγούμενη έκδοση).
  for(const f of ['src/dates.js', 'index.html', 'manifest.webmanifest']){
    const before = fs.readFileSync(path.join(dir, f), 'utf8'); edit(dir, f, s => s + '\n'); const now = deploy(dir);
    assert.notEqual(now.app.version, was.app.version, `${f} στο /app/`); assert.notEqual(now.max.version, was.max.version, `${f} στο /max/`);
    fs.writeFileSync(path.join(dir, f), before); same(deploy(dir), `${f} όπως ήταν`);
  }
  // Ό,τι αλλάζει μόνο στο /max/ (δικό του αρχείο ή κάτι που γράφει το χτίσιμο): νέο VERSION εκεί, και το /app/ δεν κατεβάζει τίποτα.
  for(const [f, change] of [['max-only/max-contact.js'], ['tools/build-pages.mjs', s => s.replace("'ergolav max'", "'ergolav μαξ'")]]){
    const last = deploy(dir); edit(dir, f, change); const now = deploy(dir);
    assert.equal(now.app.text, last.app.text, `${f}: το /app/ όπως ήταν`); assert.notEqual(now.max.version, last.max.version, `${f} στο /max/`);
  }
});

on('χτίσιμο: αρχείο που μπαίνει ή βγαίνει αλλάζει μόνο του τη λίστα, χωρίς καμία εντολή', t => {
  const dir = copy(t), was = deploy(dir);
  fs.writeFileSync(path.join(dir, 'src/kainourgio.js'), 'export const a = 1;\n'); const more = deploy(dir);
  for(const d of ['app', 'max']){ assert.ok(more[d].files.includes('src/kainourgio.js'), d); assert.notEqual(more[d].version, was[d].version, d); }
  fs.rmSync(path.join(dir, 'src/kainourgio.js')); const back = deploy(dir);
  assert.deepEqual([back.app.text, back.max.text], [was.app.text, was.max.text]);
});

test('διακόπτης ανάγκης: το χτίσιμο τον ανεβάζει όπως είναι και στα δύο. sw.js που δεν είναι ούτε αυτός ούτε έχει το μπλοκ σταματά το χτίσιμο', t => {
  const dir = copy(t), off = read('tools/sw-off.js');
  fs.writeFileSync(path.join(dir, 'sw.js'), off); const {app, max} = deploy(dir);
  assert.deepEqual([app.text, max.text], [off, off]);
  fs.writeFileSync(path.join(dir, 'sw.js'), "const VERSION = '';\nconst FILES = [];\n"); const r = pages(dir);
  assert.notEqual(r.status, 0, 'αλλιώς θα ανέβαινε σαν να ήταν πατημένος ο διακόπτης'); assert.match(r.stderr, /<precache>/);
});

on('τοπικά (npm start): το sw.js σερβίρεται γεμάτο, και αλλαγή σε αρχείο δίνει νέα έκδοση χωρίς καμία εντολή', async t => {
  const dir = copy(t), server = createService({root: dir, authOff: true, stateFile: null}); await new Promise(ok => server.listen(0, '127.0.0.1', ok)); t.after(() => server.close());
  const get = async f => (await fetch(`http://127.0.0.1:${server.address().port}/${f}`)).text(), was = readSw(await get('sw.js'));
  assert.deepEqual(was, {version: buildManifest().version, files: buildManifest().files});
  edit(dir, 'src/dates.js'); assert.notEqual(readSw(await get('sw.js')).version, was.version);
  // Ήδη χτισμένος φάκελος, ή ο διακόπτης ανάγκης: όπως είναι στον δίσκο.
  const built = deploy(dir); fs.writeFileSync(path.join(dir, 'sw.js'), built.max.text); assert.equal(await get('sw.js'), built.max.text);
  fs.writeFileSync(path.join(dir, 'sw.js'), read('tools/sw-off.js')); assert.equal(await get('sw.js'), read('tools/sw-off.js'));
});

test('precache: ό,τι ανεβαίνει (pages.yml), εκτός από βίντεο και αρχεία του hosting', () => {
  const {files, skipped} = buildManifest();
  for(const f of ['index.html', 'src/app.js', 'src/offline.js', 'vendor/supabase-2.118.0.js', 'vendor/html2pdf.bundle.min.js',
    'legal/terms.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png',
    'vendor/fonts/commissioner-greek-wght-normal.woff2']) assert.ok(files.includes(f), f);
  for(const f of ['sw.js', '_headers', '.nojekyll', 'media/ergolav-social-x065.mp4']) assert.ok(!files.includes(f), f);
  assert.ok(skipped.some(s => s.file === 'media/ergolav-social-x065.mp4'));
  assert.deepEqual(skipped.filter(s => !EXCLUDE.has(s.file)), [], 'πάνω από 2 MB: μίκρυνέ το, ή γράψε στο EXCLUDE (tools/sw-manifest.mjs) γιατί μένει έξω. Ποτέ σιωπηλά');
  for(const e of ['sw.js', 'manifest.webmanifest', 'icons']) assert.ok(deployed().includes(e), `το pages.yml ανεβάζει το ${e}`);
  for(const f of files) assert.ok(fs.statSync(path.join(ROOT, f)).size <= MAX_BYTES, f);
});

test('sw-manifest: αρχεία πάνω από 2 MB και dotfiles μένουν έξω· κάθε αλλαγή περιεχομένου αλλάζει το VERSION', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swm-'));
  fs.mkdirSync(path.join(dir, '.github/workflows'), {recursive: true});
  fs.writeFileSync(path.join(dir, '.github/workflows/pages.yml'), 'run: mkdir _site && cp -r index.html src sw.js .nojekyll _site/\n');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<p>1</p>');
  fs.writeFileSync(path.join(dir, 'sw.js'), '');
  fs.writeFileSync(path.join(dir, '.nojekyll'), '');
  fs.writeFileSync(path.join(dir, 'src/a.js'), 'a');
  fs.writeFileSync(path.join(dir, 'src/.DS_Store'), 'x');
  fs.writeFileSync(path.join(dir, 'src/big.js'), Buffer.alloc(MAX_BYTES + 1));
  const one = buildManifest(dir);
  assert.deepEqual(one.files, ['index.html', 'src/a.js']);
  assert.deepEqual(one.skipped.map(s => s.file), ['src/big.js']);
  fs.writeFileSync(path.join(dir, 'src/a.js'), 'b');
  assert.notEqual(buildManifest(dir).version, one.version, 'άλλαξε περιεχόμενο → νέο VERSION');
  fs.writeFileSync(path.join(dir, 'src/a.js'), 'a');
  assert.equal(buildManifest(dir).version, one.version, 'ίδια αρχεία → ίδιο VERSION');
  fs.rmSync(dir, {recursive: true});
});

on('sw.js: μόνο GET του ίδιου origin/scope, caches μόνο «ergolav-» του scope, κανένα reload χωρίς πάτημα', () => {
  const sw = read('sw.js');
  assert.match(sw, /request\.method !== 'GET'\) return;/);
  assert.match(sw, /url\.origin !== SCOPE\.origin \|\| !url\.pathname\.startsWith\(SCOPE\.pathname\)\) return;/);
  assert.match(sw, /const PREFIX = `ergolav-\$\{SCOPE\.pathname\}-`;/);
  assert.match(sw, /name\.startsWith\(PREFIX\) && name !== CACHE/);
  assert.match(sw, /cache:\s*'no-cache'/, 'ποτέ αρχείο από την HTTP cache χωρίς να ρωτηθεί ο server');
  assert.match(sw, /ignoreSearch: true/);
  assert.ok(!/\.put\(/.test(sw), 'καμία αποθήκευση απαντήσεων την ώρα της χρήσης: μόνο τα αρχεία της λίστας');
  assert.deepEqual(sw.match(/.*skipWaiting\(\).*/g), ["  if(event.data === 'skipWaiting') self.skipWaiting();"],
    'skipWaiting μόνο όταν το ζητήσει η σελίδα (πάτημα «Ανανέωση»)');
  assert.ok(!/supabase|cloudflare|googleapis|anthropic|openai|https?:/i.test(sw.replace(/^\s*\/\/.*$/gm, '').replace(/const FILES = \[[^]*?\];/, '')), 'ο service worker δεν ξέρει άλλα origins');
});

test('manifest.webmanifest: ergolav, el, standalone, εικονίδια που υπάρχουν', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.name, 'ergolav'); assert.equal(m.short_name, 'ergolav'); assert.equal(m.lang, 'el');
  assert.equal(m.start_url, './'); assert.equal(m.scope, './'); assert.equal(m.display, 'standalone');
  const sizes = m.icons.map(i => `${i.sizes} ${i.purpose}`);
  assert.deepEqual(sizes, ['192x192 any', '512x512 any', '512x512 maskable']);
  for(const i of m.icons){
    const png = fs.readFileSync(path.join(ROOT, i.src));
    const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    assert.equal(`${w}x${h}`, i.sizes, i.src);
  }
  const apple = fs.readFileSync(path.join(ROOT, 'icons/apple-touch-icon.png'));
  assert.equal(apple.readUInt32BE(16), 180);
});

test('index.html: CSP χωρίς Google Fonts, με worker-src/manifest-src, και τα meta για iPhone', () => {
  const html = read('index.html');
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(html), 'καμία αναφορά σε Google Fonts');
  const dir = n => (csp.match(new RegExp(`(?:^|; )${n} ([^;]+)`)) || [])[1];
  assert.equal(dir('font-src'), "'self'");
  assert.equal(dir('worker-src'), "'self'");
  assert.equal(dir('manifest-src'), "'self'");
  assert.ok(!csp.includes('*'), 'κανένα wildcard');
  assert.equal((csp.match(/'unsafe-[a-z-]+'/g) || []).join(), "'unsafe-inline'", "μόνο το παλιό 'unsafe-inline' του style-src");
  for(const s of ['rel="manifest" href="manifest.webmanifest"', 'rel="apple-touch-icon" href="icons/apple-touch-icon.png"',
    'name="apple-mobile-web-app-capable" content="yes"', 'name="apple-mobile-web-app-title" content="ergolav"'])
    assert.ok(html.includes(s), s);
  assert.match(read('_headers'), /\/sw\.js\n\s+Cache-Control: no-cache/);
  assert.match(read('_headers'), /\/index\.html\n\s+Cache-Control: no-cache/);
});
