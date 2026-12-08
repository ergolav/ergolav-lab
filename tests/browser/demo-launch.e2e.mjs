// Demo launch (ergolav.app): το _site όπως ανεβαίνει (tools/build-pages.mjs), σε πραγματικό browser με service worker.
//   - μη συνδεδεμένος → site, κουμπί «Μπες στην εφαρμογή» → /app/, γραμμή «Δοκιμαστική έκδοση»
//   - συνδεδεμένος → κατευθείαν /app/ · ?site → μένει στο site · /app → /app/ · legal από το site
//   - PWA: service worker και manifest της εφαρμογής με scope/start_url το /app/· η ρίζα δεν εγγράφει service worker
//   - παλιό κινητό (εφαρμογή + service worker στη ρίζα): μετά το deploy ο παλιός αποσύρεται και ανοίγει το /app/
// Ξεκινά δικό του server (server/app.mjs, --auth off). Εκτέλεση: PLAYWRIGHT_MODULE=…/index.mjs node tests/browser/demo-launch.e2e.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createService } from '../../server/app.mjs';
import { build, APP_FILES } from '../../tools/build-pages.mjs';
import * as CONFIG from '../../src/config.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const KEY = `sb-${new URL(CONFIG.SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
const SESSION = JSON.stringify({access_token: 'a', refresh_token: 'r', expires_at: 1, user: {id: 'u1', email: 'test@example.com'}});
const results = [];
const ok = (name, cond, detail = '') => { results.push({name, pass: !!cond}); console.log(`${cond ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };

async function serve(root){
  const server = createService({root, authOff: true, stateFile: null});
  await new Promise(r => server.listen(0, '127.0.0.1', r));        // ελεύθερη θύρα
  return {server, base: `http://127.0.0.1:${server.address().port}/`};
}
const b = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
async function page(base, {session = false} = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}});
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  await p.addInitScript(([key, s]) => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    localStorage.setItem('ergolav.profile', JSON.stringify({name: 'Υδραυλικές Δοκιμές'}));
    if(s) localStorage.setItem(key, s);
  }, [KEY, session ? SESSION : '']);
  return p;
}
const pathOf = p => new URL(p.url()).pathname;
const registrations = p => p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => new URL(r.scope).pathname));
const cacheNames = p => p.evaluate(() => caches.keys());

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ergolav-demo-'));
const site = build({out: path.join(tmp, 'site')});
const {server, base} = await serve(site);
try {
  // ── μη συνδεδεμένος ──
  const p = await page(base);
  const externalRequests = [], fonts = [];
  const ownOrigin = new URL(base).origin;
  const checkOrigin = route => {
    const url = new URL(route.request().url());
    if(url.origin === ownOrigin) return route.continue();
    externalRequests.push(url.href);
    return route.abort();
  };
  p.on('response', r => {
    if(r.request().resourceType() === 'font' && r.ok()) fonts.push(new URL(r.url()).pathname);
  });
  await p.route('**/*', checkOrigin);
  await p.goto(base); await p.waitForLoadState('load');
  await p.evaluate(async () => { await document.fonts.ready; });
  const expectedFonts = ['inter', 'manrope', 'mynerve'].flatMap(f => [`/fonts/${f}-greek.woff2`, `/fonts/${f}-latin.woff2`]);
  ok('site: φορτώθηκαν οι τοπικές γραμματοσειρές', expectedFonts.every(f => fonts.includes(f)), fonts.join(' | '));
  ok('μη συνδεδεμένος: η ρίζα δείχνει το site', pathOf(p) === '/' && /Πέτα την προσφορά/.test(await p.textContent('h1')));
  ok('site: κουμπί «Μπες στην εφαρμογή» ορατό', await p.locator('.top a.btn[href="app/"]').isVisible());
  for(const f of ['app/legal/privacy.html', 'app/legal/terms.html']){
    const href = await p.locator(`a[href="${f}"]`).count(), res = await p.request.get(base + f);
    ok(`site: σύνδεσμος ${f} → ${res.status()}`, href === 1 && res.status() === 200);
  }
  for(const file of ['robots.txt', 'sitemap.xml', 'og-image.png']){
    const response = await p.request.get(base + file);
    ok(`site: /${file} → ${response.status()}`, response.ok());
  }
  await p.waitForTimeout(800);
  ok('site: η ρίζα δεν εγγράφει service worker', (await registrations(p)).length === 0);
  ok('site: καμία εξωτερική κλήση στο άνοιγμα', externalRequests.length === 0, externalRequests.join(' | '));
  await p.unroute('**/*', checkOrigin);
  await p.click('.top a.btn[href="app/"]');
  await p.waitForSelector('#s-start.on');
  ok('κουμπί → /app/ και η εφαρμογή ανοίγει', pathOf(p) === '/app/');
  ok('εφαρμογή: «Δοκιμαστική έκδοση: οι τιμές είναι ενδεικτικές» φαίνεται', await p.locator('#demoBar').isVisible() &&
    (await p.textContent('#demoBar')).trim() === 'Δοκιμαστική έκδοση: οι τιμές είναι ενδεικτικές');
  const scope = await p.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  ok('PWA: ο service worker της εφαρμογής έχει scope /app/', scope === base + 'app/', scope);
  const man = await p.evaluate(async () => {
    const href = document.querySelector('link[rel=manifest]').href, m = await (await fetch(href)).json();
    return {start: new URL(m.start_url, href).href, scope: new URL(m.scope, href).href, id: new URL(m.id, href).href};
  });
  ok('PWA: manifest start_url, scope, id → /app/ (το εικονίδιο ανοίγει πάντα την εφαρμογή)',
    man.start === base + 'app/' && man.scope === base + 'app/' && man.id === base + 'app/', JSON.stringify(man));
  ok('χωρίς σφάλματα JavaScript', p.errs.length === 0, p.errs.join(' | '));
  await p.context().close();

  // ── συνδεδεμένος ──
  const s = await page(base, {session: true});
  const seen = [];
  s.on('framenavigated', f => { if(f === s.mainFrame()) seen.push(new URL(f.url()).pathname); });
  await s.goto(base); await s.waitForURL(base + 'app/'); await s.waitForSelector('#s-start.on');
  ok('συνδεδεμένος: ergolav.app → κατευθείαν /app/', pathOf(s) === '/app/', seen.join(' → '));
  await s.goto(base + '?site'); await s.waitForLoadState('load'); await s.waitForTimeout(300);
  ok('συνδεδεμένος με ?site: μένει στο site', pathOf(s) === '/' && await s.locator('h1').isVisible());
  await s.goto(base + 'app'); await s.waitForSelector('#s-start.on');
  ok('/app χωρίς «/» → /app/', pathOf(s) === '/app/');
  await s.context().close();
} finally {
  server.close();
}

// ── παλιό κινητό: η εφαρμογή και ο service worker της στη ρίζα (πριν από αυτή την αλλαγή) ──
const live = path.join(tmp, 'live');
fs.mkdirSync(live);
for(const f of APP_FILES) fs.cpSync(path.join(repo, f), path.join(live, f), {recursive: true});
const old = await serve(live);
try {
  const p = await page(old.base, {session: true});
  await p.goto(old.base); await p.waitForSelector('#s-start.on');
  await p.evaluate(async () => { await navigator.serviceWorker.ready; for(let i = 0; i < 50 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 100)); });
  const before = await cacheNames(p);
  ok('πριν: παλιός service worker στη ρίζα, με cache', (await registrations(p)).join() === '/' && before.some(n => n.startsWith('ergolav-/-')), before.join(', '));
  // Deploy: στη θέση της παλιάς ρίζας, το νέο _site (site + app/)
  for(const f of fs.readdirSync(live)) fs.rmSync(path.join(live, f), {recursive: true, force: true});
  build({out: live});
  await p.reload();
  await p.waitForURL(old.base + 'app/', {timeout: 20000});
  await p.waitForSelector('#s-start.on');
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.waitForTimeout(500);
  const regs = await registrations(p), after = await cacheNames(p);
  ok('μετά: ο παλιός αποσύρθηκε και το κινητό ανοίγει το /app/', regs.join() === '/app/', `registrations: ${regs.join(', ')}`);
  ok('μετά: καμία cache της παλιάς ρίζας (μόνο του /app/)', !after.some(n => n.startsWith('ergolav-/-')) && after.some(n => n.startsWith('ergolav-/app/-')), after.join(', '));
  ok('μετά: τα δεδομένα της συσκευής μένουν (στοιχεία επιχείρησης, συνεδρία)',
    await p.evaluate(k => !!localStorage.getItem('ergolav.profile') && !!localStorage.getItem(k), KEY));
  await p.context().close();
} finally {
  old.server.close();
  await b.close();
  fs.rmSync(tmp, {recursive: true, force: true});
}
const failed = results.filter(r => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? ' — απέτυχαν: ' + failed.map(r => r.name).join(' | ') : ''}`);
process.exit(failed.length ? 1 : 0);
