// Demo launch στο ergolav.app (7/12): το site στη ρίζα, η εφαρμογή στο /app.
// Σε πραγματικό browser (ανακατεύθυνση, PWA, απόσυρση του παλιού service worker): tests/browser/demo-launch.e2e.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import * as CONFIG from '../src/config.js';
import { build, APP_FILES } from '../tools/build-pages.mjs';
import { buildManifest, render, readSw, isOff } from '../tools/sw-manifest.mjs';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const landing = read('landing/index.html');
const go = read('landing/go.js');

/** Τρέχει το go.js σαν να ανοίγει η ρίζα· επιστρέφει πού πήγε (ή null αν έμεινε στο site). */
function runGo({search = '', hash = '', storage = {}, blocked = false} = {}){
  let to = null;
  const location = {search, hash, replace: u => { to = u; }};
  const localStorage = blocked ? {getItem(){ throw new Error('blocked'); }} : {getItem: k => storage[k] ?? null};
  vm.runInNewContext(go, {location, localStorage, JSON});
  return to;
}
const KEY = `sb-${new URL(CONFIG.SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
const SESSION = JSON.stringify({access_token: 'a', refresh_token: 'r', expires_at: 1, user: {id: 'u1'}});

test('go.js: το project του κλειδιού συνεδρίας είναι το ίδιο με το SUPABASE_URL της εφαρμογής', () => {
  assert.equal(`sb-${go.match(/var PROJECT = '([a-z0-9]+)'/)[1]}-auth-token`, KEY);
});

test('go.js: συνδεδεμένος → app/, μη συνδεδεμένος → μένει στο site', () => {
  assert.equal(runGo({storage: {[KEY]: SESSION}}), 'app/');
  assert.equal(runGo({storage: {[KEY]: SESSION}, hash: '#how'}), 'app/#how');
  // ληγμένη συνεδρία μετράει (όπως στο storedSession της εφαρμογής)· η παλιά μορφή currentSession επίσης
  assert.equal(runGo({storage: {[KEY]: JSON.stringify({currentSession: {refresh_token: 'r', user: {id: 'u'}}})}}), 'app/');
  assert.equal(runGo(), null);
  assert.equal(runGo({storage: {[KEY]: '{χαλασμένο'}}), null);
  assert.equal(runGo({storage: {[KEY]: JSON.stringify({access_token: 'a', user: {id: 'u'}})}}), null, 'χωρίς refresh_token');
  assert.equal(runGo({storage: {[KEY]: JSON.stringify({refresh_token: 'r'})}}), null, 'χωρίς χρήστη');
  assert.equal(runGo({storage: {'sb-allo-auth-token': SESSION}}), null, 'συνεδρία άλλου project');
  assert.equal(runGo({blocked: true}), null, 'χωρίς localStorage: κανένα σφάλμα, μένει το site');
});

test('go.js: πρόσκληση για τη νέα έκδοση στη συσκευή → max/, με ή χωρίς σύνδεση· το ?site και η επιστροφή σύνδεσης προηγούνται', () => {
  const trial = {'ergolav.trial': 'abcdefghjk23456789mn'};
  assert.equal(runGo({storage: trial}), 'max/?preview=play');
  assert.equal(runGo({storage: {...trial, [KEY]: SESSION}, hash: '#how'}), 'max/?preview=play#how');
  assert.equal(runGo({storage: trial, search: '?site'}), null);
  assert.equal(runGo({storage: trial, search: '?code=abc'}), 'app/?code=abc');
  for(const bad of ['', 'x', 'ABCDEFGHJK23456789MN', '1'.repeat(21)]) assert.equal(runGo({storage: {'ergolav.trial': bad, [KEY]: SESSION}}), 'app/', bad);
});

test('go.js: ?site δείχνει το site και σε συνδεδεμένο· επιστροφή σύνδεσης στη ρίζα → περνά στην εφαρμογή', () => {
  assert.equal(runGo({storage: {[KEY]: SESSION}, search: '?site'}), null);
  assert.equal(runGo({storage: {[KEY]: SESSION}, search: '?a=1&site=1'}), null);
  assert.equal(runGo({search: '?code=abc'}), 'app/?code=abc');
  assert.equal(runGo({search: '?error=access_denied&error_description=x'}), 'app/?error=access_denied&error_description=x');
  assert.equal(runGo({hash: '#access_token=t&refresh_token=r'}), 'app/#access_token=t&refresh_token=r');
  assert.equal(runGo({search: '?sitemap=1'}), null, 'μόνο το ακριβές «site»');
});

test('site: κουμπί «Μπες στην εφαρμογή», legal, χωρίς εκτελέσιμο inline script, το go.js πριν από το σώμα', () => {
  assert.ok((landing.match(/<a class="btn" href="app\/">Μπες στην εφαρμογή<\/a>/g) || []).length >= 3);
  assert.match(landing, /href="app\/legal\/terms\.html"/);
  assert.match(landing, /href="app\/legal\/privacy\.html"/);
  const head = landing.slice(0, landing.indexOf('<body'));
  assert.match(head, /<script src="go\.js"><\/script>/);
  assert.match(head, /http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self';/);
  const inline = [...landing.matchAll(/<script(?![^>]*\ssrc=)[^>]*>/g)].map(m => m[0]);
  assert.deepEqual(inline, ['<script type="application/ld+json">'], 'η μόνη inline δήλωση είναι δεδομένα JSON-LD');
  assert.doesNotMatch(landing, /cdn-cgi|__cf_email__|email-protection/, 'τίποτα από το Cloudflare: το GitHub Pages δεν το έχει');
  assert.doesNotMatch(landing + read('landing/landing.js') + go, /serviceWorker/, 'η ρίζα δεν εγγράφει service worker');
  assert.doesNotMatch(landing, /github\.io/);
});

test('site: canonical, Open Graph, Twitter card και JSON-LD για τον δημόσιο ιστότοπο', () => {
  const origin = 'https://ergolav.app';
  const head = landing.slice(0, landing.indexOf('</head>'));
  const title = head.match(/<title>(ergolav[^<]*)<\/title>/)?.[1];
  const description = head.match(/<meta name="description" content="([^"]+)">/)?.[1];
  assert.ok(title && description);
  assert.ok(head.includes(`<link rel="canonical" href="${origin}/">`));
  assert.doesNotMatch(head, /<meta name="robots"[^>]*noindex/i);
  const openGraph = Object.fromEntries([...head.matchAll(/<meta property="og:([^"]+)" content="([^"]+)">/g)]
    .map(([, key, value]) => [key, value]));
  for(const [key, value] of Object.entries({
    title, description, url: `${origin}/`, image: `${origin}/og-image.png`,
    'image:width': '1200', 'image:height': '630', locale: 'el_GR', type: 'website',
  })) assert.equal(openGraph[key], value, `og:${key}`);
  assert.match(head, /<meta name="twitter:card" content="summary_large_image">/);
  const schema = JSON.parse(head.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema['@context'], 'https://schema.org');
  assert.ok(schema['@graph'].some(n => n['@type'] === 'Organization' && n.name === 'ergolav'
    && n.url === `${origin}/` && n.logo === `${origin}/app/icons/icon-512.png`));
  assert.ok(schema['@graph'].some(n => n['@type'] === 'SoftwareApplication' && n.name === 'ergolav'
    && n.applicationCategory === 'BusinessApplication' && n.operatingSystem === 'Web' && n.url === `${origin}/app/`));
});

test('site: ελληνικά και λατινικά αρχεία γραμματοσειρών από τον ίδιο ιστότοπο', () => {
  assert.match(landing, /<link rel="stylesheet" href="fonts\/fonts\.css">/);
  const localFonts = /style-src 'self' 'unsafe-inline'; font-src 'self';/;
  assert.match(landing, localFonts);
  assert.match(read('_headers').split('\n/\n').at(-1), localFonts);
  assert.doesNotMatch(landing, /fonts\.(?:googleapis|gstatic)\.com|rel=["'](?:preconnect|dns-prefetch)["']/i);
  const css = read('landing/fonts/fonts.css');
  const files = [...css.matchAll(/url\(([^)]+)\)/g)].map(match => match[1]);
  assert.deepEqual(files.sort(), ['inter', 'manrope', 'mynerve'].flatMap(f => [`${f}-greek.woff2`, `${f}-latin.woff2`]));
  for(const file of files)
    assert.equal(fs.readFileSync(new URL(`../landing/fonts/${file}`, import.meta.url)).subarray(0, 4).toString(), 'wOF2');
});

test('site: τιμές «με ΦΠΑ», ποτέ «+ ΦΠΑ»', () => {
  for(const f of ['landing/index.html', 'landing/landing.js']) assert.doesNotMatch(read(f), /\+\s*ΦΠΑ|συν ΦΠΑ|πλέον ΦΠΑ/i, f);
});

test('build: το site στη ρίζα, η εφαρμογή στο app/, τίποτα άλλο από το repo', () => {
  const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'ergolav-pages-')), version: 'abcdef1'});
  try {
    const ls = d => fs.readdirSync(path.join(out, d)).sort();
    assert.deepEqual(ls('.'), ['.nojekyll', 'CNAME', '_headers', 'app', 'delete-account', 'fonts', 'go.js', 'index.html', 'landing.js', 'max',
      'og-image.png', 'robots.txt', 'sitemap.xml', 'sw.js']);
    assert.deepEqual(ls('app'), [...APP_FILES].sort());
    assert.equal(fs.readFileSync(path.join(out, 'CNAME'), 'utf8').trim(), 'ergolav.app');
    assert.equal(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), landing);
    const robots = fs.readFileSync(path.join(out, 'robots.txt'), 'utf8');
    assert.equal(robots.trim(), 'User-agent: *\nAllow: /\nSitemap: https://ergolav.app/sitemap.xml');
    const sitemap = fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    assert.deepEqual(urls, ['https://ergolav.app/', 'https://ergolav.app/app/legal/privacy.html', 'https://ergolav.app/app/legal/terms.html',
      'https://ergolav.app/delete-account/']);
    for(const url of urls.slice(1)){
      const legal = fs.readFileSync(path.join(out, new URL(url).pathname.slice(1).replace(/\/$/, '/index.html')), 'utf8');
      assert.doesNotMatch(legal, /<meta name="robots"[^>]*noindex/i);
    }
    const card = fs.readFileSync(path.join(out, 'og-image.png'));
    assert.equal(card.toString('ascii', 12, 16), 'IHDR');
    assert.deepEqual([card.readUInt32BE(16), card.readUInt32BE(20)], [1200, 630]);
    assert.ok(fs.existsSync(path.join(out, 'app/icons/icon-512.png')));
    assert.equal(fs.readFileSync(path.join(out, 'fonts/fonts.css'), 'utf8'), read('landing/fonts/fonts.css'));
    assert.equal(fs.readFileSync(path.join(out, 'sw.js'), 'utf8'), read('landing/sw.js'), 'ρίζα: ο φρουρός, όχι ο service worker της εφαρμογής');
    const sw = read('sw.js');
    const built = fs.readFileSync(path.join(out, 'app/sw.js'), 'utf8');      // το VERSION βγαίνει από τα αρχεία όπως ανεβαίνουν: test/sw-manifest.test.js
    assert.equal(built, isOff(sw) ? sw : render(sw, {version: readSw(built).version, files: buildManifest().files}), 'της εφαρμογής, με τη λίστα και το VERSION');
    const html = fs.readFileSync(path.join(out, 'app/index.html'), 'utf8');
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.match(html, /src="src\/app\.js\?v=abcdef1"/);
    assert.match(html, /id="build">abcdef1</);
    assert.match(fs.readFileSync(path.join(out, 'app/src/app.js'), 'utf8'), /from '\.\/config\.js\?v=abcdef1'/);
    for(const f of fs.readdirSync(path.join(out, 'app/src')).filter(f => f.endsWith('.js')))
      assert.doesNotMatch(fs.readFileSync(path.join(out, 'app/src', f), 'utf8'), /from '\.\/[^']+\.js'/, f);
  } finally { fs.rmSync(out, {recursive: true, force: true}); }
  assert.throws(() => build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'ergolav-pages-')), version: 'x;rm'}), /Άκυρη έκδοση/);
});

test('PWA: manifest και service worker της εφαρμογής με scope και start_url το /app/ (και στο github.io μέχρι το domain)', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  // Σχετικά paths: ίδιο αποτέλεσμα στο ergolav.app/app/ και στο …github.io/ergolav-lab/app/ (πριν αλλάξει το DNS).
  for(const base of ['https://ergolav.app/app/', 'https://ergolav.github.io/ergolav-lab/app/']){
    const manifestUrl = new URL('manifest.webmanifest', base);
    for(const k of ['start_url', 'scope', 'id']) assert.equal(new URL(m[k], manifestUrl).href, base, `${k} @ ${base}`);
  }
  assert.match(read('src/offline.js'), /sw\.register\('\.\/sw\.js', \{scope: '\.\/', updateViaCache: 'none'\}\)/);
  assert.match(read('index.html'), /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.doesNotMatch(landing, /rel="manifest"/, 'το site δεν είναι PWA: το εικονίδιο ανοίγει πάντα το /app/');
});

test('απόσυρση του παλιού service worker της ρίζας: σβήνει ΜΟΝΟ τις δικές του caches, απεγγράφεται, ξαναφορτώνει', async () => {
  const listeners = {}, deleted = [], navigated = [];
  let unregistered = false, skipped = false;
  const names = ['ergolav-/ergolav-lab/-e3b4c5c9fe8e', 'ergolav-/ergolav-lab/app/-685b91358769', 'allo-repo-cache'];
  const self = {
    addEventListener: (t, f) => { listeners[t] = f; },
    skipWaiting: () => { skipped = true; },
    registration: {scope: 'https://ergolav.github.io/ergolav-lab/', unregister: async () => { unregistered = true; return true; }},
    clients: {matchAll: async () => [{url: 'https://ergolav.github.io/ergolav-lab/', navigate: async u => { navigated.push(u); }}]},
  };
  const caches = {keys: async () => names, delete: async n => { deleted.push(n); return true; }};
  vm.runInNewContext(read('landing/sw.js'), {self, caches, URL});
  listeners.install();
  assert.ok(skipped, 'μπαίνει χωρίς «Ανανέωση»');
  let done; listeners.activate({waitUntil: p => { done = p; }});
  await done;
  assert.deepEqual(deleted, ['ergolav-/ergolav-lab/-e3b4c5c9fe8e'], 'ούτε του app/, ούτε άλλων');
  assert.ok(unregistered);
  assert.deepEqual(navigated, ['https://ergolav.github.io/ergolav-lab/']);
  assert.doesNotMatch(read('landing/sw.js'), /localStorage|indexedDB/, 'δεδομένα δεν αγγίζει');
});

test('pages.yml: ανεβάζει το _site του tools/build-pages.mjs (όχι πια αντιγραφή της εφαρμογής στη ρίζα)', () => {
  const yml = read('.github/workflows/pages.yml');
  assert.match(yml, /run: node tools\/build-pages\.mjs --out _site --version \$\{GITHUB_SHA::7\}/);
  assert.match(yml, /path: _site/);
  assert.doesNotMatch(yml, /cp -r index\.html/);
  assert.ok(yml.indexOf('npm test') < yml.indexOf('build-pages'), 'πρώτα τα tests');
});

test('demo: «Δοκιμαστική έκδοση» φαίνεται από την αρχή, και κανένα όνομα καταστήματος (χωρίς «Σύγκριση»)', () => {
  assert.equal(CONFIG.DEMO_MODE, true);
  assert.match(read('index.html'), /<div class="topbar demo" id="demoBar" role="note">Δοκιμαστική έκδοση: οι τιμές είναι ενδεικτικές<\/div>/);
  const app = read('src/app.js');
  assert.match(app, /const DEMO_MODE = FLAGS\.DEMO_MODE !== false;/);   // FLAGS = CONFIG εκτός από την ομάδα στο /max/ (test/max.test.js)
  assert.match(app, /\$\('demoBar'\)\.hidden = !DEMO_MODE;/);
  assert.equal(CONFIG.PRICE_COMPARE_ENABLED, false, 'χωρίς άδειες καταστημάτων'); assert.ok(!('PRICE_COMPARE_ENABLED' in CONFIG.MAX_FLAGS), 'ούτε για την ομάδα');
  assert.match(app, /\$\{r\.id && PRICE_COMPARE_ENABLED && !DEMO_MODE \? '<button class="linkbtn" data-a="ref-more"/);
  assert.equal((app.match(/data-a="ref-more"/g) || []).length, 2, 'το κουμπί υπάρχει μόνο σε αυτό το σημείο (+ querySelector)');
});

test('ergolav.app δεκτό από τη delete-account και τον Worker (χωρίς υποτομείς), τα github.io μένουν', async () => {
  const { corsHeaders, ALLOWED_ORIGINS } = await import('../supabase/functions/delete-account/handler.ts');
  assert.equal(corsHeaders('https://ergolav.app')['Access-Control-Allow-Origin'], 'https://ergolav.app');
  for(const o of ['https://evil.ergolav.app', 'http://ergolav.app', 'https://ergolav.app.evil.com']) assert.equal(corsHeaders(o)['Access-Control-Allow-Origin'], undefined, o);
  for(const o of ['https://ergolav.github.io', 'https://aggelosemiris.github.io']) assert.ok(ALLOWED_ORIGINS.includes(o), o);
  assert.match(read('worker/wrangler.toml'), /ALLOWED_ORIGIN = "[^"]*\bhttps:\/\/ergolav\.app(,|")/);
});

// Google Play → Data safety → «Delete account URL»: ανοίγει χωρίς σύνδεση, λέει το όνομα της εφαρμογής, πώς, τι σβήνεται, τι μένει.
test('delete-account: τρόπος χωρίς την εφαρμογή, όλα όσα σβήνονται, τι μένει και για πόσο, κανένα script', async () => {
  const html = read('landing/delete-account/index.html'), text = html.replace(/<style>[^]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(html, /<h1>Διαγραφή λογαριασμού ergolav<\/h1>/);
  assert.match(html, /script-src 'none'/); assert.doesNotMatch(html, /<script|noindex/i);
  assert.match(landing, /<a href="delete-account\/">Διαγραφή λογαριασμού<\/a>/);
  assert.match(text, /Δεν χρειάζεται να έχεις την εφαρμογή/);
  const mail = html.match(/href="mailto:myergolav@gmail\.com\?subject=([^&"]+)&amp;body=([^"]+)"/);
  assert.equal(decodeURIComponent(mail[1]), 'Διαγραφή λογαριασμού'); assert.match(decodeURIComponent(mail[2]), /σβηστεί ο λογαριασμός μου στο ergolav/);
  for(const href of [...html.matchAll(/href="(\.\.\/[^"?]*)/g)].map(m => m[1])) assert.ok(['../', '../app/', '../app/icons/icon-192.png', '../app/legal/privacy.html'].includes(href), href);
  // Τα κουμπιά της εφαρμογής λέγονται όπως τα γράφει η σελίδα.
  const app = read('index.html');
  assert.match(app, /id="acctDelete" type="button">Διαγραφή λογαριασμού</); assert.ok(app.includes('Σβήσε και όλα τα δεδομένα αυτής της συσκευής'));
  for(const what of ['email', 'κωδικός πρόσβασης', 'στοιχεία της επιχείρησ', 'λογότυπο', 'δικές σου τιμές', 'κανόνες', 'αναλύσεις', 'ρυθμίσεις', 'προσφορές', 'πελατών'])
    assert.ok(text.match(/Τι σβήνεται(.*?)Τι μένει/)[1].includes(what), what);
  assert.match(text, /αντίγραφα ασφαλείας[^]*Έως 30 ημέρες/); assert.match(read('docs/backup.md'), /Κανένα αντίγραφο δεν κλείνει 30 ημέρες/); assert.match(read('tools/backup/backup.sh'), /\nprune_old /);
  // Αιτήματα πελατών: μόνο για την ομάδα ακόμα. Αν ανοίξουν σε όλους, η σελίδα πρέπει να τα γράφει.
  if(CONFIG.REQUESTS_ENABLED === true) assert.match(text, /αιτήματα/);
});
