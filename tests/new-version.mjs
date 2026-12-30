// Νέα έκδοση στο κινητό: το site όπως το χτίζει το deploy, αληθινός service worker, στο /app/ και στο /max/ μαζί (docs/offline.md).
// - Άλλο commit με ίδια αρχεία: ούτε κατέβασμα ούτε μπάρα.
// - Ένα αλλαγμένο αρχείο: «Υπάρχει νέα έκδοση · Ανανέωση», χωρίς να ξαναφορτώσει μόνο του. Με το πάτημα ο νέος κώδικας, και χωρίς σήμα.
// - Ο διακόπτης ανάγκης και η επαναφορά του (docs/security/incident.md): φεύγουν service worker και cache, τα δεδομένα μένουν.
// Αλλαγές μόνο σε αντίγραφο, κανένα εξωτερικό αίτημα. Από τη ρίζα: PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/new-version.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {APP_FILES, ROOT_FILES} from '../tools/build-pages.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const repo = fileURLToPath(new URL('..', import.meta.url)), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'new-version-')), at = f => path.join(dir, f);
for(const f of [...APP_FILES, ...ROOT_FILES, 'landing', 'max-only', 'tools/build-pages.mjs', 'tools/sw-manifest.mjs', 'tools/sw-off.js']) fs.cpSync(path.join(repo, f), at(f), {recursive: true});
const edit = (f, change) => { const s = fs.readFileSync(at(f), 'utf8'), now = change(s); assert.notEqual(now, s, f); fs.writeFileSync(at(f), now); };
/** Η εντολή του pages.yml. */
const deploy = commit => execFileSync(process.execPath, ['tools/build-pages.mjs', '--out', '_site', '--version', commit], {cwd: dir});
const version = d => /^const VERSION = '(.+)';$/m.exec(fs.readFileSync(at(`_site/${d}/sw.js`), 'utf8'))[1];

const MIME = {js: 'text/javascript', mjs: 'text/javascript', html: 'text/html', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json'};
let asked = [], sent = [];
const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://x').pathname, f = at('_site' + (name.endsWith('/') ? name + 'index.html' : name)); asked.push(name);
  if(!f.startsWith(at('_site') + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
  // Όπως το GitHub Pages: 10 λεπτά στην cache του browser. Η νέα έκδοση δεν πρέπει να πάρει παλιά αρχεία από εκεί.
  const body = fs.readFileSync(f), etag = `"${createHash('sha1').update(body).digest('hex')}"`, head = {'Content-Type': MIME[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'max-age=600', ETag: etag};
  if(req.headers['if-none-match'] === etag) return res.writeHead(304, head).end();
  sent.push(name); res.writeHead(200, head).end(body);
});

// Τα εξωτερικά αιτήματα κόβονται στο DNS και όχι με route(), που θα έκλεινε και την cache του browser.
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
try {
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const origin = 'http://127.0.0.1:' + server.address().port, ctx = await browser.newContext({viewport: {width: 360, height: 740}}), phones = {}, errors = [];
  for(const d of ['app', 'max']){ const p = phones[d] = await ctx.newPage(); p.loads = 0; p.on('load', () => p.loads++); p.on('pageerror', e => errors.push(`${d}: ${e.message}`)); }
  ctx.setDefaultTimeout(15000);
  const both = fn => Promise.all(Object.entries(phones).map(([d, p]) => fn(p, d)));
  const installed = p => p.waitForFunction(() => !!navigator.serviceWorker.controller);
  /** Ζητά έλεγχο για νέα έκδοση, όπως κάνει ο browser στο άνοιγμα. true: βρήκε. */
  const check = p => p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); return !!(r.installing || r.waiting); });
  /** Ποιο commit άνοιξε, αν έχει τον νέο κώδικα, και τι κρατά το κινητό για αυτή την εφαρμογή. */
  const has = p => p.evaluate(async () => ({commit: document.getElementById('build').textContent, fresh: (await (await fetch('src/dates.js')).text()).includes('νέος κώδικας'),
    caches: (await caches.keys()).filter(k => k.startsWith(`ergolav-${location.pathname}-`)), worker: !!await navigator.serviceWorker.getRegistration()}));
  const holds = (commit, fresh) => both(async (p, d) => assert.deepEqual(await has(p), {commit, fresh, caches: [`ergolav-/${d}/-${version(d)}`], worker: true}, d));

  deploy('aaaaaaa'); await both(async (p, d) => { await p.goto(`${origin}/${d}/`); await installed(p); }); await holds('aaaaaaa', false);
  // Πρώτη επίσκεψη: ό,τι κατέβασε η σελίδα δεν το ξανακατεβάζει ο service worker, μόνο ρωτά αν άλλαξε.
  for(const d of ['app', 'max']) for(const f of ['app', 'parse', 'history', 'account']) assert.equal(sent.filter(x => x === `/${d}/src/${f}.js`).length, 1, `${d}: ${f}.js κατέβηκε δύο φορές`);

  deploy('bbbbbbb'); asked = [];
  await both(async (p, d) => { assert.equal(await check(p), false, `${d}: νέα έκδοση χωρίς να αλλάξει αρχείο`); assert.equal(await p.isVisible('#updateBar'), false, d); });
  assert.deepEqual([...new Set(asked)].sort(), ['/app/sw.js', '/max/sw.js'], 'μόνο ο έλεγχος, κανένα κατέβασμα'); await holds('aaaaaaa', false);

  edit('src/dates.js', s => s + "\nexport const fresh = 'νέος κώδικας';\n"); deploy('ccccccc');
  await both(async (p, d) => { p.loads = 0; assert.equal(await check(p), true, `${d}: δεν είδε τη νέα έκδοση`); await p.waitForSelector('#updateBar:not([hidden])'); });
  await phones.app.waitForTimeout(1500);
  await both(async (p, d) => { const {commit, fresh} = await has(p); assert.deepEqual([p.loads, commit, fresh], [0, 'aaaaaaa', false], `${d}: άλλαξε πριν το πάτημα`); });
  await both(p => Promise.all([p.waitForEvent('load'), p.click('#updateBar [data-update]')])); await holds('ccccccc', true);
  await ctx.setOffline(true); await both(p => p.reload()); await holds('ccccccc', true); await ctx.setOffline(false);

  const on = fs.readFileSync(at('sw.js')); fs.copyFileSync(at('tools/sw-off.js'), at('sw.js')); edit('src/offline.js', s => s.replace('SW_ENABLED = true', 'SW_ENABLED = false')); deploy('ddddddd');
  await both(async (p, d) => {
    await p.evaluate(() => localStorage.setItem('new-version.' + location.pathname, 'μένει'));
    await Promise.all([p.waitForEvent('load'), p.evaluate(async () => { (await navigator.serviceWorker.getRegistration()).update().catch(() => {}); })]); await p.waitForTimeout(3000);
    assert.deepEqual([await has(p), await p.evaluate(() => localStorage.getItem('new-version.' + location.pathname))], [{commit: 'ddddddd', fresh: true, caches: [], worker: false}, 'μένει'], d);
  });

  fs.writeFileSync(at('sw.js'), on); edit('src/offline.js', s => s.replace('SW_ENABLED = false', 'SW_ENABLED = true')); deploy('eeeeeee');
  await both(async p => { await p.reload(); await installed(p); }); await holds('eeeeeee', true);      // reload: χωρίς service worker ισχύουν τα 10 λεπτά
  assert.deepEqual(errors, []);
  console.log('Νέα έκδοση /app/ και /max/ OK: ίδια αρχεία τίποτα, αλλαγή με μπάρα και πάτημα, χωρίς σήμα, διακόπτης ανάγκης, επαναφορά.');
} finally { await browser.close(); server.close(); fs.rmSync(dir, {recursive: true, force: true}); }
