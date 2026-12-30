// «Πλοήγηση» στη νέα έκδοση, χωρίς χάρτη: καρτέλα πελάτη, προσφορές, ημερολόγιο και PDF αποθηκευμένης προσφοράς, σε 360 και 320 px.
// Εκτέλεση από τη ρίζα, χρειάζεται playwright. Πλασματικά στοιχεία, κανένα εξωτερικό αίτημα. PLAY_SHOTS=φάκελος → εικόνες.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {build} from '../tools/build-pages.mjs';
import {emailHash} from '../src/team.js';
import {SUPABASE_URL} from '../src/config.js';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const team = 'nav@example.test', hash = await emailHash(team), ref = new URL(SUPABASE_URL).hostname.split('.')[0], ORIGIN = 'http://localhost:8713', shots = process.env.PLAY_SHOTS;
const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'nav-')), version: 'abc1234'}), browser = await chromium.launch();
if(shots) fs.mkdirSync(shots, {recursive: true});

const DAY = 864e5, NOW = Date.now(), today = new Date(NOW).toLocaleDateString('en-CA'), profile = {name: 'Νίκος', trade: 'Υδραυλικός', phone: '6900000001'}, old = {created: NOW - 9 * DAY, updated: NOW - 9 * DAY};
const C = n => `${n}`.repeat(8) + `-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-` + `${n}`.repeat(12), L = n => 'aaaaaaaa-1111-4111-8111-00000000000' + n;
const quote = (no, client, o) => ({id: 'bbbbbbbb-0000-4000-8000-00000000000' + no, no, at: NOW - DAY, updated: NOW - DAY, title: 'Δουλειά ' + no, client, client_id: C(no), rows: [{name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 18000}],
  sum: {mat: 18000, lab: 5000, net: 23000, vat: 5520, total: 28520}, vatRate: 24, profile, scheduled_date: today, duration_days: 1, status: 'accepted', ...o});
const DATA = {'ergolav.profile': profile, 'ergolav.quoteNo': 3,
  'ergolav.clients': [{id: C(1), name: 'Μαρία Δοκιμή', address: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι', ...old}, {id: C(2), name: 'Πέτρος Δοκιμή', address: 'Ερμού 5', area: 'Αθήνα', ...old}, {id: C(3), name: 'Άννα Δοκιμή', address: '', area: '', ...old}],
  'ergolav.locations': [      // 1: σημείο που είχε βάλει ο ίδιος στον παλιό χάρτη · 2: μόνο κείμενο
    {id: L(1), client_id: C(1), label: 'Σπίτι', address_text: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι', lat: 38.0213, lng: 23.7998, geo_status: 'confirmed', ...old},
    {id: L(2), client_id: C(2), label: 'Σπίτι', address_text: 'Ερμού 5', area: 'Αθήνα', geo_status: 'none', ...old}],
  'ergolav.quotes': [quote(1, 'Μαρία Δοκιμή', {location_id: L(1)}), quote(2, 'Πέτρος Δοκιμή', {location_id: L(2)}), quote(3, 'Άννα Δοκιμή')]};
const PIN = 'https://www.google.com/maps/dir/?api=1&destination=38.021300,23.799800', TEXT = a => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(a);

try {
  for(const [width, colorScheme] of [[360, 'light'], [320, 'dark']]){
    const p = await browser.newPage({viewport: {width, height: 780}, hasTouch: true, serviceWorkers: 'block', colorScheme, locale: 'el-GR', deviceScaleFactor: shots ? 2 : 1}), outside = [], errors = [];
    p.setDefaultTimeout(6000); p.on('pageerror', e => errors.push(e.message));
    await p.route('**/*', r => {
      const u = new URL(r.request().url()), f = path.join(out, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
      if(u.origin !== ORIGIN){ if(!/^(data|blob):/.test(u.href)) outside.push(u.href); return /^(data|blob):/.test(u.href) ? r.continue() : r.fulfill({status: 503, headers: {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}, contentType: 'application/json', body: '{}'}); }
      if(!f.startsWith(out + path.sep) || !fs.existsSync(f)) return r.abort();
      return f.endsWith('config.js') ? r.fulfill({contentType: 'text/javascript', body: fs.readFileSync(f, 'utf8').replace('TEAM_EMAIL_HASHES = [', `TEAM_EMAIL_HASHES = ['${hash}',`).replace(/, (REQUEST\w*|QUOTES_SYNC)_ENABLED: true/g, '')}) : r.fulfill({path: f});
    });
    await p.addInitScript(({ref, team, data}) => {
      window.__opened = []; window.open = u => { window.__opened.push(u); return null; };
      if(localStorage['test.seeded']) return;
      for(const [k, v] of Object.entries({...data, 'test.seeded': 1})) localStorage[k] = JSON.stringify(v);
      localStorage['sb-' + ref + '-auth-token'] = JSON.stringify({refresh_token: 'fixture', access_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: '00000000-0000-4000-8000-000000000001', email: team}});
    }, {ref, team, data: DATA});
    const fits = async n => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} ${width}: βγαίνει από την οθόνη`); if(shots) await p.screenshot({path: path.join(shots, `${width}-${n}.png`)}); };
    const go = async (button, what, url, shot) => {
      await button.click(); await p.waitForSelector('#goAsk[open]');
      assert.equal(await p.innerText('#goAskWhere'), what);
      if(shot) await fits(shot);
      assert.deepEqual(await p.evaluate(() => window.__opened), [], 'άνοιξε χωρίς το «Ναι»');
      await p.click('#goAskYes');
      assert.deepEqual(await p.evaluate(() => window.__opened.splice(0)), [url]);
    };
    const start = async () => { await p.goto(ORIGIN + '/max/?preview=play'); await p.waitForSelector('#playTech:visible, #s-start.on'); if(await p.locator('#playTech').isVisible()) await p.click('#playTech'); await p.waitForSelector('#playBegin:visible, #s-start.on'); if(await p.locator('#playBegin').isVisible()) await p.click('#playBegin'); await p.waitForSelector('#s-start.on'); };
    const card = async name => { await p.click('#clientsOpen'); await p.locator('#s-clients button', {hasText: name}).first().click(); await p.waitForSelector('#s-client.on'); };
    const nav = root => p.locator(`${root} button:visible`, {hasText: 'Πλοήγηση'});

    // Αρχική: κανένας χάρτης.
    await start();
    assert.doesNotMatch(await p.innerText('body'), /Χάρτης/);
    await fits('arxiki');

    // Προσφορές: κουμπί μόνο όπου υπάρχει διεύθυνση (η Άννα δεν έχει).
    await p.click('#quotesOpen'); await p.waitForSelector('#s-history.on');
    if(await p.locator('#s-history button:visible', {hasText: /^Λίστα$/}).count()) await p.locator('#s-history button:visible', {hasText: /^Λίστα$/}).first().click();
    assert.equal(await nav('#s-history').count(), 2);
    await fits('prosfores');
    await go(p.getByRole('button', {name: 'Πλοήγηση για Πέτρος Δοκιμή'}), 'Ερμού 5, Αθήνα', TEXT('Ερμού 5, Αθήνα'), 'erotisi');
    // PDF αποθηκευμένης προσφοράς.
    await p.locator('.q-open:visible', {hasText: 'Πέτρος'}).first().click(); await p.waitForSelector('#s-pdf.on'); await p.waitForTimeout(800);
    await fits('pdf');
    await go(nav('#pdfActs'), 'Ερμού 5, Αθήνα', TEXT('Ερμού 5, Αθήνα'));

    // Καρτέλα πελάτη: το σημείο που είχε βάλει ισχύει. Αλλαγή διεύθυνσης: ρωτά ποιο κρατά.
    await start(); await card('Μαρία');
    await fits('pelatis');
    await nav('#locList').click(); assert.match(await p.innerText('#goAskWhere'), /Αγ\. Παρασκευής 12/); await p.click('#goAskYes');
    assert.deepEqual(await p.evaluate(() => window.__opened.splice(0)), [PIN]);
    const change = async (street, answer) => { await p.locator('#locList button', {hasText: 'Αλλαγή'}).click(); await p.fill('#locAddress', street); await p.click('#locSave'); await p.waitForSelector('#locAsk:visible'); await fits('allagi'); await p.click(answer); await p.waitForSelector('#locForm', {state: 'hidden'}); };
    await change('Αγ. Παρασκευής 14', '#locAskNo'); await nav('#locList').click(); await p.click('#goAskYes');
    assert.deepEqual(await p.evaluate(() => window.__opened.splice(0)), [PIN]);
    await change('Κύπρου 7', '#locAskYes');
    await go(nav('#locList'), 'Κύπρου 7, Χαλάνδρι', TEXT('Κύπρου 7, Χαλάνδρι'));
    // Χωρίς διεύθυνση, κανένα κουμπί.
    await start(); await card('Άννα'); assert.equal(await nav('#s-client').count(), 0);

    assert.deepEqual(outside.filter(u => !u.startsWith(SUPABASE_URL + '/auth/')), [], 'αίτημα προς τα έξω');
    assert.deepEqual(errors, []);
    await p.close();
    console.log('nav', width, colorScheme, 'OK');
  }
} finally { await browser.close(); }
