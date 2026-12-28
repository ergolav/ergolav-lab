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
const client = (n, name) => ({id: id('c', n), uid, name, phone: n === 3 ? '' : '690000000' + n, address: '', area: '', notes: '', created: 1, updated: 1});
const loc = (n, address_text, area, lat, lng, geo_status = 'confirmed') => ({id: id('a', n), uid, client_id: id('c', n), label: 'Σπίτι', address_text, area, postal_code: '', lat, lng, geo_status, access_notes: n === 1 ? '3ος όροφος, κουδούνι Δοκιμή' : '', created: n, updated: 1});
const profile = {name: 'Δοκιμή Υδραυλικά', trade: 'Υδραυλικός', phone: '6900000000'};
const quote = (n, title, o = {}) => ({id: id('b', n), uid, no: n, client: ['', 'Μαρία Δοκιμή', 'Νίκος Δοκιμή', 'Ελένη Δοκιμή', 'Πέτρος Δοκιμή'][n], client_id: id('c', n), location_id: id('a', n), title,
  at: Date.now() - 864e5, updated: Date.now() - 864e5, rows: [{name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 18000}], sum: {mat: 18000, lab: 5000, net: 23000, vat: 5520, total: 28520}, vatRate: 24,
  profile, status: 'sent', duration_days: 1, scheduled_date: day, ...o});
const seed = ({shop = null, city = 'athens', onlyTomorrow = false} = {}) => ({
  'ergolav.clients': JSON.stringify([...[1, 2, 3, 4].map(n => client(n, quote(n).client)), {...client(5, 'Άννα Δοκιμή'), address: 'Ακαδημίας 1', area: 'Αθήνα'}]),
  'ergolav.locations': JSON.stringify([loc(1, 'Πρατίνου 10', 'Παγκράτι', 37.9688, 23.7480), loc(2, 'Νίκης 5', 'Σύνταγμα', 37.9752, 23.7331, 'auto'), loc(3, 'Δράκου 8', 'Κουκάκι', 37.9645, 23.7247), loc(4, 'Σκουφά 3', 'Κολωνάκι', null, null, 'none')]),
  'ergolav.quotes': JSON.stringify([...(onlyTomorrow ? [] : [quote(1, 'Διαρροή', {scheduled_time: '09:30'}), quote(2, 'Αλλαγή μπαταρίας', {scheduled_time: '11:00'}), quote(3, 'Θερμοσίφωνας', {scheduled_time: '13:15'}), quote(4, 'Νέο μπάνιο', {scheduled_time: '17:00'})]),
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
async function open(query, {seeds = seed(), width = 390, height = 800, colorScheme = 'light', down = false, noProfile = false, hold = 0, clock = 0, mobile = false, geo = 'down', here = null, noGl = false} = {}){
  const ctx = await browser.newContext({viewport: {width, height}, hasTouch: true, isMobile: mobile, serviceWorkers: 'block', colorScheme, deviceScaleFactor: shots ? 2 : 1, locale: 'el-GR', ...(here && {geolocation: here, permissions: ['geolocation']})});
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  if(clock) await p.clock.setFixedTime(clock);
  Object.assign(p, {errors: [], hosts: new Set(), bodies: [], geo: []});
  p.on('pageerror', e => p.errors.push(e.message));
  p.on('console', m => { if(/Content Security Policy/.test(m.text())) p.errors.push(m.text()); });
  await ctx.route('**/*', async route => {
    const r = route.request(), url = new URL(r.url());
    if(url.protocol !== 'http:' && url.protocol !== 'https:') return route.continue();
    if(url.origin !== ORIGIN) p.hosts.add(url.host), p.bodies.push(decodeURIComponent(url.href) + (r.postData() || ''));
    if(url.pathname.endsWith('/functions/v1/geocode') && r.method() === 'POST'){
      const b = JSON.parse(r.postData()); p.geo.push(b);
      if(geo === 'slow') await new Promise(ok => setTimeout(ok, 4000));
      if(geo === 'down') return route.fulfill({status: 503, headers: {'access-control-allow-origin': '*'}, body: ''}).catch(() => {});
      const hit = (street, housenumber, area, postal_code, lat, lng) => ({label: [street, housenumber, area].filter(Boolean).join(' '), street, housenumber, area, postal_code, lat, lng});
      const results = geo === 'empty' ? [] : /999/.test(b.q) ? [hit('', '', 'Χαλάνδρι', '15231', 38.02, 23.8)] : /512/.test(b.q) ? [hit('Ερμού', '', 'Αθήνα', '10563', 37.976, 23.727)] : [hit('Ολύμπου', '15', 'Κυψέλη', '11361', 38.001, 23.739), hit('Ολύμπου', '15', 'Καλλιθέα', '17671', 37.956, 23.702)];
      return route.fulfill({status: 200, headers: {'access-control-allow-origin': '*'}, contentType: 'application/json', body: JSON.stringify({results, approx: /999/.test(b.q)})}).catch(() => {});
    }
    if(url.host === 'tiles.openfreemap.org') return route.fulfill(down ? {status: 503, headers: {'access-control-allow-origin': '*'}, body: ''} : {status: 200, headers: {'access-control-allow-origin': '*'}, ...remote(url)});
    if(url.origin !== ORIGIN) return route.fulfill({status: 503, headers: {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}, contentType: 'application/json', body: '{}'});
    const f = path.join(out, url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname);
    if(!f.startsWith(out + path.sep) || !fs.existsSync(f)) return route.fulfill({status: 404, body: ''});
    if(hold && f.endsWith('maplibre-gl-csp.js')) await new Promise(ok => setTimeout(ok, hold));
    if(f.endsWith('config.js')) return route.fulfill({contentType: 'text/javascript', body: fs.readFileSync(f, 'utf8').replace('TEAM_EMAIL_HASHES = [', `TEAM_EMAIL_HASHES = ['${hash}',`).replace('REQUESTS_ENABLED: true', 'REQUESTS_ENABLED: false')
      .replace(', QUOTES_SYNC_ENABLED: true', '')});      // χωρίς συγχρονισμό, όπως το /app/: η αποσύνδεση του leave. Με συγχρονισμό: tests/play-sync.mjs
    return route.fulfill({contentType: TYPES[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f)});
  });
  if(noGl) await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function(k, ...a){ return /webgl/.test(k) ? null : g.call(this, k, ...a); }; });
  await p.addInitScript(({ref, uid, team, seeds, profile, noProfile}) => {
    window.SpeechRecognition = class { start(){ setTimeout(() => this.onresult?.({results: [Object.assign([{transcript: 'Μία μπαταρία νιπτήρα εργασία 80 ευρώ'}], {isFinal: true})]}), 50); } stop(){ setTimeout(() => this.onend?.(), 10); } abort(){ this.stop(); } };
    window.__opened = []; window.open = u => { window.__opened.push(u); return null; };
    if(!localStorage['test.seeded']) for(const [k, v] of Object.entries({...seeds, 'test.seeded': '1', ...(!noProfile && {'ergolav.profile': JSON.stringify(profile)})})) localStorage.setItem(k, v);
    if(localStorage['test.out']) return;      // αποσυνδέθηκε: η επόμενη φόρτωση δεν τον ξανασυνδέει
    uid = localStorage['test.uid'] || uid;
    localStorage.setItem('sb-' + ref + '-auth-token', JSON.stringify({refresh_token: 'fixture', access_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: uid, email: team}}));
  }, {ref, uid, team, seeds, profile, noProfile});
  await p.goto(ORIGIN + '/max/' + query);
  return p;
}
const shot = async (p, name, whole = true) => { if(!shots) return; await p.waitForTimeout(cache ? 2500 : 300); const v = p.viewportSize(), h = whole ? await p.evaluate(() => Math.ceil(document.getElementById('s-map').getBoundingClientRect().bottom + scrollY) + 8) : 0; if(h > v.height) await p.setViewportSize({...v, height: h}); await p.waitForTimeout(whole ? 800 : 0); await p.screenshot({path: path.join(shots, name + '.png')}); if(h > v.height) await p.setViewportSize(v); };
/** Κάθε σημείο της μέρας ολόκληρο μέσα στον χάρτη, όχι κάτω από την ετικέτα ή τα κουμπιά. */
const seen = p => p.evaluate(() => {
  const m = document.getElementById('mapArea').getBoundingClientRect(), over = [...document.querySelectorAll('#mapFull,#mapLabel')].map(e => e.getBoundingClientRect());
  return [...document.querySelectorAll('.map-pin span,.map-shop .home-pin')].every(e => { const r = e.getBoundingClientRect(); return r.left >= m.left && r.right <= m.right && r.top >= m.top && r.bottom <= m.bottom && !over.some(o => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top); });
});
const pins = p => p.$$eval('.map-pin', e => e.map(x => x.textContent.trim()).sort().join('|'));
/** Πού δείχνει η μύτη κάθε πινέζας, μέσα στον χάρτη (όχι στη σελίδα). */
const spots = p => p.evaluate(() => { const m = document.getElementById('mapArea').getBoundingClientRect(); return [...document.querySelectorAll('.map-pin')].map(x => { const r = x.getBoundingClientRect(); return Math.round(r.left + r.width / 2 - m.left) + ',' + Math.round(r.bottom - m.top); }).sort().join('|'); });
const cardText = p => p.evaluate(() => { const c = document.getElementById('mapCards'), a = c.children[Math.round(c.scrollLeft / (c.clientWidth - 28))]; return a.innerText.replace(/\s*\n\s*/g, ' | '); });
const start = async p => { await p.click('#playTech'); await p.waitForSelector('#playBegin:visible, #s-start.on'); if(await p.locator('#playBegin').isVisible()) await p.click('#playBegin'); await p.waitForSelector('#s-start.on'); };
/** Λέει μια δουλειά και φτάνει ως το PDF. same: ο πελάτης που απαντά στο «Είναι ο ίδιος;» (ίδιο όνομα, άλλη διεύθυνση). */
const sayQuote = async (p, same = '') => { await p.click('#mic'); await p.waitForFunction(() => document.querySelector('#transcript').textContent.includes('μπαταρία')); await p.click('#ctaBtn'); await p.waitForFunction(() => document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές'); await p.click('#ctaBtn'); await p.waitForSelector('#s-lines.on'); await p.click('#ctaBtn'); if(same) await p.click(`#sameAsk [data-same="${same}"]`); await p.waitForSelector('#s-pdf.on'); };
const openMap = async p => { await p.click('#mapOpen'); await p.waitForSelector('#s-map.on'); await p.waitForSelector('.map-pin'); await p.waitForTimeout(600); };

// Το ρολόι των τεστ: at('08:10') = αυτή η ώρα Ελλάδας, σήμερα.
const at = hm => { const base = Date.parse(day + 'T' + hm + ':00Z'); for(const h of [2, 3]) if(new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Athens', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(base - h * 36e5) === hm) return base - h * 36e5; return base; };

const cases = {
  async leave(){
    // Αποσύνδεση: λέει τι υπάρχει μόνο εδώ. Μένει όπως είναι, εκτός αν τσεκάρει να σβηστεί. Και στο /app/, που έχει την ίδια μνήμη.
    for(const [width, colorScheme] of [[360, 'light'], [320, 'dark']]){
      const s = seed({shop: {address: 'Οδός Βάσης 1', area: '', lat: 37.99, lng: 23.77}}); s['ergolav.expenses'] = JSON.stringify({[uid]: [{id: 1, what: 'Βενζίνη', sum: 100, month: day.slice(0, 7)}]});
      const p = await open('?preview=play', {width, height: 780, colorScheme, clock: at('08:10'), seeds: s, mobile: true}), box = () => p.isVisible('#acctOutBox'), kept = () => p.evaluate(() => /Δοκιμή|Βάσης|Βενζίνη|Πρατίνου/.test(JSON.stringify(localStorage)));
      await start(p); await p.click('#acctBtn'); await p.click('#acctSignOut'); assert.match(await p.innerText('#acctOutNote'), /5 προσφορές, 5 πελάτες, έξοδα, διεύθυνση βάσης\. Υπάρχουν μόνο εδώ/); assert.deepEqual([await p.isChecked('#acctOutWipe'), await p.innerText('#acctOutYes')], [false, 'Αποσύνδεση']);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); await p.locator('#acctOutBox').scrollIntoViewIfNeeded(); await shot(p, 'leave-' + width, false);
      await p.check('#acctOutWipe'); assert.equal(await p.innerText('#acctOutYes'), 'Σβήσε τα και αποσύνδεση'); await p.click('#acctOutNo'); assert.equal(await box(), false); assert.equal(await kept(), true, 'σβήστηκαν με «Άκυρο»');
      await p.click('#acctSignOut'); assert.equal(await p.isChecked('#acctOutWipe'), false, 'έμεινε τσεκαρισμένο'); await p.check('#acctOutWipe'); await p.evaluate(() => { window.before = 1; localStorage['test.out'] = '1'; }); await p.click('#acctOutYes');
      await p.waitForFunction(() => !window.before && document.querySelector('#s-roles.on, #s-login.on')); assert.equal(await kept(), false, 'κάτι έμεινε στη συσκευή'); assert.match(await p.locator('#lgStatus').textContent(), /σβήστηκαν από αυτή τη συσκευή/); assert.ok(!(await p.evaluate(() => JSON.stringify(localStorage))).includes(uid)); assert.deepEqual(p.errors, []);
    }
    const p = await open('?preview=play', {width: 360, clock: at('08:10')}); await start(p); await p.evaluate(() => { localStorage['test.out'] = '1'; }); await p.click('#acctBtn'); await p.click('#acctSignOut'); await p.click('#acctOutYes'); await p.waitForSelector('#s-roles.on, #s-login.on'); assert.equal(await p.evaluate(() => JSON.parse(localStorage['ergolav.quotes']).length), 5, 'σβήστηκαν χωρίς να το ζητήσει'); assert.deepEqual(p.errors, []);
  },
  async month(){
    // Οι Προσφορές: ανοίγουν στον Μήνα, οι μέρες γεμίζουν, οι χαμένες μένουν στη Λίστα, και κάθε αλλαγή αναιρείται.
    const s = seed(), J = [[0, '10:00', 'won', 1], [2, '09:00', 'won', 2], [2, '12:30', 'sent', 3], [2, '17:00', 'won', 4], [3, '10:00', 'lost', 1], [null, null, 'won', 2]].map(([d, scheduled_time, status, c], i) => ({...quote(c, 'Δουλειά ' + i, {scheduled_time, status, scheduled_date: d === null ? null : addDays(day, d)}), id: id('b', 40 + i), no: 40 + i})); s['ergolav.quotes'] = JSON.stringify(J);
    for(const [width, colorScheme] of [[360, 'light'], [320, 'dark']]){
      const p = await open('?preview=play', {width, height: 780, colorScheme, clock: at('08:10'), seeds: s, mobile: true}); await start(p); await p.click('#quotesOpen'); await p.waitForSelector('#s-history.on'); const D = n => `#calGrid [data-day="${addDays(day, n)}"]`, fits = async n => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.querySelector('#calTitle').offsetHeight > 30 || document.querySelector('#calSheet').scrollWidth > innerWidth), false, n + ' ' + width);
      const see = async n => { const [a, b] = [addDays(day, n).slice(0, 7), await p.evaluate(() => document.querySelector('.cal-d:not(.out)').dataset.day.slice(0, 7))]; if(a !== b) await p.click(a > b ? '#s-history [data-a=next]' : '#s-history [data-a=prev]'); }, status = () => p.evaluate(() => JSON.parse(localStorage['ergolav.quotes']).map(q => [q.no, q.status, q.scheduled_date]).sort()), first = await status();
      assert.deepEqual([await p.innerText('#calH1'), await p.innerText('#step'), await p.locator('#calViews button').allInnerTexts()], ['Προσφορές', 'Προσφορές', ['Μήνας', 'Λίστα', 'Κέρδη']]); await fits('μήνας'); await shot(p, 'month-' + width, false);
      // Ο πιο μακρύς μήνας χωρά ανάμεσα στα βελάκια.
      assert.equal(await p.evaluate(() => { const t = document.querySelector('#calTitle'), was = t.textContent, r = document.createRange(); t.textContent = 'Σεπτέμβριος 2027'; r.selectNodeContents(t); const a = r.getBoundingClientRect(), [l, n] = [...document.querySelectorAll('.cal-arrow')].map(x => x.getBoundingClientRect()); t.textContent = was; return a.left >= l.right - 8 && a.right <= n.left + 8; }), true, 'τίτλος πάνω στα βελάκια ' + width);
      await see(2); for(const [n, lv] of [[2, 'lv3'], [3, 'lv0']]) assert.ok((await p.getAttribute(D(n), 'class')).split(' ').includes(lv), lv); assert.match(await p.getAttribute(D(3), 'aria-label'), /ελεύθερη/); await p.click(D(2)); assert.match(await p.innerText('#calDay'), /3 δουλειές/); assert.equal(await p.evaluate(() => document.activeElement.classList.contains('sel')), true, 'η εστίαση μένει στη μέρα'); await p.click(D(3)); assert.match(await p.innerText('#calDay'), /Ελεύθερη μέρα/);
      for(const b of await p.locator('#s-history button:visible').all()) assert.ok((await b.boundingBox()).height >= 43.5, await b.innerText());
      // Χάθηκε: φεύγει από τον μήνα, μένει στη Λίστα. Αναίρεση.
      await p.click(D(2)); await p.locator('#calDay [data-a=status]').first().click(); await p.click('#calSheet [data-set=lost]'); await p.waitForFunction(() => /2 δουλειές/.test(document.querySelector('#calDay').innerText)); assert.match(await p.innerText('#calMsg'), /μένει μόνο στη Λίστα/); await fits('μήνυμα'); await p.click('#calMsg [data-a=undo]'); assert.match(await p.innerText('#calDay'), /3 δουλειές/); assert.deepEqual(await status(), first);
      for(const b of await p.locator('.cal-nav button').all()) assert.ok((await b.boundingBox()).height >= 48);
      // Σβήσιμο: πρώτα ρωτά.
      await p.locator('#calDay [data-a=del]').first().click(); assert.match(await p.innerText('#calDay'), /Σίγουρα;/); await fits('σίγουρα'); assert.equal(await p.evaluate(() => { const b = document.querySelector('.sure'); return b.getBoundingClientRect().right > b.closest('.cal-q').getBoundingClientRect().right - 4; }), false, 'το «Σίγουρα;» βγαίνει από την κάρτα'); assert.equal((await status()).length, 6);
      // Βάλε μέρα σε όποια δεν έχει, με μια ελεύθερη μέρα.
      await p.click('#calUndated [data-a=date]'); await p.waitForTimeout(350); await fits('ημερομηνία'); await shot(p, 'month-date-' + width, false); const free = await p.locator('#calSheet [data-free]').first().getAttribute('data-free'); await p.locator('#calSheet [data-free]').first().click(); assert.ok((await status()).some(q => q[0] === 45 && q[2] === free)); assert.equal(await p.locator('#calUndated:visible').count(), 0); await p.click('#calMsg [data-a=undo]'); assert.deepEqual(await status(), first);
      await p.click('[data-view=list]'); assert.match(await p.innerText('#calList'), /Χάθηκε/); assert.equal(await p.isVisible('.cal-nav'), false); await fits('λίστα'); await p.locator('#calList .q-open').first().click(); await p.waitForSelector('#s-pdf.on'); assert.equal(await p.innerText('#histBack'), '← Προσφορές'); await p.click('#navBack'); await p.waitForSelector('#s-history.on'); assert.equal(await p.isVisible('#calList'), true, 'γύρισε αλλού'); assert.deepEqual(p.errors, []);
    }
    // Καμία προσφορά ακόμα: ούτε «κενό» ούτε άδειος μήνας, αλλά τα Κέρδη ανοίγουν.
    const e = seed(); e['ergolav.quotes'] = '[]'; const p = await open('?preview=play', {width: 360, clock: at('08:10'), seeds: e}); await start(p); await p.click('#quotesOpen'); assert.match(await p.innerText('#s-history'), /Δεν έχεις προσφορές ακόμα/); assert.deepEqual([await p.isVisible('#calFind'), await p.isVisible('.cal-nav')], [false, false]); await p.click('[data-view=money]'); assert.match(await p.innerText('#calStats'), /Σου μένουν περίπου\s*0/); assert.deepEqual(p.errors, []);
  },
  async gap(){
    // «Βρες μου κενό»: πρώτα η μέρα, μετά ποια δουλειά. Χωρίς Κυριακές και αργίες, εκτός αν τις ζητήσει.
    const s = seed(), Q = JSON.parse(s['ergolav.quotes']); Q.push({...quote(3, 'Χωρίς μέρα', {status: 'won', scheduled_date: null}), id: id('b', 30), no: 30}); s['ergolav.quotes'] = JSON.stringify(Q);
    for(const [width, colorScheme] of [[360, 'light'], [320, 'dark']]){
      const p = await open('?preview=play', {width, height: 780, colorScheme, clock: at('08:10'), seeds: s, mobile: true}); await start(p); await p.click('#quotesOpen'); await p.click('#calFind'); await p.waitForSelector('#calSheet.on'); await p.waitForTimeout(350); const days = () => p.locator('#calSheet [data-to]').evaluateAll(l => l.map(b => b.dataset.to));
      const plain = await days(); assert.equal(plain.length, 6); assert.ok(plain.every(d => d > addDays(day, 1) && new Date(d).getUTCDay()), 'Κυριακή, ή μέρα με δουλειά: ' + plain); assert.equal(await p.evaluate(() => document.querySelector('#calSheet').scrollWidth > innerWidth), false); await shot(p, 'gap-' + width, false);
      await p.check('#hubOff'); assert.equal(await p.isChecked('#hubOff'), true); assert.deepEqual(await days(), Array.from({length: 6}, (_, i) => addDays(day, 2 + i)), 'όλες οι μέρες στη σειρά'); await p.waitForTimeout(120); assert.equal(await p.evaluate(() => document.activeElement.id), 'hubOff');
      await p.locator('#calSheet [data-to]').first().click(); await p.click('#calSheet [data-again]'); const to = (await days())[0]; await p.locator('#calSheet [data-to]').first().click(); assert.match(await p.innerText('#calSheet'), /Ποια δουλειά βάζω εκεί;[^]*Χωρίς ημερομηνία[^]*Ελένη Δοκιμή, Χωρίς μέρα[^]*Μετακίνησε άλλη/); await shot(p, 'gap-job-' + width, false);
      await p.locator('#calSheet [data-put]').first().click(); await p.waitForSelector('#calSheet:not(.on)', {state: 'attached'}); assert.equal(await p.evaluate(() => JSON.parse(localStorage['ergolav.quotes']).find(q => q.no === 30).scheduled_date), to); assert.equal(await p.getAttribute('#calGrid .sel', 'data-day'), to, 'πάει στη νέα μέρα');
      // Τριήμερη χωρίς μέρα: δεν μπαίνει πάνω σε άλλη δουλειά, ούτε από εδώ ούτε από το «Βάλε μέρα».
      await p.evaluate(([id, uid, next]) => { const l = JSON.parse(localStorage['ergolav.quotes']), a = l.find(q => q.no === 30); l.push({...a, id, no: 31, title: 'Τριήμερη', scheduled_date: null, duration_days: 3}); a.scheduled_date = next; localStorage['ergolav.quotes'] = JSON.stringify(l); const o = JSON.parse(localStorage['ergolav.sync.owners'] || '{}'); localStorage['ergolav.sync.owners'] = JSON.stringify({...o, [id]: uid}); }, [id('b', 31), uid, addDays(to, 1)]); await p.click('[data-view=list]');
      await p.click('#calFind'); assert.equal((await days())[0], to); await p.locator('#calSheet [data-to]').first().click(); const big = p.locator('#calSheet [data-put]', {hasText: 'Τριήμερη'}); assert.match(await big.innerText(), /3 μέρες · δεν χωράει/); assert.equal(await big.isDisabled(), true); await p.waitForTimeout(120); assert.equal(await p.evaluate(() => !!document.activeElement.closest('#calSheet')), true, 'η εστίαση έφυγε από το φύλλο'); await shot(p, 'gap-long-' + width, false); await p.click('#calSheet [data-a=close]');
      await p.locator('#calUndated [data-a=date]').first().click(); const from = await p.locator('#calSheet [data-free]').first().getAttribute('data-free'); assert.ok(from > addDays(to, 1), from); for(const b of await p.locator('#calSheet .hub-chips button').all()) assert.ok((await b.boundingBox()).height >= 47.5, 'ύψος'); await p.click('#calSheet [data-a=close]');
      await p.evaluate(to => { const l = JSON.parse(localStorage['ergolav.quotes']).filter(q => q.no !== 31); l.find(q => q.no === 30).scheduled_date = to; localStorage['ergolav.quotes'] = JSON.stringify(l); }, to); await p.click('[data-view=month]');
      await p.click('#calFind'); assert.ok(!(await days()).includes(to), 'δεν είναι πια ελεύθερη'); await p.goBack(); await p.waitForTimeout(400); assert.deepEqual([await p.locator('#calSheet.on').count(), await p.isVisible('#s-history.on')], [0, true], '«πίσω» του κινητού: κλείνει μόνο το φύλλο'); assert.deepEqual(p.errors, []);
    }
  },
  async money(){
    // Κέρδη: η εργασία από όσες κλείστηκαν, μείον τα έξοδα. Μένουν στη συσκευή και μετά από ξαναφόρτωμα.
    const s = seed(); s['ergolav.quotes'] = JSON.stringify([['won', 1], ['won', 2], ['sent', 3], ['lost', 4]].map(([status, c], i) => ({...quote(c, 'Δουλειά', {status}), id: id('b', 50 + i), no: 50 + i})));
    for(const [width, colorScheme] of [[360, 'light'], [320, 'dark']]){
      const p = await open('?preview=play', {width, height: 780, colorScheme, clock: at('08:10'), seeds: s, mobile: true}), big = async () => (await p.innerText('.mon-big strong')).replace(/\s/g, ''), fits = async n => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.querySelector('#calSheet').scrollWidth > innerWidth), false, n + ' ' + width);
      const go = async () => { await start(p); await p.click('#quotesOpen'); await p.click('[data-view=money]'); }, add = async (what, sum, every = false) => { await p.click('[data-a=cost-new]'); await p.fill('#costWhat', what); await p.fill('#costSum', sum); if(every) await p.check('#costEvery'); await p.click('#calSheet .primary'); await p.waitForSelector('#calSheet:not(.on)', {state: 'attached'}); };
      await go(); assert.equal(await big(), '100€'); assert.match(await p.innerText('#calStats'), /2 στις 3/); assert.match(await p.innerText('#calStats'), /570,40/); await fits('κέρδη');
      await p.click('[data-a=cost-new]'); await p.waitForTimeout(350); await p.click('#calSheet .primary'); assert.match(await p.innerText('#costErr'), /Γράψε έναν αριθμό/); await p.fill('#costSum', '1.500'); await p.click('#calSheet .primary'); assert.match(await p.innerText('#costErr'), /ασαφές/); await fits('λάθος'); await shot(p, 'cost-' + width, false); await p.click('[data-kind="Βενζίνη"]'); await p.fill('#costSum', '12,50'); await p.keyboard.press('Enter');
      await p.waitForFunction(() => /87,50/.test(document.querySelector('.mon-big').innerText)); await add('<img src=x onerror=alert(1)>', '200', true); assert.equal(await p.locator('#calStats img').count(), 0); assert.match(await p.innerText('.mon-big'), /Είσαι μέσα περίπου\s*112,50/); await fits('μείον'); await shot(p, 'money-' + width, true);
      await p.click('#calMsg [data-a=undo]'); assert.equal(await big(), '87,50€'); await add('Τηλέφωνο', '20', true); assert.equal(await big(), '67,50€');
      // Τον επόμενο μήνα μόνο το μηνιαίο. Αν σταματήσει εκεί, αυτός ο μήνας μένει όπως ήταν.
      await p.click('#s-history [data-a=next]'); assert.equal(await p.locator('[data-cost]').count(), 1); await p.click('[data-cost]'); assert.match(await p.innerText('#calSheet'), /Σταμάτα το από αυτόν τον μήνα/); await p.click('[data-drop]'); assert.equal(await p.locator('[data-cost]').count(), 0); await p.click('#s-history [data-a=today]'); assert.equal(await big(), '67,50€');
      await p.reload(); await p.waitForSelector('.screen.on'); await p.evaluate(() => { if(!document.querySelector('#s-start.on')) document.querySelector('#playTech').click(); }); await p.waitForSelector('#s-start.on'); await p.click('#quotesOpen'); await p.click('[data-view=money]'); assert.equal(await big(), '67,50€', 'χάθηκαν'); assert.equal(await p.isVisible('#calNewWrap'), false);
      // Άλλος λογαριασμός στο ίδιο κινητό: τίποτα. Και τίποτα δεν έφυγε από τη συσκευή.
      assert.ok(p.bodies.every(b => !/Τηλέφωνο|expenses|costs/.test(b))); assert.deepEqual(await p.evaluate(() => Object.keys(JSON.parse(localStorage['ergolav.expenses']))), [uid]); assert.deepEqual(p.errors, []);
    }
  },
  async above(){
    // Από ψηλά: όλες οι πινέζες και η βάση, ίδια εικόνα κάθε φορά, και το μέτρημα πάνω στον χάρτη.
    const p = await open('?preview=play', {clock: at('08:10'), height: 640, width: 360, seeds: seed({shop: {address: '', area: '', lat: 37.99, lng: 23.77}})});
    await start(p); await openMap(p); await shot(p, 'above', false);
    assert.equal(await p.innerText('#mapLabel'), '4 δουλειές σήμερα · 1 χωρίς θέση');
    assert.equal(await pins(p), '1|2|3'); assert.equal(await p.locator('.map-shop').count(), 1); assert.equal(await seen(p), true);
    assert.equal(await p.locator('#mapAll').isHidden(), true); assert.equal(await p.locator('.map-pin.on').innerText(), '1', 'η επόμενη ξεχωρίζει, χωρίς ο χάρτης να πάει κοντά');
    const go = await p.locator('.job [data-act=nav]').first().boundingBox(); assert.ok(go.y + go.height <= 640, 'η «Πλοήγηση» χωρίς κύλιση στα 360×640: ' + (go.y + go.height)); assert.ok(go.height >= 56);
    const share = await p.evaluate(() => document.getElementById('mapStage').offsetHeight / innerHeight); assert.ok(share > .3 && share <= .41, 'ύψος χάρτη ' + share);
    const first = await spots(p);
    // Κοντά μόνο με πάτημα· «Όλες» για επιστροφή.
    await p.locator('.map-row').nth(2).click(); await p.waitForTimeout(1100);
    assert.notEqual(await spots(p), first); assert.equal(await p.locator('.map-pin.on').innerText(), '3'); assert.match(await cardText(p), /^Δουλειά 3 \| 3 από 4 \| 13:15 \| Κουκάκι/); await shot(p, 'near', false);
    await p.click('#mapAll'); await p.waitForTimeout(1000); assert.equal(await spots(p), first); assert.equal(await p.locator('#mapAll').isHidden(), true);
    // Άλλη μέρα και πίσω, έξοδος και πάλι μέσα: η ίδια εικόνα.
    await p.locator('.map-pin').first().click(); await p.waitForTimeout(900); await p.click('#mapDays [data-day]:nth-child(2)'); await p.waitForTimeout(600); assert.equal(await p.innerText('#mapLabel'), '1 δουλειά αύριο');
    await p.click('#mapDays [data-day]:nth-child(1)'); await p.waitForTimeout(600); assert.equal(await spots(p), first);
    await p.click('#navBack'); await openMap(p); assert.equal(await spots(p), first); assert.deepEqual(p.errors, []);
  },
  async far(){
    // Βάση στη Θεσσαλονίκη: ο χάρτης μένει στις δουλειές, το σπιτάκι στην άκρη. Σκόρπιες δουλειές: οι κοντινές μαζί.
    const p = await open('?preview=play', {clock: at('08:10'), seeds: seed({shop: {address: '', area: '', lat: 40.63, lng: 22.94, kind: 'home'}})});
    await start(p); await openMap(p); assert.equal(await p.locator('.map-edge .edge svg').count(), 1); assert.equal(await pins(p), '1|2|3');
    // Κολλημένο στην άκρη, όχι πάνω σε ετικέτα ή κουμπί, με βελάκι προς τα πάνω (η Θεσσαλονίκη είναι βόρεια). Το ίδιο και σε πλήρη οθόνη.
    const mark = () => p.evaluate(() => { const c = document.querySelector('.edge span').getBoundingClientRect(), m = document.getElementById('mapArea').getBoundingClientRect(), hit = [...document.querySelectorAll('#mapLabel,#mapFull,.maplibregl-ctrl-group')].some(e => { const r = e.getBoundingClientRect(); return c.left < r.right && c.right > r.left && c.top - 11 < r.bottom && c.bottom > r.top; });      // −11: και το βελάκι
      return {gap: Math.min(c.left - m.left, m.right - c.right, c.top - m.top, m.bottom - c.bottom), hit, turn: +document.querySelector('.edge i').style.transform.match(/-?\d+/)[0]}; });
    const inPage = await mark(); assert.ok(inPage.gap >= 0 && inPage.gap <= 12, 'στην άκρη: ' + inPage.gap); assert.equal(inPage.hit, false); assert.ok(inPage.turn < -60 && inPage.turn > -130, 'βελάκι ' + inPage.turn); await shot(p, 'far', false);
    await p.click('#mapFull'); await p.waitForTimeout(800); const big = await mark(); assert.ok(big.gap >= 0 && big.gap <= 12, 'πλήρης: ' + big.gap); assert.equal(big.hit, false); assert.ok(big.turn < -60 && big.turn > -130); await shot(p, 'farfull', false);
    await p.click('.map-edge .edge'); await p.waitForTimeout(1000); assert.equal(await p.locator('.map-edge .edge').count(), 0); assert.equal(await p.locator('#mapAll').isVisible(), true);
    assert.equal(await p.evaluate(() => { const r = document.querySelector('.map-shop').getBoundingClientRect(); return r.left > 0 && r.right < innerWidth && r.top > 0 && r.bottom < innerHeight; }), true, 'πήγε στη βάση'); await p.click('#mapFull');
    // Χωρίς βάση: ούτε σπιτάκι, ούτε ερώτηση.
    const q = await open('?preview=play', {clock: at('08:10'), seeds: seed({city: null})}); await start(q); await openMap(q);
    assert.equal(await q.locator('.map-shop,.map-edge .edge').count(), 0); assert.equal(await q.locator('#cityAsk').isHidden(), true); assert.deepEqual([...p.errors, ...q.errors], []);
  },
  async group(){
    // Δύο δίπλα δίπλα ενώνονται· το πάτημα πλησιάζει ώσπου να χωρίσουν. Δύο στην ίδια πόρτα: κάθε πάτημα πάει στην άλλη.
    const s = seed(), L = JSON.parse(s['ergolav.locations']); Object.assign(L[1], {lat: 37.9690, lng: 23.7483}); Object.assign(L[3], {lat: 37.9645, lng: 23.7247, geo_status: 'confirmed'}); s['ergolav.locations'] = JSON.stringify(L);
    const p = await open('?preview=play', {clock: at('08:10'), seeds: s}); await start(p); await openMap(p); assert.equal(await pins(p), '1, 2|3, 4'); await shot(p, 'group', false);
    await p.locator('.map-pin', {hasText: '1, 2'}).click(); await p.waitForTimeout(1100); assert.match(await pins(p), /(^|\|)1\|2(\||$)/, 'χώρισαν'); assert.equal(await p.locator('#mapAll').isVisible(), true);
    await p.click('#mapAll'); await p.waitForTimeout(900); const same = p.locator('.map-pin', {hasText: '3, 4'});
    await same.click(); await p.waitForTimeout(900); assert.match(await cardText(p), /^Δουλειά 3/); await p.locator('.map-pin', {hasText: '3, 4'}).click(); await p.waitForTimeout(900); assert.match(await cardText(p), /^Δουλειά 4/); assert.deepEqual(p.errors, []);
  },
  async touch(){
    // Ένα δάχτυλο πάνω στον χάρτη κυλάει τη σελίδα· σε πλήρη οθόνη κουνάει τον χάρτη.
    const p = await open('?preview=play', {clock: at('08:10'), height: 640, width: 360, mobile: true}); await start(p); await openMap(p);
    const swipe = async (dx, dy) => { const b = await p.locator('#mapArea').boundingBox(), c = await p.context().newCDPSession(p), x = b.x + 60, y = b.y + b.height - 50; await c.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]}); for(let k = 1; k <= 10; k++){ await c.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x + dx * k / 10, y: y + dy * k / 10}]}); await p.waitForTimeout(16); } await c.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await p.waitForTimeout(500); };
    const before = await p.evaluate(() => { const r = document.getElementById('mapArea').getBoundingClientRect(); return [...document.querySelectorAll('.map-pin')].map(e => Math.round(e.getBoundingClientRect().top - r.top)).join(); });
    await swipe(0, -150); assert.ok(await p.evaluate(() => scrollY) > 80, 'η σελίδα κύλησε');
    assert.equal(await p.evaluate(() => { const r = document.getElementById('mapArea').getBoundingClientRect(); return [...document.querySelectorAll('.map-pin')].map(e => Math.round(e.getBoundingClientRect().top - r.top)).join(); }), before, 'ο χάρτης δεν κουνήθηκε');
    await p.evaluate(() => scrollTo(0, 0)); await p.click('#mapFull'); await p.waitForTimeout(700);
    assert.deepEqual(await p.evaluate(() => { const r = document.getElementById('mapStage').getBoundingClientRect(); return [r.top, r.left, Math.round(r.width), Math.round(r.height)]; }), [0, 0, 360, 640]); assert.equal(await seen(p), true); await shot(p, 'full', false);
    assert.equal(await p.locator('#mapBar [data-act=nav]').isVisible(), true); const a = await spots(p); await swipe(0, -120); assert.notEqual(await spots(p), a, 'ο χάρτης κουνήθηκε'); assert.equal(await p.locator('#mapAll').isVisible(), true);
    await p.click('#mapFull'); await p.waitForTimeout(500); assert.equal(await seen(p), true); assert.equal(await p.locator('#mapAll').isHidden(), true); assert.deepEqual(p.errors, []);
  },
  async go(){
    // Ένα πάτημα και «Ναι». Στον σύνδεσμο: μόνο θέση ή διεύθυνση, ποτέ όνομα, τηλέφωνο ή σημείωση.
    const p = await open('?preview=play', {clock: at('08:10')}); await start(p); await openMap(p); await shot(p, 'day');
    assert.equal(await cardText(p), 'Επόμενη δουλειά | 1 από 4 | 09:30 | Παγκράτι | Μαρία Δοκιμή · Διαρροή | 3ος όροφος, κουδούνι Δοκιμή | Πλοήγηση | Κλήση | Διόρθωση θέσης | Καρτέλα πελάτη');
    assert.equal(await p.locator('.job').first().locator('.job-call').getAttribute('href'), 'tel:6900000001'); assert.equal(await p.locator('.job').nth(2).locator('.job-call').count(), 0, 'χωρίς τηλέφωνο, χωρίς κλήση');
    await p.locator('.job [data-act=nav]').first().click(); assert.equal(await p.innerText('#goAskWhere'), 'το σημείο στον χάρτη (Πρατίνου 10, Παγκράτι)'); await shot(p, 'ask', false);
    await p.click('#goAskNo'); await p.locator('.job [data-act=nav]').first().click(); await p.mouse.click(5, 5); assert.deepEqual(await p.evaluate(() => window.__opened), []);
    await p.locator('.job [data-act=nav]').first().click(); await p.click('#goAskYes');
    await p.locator('.map-list li').nth(1).locator('[data-act=nav]').click(); assert.equal(await p.locator('#goAskApprox').isVisible(), true, 'κατά προσέγγιση: το λέμε'); await p.click('#goAskYes');
    await p.locator('.map-list li').nth(3).locator('[data-act=nav]').click(); assert.equal(await p.innerText('#goAskWhere'), 'Σκουφά 3, Κολωνάκι', 'χωρίς πινέζα: ακριβώς το κείμενο'); assert.equal(await p.locator('#goAskApprox').isHidden(), true); await p.click('#goAskYes');
    const urls = (await p.evaluate(() => window.__opened)).map(decodeURIComponent);
    assert.deepEqual(urls.map(u => u.split('destination=')[1]), ['37.968800,23.748000', '37.975200,23.733100', 'Σκουφά 3, Κολωνάκι']); assert.doesNotMatch(urls.join(), /Δοκιμή|690|όροφος|κουδούνι/);
    assert.equal(await p.innerText('#mapSay'), 'Σήμερα έχεις 4 δουλειές. Ξεκινάς στις 9:30 από Παγκράτι.');
    // Στον πάροχο του χάρτη: κανένα όνομα, διεύθυνση ή θέση πελάτη.
    assert.doesNotMatch(p.bodies.filter(b => b.includes('openfreemap')).join('\n'), /Δοκιμή|Πρατίνου|37\.96|23\.74/); assert.deepEqual(p.errors, []);
  },
  async states(){
    // Καμία δουλειά με διεύθυνση, καμία δουλειά, πάροχος που δεν απαντά, χωρίς ίντερνετ.
    const none = seed(); none['ergolav.locations'] = '[]'; none['ergolav.quotes'] = JSON.stringify([{...quote(4, 'Βουλωμένη αποχέτευση', {scheduled_time: '10:00'}), location_id: undefined}]);
    const p = await open('?preview=play', {clock: at('08:10'), seeds: none}); await start(p); await p.click('#mapOpen'); await p.waitForSelector('.job');
    assert.equal(await p.locator('#mapStage').isHidden(), true, 'όχι άδεια Αθήνα'); assert.equal(await p.innerText('#mapStripText'), 'Βάλε διεύθυνση για να δεις τη δουλειά στον χάρτη.'); assert.match(await cardText(p), /10:00 \| Χωρίς διεύθυνση \| Πέτρος Δοκιμή · Βουλωμένη αποχέτευση \| Βάλε διεύθυνση \| Κλήση/); assert.equal(await p.locator('#mapList').isHidden(), true); await shot(p, 'bare');
    assert.equal(p.hosts.has('tiles.openfreemap.org'), false, 'χωρίς πινέζες, κανένα αίτημα χάρτη');
    await p.click('#mapDays [data-day]:nth-child(3)'); assert.match(await p.innerText('#mapEmptyText'), /δεν έχεις δουλειές\.$/); assert.equal(await p.locator('#mapNextDay').isHidden(), true, 'δεν υπάρχει επόμενη μέρα');
    const q = await open('?preview=play', {clock: at('08:10'), down: true, seeds: seed({onlyTomorrow: true})}); await start(q); await q.click('#mapOpen'); await q.waitForSelector('#mapNextDay:not([hidden])'); await shot(q, 'empty', false);
    assert.equal(await q.innerText('#mapEmptyText'), 'Σήμερα δεν έχεις δουλειές.'); await q.click('#mapNextDay'); await q.waitForSelector('.map-pin'); assert.equal(await q.innerText('#mapLabel'), '1 δουλειά αύριο'); await q.waitForSelector('#mapFail:not([hidden])');
    const o = await open('?preview=play', {clock: at('08:10')}); await start(o); await openMap(o); await o.context().setOffline(true); await o.evaluate(() => window.dispatchEvent(new Event('offline'))); await o.click('#mapDays [data-day]:nth-child(1)'); await o.waitForTimeout(300);
    assert.equal(await o.locator('#mapStage').isHidden(), true); assert.equal(await o.innerText('#mapStripText'), 'Ο χάρτης θέλει ίντερνετ. Όλα τα άλλα δουλεύουν.'); await o.locator('.job [data-act=nav]').first().click(); await o.click('#goAskYes'); assert.equal((await o.evaluate(() => window.__opened)).length, 1); await shot(o, 'offline');
    await o.context().setOffline(false); await o.evaluate(() => window.dispatchEvent(new Event('online'))); await o.waitForSelector('.map-pin'); assert.equal(await o.locator('#mapStrip').isHidden(), true, 'γύρισε το σήμα, γύρισε ο χάρτης');
    await q.click('#mapDays [data-day]:nth-child(1)'); assert.equal(await q.locator('#mapFail').isHidden(), true); await q.click('#mapDays [data-day]:nth-child(2)'); await q.waitForSelector('#mapFail:not([hidden])'); assert.deepEqual([...p.errors, ...q.errors, ...o.errors], []);
  },
  async sizes(){
    const nav = async (p, w, h) => { const g = await p.locator('.job [data-act=nav]').first().boundingBox(); assert.ok(g.y + g.height <= h, `η «Πλοήγηση» ολόκληρη στα ${w}×${h}: ${g.y + g.height}`); };
    for(const [width, height, colorScheme] of [[320, 568, 'dark'], [414, 896, 'light'], [1280, 800, 'light']]){
      const p = await open('?preview=play', {width, height, colorScheme, clock: at('08:10'), seeds: seed({shop: {address: '', area: '', lat: 37.99, lng: 23.77}})}); await start(p); await openMap(p);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'πλάτος ' + width); assert.equal(await seen(p), true, 'πινέζες ' + width); await nav(p, width, height);
      const small = await p.evaluate(() => [...document.querySelectorAll('#s-map button,#s-map a.job-call,#s-map .map-pick')].filter(e => e.offsetParent && !e.closest('.maplibregl-map')).filter(e => { const r = e.getBoundingClientRect(); return r.height < 47.5 || r.width < 47.5; }).map(e => e.id || e.className || e.textContent)); assert.deepEqual(small, [], 'κουμπιά ' + width);
      await shot(p, 'w' + width, false); await p.click('#mapGear'); await shot(p, 'gear' + width, false); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await p.click('[data-look=warm]'); await p.click('[data-layer=parking]'); assert.deepEqual(await p.evaluate(() => { const v = JSON.parse(localStorage['ergolav.map.view']); return [v.look, v.on.parking]; }), ['warm', true]);
      await p.evaluate(() => { const c = document.getElementById('mapCards'); c.scrollTo({left: c.children[3].offsetLeft}); }); await p.waitForTimeout(300); await p.click('#mapShowAll'); await p.waitForSelector('.map-dot'); assert.equal(await p.innerText('#mapLabel'), '3 πελάτες στον χάρτη'); for(let k = 0; k < 3 && !await p.locator('.job').count(); k++){ await p.locator('.map-dot').last().dispatchEvent('click'); await p.waitForTimeout(900); } assert.equal(await p.locator('.job').count(), 1); await p.waitForTimeout(400); await p.click('#mapFull'); assert.ok((await p.innerText('#mapBar')).includes((await p.locator('.job .job-who b').innerText())), 'πλήρης οθόνη: ο πελάτης που πατήθηκε'); await p.click('#mapFull'); await p.click('#mapEveryone'); await p.waitForSelector('.map-pin'); assert.deepEqual(p.errors, []);
    }
  },
  async day(){
    // Όλη η μέρα στο Google Maps: λέει πόσες και ποιες διευθύνσεις, τι μένει έξω, και ανοίγει μόνο με «Ναι».
    const s = seed(), Q = JSON.parse(s['ergolav.quotes']); Q.push({...quote(3, 'Πέμπτη', {scheduled_time: '18:00'}), id: id('b', 20), no: 20, location_id: undefined, client_id: undefined, client: 'Άννα Δοκιμή, Μαρούσι', client_address: 'Ερμού 8, κουδούνι Δοκιμή'}, {...quote(3, 'Έκτη', {scheduled_time: '19:00'}), id: id('b', 21), no: 21, location_id: undefined, client_id: undefined, client: 'Ζωή Δοκιμή'}); s['ergolav.quotes'] = JSON.stringify(Q);
    const p = await open('?preview=play', {width: 360, height: 640, clock: at('08:10'), seeds: s, mobile: true}); await start(p); await openMap(p);
    assert.equal(await p.innerText('#mapDayGo'), 'Όλη η μέρα στο Google Maps'); await p.click('#mapDayGo'); await shot(p, 'route', false);
    assert.equal(await p.innerText('#goAskWhere'), '4 διευθύνσεις, με αυτή τη σειρά'); assert.deepEqual(await p.$$eval('#goAskStops li', e => e.map(x => x.textContent)), ['Πρατίνου 10, Παγκράτι', 'Νίκης 5, Σύνταγμα · περίπου', 'Δράκου 8, Κουκάκι', 'Σκουφά 3, Κολωνάκι']);
    assert.equal(await p.innerText('#goAskNote'), 'Το Google Maps παίρνει έως 4 στάσεις στο κινητό. Μένει έξω η τελευταία. Όπου γράφει «περίπου», η θέση είναι κατά προσέγγιση. Μία δουλειά δεν έχει διεύθυνση και μένει έξω.');
    await p.click('#goAskNo'); assert.deepEqual(await p.evaluate(() => window.__opened), []); await p.click('#mapDayGo'); await p.click('#goAskYes');
    const u = new URL((await p.evaluate(() => window.__opened))[0]); assert.equal(u.searchParams.get('destination'), 'Σκουφά 3, Κολωνάκι'); assert.equal(u.searchParams.get('waypoints'), '37.968800,23.748000|37.975200,23.733100|37.964500,23.724700'); assert.doesNotMatch(decodeURIComponent(u.href), /Δοκιμή|690|κουδούνι|όροφος/);
    // Μετά από μονή πλοήγηση, η ερώτηση δεν κρατά τίποτα από τη διαδρομή.
    await p.locator('.job [data-act=nav]').first().click(); assert.equal(await p.locator('#goAskStops').isHidden(), true); assert.equal(await p.locator('#goAskNote').isHidden(), true); await p.click('#goAskNo');
    const q = await open('?preview=play', {clock: at('12:10'), seeds: s}); await start(q); await openMap(q); assert.equal(await q.innerText('#mapDayGo'), 'Οι υπόλοιπες στο Google Maps');
    // Η οθόνη έμεινε ανοιχτή ως το βράδυ: δεν στέλνει ό,τι πέρασε.
    await q.clock.setFixedTime(at('19:30')); await q.click('#mapDayGo'); await q.waitForTimeout(400); assert.equal(await q.locator('#goAsk').isHidden(), true); assert.equal(await q.locator('#mapDayGo').isHidden(), true); await q.click('#mapDays [data-day]:nth-child(2)'); assert.equal(await q.locator('#mapDayGo').isHidden(), true, 'μία δουλειά: δεν χρειάζεται'); assert.deepEqual([...p.errors, ...q.errors], []);
  },
  async undated(){
    // Κλεισμένες χωρίς μέρα: μία μία, επιτόπου, και η τελευταία φαίνεται στη μέρα της.
    const s = seed(), Q = JSON.parse(s['ergolav.quotes']); Q.push({...quote(3, 'Καζανάκι', {status: 'won', scheduled_date: null, scheduled_time: null}), id: id('b', 30), no: 30}, {...quote(1, 'Βρύση', {status: 'won', scheduled_date: null, scheduled_time: null}), id: id('b', 31), no: 31}); s['ergolav.quotes'] = JSON.stringify(Q);
    const p = await open('?preview=play', {width: 360, height: 740, clock: at('08:10'), seeds: s}); await start(p); await openMap(p); await shot(p, 'wave2');
    assert.equal(await p.innerText('#mapNoDay'), '2 κλεισμένες δουλειές χωρίς μέρα'); await p.click('#mapNoDay'); assert.equal(await p.innerText('#mapPlanWho'), 'Ελένη Δοκιμή · Καζανάκι (1 από 2)'); assert.equal(await p.locator('#mapPlanSave').isDisabled(), true); 
    await p.click('#mapPlanDays [data-day]:nth-child(2)'); await p.fill('#mapPlanTime', '10:30'); await shot(p, 'plan', false); await p.click('#mapPlanSave');
    assert.equal(await p.innerText('#mapPlanWho'), 'Μαρία Δοκιμή · Βρύση (2 από 2)'); assert.equal(await p.inputValue('#mapPlanTime'), ''); assert.equal(await p.locator('#mapPlanSkip').isHidden(), true);
    await p.click('#mapPlan [data-close]'); await p.waitForTimeout(300); assert.equal(await p.innerText('#mapNoDay'), '1 κλεισμένη δουλειά χωρίς μέρα'); assert.equal(await p.innerText('#mapDays [data-day]:nth-child(2) small'), '2');
    await p.click('#mapNoDay'); await p.fill('#mapPlanDay', addDays(day, 9)); assert.equal(await p.locator('#mapPlanDays .map-pick.on').count(), 1); await p.click('#mapPlanSave'); await p.waitForTimeout(500);
    assert.equal(await p.locator('#mapNoDay').isHidden(), true); assert.equal(await p.locator('#mapPlan').isHidden(), true); assert.match(await cardText(p), /Βρύση/, 'πήγε στη μέρα της');
    const saved = await p.evaluate(() => JSON.parse(localStorage['ergolav.quotes']).filter(x => x.no >= 30).map(x => [x.no, x.scheduled_date, x.scheduled_time, x.status, x.sum.total])); assert.deepEqual(saved.sort((a, b) => a[0] - b[0]), [[30, addDays(day, 1), '10:30', 'won', 28520], [31, addDays(day, 9), null, 'won', 28520]]);
    // Άλλαξε ή σβήστηκε από αλλού όσο ήταν ανοιχτό το φύλλο: δεν γράφεται από πάνω. Μετά τα μεσάνυχτα, η «σημερινή» δεν γράφεται στη χθεσινή.
    const c = await open('?preview=play', {width: 360, height: 740, clock: at('23:50'), seeds: s}); await start(c); await openMap(c); await c.click('#mapNoDay'); await c.click('#mapPlanDays [data-day]:nth-child(1)');
    await c.evaluate(d => { const q = JSON.parse(localStorage['ergolav.quotes']); Object.assign(q.find(x => x.no === 30), {scheduled_date: d, scheduled_time: '10:00', status: 'lost'}); localStorage['ergolav.quotes'] = JSON.stringify(q); }, addDays(day, 3)); await c.click('#mapPlanSave');
    assert.equal(await c.innerText('#mapPlanWho'), 'Μαρία Δοκιμή · Βρύση (2 από 2)'); assert.equal(await c.evaluate(() => document.activeElement.dataset.day != null), true, 'η εστίαση στη νέα δουλειά');
    await c.click('#mapPlanDays [data-day]:nth-child(1)'); await c.clock.setFixedTime(at('23:50') + 20 * 60e3); await c.click('#mapPlanSave'); assert.equal(await c.innerText('#mapPlanErr'), 'Άλλαξε η μέρα. Διάλεξε ξανά.'); await c.click('#mapPlanDays [data-day]:nth-child(1)'); await c.click('#mapPlanSave'); await c.waitForTimeout(500);
    const kept = await c.evaluate(() => JSON.parse(localStorage['ergolav.quotes']).filter(x => x.no >= 30).map(x => [x.no, x.scheduled_date, x.scheduled_time, x.status])); assert.deepEqual(kept.sort((a, b) => a[0] - b[0]), [[30, addDays(day, 3), '10:00', 'lost'], [31, addDays(day, 1), null, 'won']]); assert.equal(await c.evaluate(() => !!document.activeElement.closest('#mapDays')), true); assert.deepEqual(c.errors, []);
    // Και σε μέρα χωρίς δουλειές· στα 320 χωράει.
    const e = seed(); e['ergolav.quotes'] = JSON.stringify([{...quote(3, 'Καζανάκι', {status: 'won', scheduled_date: null}), id: id('b', 30), no: 30}]); const q = await open('?preview=play', {width: 320, height: 568, colorScheme: 'dark', clock: at('08:10'), seeds: e}); await start(q); await q.click('#mapOpen'); await q.click('#mapNoDay'); await shot(q, 'plan320', false);
    assert.equal(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('mapPlan').scrollWidth <= innerWidth), true); assert.deepEqual([...p.errors, ...q.errors], []);
  },
  async where(){
    // Δουλειές χωρίς διεύθυνση: η μία με πελάτη που υπάρχει ήδη με το ίδιο όνομα, η άλλη χωρίς καθόλου όνομα.
    const s = seed(), Q = [{...quote(4, 'Βουλωμένη αποχέτευση', {scheduled_time: '10:00'}), client: 'πετρος δοκιμη', client_id: undefined, location_id: undefined}, {...quote(4, 'Χωρίς όνομα', {scheduled_time: '12:00'}), id: id('b', 40), no: 40, client: '', client_id: undefined, location_id: undefined}];
    s['ergolav.quotes'] = JSON.stringify(Q); s['ergolav.locations'] = '[]';
    const state = p => p.evaluate(() => ({q: JSON.parse(localStorage['ergolav.quotes']), l: JSON.parse(localStorage['ergolav.locations']), c: JSON.parse(localStorage['ergolav.clients'])}));
    const go = async (o = {}) => { const p = await open('?preview=play', {width: 360, height: 640, clock: at('08:10'), seeds: s, mobile: true, ...o}); await start(p); await p.click('#mapOpen'); await p.waitForSelector('.job'); return p; };
    // Με αναζήτηση: διαλέγει και τελείωσε, χωρίς να φύγει από τον χάρτη.
    const p = await go({geo: 'ok'}); await p.locator('.job [data-act=place]').first().click(); await shot(p, 'where', false); assert.equal(await p.innerText('#mapWhereWho'), '10:00 · πετρος δοκιμη · Βουλωμένη αποχέτευση');
    await p.locator('#mapWhereText').pressSequentially('Ολύμπου 15', {delay: 20}); await p.waitForSelector('#mapWhereSug .sug'); await shot(p, 'where-sug', false);
    assert.deepEqual((await p.$$eval('#mapWhereSug .sug', e => e.map(x => x.innerText.replace(/\s*\n\s*/g, ' | ')))), ['Ολύμπου 15 | Κυψέλη, 11361', 'Ολύμπου 15 | Καλλιθέα, 17671']); assert.equal(await p.evaluate(() => document.getElementById('mapWhereSug').querySelector('.geo-credit') != null), true);
    await p.locator('#mapWhereSug .sug').nth(1).click(); await p.waitForSelector('.map-pin'); assert.equal(await p.locator('#mapWhere').isHidden(), true); assert.equal(await p.locator('#s-map.on').count(), 1); assert.match(await cardText(p), /10:00 \| Καλλιθέα .*Πλοήγηση/);
    let d = await state(p); assert.equal(d.c.length, 5, 'κανένας διπλός πελάτης'); assert.deepEqual([d.l[0].address_text, d.l[0].area, d.l[0].postal_code, d.l[0].geo_status, d.l[0].client_id], ['Ολύμπου 15', 'Καλλιθέα', '17671', 'confirmed', id('c', 4)]); const q4 = d.q.find(x => x.no === 4); assert.deepEqual([q4.client_id, q4.location_id, q4.client, q4.sum.total], [id('c', 4), d.l[0].id, 'πετρος δοκιμη', 28520]);
    assert.ok(p.geo.length && p.geo.every(b => Object.keys(b).every(k => k === 'q' || k === 'bias') && !/δοκιμ|690/i.test(b.q)), JSON.stringify(p.geo));
    // Χωρίς όνομα: το ζητά, και φτιάχνει καρτέλα. Ο αριθμός που έγραψε μένει, και η θέση είναι «περίπου».
    await p.locator('.map-list li').nth(1).locator('[data-act=place]').click(); await p.fill('#mapWhereName', 'Ζωή Δοκιμή'); await p.locator('#mapWhereText').pressSequentially('Ερμού 512', {delay: 20}); await p.waitForSelector('#mapWhereSug .sug'); assert.match(await p.innerText('#mapWhereSug .sug'), /Ερμού 512\s+Αθήνα, 10563 · περίπου/); await p.locator('#mapWhereSug .sug').click(); await p.waitForTimeout(400);
    d = await state(p); const zoe = d.c.find(c => c.name === 'Ζωή Δοκιμή'), zl = d.l.find(l => l.client_id === zoe.id); assert.deepEqual([zl.address_text, zl.geo_status], ['Ερμού 512', 'auto']); assert.equal(await p.locator('.job').nth(1).locator('.job-about').count(), 1); assert.deepEqual(p.errors, []);
    // Αναζήτηση κλειστή: κανένα σφάλμα, το κείμενο μένει, η πλοήγηση δουλεύει με αυτό. Δεν ξαναρωτά σε κάθε γράμμα.
    const c = await go({geo: 'down'}); await c.locator('.job [data-act=place]').first().click(); await c.locator('#mapWhereText').pressSequentially('Ολύμπου 15', {delay: 20}); await c.waitForTimeout(900); await c.locator('#mapWhereText').pressSequentially(', Κυψέλη', {delay: 20}); await c.waitForTimeout(700); assert.equal(c.geo.length, 1); assert.equal(await c.locator('#mapWhereSug').isHidden(), true); assert.equal(await c.locator('#mapWhereMsg').isHidden(), true); await shot(c, 'where-off', false);
    await c.click('#mapWhereSave'); await c.waitForTimeout(400); assert.match(await cardText(c), /10:00 \| Κυψέλη .*Πλοήγηση/); await c.locator('.job [data-act=nav]').first().click(); assert.equal(await c.innerText('#goAskWhere'), 'Ολύμπου 15, Κυψέλη'); await c.click('#goAskNo'); assert.deepEqual(c.errors, []);
    // Αργή, ή χωρίς αποτελέσματα: αποθηκεύει χωρίς να περιμένει, και η απάντηση που αργεί δεν αλλάζει τίποτα από μόνη της.
    for(const geo of ['slow', 'empty']){ const w = await go({geo}); await w.locator('.job [data-act=place]').first().click(); await w.locator('#mapWhereText').pressSequentially('Ολύμπου 15, Κυψέλη', {delay: 5}); await w.waitForTimeout(600); await w.keyboard.press('Enter'); await w.waitForTimeout(300); assert.equal((await state(w)).l[0].address_text, 'Ολύμπου 15', geo); assert.equal(await w.locator('#mapWhere').isHidden(), true); assert.deepEqual(w.errors, []); }
    // Μόνο η περιοχή βρέθηκε: το λέει και δεν βάζει πινέζα στο κέντρο του δήμου.
    const a = await go({geo: 'ok'}); await a.locator('.job [data-act=place]').first().click(); await a.locator('#mapWhereText').pressSequentially('Αγίας Παρασκευής 999', {delay: 10}); await a.locator('#mapWhereSug .sug').click(); assert.match(await a.innerText('#mapWhereMsg'), /Βρέθηκε μόνο η περιοχή/); await a.click('#mapWhereSave'); await a.waitForTimeout(500); const al = (await state(a)).l[0]; assert.deepEqual([al.address_text, al.area, al.lat], ['Αγίας Παρασκευής 999', 'Χαλάνδρι', null]); assert.deepEqual(a.errors, []);
  },
  async site(){
    // Δεύτερη διεύθυνση για τον ίδιο πελάτη, και ξανά η ίδια: η καρτέλα κρατά την κύρια, χωρίς διπλές διευθύνσεις. Παλιές προτάσεις δεν πατιούνται.
    const p = await open('?preview=play', {width: 360, height: 740, clock: at('08:10'), geo: 'ok'}); await start(p); const mine = () => p.evaluate(c => [JSON.parse(localStorage['ergolav.clients']).find(x => x.id === c).address, JSON.parse(localStorage['ergolav.locations']).filter(l => l.client_id === c).map(l => [l.address_text, l.geo_status, l.lat])], id('c', 1));
    for(let k = 0; k < 2; k++){
      await p.fill('#client', 'Μαρία Δοκιμή'); if(!await p.locator('#clientAddress').isVisible()) await p.click('#playClient summary'); await p.fill('#clientAddress', ''); await p.locator('#clientAddress').pressSequentially('Ολύμπου 1', {delay: 20}); await p.waitForSelector('#clientAddrSug .sug'); await p.keyboard.type('5'); assert.equal(await p.locator('#clientAddrSug').isHidden(), true, 'οι παλιές προτάσεις φεύγουν'); await p.waitForSelector('#clientAddrSug .sug'); await p.keyboard.type(', κουδούνι Παππάς 6971234567'); await p.waitForTimeout(800); assert.ok(p.geo.every(b => !/κουδ|Παππ|697/.test(b.q)), JSON.stringify(p.geo.at(-1)));
      await p.fill('#clientAddress', ''); await p.locator('#clientAddress').pressSequentially('Ολύμπου 15', {delay: 20}); await p.waitForSelector('#clientAddrSug .sug'); await p.locator('#clientAddrSug .sug').first().click(); await p.evaluate(() => scrollTo(0, 0)); await sayQuote(p, id('c', 1));
      assert.deepEqual((await mine())[0], 'Πρατίνου 10'); assert.equal((await mine())[1].length, 2, 'χωρίς διπλή διεύθυνση'); await p.reload(); await p.waitForSelector('#playTech:visible, #playBegin:visible, #s-start.on'); if(!await p.locator('#s-start.on').count()) await start(p);
    }
    // Καρτέλα πελάτη: αλλαγή επιβεβαιωμένης διεύθυνσης με πρόταση που βρήκε μόνο την περιοχή → ρωτά για την πινέζα.
    await p.click('#clientsOpen'); await p.click(`[data-card="${id('c', 1)}"]`); await p.click(`[data-loc="${id('a', 1)}"] [data-a=edit]`); await p.fill('#locArea', ''); await p.fill('#locAddress', ''); await p.locator('#locAddress').pressSequentially('Αγίας Παρασκευής 999', {delay: 10}); await p.locator('#locSug .sug').click(); await p.click('#locSave'); assert.equal(await p.locator('#locAsk').isVisible(), true); assert.deepEqual(p.errors, []);
    // Αλλάζει ο λογαριασμός με το σταυρόνημα ανοιχτό: κλείνει χωρίς να γράψει, και το φύλλο δεν ξανανοίγει.
    const s = seed(); s['ergolav.quotes'] = JSON.stringify([{...quote(4, 'Βουλωμένη αποχέτευση', {scheduled_time: '10:00'}), client: 'Ζωή Δοκιμή', client_id: undefined, location_id: undefined}]); const a = await open('?preview=play', {width: 360, height: 640, clock: at('08:10'), seeds: s, mobile: true}); await start(a); await a.click('#mapOpen'); await a.locator('.job [data-act=place]').click(); await a.fill('#mapWhereText', 'Αιγαίου 3'); await a.click('#mapWhereMap'); await a.waitForSelector('#mapFix .maplibregl-canvas');
    const count = () => a.evaluate(() => [JSON.parse(localStorage['ergolav.clients']).length, JSON.parse(localStorage['ergolav.locations']).length]), before = await count(); await a.evaluate(() => { const k = Object.keys(localStorage).find(k => k.endsWith('-auth-token')), v = JSON.parse(localStorage[k]); v.user.id = '00000000-0000-4000-8000-000000000002'; localStorage[k] = JSON.stringify(v); });
    // Όπως το μαθαίνει η σελίδα από άλλη καρτέλα: ειδοποίηση αποθήκευσης, και κανάλι του Supabase.
    await a.evaluate(() => { const k = Object.keys(localStorage).find(k => k.endsWith('-auth-token')), v = localStorage[k]; localStorage['test.uid'] = '00000000-0000-4000-8000-000000000002'; window.dispatchEvent(new StorageEvent('storage', {key: k, newValue: v, storageArea: localStorage})); const c = new BroadcastChannel(k); c.postMessage({event: 'SIGNED_IN', session: JSON.parse(v)}); });
    await a.waitForTimeout(1800); if(await a.locator('#mapFix').isVisible().catch(() => false)) await a.click('[data-fix-save]').catch(() => {}); await a.waitForTimeout(600);
    const other = await a.evaluate(() => [...JSON.parse(localStorage['ergolav.clients']), ...JSON.parse(localStorage['ergolav.locations'])].filter(x => x.uid === '00000000-0000-4000-8000-000000000002').length); assert.equal(other, 0, 'τίποτα στον άλλον λογαριασμό'); assert.equal(await a.locator('#mapFix').isHidden(), true, 'το σταυρόνημα έκλεισε'); assert.deepEqual(await count(), before);
    assert.equal(await a.evaluate(() => /Ζωή/.test(document.body.innerText)), false, 'τίποτα από τον προηγούμενο στην οθόνη');
  },
  async mypoint(){
    // Ο πελάτης έχει ήδη αυτή τη διεύθυνση με πινέζα «περίπου»: το σημείο που δίνει τώρα ο τεχνικός την αντικαθιστά, χωρίς δεύτερη διεύθυνση.
    const s = seed(), L = JSON.parse(s['ergolav.locations']); Object.assign(L[3], {lat: 37.9, lng: 23.7, geo_status: 'auto', address_text: 'Σκουφά 3'}); s['ergolav.locations'] = JSON.stringify([L[3]]); s['ergolav.quotes'] = JSON.stringify([{...quote(4, 'Βρύση', {scheduled_time: '10:00'}), client: 'Πέτρος Δοκιμή', client_id: undefined, location_id: undefined}]);
    const p = await open('?preview=play', {width: 360, height: 640, clock: at('08:10'), seeds: s, mobile: true, here: {latitude: 37.98, longitude: 23.74, accuracy: 8}}); await start(p); await p.click('#mapOpen'); await p.locator('.job [data-act=place]').click(); await p.fill('#mapWhereText', 'Σκουφά 3'); await p.click('#mapWhereHere'); await p.waitForSelector('.map-pin');
    assert.deepEqual(await p.evaluate(c => JSON.parse(localStorage['ergolav.locations']).filter(l => l.client_id === c).map(l => [l.lat, l.lng, l.geo_status]), id('c', 4)), [[37.98, 23.74, 'confirmed']]); assert.deepEqual(p.errors, []);
  },
  async here(){
    const s = seed(); s['ergolav.quotes'] = JSON.stringify([{...quote(4, 'Βουλωμένη αποχέτευση', {scheduled_time: '10:00'}), location_id: undefined}]); s['ergolav.locations'] = '[]';
    const locs = p => p.evaluate(c => JSON.parse(localStorage['ergolav.locations']).filter(l => l.client_id === c), id('c', 4)), go = async (o = {}) => { const p = await open('?preview=play', {width: 360, height: 640, clock: at('08:10'), seeds: s, mobile: true, ...o}); await start(p); await p.click('#mapOpen'); await p.waitForSelector('.job'); await p.click('#mapStripGo'); return p; };
    // Καλή ακρίβεια: ένα πάτημα, και κρατά και το κείμενο.
    const p = await go({here: {latitude: 38.0211, longitude: 23.7988, accuracy: 12}}); await p.fill('#mapWhereText', 'Αιγαίου 3, Χαλάνδρι'); await p.click('#mapWhereHere'); await p.waitForSelector('.map-pin'); const l = (await locs(p))[0]; assert.deepEqual([l.lat, l.lng, l.geo_status, l.address_text, l.area], [38.0211, 23.7988, 'confirmed', 'Αιγαίου 3', 'Χαλάνδρι']); assert.deepEqual(p.errors, []);
    // Κακή ακρίβεια: το λέει, και αφήνει να διορθώσει ή να το κρατήσει περίπου.
    const b = await go({here: {latitude: 38.0211, longitude: 23.7988, accuracy: 85}}); await b.click('#mapWhereHere'); await b.waitForSelector('#mapWhereRough:not([hidden])'); assert.equal(await b.innerText('#mapWhereMsg'), 'Το κινητό βρήκε το σημείο με ακρίβεια περίπου 85 μέτρα.'); assert.deepEqual(await locs(b), [], 'τίποτα πριν αποφασίσει'); await shot(b, 'where-rough', false);
    await b.click('#mapWhereFix'); await b.waitForSelector('#mapFix .maplibregl-canvas'); await b.waitForTimeout(500); await b.click('[data-fix-cancel]'); assert.equal(await b.locator('#mapWhere').isVisible(), true, 'το «Άκυρο» γυρίζει στο φύλλο');
    await b.click('#mapWhereHere'); await b.click('#mapWhereKeep'); await b.waitForSelector('.map-pin.faint'); assert.equal((await locs(b))[0].geo_status, 'auto'); assert.deepEqual(b.errors, []);
    // Άρνηση άδειας: το λέει απλά, και οι άλλοι δύο τρόποι μένουν.
    const n = await go(); await n.evaluate(() => { navigator.geolocation.getCurrentPosition = (ok, no) => setTimeout(() => no({code: 1}), 20); }); await n.fill('#mapWhereText', 'Αιγαίου 3'); await n.click('#mapWhereHere'); await n.waitForFunction(() => /Δεν δόθηκε άδεια/.test(document.getElementById('mapWhereMsg').textContent)); assert.equal(await n.locator('#mapWhereSave').isEnabled(), true); assert.equal(await n.inputValue('#mapWhereText'), 'Αιγαίου 3'); assert.equal(await n.locator('#mapWhereMap').isVisible(), true);
    // Δείξε στον χάρτη: σταυρόνημα, αποθήκευση, πινέζα, μαζί με το κείμενο που είχε γράψει. Χωρίς κουτί αναζήτησης όταν δεν απαντά.
    await n.click('#mapWhereMap'); await n.waitForSelector('#mapFix .maplibregl-canvas'); await n.waitForTimeout(900); assert.equal(await n.locator('[data-fix-q]').isHidden(), true); await n.click('[data-fix-save]'); await n.waitForSelector('.map-pin'); const m = (await locs(n))[0]; assert.deepEqual([m.address_text, m.geo_status], ['Αιγαίου 3', 'confirmed']); assert.deepEqual(n.errors, []);
    // Χωρίς ίντερνετ: γράφει τη διεύθυνση, και η πλοήγηση δουλεύει.
    const o = await open('?preview=play', {width: 320, height: 568, colorScheme: 'dark', clock: at('08:10'), seeds: s, mobile: true}); await start(o); await o.context().setOffline(true); await o.evaluate(() => window.dispatchEvent(new Event('offline'))); await o.click('#mapOpen'); await o.locator('.job [data-act=place]').click(); assert.equal(await o.locator('#mapWhereMap').isHidden(), true); await o.fill('#mapWhereText', 'Αιγαίου 3, Χαλάνδρι'); await shot(o, 'where320', false); assert.equal(await o.evaluate(() => document.getElementById('mapWhere').scrollWidth <= innerWidth), true); await o.click('#mapWhereSave'); await o.waitForTimeout(300); assert.match(await cardText(o), /Πλοήγηση/); assert.deepEqual(o.errors, []);
  },
  async quoteform(){
    // Στην προσφορά: προτάσεις όσο γράφει· διαλέγει μία και η πινέζα υπάρχει ήδη. Χωρίς υπηρεσία η προσφορά βγαίνει κανονικά.
    for(const geo of ['ok', 'down']){
      const p = await open('?preview=play', {width: 360, height: 740, clock: at('08:10'), geo}); await start(p); await p.fill('#client', 'Νέα Δοκιμή'); await p.click('#playClient summary'); await p.locator('#clientAddress').pressSequentially('Ολύμπου 15', {delay: 20});
      if(geo === 'ok'){ await p.waitForSelector('#clientAddrSug .sug'); await p.locator('#clientAddrSug').scrollIntoViewIfNeeded(); if(shots) await p.screenshot({path: path.join(shots, 'quote-sug.png')}); await p.locator('#clientAddrSug .sug').first().click(); assert.equal(await p.inputValue('#clientAddress'), 'Ολύμπου 15, Κυψέλη'); }
      else { await p.waitForTimeout(900); assert.equal(await p.locator('#clientAddrSug').isHidden(), true); }
      await p.evaluate(() => scrollTo(0, 0)); await sayQuote(p);
      const r = await p.evaluate(() => { const c = JSON.parse(localStorage['ergolav.clients']).find(x => x.name === 'Νέα Δοκιμή'), l = JSON.parse(localStorage['ergolav.locations']).find(x => x.client_id === c.id), q = JSON.parse(localStorage['ergolav.quotes']).find(x => x.client_id === c.id); return [l.address_text, l.area, l.geo_status, q.location_id === l.id, q.client_address, c.address]; });
      assert.deepEqual(r, geo === 'ok' ? ['Ολύμπου 15', 'Κυψέλη', 'confirmed', true, 'Ολύμπου 15, Κυψέλη', 'Ολύμπου 15'] : ['Ολύμπου 15', '', 'none', true, 'Ολύμπου 15', 'Ολύμπου 15']); assert.deepEqual(p.errors, []);
    }
  },
  async ease(){
    // Αντίθεση για τον ήλιο, ονόματα για αναγνώστη οθόνης, πλήκτρα. Σε φωτεινό και σκούρο, και στα δύο φύλλα.
    const s = seed({shop: {address: '', area: '', lat: 37.99, lng: 23.77}}), Q = JSON.parse(s['ergolav.quotes']); Q.push({...quote(3, 'Καζανάκι', {status: 'won', scheduled_date: null}), id: id('b', 30), no: 30}); s['ergolav.quotes'] = JSON.stringify(Q);
    for(const colorScheme of ['light', 'dark']){
      const p = await open('?preview=play', {width: 360, height: 740, colorScheme, clock: at('08:10'), seeds: s, mobile: true}); await start(p); await openMap(p);
      const weak = (root, min = 4.5) => p.evaluate(([root, min]) => {
        const c = document.createElement('canvas').getContext('2d', {willReadFrequently: true}), rgb = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
        const lum = ([r, g, b]) => { const f = x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
        const back = e => { for(; e; e = e.parentElement){ const b = rgb(getComputedStyle(e).backgroundColor); if(b[3] > 250) return b; } return [255, 255, 255, 255]; };
        return [...document.querySelectorAll(root + ' *')].filter(e => e.offsetParent && !e.closest('.maplibregl-canvas-container canvas,.maplibregl-ctrl-attrib,[disabled],svg') && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => { const st = getComputedStyle(e), a = lum(rgb(st.color)), b = lum(back(e)), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); return [k, (e.id || e.className || e.tagName) + ': ' + e.textContent.trim().slice(0, 24)]; }).filter(([k]) => k < min).map(([k, n]) => n + ' ' + k.toFixed(2));
      }, [root, min]);
      const nameless = root => p.evaluate(root => [...document.querySelectorAll(root + ' button,' + root + ' a,' + root + ' input')].filter(e => e.offsetParent && !(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length || e.title)).map(e => e.outerHTML.slice(0, 80)), root);
      assert.ok((await weak('#s-map', 99)).length > 25, 'ο έλεγχος κοιτάζει κείμενα'); assert.deepEqual(await weak('#s-map'), [], 'αντίθεση ' + colorScheme); assert.deepEqual(await nameless('#s-map'), []);
      for(const [open, sheet] of [['#mapGear', '#mapSheet'], ['#mapNoDay', '#mapPlan'], ['.job [data-act=nav]', '#goAsk']]){ await p.locator(open).first().click(); await p.waitForTimeout(150); assert.deepEqual(await weak(sheet), [], sheet + ' ' + colorScheme); assert.deepEqual(await nameless(sheet), [], sheet); assert.equal(await p.evaluate(s => !!document.activeElement.closest(s), sheet), true, 'εστίαση μέσα στο ' + sheet); await p.keyboard.press('Escape'); await p.waitForTimeout(250); assert.equal(await p.locator(sheet).isHidden(), true); }
      const tree = await p.locator('#s-map').ariaSnapshot(); assert.match(tree, /heading "Χάρτης"/); assert.match(tree, /button "Σήμερα, 4 δουλειές" \[pressed\]/); assert.match(tree, /4 δουλειές σήμερα/); assert.match(tree, /article "Επόμενη δουλειά"/); assert.match(tree, /button "Πλοήγηση"/); assert.match(tree, /button "Πλοήγηση για Μαρία Δοκιμή"/); assert.match(tree, /button "Δουλειά 1, Μαρία Δοκιμή"/);
      assert.deepEqual(p.errors, []);
    }
  },
  async old(){
    // Παλιό κινητό χωρίς WebGL, ή χάρτης που δεν κατεβαίνει: κάρτα, λίστα και πλοήγηση δουλεύουν, και το λέει.
    const p = await open('?preview=play', {width: 360, height: 640, clock: at('08:10'), noGl: true}); await start(p); await p.click('#mapOpen'); await p.waitForSelector('#mapFail:not([hidden])'); assert.equal(await p.locator('#mapStage').isHidden(), true); assert.match(await p.innerText('#mapFail'), /Η λίστα και η πλοήγηση δουλεύουν/);
    await p.click('#mapDays [data-day]:nth-child(2)'); await p.click('#mapDays [data-day]:nth-child(1)'); await p.waitForTimeout(400); assert.equal(await p.locator('#mapFail').isVisible(), true, 'και μετά από αλλαγή μέρας');
    await p.locator('.job [data-act=nav]').first().click(); await p.click('#goAskYes'); assert.equal((await p.evaluate(() => window.__opened)).length, 1); await p.locator('.map-row').nth(2).click(); await p.waitForTimeout(500); assert.match(await cardText(p), /^Δουλειά 3/); assert.deepEqual(p.errors, []);
  },
  async rough(){
    // Δώδεκα δουλειές, τεράστιες σημειώσεις και περιοχές, όνομα στη θέση της περιοχής, πλήρης οθόνη στη μέση του φορτώματος.
    const s = seed(), L = JSON.parse(s['ergolav.locations']), one = {...L[0], access_notes: 'κωδικός 1234, '.repeat(30).trim(), area: 'Άγιος Κωνσταντίνος Περιστερίου δίπλα στο μεγάλο πάρκο με τις λεύκες'};
    s['ergolav.locations'] = JSON.stringify([one, ...L.slice(1)]);
    s['ergolav.quotes'] = JSON.stringify(Array.from({length: 12}, (_, k) => ({...quote(1, 'Δουλειά ' + (k + 1), {scheduled_time: String(8 + k).padStart(2, '0') + ':30'}), id: id('b', 100 + k), no: 100 + k, ...(k === 1 && {client: 'Παπαδόπουλος, Γιάννης 6971234567', client_id: undefined, location_id: undefined, client_phone: '6971234567 2109876543', client_address: 'Νίκης 5'})})));
    for(const [width, height] of [[360, 640], [320, 740], [414, 896]]){
      const p = await open('?preview=play', {width, height, clock: at('08:10'), seeds: s, hold: width === 414 ? 1500 : 0}); await start(p); await p.click('#mapOpen'); await p.waitForSelector('.job');
      const g = await p.locator('.job [data-act=nav]').first().boundingBox(); assert.ok(g.y + g.height <= height, `η «Πλοήγηση» στην οθόνη με τεράστια σημείωση, ${width}: ${g.y + g.height}`);
      if(width === 414){ await p.click('#mapFull'); await p.waitForSelector('.maplibregl-ctrl-zoom-in'); assert.equal(await p.locator('#mapBar').isVisible(), true); await p.keyboard.press('Escape'); assert.equal(await p.locator('.map-stage.full').count(), 0); }
      await p.waitForSelector('.map-pin'); await p.waitForTimeout(400);
      await p.locator('.map-row').nth(11).click(); await p.waitForTimeout(1300); assert.equal(await p.evaluate(() => document.querySelector('.map-list li.on i').textContent), '12'); assert.equal(await p.locator('.job').nth(11).evaluate(e => Math.round(e.getBoundingClientRect().left) === 20), true);
      if(width === 360){
        await p.locator('.map-row').nth(0).click(); await p.waitForTimeout(1200); const h = await p.locator('.job').first().evaluate(e => e.offsetHeight); await p.locator('.job').first().locator('[data-act=more]').click(); await p.waitForTimeout(400); assert.ok(await p.locator('.job').first().evaluate(e => e.offsetHeight) > h + 60, 'όλη η σημείωση');
        await p.locator('.map-list li').nth(1).locator('[data-act=nav]').click(); assert.equal(await p.innerText('#goAskWhere'), 'Νίκης 5'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('#goAsk')), true, 'η εστίαση μένει στην ερώτηση'); await p.click('#goAskYes');
        assert.equal(decodeURIComponent((await p.evaluate(() => window.__opened)).at(-1)).split('destination=')[1], 'Νίκης 5'); assert.equal(await p.locator('.job').nth(1).locator('.job-call').getAttribute('href'), 'tel:6971234567');
        await p.locator('#mapDays [data-day]').nth(1).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => document.activeElement.dataset.day === document.querySelector('#mapDays [aria-pressed=true]').dataset.day), true, 'η εστίαση μένει στη μέρα');
      }
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.deepEqual(p.errors, []);
    }
  },
  async card(){
    // Η κάρτα χωρίς τηλέφωνο μικραίνει, και η σελίδα δεν κυλάει μόνη της. Κατά προσέγγιση: το γράφει.
    const p = await open('?preview=play', {width: 360, height: 640, clock: at('08:10')}); await start(p); await openMap(p);
    const size = () => p.evaluate(() => { const c = document.getElementById('mapCards'), a = c.children[Math.round(c.scrollLeft / (c.clientWidth - 28))]; return [c.offsetHeight - a.offsetHeight, a.offsetHeight, Math.round(scrollY)]; });
    const [gap, tall, y] = await size(); assert.ok(Math.abs(gap) <= 1);
    await p.evaluate(() => { const c = document.getElementById('mapCards'); c.dispatchEvent(new Event('touchstart')); c.scrollTo({left: c.children[2].offsetLeft - c.offsetLeft}); }); await p.waitForTimeout(900);
    const [gap3, low, y3] = await size(); assert.ok(Math.abs(gap3) <= 1); assert.ok(low < tall - 40, `${low} < ${tall}`); assert.equal(y3, y); assert.equal(await p.locator('.map-pin.on').innerText(), '3', 'το σύρσιμο αλλάζει δουλειά'); assert.equal(await p.locator('#mapAll').isHidden(), true, 'χωρίς να πάει ο χάρτης κοντά');
    assert.equal(await p.locator('.job').nth(1).locator('.job-about').innerText(), 'Θέση κατά προσέγγιση'); assert.equal(await p.locator('.job-about').count(), 1);
    // Μεγάλα γράμματα συστήματος: τίποτα κομμένο, τίποτα έξω από την οθόνη.
    for(const k of [1.3, 1.6]) for(const width of [360, 320]){
      const q = await open('?preview=play', {width, height: 640, clock: at('08:10')}); await start(q); await openMap(q);
      const big = root => q.evaluate(([root, k]) => { const all = [...document.querySelectorAll(root + ' *')].filter(e => !e.closest('svg,.maplibregl-map')).map(e => [e, parseFloat(getComputedStyle(e).fontSize)]); for(const [e, f] of all) e.style.fontSize = f * k + 'px'; }, [root, k]);
      const cut = root => q.evaluate(root => [...document.querySelectorAll(root + ' button,' + root + ' a,' + root + ' p,' + root + ' strong,' + root + ' small,' + root + ' b')].filter(e => e.offsetParent && !e.closest('.maplibregl-map') && !e.matches('.job-who,.job-who *')).filter(e => { const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), b = e.getBoundingClientRect(); const air = Math.max(3, parseFloat(getComputedStyle(e).fontSize) * .16); return t.width && (t.right > b.right + 1.5 || t.bottom > b.bottom + air || t.top < b.top - air); }).map(e => (e.id || e.className) + ': ' + e.textContent.slice(0, 30)), root);
      await big('#s-map'); await q.waitForTimeout(500); assert.deepEqual(await cut('#s-map'), [], `γράμματα ×${k} στα ${width}`); assert.equal(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `πλάτος ×${k} στα ${width}`); if(width === 360) await shot(q, 'big' + k);
      await q.locator('.job [data-act=nav]').first().click(); await big('#goAsk'); assert.deepEqual(await cut('#goAsk'), []); await q.click('#goAskNo'); await q.click('#mapGear'); await big('#mapSheet'); assert.deepEqual(await cut('#mapSheet'), [], 'γρανάζι ×' + k); await q.context().close();
    }
    assert.deepEqual(p.errors, []);
  },
  async base(){
    const p = await open('?preview=play', {width: 360, height: 740, clock: at('08:10')});
    await start(p); await openMap(p); assert.equal(await p.locator('.map-shop').count(), 0);
    const put = async () => { await p.click('#mapGear'); await p.click('#mapBase'); await p.waitForSelector('#mapFix .maplibregl-canvas'); await p.waitForTimeout(400); };
    await put(); assert.equal(await p.innerText('#mapFixTitle'), 'Πού είναι η βάση σου;'); assert.equal(await p.locator('[data-fix-none]').isHidden(), true);
    const c = await p.locator('[data-fix-map]').boundingBox();
    await p.mouse.move(c.x + 200, c.y + 150); await p.mouse.down(); await p.mouse.move(c.x + 160, c.y + 190, {steps: 8}); await p.waitForTimeout(200); await p.mouse.up(); await p.waitForTimeout(700);
    await p.click('[data-kind=home]'); await p.click('[data-fix-save]'); await p.waitForSelector('.map-shop'); await p.waitForTimeout(900);
    const shopOf = () => p.evaluate(uid => JSON.parse(localStorage['ergolav.workArea'])[uid].shop, uid), shop = await shopOf(); assert.equal(shop.kind, 'home'); assert.equal(await p.locator('.map-shop').getAttribute('aria-label'), 'Το σπίτι σου');
    await p.click('.map-shop'); await p.waitForSelector('#mapFix .maplibregl-canvas'); await p.waitForTimeout(400);
    const tip = await p.evaluate(() => { const a = document.querySelector('.fix-house .home-pin').getBoundingClientRect(), m = document.querySelector('[data-fix-map]').getBoundingClientRect(); return [a.left + a.width / 2 - m.left - m.width / 2, a.bottom + 4 - m.top - m.height / 2]; }); assert.ok(tip.every(d => Math.abs(d) < 1.5), tip.join());
    await p.click('[data-kind=shop]'); await p.click('[data-fix-save]'); await p.waitForTimeout(900); const again = await shopOf(); assert.deepEqual([again.lat, again.lng, again.kind], [shop.lat, shop.lng, undefined]);
    await put(); await p.click('[data-fix-none]'); await p.waitForTimeout(500); assert.equal(await p.locator('.map-shop').count(), 0); assert.equal(await shopOf(), null); assert.deepEqual(p.errors, []);
  },
  async account(){
    // Άλλος λογαριασμός στην ίδια συσκευή, με τον χάρτη ανοιχτό: τίποτα από τον προηγούμενο.
    const p = await open('?preview=play', {clock: at('08:10'), seeds: seed({shop: {address: '', area: '', lat: 37.99, lng: 23.77}})}); await start(p); await openMap(p);
    await p.evaluate(() => { localStorage['test.uid'] = '00000000-0000-4000-8000-000000000002'; }); await p.reload(); await p.waitForSelector('#playTech:visible, #playBegin:visible, #s-start.on, #s-profile.on'); if(await p.isVisible('#playTech')) await p.click('#playTech'); if(await p.isVisible('#playBegin')) await p.click('#playBegin'); await p.waitForSelector('#s-profile.on');      // δικά του στοιχεία, όχι του πρώτου
    assert.equal(await p.inputValue('#pfName'), ''); await p.fill('#pfName', 'Άλλος Τεχνικός'); await p.fill('#pfTrade', 'Υδραυλικός'); await p.fill('#pfCity', 'αθην'); await p.click('#pfCitySug [data-city=athens]'); await p.click('#pfSave'); await p.waitForSelector('#s-start.on'); await p.click('#mapOpen'); await p.waitForSelector('#mapEmpty:not([hidden])');
    assert.doesNotMatch(await p.innerText('#s-map'), /Δοκιμή|Παγκράτι/);
    const owner = await p.evaluate(() => JSON.parse(localStorage['ergolav.locations']).map(l => l.uid)); assert.deepEqual([...new Set(owner)], [uid], 'καμία διεύθυνση δεν πέρασε στον δεύτερο λογαριασμό'); assert.equal(owner.length, 5, 'και του πέμπτου πελάτη, που είχε μόνο κείμενο'); assert.equal(await p.locator('.map-pin,.map-shop').count(), 0); assert.deepEqual(p.errors, []);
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
  async slow(){
    // Αργό πρώτο κατέβασμα: κάρτα και πλοήγηση αμέσως· το «Άκυρο» της βάσης δουλεύει, και δεν ξαναανοίγει τίποτα.
    const p = await open('?preview=play', {hold: 5000, clock: at('08:10')}); await start(p); await p.click('#mapOpen'); await p.waitForSelector('.job'); await p.locator('.job [data-act=nav]').first().click(); await p.click('#goAskNo');
    await p.click('#mapGear'); await p.click('#mapBase'); await p.waitForSelector('#mapFix:not([hidden])'); assert.equal(await p.locator('[data-fix-save]').isDisabled(), true); await p.click('[data-fix-cancel]'); assert.equal(await p.locator('#mapFix').isHidden(), true);
    await p.waitForSelector('.map-pin'); assert.equal(await p.locator('#mapFix').isHidden(), true); assert.equal(await p.locator('.maplibregl-canvas').count(), 1); assert.deepEqual(p.errors, []);
  },
  async plain(){
    // Το απλό /max/ έχει τον ίδιο χάρτη· το ?pilot=1 όχι.
    const p = await open('', {clock: at('08:10')}); await p.waitForSelector('#s-roles.on, #s-start.on'); if(await p.locator('#s-roles.on').count()) await p.locator('#s-roles.on button').first().click();
    await p.waitForSelector('#s-start.on'); await openMap(p); assert.match(await p.innerText('#mapLabel'), /4 δουλειές/); assert.deepEqual(p.errors, []);
    const q = await open('?pilot=1'); await q.waitForSelector('#s-start.on'); assert.equal(await q.locator('#mapOpen').isVisible(), false); assert.equal(q.hosts.has('tiles.openfreemap.org'), false);
  },
};
// Έξι σενάρια μαζί: πιο γρήγορα από ένα ένα, χωρίς να πνίγεται ο υπολογιστής.
let bad = 0;
const queue = Object.entries(cases).filter(([k]) => !process.env.PLAY_ONLY || process.env.PLAY_ONLY.split(',').includes(k)).reverse();
await Promise.all(Array.from({length: 6}, async () => {
  for(let next; next = queue.shift();){
    const [k, run] = next;
    try { await run(); console.log('map', k, 'OK'); } catch(e){ bad++; console.log('map', k, 'FAIL', e.message.slice(0, 700), (e.stack.match(/play-map\.mjs:\d+/) || [''])[0]); }
  }
}));
await browser.close();
fs.rmSync(out, {recursive: true, force: true});
process.exitCode = bad ? 1 : 0;
