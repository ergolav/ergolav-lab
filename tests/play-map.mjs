// Ο Χάρτης στη νέα έκδοση (/max/?preview=play) και στο απλό /max/: πραγματικό build, πραγματικό CSP. Πλασματικά στοιχεία, κανένα
// εξωτερικό αίτημα: ο πάροχος του χάρτη απαντά με άδεια πλακίδια. MAP_TILES=φάκελος → πραγματικά, με curl και cache, για εικόνες.
// PLAY_SHOTS=φάκελος → στιγμιότυπα.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {build} from '../tools/build-pages.mjs';
import {emailHash} from '../src/team.js';
import {SUPABASE_URL} from '../src/config.js';
import {today, addDays} from '../src/dates.js';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const team = 'giorgos@example.test', hash = await emailHash(team), ref = new URL(SUPABASE_URL).hostname.split('.')[0];
const shots = process.env.PLAY_SHOTS, cache = process.env.MAP_TILES, uid = '00000000-0000-4000-8000-000000000001';
for(const d of [shots, cache]) if(d) fs.mkdirSync(d, {recursive: true});
const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'map-')), version: 'abc1234'}), ORIGIN = 'http://localhost:8720';
const TYPES = {html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json'};
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']});

const day = today(), id = (k, n) => `${k.repeat(8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const client = (n, name) => ({id: id('c', n), uid, name, phone: '', address: '', area: '', notes: '', created: 1, updated: 1});
const loc = (n, address_text, area, lat, lng, geo_status = 'confirmed') => ({id: id('a', n), uid, client_id: id('c', n), label: 'Σπίτι', address_text, area, postal_code: '', lat, lng, geo_status, access_notes: '', created: n, updated: 1});
const profile = {name: 'Δοκιμή Υδραυλικά', trade: 'Υδραυλικός', phone: '6900000000'};
const quote = (n, title, o = {}) => ({id: id('b', n), uid, no: n, client: ['', 'Μαρία Δοκιμή', 'Νίκος Δοκιμή', 'Ελένη Δοκιμή', 'Πέτρος Δοκιμή'][n], client_id: id('c', n), location_id: id('a', n), title,
  at: Date.now() - 864e5, updated: Date.now() - 864e5, rows: [{name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 18000}], sum: {mat: 18000, lab: 5000, net: 23000, vat: 5520, total: 28520}, vatRate: 24,
  profile, status: 'sent', duration_days: 1, scheduled_date: day, ...o});
const seed = ({shop = null, city = 'athens'} = {}) => ({
  'ergolav.clients': JSON.stringify([1, 2, 3, 4].map(n => client(n, quote(n).client))),
  'ergolav.locations': JSON.stringify([loc(1, 'Πρατίνου 10', 'Παγκράτι', 37.9688, 23.7480), loc(2, 'Νίκης 5', 'Σύνταγμα', 37.9752, 23.7331, 'auto'), loc(3, 'Δράκου 8', 'Κουκάκι', 37.9645, 23.7247), loc(4, 'Σκουφά 3', 'Κολωνάκι', null, null, 'none')]),
  'ergolav.quotes': JSON.stringify([quote(1, 'Διαρροή', {scheduled_time: '09:30'}), quote(2, 'Αλλαγή μπαταρίας', {scheduled_time: '11:00'}), quote(3, 'Θερμοσίφωνας', {scheduled_time: '13:15'}), quote(4, 'Νέο μπάνιο', {scheduled_time: '17:00'}),
    {...quote(1, 'Αύριο'), id: id('b', 9), no: 9, scheduled_date: addDays(day, 1)}]),
  'ergolav.quoteNo': '9',
  'ergolav.workArea': JSON.stringify({[uid]: {...(city && {city}), shop}}),
});
function remote(url){
  if(!cache) return url.pathname === '/planet' ? {contentType: 'application/json', body: JSON.stringify({tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14, vector_layers: []})}
    : {contentType: 'application/x-protobuf', body: Buffer.alloc(0)};
  const f = path.join(cache, createHash('sha1').update(url.href).digest('hex'));
  if(!fs.existsSync(f)) execFileSync('curl', ['-s', '--compressed', '-m', '20', '-o', f, url.href]);
  return {contentType: url.pathname === '/planet' ? 'application/json' : 'application/x-protobuf', body: fs.readFileSync(f)};
}
async function open(query, {seeds = seed(), width = 390, height = 800, colorScheme = 'light', down = false, noProfile = false, hold = 0} = {}){
  const ctx = await browser.newContext({viewport: {width, height}, hasTouch: true, serviceWorkers: 'block', colorScheme, deviceScaleFactor: shots ? 2 : 1, locale: 'el-GR'});
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  Object.assign(p, {errors: [], hosts: new Set(), bodies: []});
  p.on('pageerror', e => p.errors.push(e.message));
  p.on('console', m => { if(/Content Security Policy/.test(m.text())) p.errors.push(m.text()); });
  await ctx.route('**/*', async route => {
    const r = route.request(), url = new URL(r.url());
    if(url.protocol !== 'http:' && url.protocol !== 'https:') return route.continue();
    if(url.origin !== ORIGIN) p.hosts.add(url.host), p.bodies.push(decodeURIComponent(url.href) + (r.postData() || ''));
    if(url.host === 'tiles.openfreemap.org') return route.fulfill(down ? {status: 503, headers: {'access-control-allow-origin': '*'}, body: ''} : {status: 200, headers: {'access-control-allow-origin': '*'}, ...remote(url)});
    if(url.origin !== ORIGIN) return route.fulfill({status: 503, headers: {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}, contentType: 'application/json', body: '{}'});
    const f = path.join(out, url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname);
    if(!f.startsWith(out + path.sep) || !fs.existsSync(f)) return route.fulfill({status: 404, body: ''});
    if(hold && f.endsWith('maplibre-gl-csp.js')) await new Promise(ok => setTimeout(ok, hold));
    if(f.endsWith('config.js')) return route.fulfill({contentType: 'text/javascript', body: fs.readFileSync(f, 'utf8').replace('TEAM_EMAIL_HASHES = [', `TEAM_EMAIL_HASHES = ['${hash}',`).replace('REQUESTS_ENABLED: true', 'REQUESTS_ENABLED: false')});
    return route.fulfill({contentType: TYPES[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f)});
  });
  await p.addInitScript(({ref, uid, team, seeds, profile, noProfile}) => {
    window.__opened = []; window.open = u => { window.__opened.push(u); return null; };
    if(!localStorage['test.seeded']) for(const [k, v] of Object.entries({...seeds, 'test.seeded': '1', ...(!noProfile && {'ergolav.profile': JSON.stringify(profile)})})) localStorage.setItem(k, v);
    localStorage.setItem('sb-' + ref + '-auth-token', JSON.stringify({refresh_token: 'fixture', access_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: uid, email: team}}));
  }, {ref, uid, team, seeds, profile, noProfile});
  await p.goto(ORIGIN + '/max/' + query);
  return p;
}
const shot = async (p, name) => { if(shots){ await p.waitForTimeout(cache ? 2500 : 300); await p.screenshot({path: path.join(shots, name + '.png'), fullPage: true}); } };
const words = async p => (await p.innerText('#mapWords')).replace(/\s*\n\s*/g, ' | ');
/** Κάθε πινέζα μέσα στον χάρτη και όχι κάτω από κουμπί. */
const seen = p => p.evaluate(() => {
  const m = document.getElementById('mapArea').getBoundingClientRect(), over = [...document.querySelectorAll('#mapBase,.maplibregl-ctrl-group')].map(e => e.getBoundingClientRect());
  return [...document.querySelectorAll('.map-pin span')].map(e => { const r = e.getBoundingClientRect(); return r.left >= m.left && r.right <= m.right && r.top >= m.top && r.bottom <= m.bottom && !over.some(o => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top); });
});
const start = async p => { await p.click('#playTech'); await p.waitForSelector('#playBegin:visible, #s-start.on'); if(await p.locator('#playBegin').isVisible()) await p.click('#playBegin'); await p.waitForSelector('#s-start.on'); };
const openMap = async p => { await p.click('#mapOpen'); await p.waitForSelector('#s-map.on'); await p.waitForSelector('.map-pin'); await p.waitForTimeout(500); };

const cases = {
  async guide(){
    const p = await open('?preview=play');
    await start(p); await shot(p, 'home'); await openMap(p);
    assert.match(await words(p), /^(Καλημέρα|Καλησπέρα)! \| Σήμερα έχεις 4 δουλειές\. Ξεκινάς στις 09:30, Παγκράτι, και η τελευταία είναι στις 17:00\. Μία δεν έχει θέση στον χάρτη\.$/);
    assert.deepEqual(await seen(p), [true, true, true]);
    await shot(p, 'map');
    await p.click('#mapNext');
    assert.equal(await words(p), '09:30 · Παγκράτι | Μαρία Δοκιμή. Διαρροή. Η επόμενη είναι στις 11:00, Σύνταγμα.');
    assert.equal(await p.locator('.map-pin.on').innerText(), '1');
    await p.waitForTimeout(1200); await shot(p, 'job');
    // Πλοήγηση: πρώτα η ερώτηση, και μόνο με το «Ναι» ανοίγει το Google Maps.
    await p.click('#mapGo');
    assert.equal(await p.innerText('#goAskWhere'), 'Μαρία Δοκιμή, Πρατίνου 10, Παγκράτι'); await shot(p, 'ask');
    await p.click('#goAskNo'); assert.deepEqual(await p.evaluate(() => window.__opened), []);
    await p.click('#mapGo'); await p.mouse.click(5, 5); assert.equal(await p.locator('#goAsk').isHidden(), true, 'πάτημα έξω: κλείνει μόνο την ερώτηση'); assert.equal(await p.locator('#s-map.on').count(), 1);
    await p.click('#mapGo'); await p.click('#goAskYes');
    assert.equal(await p.evaluate(() => { const a = document.getElementById('mapDays').getBoundingClientRect(), b = document.getElementById('mapArea').getBoundingClientRect(); return Math.abs(a.width - b.width) < 2; }), true, 'τα φίλτρα όσο ο χάρτης');
    assert.deepEqual(await p.evaluate(() => window.__opened), ['https://www.google.com/maps/dir/?api=1&destination=37.968800,23.748000']);
    // Κατά προσέγγιση: η δική της ερώτηση, όχι δύο.
    await p.click('#mapNext'); await p.click('#mapGo'); assert.equal(await p.locator('#navAsk').isVisible(), true); assert.equal(await p.locator('#goAsk').isHidden(), true); await p.click('#navAskGo');
    await p.click('#mapNext'); await p.click('#mapNext');
    assert.match(await words(p), /^17:00 · Κολωνάκι \| Πέτρος Δοκιμή\. Νέο μπάνιο\. Δεν έχει θέση στον χάρτη\. Είναι η τελευταία σου\.$/);
    assert.equal(await p.innerText('#mapGo'), 'Βάλε θέση');
    await p.click('#mapNext'); assert.match(await words(p), /Το μεγαλύτερο κενό σου είναι ανάμεσα στις 13:15 και τις 17:00\./);
    await p.click('#mapNext'); await p.waitForTimeout(900); assert.deepEqual(await seen(p), [true, true, true], 'πάλι όλες');
    // Θέση σε δουλειά που δεν έχει: σταυρόνημα, αποθήκευση, γίνεται πινέζα.
    await p.click('#mapNoPlace [data-np]'); await p.waitForSelector('#mapFix .maplibregl-canvas');
    assert.equal(await p.locator('[data-fix-kind]').isHidden(), true); assert.equal(await p.locator('#mapFix .crosshair').count(), 1); await shot(p, 'fix');
    await p.click('[data-fix-save]'); await p.waitForFunction(() => /4/.test([...document.querySelectorAll('.map-pin')].map(e => e.textContent).join()));
    await p.click('[data-range=tomorrow]'); await p.waitForTimeout(600); assert.match(await words(p), /^Αύριο \| Έχεις 1 δουλειά, χωρίς ώρα ακόμα\.$/);
    await p.click('[data-range=week]'); await p.waitForTimeout(600); assert.match(await words(p), /^Αυτή την εβδομάδα \| Έχεις \d δουλειές/);
    await p.click('#mapMore summary'); await p.click('[data-show=clients]'); await p.waitForSelector('.map-dot'); assert.equal(await p.locator('#mapSteps').isHidden(), true);
    await p.locator('.map-dot').first().click(); assert.match(await p.innerText('#mapCard'), /Δοκιμή/); await shot(p, 'clients');
    await p.click('[data-show=jobs]'); await p.click('[data-look=night]'); await p.click('[data-layer=parking]'); await p.waitForTimeout(500);
    assert.deepEqual(await p.evaluate(() => { const v = JSON.parse(localStorage['ergolav.map.view']); return [v.look, v.on.parking]; }), ['night', true]);
    // Στον πάροχο του χάρτη: κανένα όνομα, διεύθυνση ή θέση πελάτη.
    assert.doesNotMatch(p.bodies.filter(b => b.includes('openfreemap')).join('\n'), /Δοκιμή|Πρατίνου|37\.96|23\.74/);
    assert.deepEqual(p.errors, []);
  },
  async base(){
    const p = await open('?preview=play', {width: 360, height: 740});
    await start(p); await openMap(p);
    assert.equal(await p.locator('.map-shop').count(), 0);
    await p.click('#mapBase'); await p.waitForSelector('#mapFix .maplibregl-canvas'); await p.waitForTimeout(400);
    assert.equal(await p.innerText('#mapFixTitle'), 'Πού είναι η βάση σου;'); assert.equal(await p.locator('.fix-house').count(), 1); assert.equal(await p.locator('[data-fix-none]').isHidden(), true);
    const c = await p.locator('[data-fix-map]').boundingBox();
    await p.mouse.move(c.x + 200, c.y + 150); await p.mouse.down(); await p.mouse.move(c.x + 160, c.y + 190, {steps: 8}); await p.waitForTimeout(200); await p.mouse.up(); await p.waitForTimeout(700);
    await p.click('[data-kind=home]'); await shot(p, 'base');
    await p.click('[data-fix-save]'); await p.waitForSelector('.map-shop');
    const shop = await p.evaluate(uid => JSON.parse(localStorage['ergolav.workArea'])[uid].shop, uid);
    assert.equal(shop.kind, 'home'); assert.ok(Math.abs(shop.lat - 37.9755) < .2 && Math.abs(shop.lng - 23.7348) > .0005);
    await p.waitForFunction(() => /^Ωραία, το σημείωσα!/.test(document.getElementById('mapWords').innerText)); await p.waitForTimeout(900); assert.equal(await p.locator('.map-shop').getAttribute('aria-label'), 'Το σπίτι σου'); await shot(p, 'based');
    // Η μύτη της πινέζας είναι ακριβώς στο σημείο: ξαναανοίγει και αποθηκεύεται χωρίς να κουνηθεί.
    await p.click('.map-shop'); await p.waitForSelector('#mapFix .maplibregl-canvas'); await p.waitForTimeout(400);
    const tip = await p.evaluate(() => { const a = document.querySelector('.fix-house .home-pin').getBoundingClientRect(), m = document.querySelector('[data-fix-map]').getBoundingClientRect(); return [a.left + a.width / 2 - m.left - m.width / 2, a.bottom + 4 - m.top - m.height / 2]; });
    assert.ok(tip.every(d => Math.abs(d) < 1.5), tip.join()); await p.click('[data-kind=shop]'); await p.click('[data-fix-save]'); await p.waitForTimeout(900);
    const again = await p.evaluate(uid => JSON.parse(localStorage['ergolav.workArea'])[uid].shop, uid); assert.deepEqual([again.lat, again.lng, again.kind], [shop.lat, shop.lng, undefined]);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
    await p.click('.map-shop'); await p.waitForSelector('[data-fix-none]:not([hidden])'); await p.click('[data-fix-none]'); await p.waitForTimeout(500);
    assert.equal(await p.locator('.map-shop').count(), 0); assert.equal(await p.evaluate(uid => JSON.parse(localStorage['ergolav.workArea'])[uid].shop, uid), null);
    assert.deepEqual(p.errors, []);
  },
  async profile(){
    // Στη δημιουργία προφίλ: πόλη, βάση στον χάρτη, αποθήκευση → το σπιτάκι είναι στον Χάρτη χωρίς άλλο βήμα.
    const p = await open('?preview=play', {width: 360, height: 740, noProfile: true, seeds: seed({city: null})});
    await p.click('#playTech'); await p.click('#playBegin'); await p.waitForSelector('#s-profile.on');
    await p.fill('#pfName', 'Δοκιμή Υδραυλικά'); await p.fill('#pfTrade', 'Υδραυλικός'); await p.fill('#pfCity', 'αθην'); await p.click('#pfCitySug [data-city=athens]');
    await shot(p, 'profile');
    await p.click('#pfBaseMap'); await p.waitForSelector('#mapFix .maplibregl-canvas'); await p.waitForTimeout(400); await p.click('[data-fix-save]');
    assert.equal(await p.innerText('#pfShopHint'), 'Η βάση σου είναι σημειωμένη στον χάρτη. Τη βλέπεις μόνο εσύ.');
    assert.equal(await p.evaluate(uid => JSON.parse(localStorage['ergolav.workArea'] || '{}')[uid]?.shop ?? null, uid), null, 'πριν την «Αποθήκευση» δεν γράφεται');
    await p.click('#pfSave'); await p.waitForSelector('#s-start.on');
    await openMap(p); assert.equal(await p.locator('.map-shop').count(), 1); assert.equal(await p.locator('#cityAsk').isHidden(), true); assert.deepEqual(p.errors, []);
  },
  async dark(){
    const p = await open('?preview=play', {colorScheme: 'dark', width: 320, height: 680, seeds: seed({shop: {address: '', area: '', lat: 37.9592, lng: 23.7318}})});
    await start(p); await openMap(p);
    assert.equal(await p.locator('.map-shop').count(), 1); assert.deepEqual(await seen(p), [true, true, true]);
    await p.click('#mapMore summary'); assert.equal(await p.getAttribute('[data-look=night]', 'aria-pressed'), 'true', 'σκούρο κινητό → Νύχτα');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320); await shot(p, 'dark'); assert.deepEqual(p.errors, []);
  },
  async trouble(){
    // Ο πάροχος δεν απαντά: πινέζες, βοηθός και πλοήγηση μένουν, και το λέμε.
    const p = await open('?preview=play', {down: true, seeds: seed({city: null})});
    await start(p); await p.click('#mapOpen'); await p.waitForSelector('#cityAsk:not([hidden])'); await p.fill('#caInput', 'αθην'); await p.click('#caList [data-city=athens]');
    await p.waitForSelector('.map-pin'); await p.waitForSelector('#mapFail:not([hidden])'); await p.click('#mapNext'); assert.match(await words(p), /^09:30/);
    // … και θέση στα τυφλά δεν αποθηκεύεται.
    await p.click('#mapBase'); await p.waitForFunction(() => /δεν φόρτωσε/.test(document.querySelector('[data-fix-msg]').textContent)); assert.equal(await p.locator('[data-fix-save]').isDisabled(), true); await p.click('[data-fix-cancel]');
    // Χωρίς σήμα: λίστα με πλοήγηση, και ο βοηθός δουλεύει.
    await p.context().setOffline(true); await p.evaluate(() => window.dispatchEvent(new Event('offline'))); await p.click('[data-range=today]');
    await p.waitForSelector('#mapOffline [data-off]'); assert.equal(await p.locator('#mapArea').isHidden(), true); await p.click('#mapNext'); assert.match(await words(p), /^09:30/);
    assert.deepEqual(p.errors, []);
  },
  async slow(){
    // Αργό πρώτο κατέβασμα: το «Άκυρο» δουλεύει αμέσως, και δεν ξαναανοίγει τίποτα όταν έρθει η βιβλιοθήκη.
    const p = await open('?preview=play', {hold: 2500}); await start(p); await p.click('#mapOpen'); await p.waitForSelector('#s-map.on'); await p.click('#mapBase'); await p.waitForSelector('#mapFix:not([hidden])');
    assert.equal(await p.locator('[data-fix-save]').isDisabled(), true); await p.click('[data-fix-cancel]'); assert.equal(await p.locator('#mapFix').isHidden(), true);
    await p.waitForSelector('.map-pin'); assert.equal(await p.locator('#mapFix').isHidden(), true); assert.equal(await p.locator('.maplibregl-canvas').count(), 1); assert.deepEqual(p.errors, []);
  },
  async plain(){
    // Το απλό /max/ έχει τον ίδιο χάρτη· το ?pilot=1 όχι.
    const p = await open(''); await p.waitForSelector('#s-roles.on, #s-start.on'); if(await p.locator('#s-roles.on').count()) await p.locator('#s-roles.on button').first().click();
    await p.waitForSelector('#s-start.on'); await openMap(p); assert.match(await words(p), /4 δουλειές/); await shot(p, 'plain'); assert.deepEqual(p.errors, []);
    const q = await open('?pilot=1'); await q.waitForSelector('#s-start.on'); assert.equal(await q.locator('#mapOpen').isVisible(), false); assert.equal(q.hosts.has('tiles.openfreemap.org'), false);
  },
};
let bad = 0;
await Promise.all(Object.entries(cases).filter(([k]) => !process.env.PLAY_ONLY || process.env.PLAY_ONLY.split(',').includes(k)).map(async ([k, run]) => {
  try { await run(); console.log('map', k, 'OK'); } catch(e){ bad++; console.log('map', k, 'FAIL', e.message.slice(0, 700), (e.stack.match(/play-map\.mjs:\d+/) || [''])[0]); }
}));
await browser.close();
fs.rmSync(out, {recursive: true, force: true});
process.exitCode = bad ? 1 : 0;
