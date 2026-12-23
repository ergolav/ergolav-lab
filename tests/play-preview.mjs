// Προεπισκόπηση δημόσιας έκδοσης. Εκτέλεση από τη ρίζα, χρειάζεται playwright και Chromium. Πλασματικά στοιχεία, κανένα εξωτερικό αίτημα.
// PLAY_SHOTS=φάκελος → στιγμιότυπα όλης της διαδρομής.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {build} from '../tools/build-pages.mjs';
import {emailHash} from '../src/team.js';
import {SUPABASE_URL} from '../src/config.js';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const team = 'giorgos@example.test', hash = await emailHash(team), ref = new URL(SUPABASE_URL).hostname.split('.')[0];
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined});
const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'play-')), version: 'abc1234'});
const shots = process.env.PLAY_SHOTS;
if(shots) fs.mkdirSync(shots, {recursive: true});

async function open(dir, query, user, width, height, colorScheme, seed = {}){
  const p = await browser.newPage({viewport: {width, height}, hasTouch: true, serviceWorkers: 'block', colorScheme, deviceScaleFactor: shots ? 2 : 1, locale: 'el-GR'});
  p.setDefaultTimeout(5000);
  p.errors = [];
  p.modules = [];
  p.on('pageerror', e => p.errors.push(e.message));
  p.on('request', r => { if(r.url().includes('/src/')) p.modules.push(new URL(r.url()).pathname); });
  await p.route('**/*', route => {
    const url = new URL(route.request().url());
    // Εξωτερικά: απάντηση 503 αντί για κομμένη σύνδεση, ώστε η εφαρμογή να μη δείχνει «Χωρίς σήμα».
    if(url.origin !== 'http://localhost:8710') return route.fulfill({status: 503, headers: {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}, contentType: 'application/json', body: '{}'});
    const f = path.join(out, url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname);
    if(!f.startsWith(out + path.sep) || !fs.existsSync(f)) return route.abort();
    if(f.endsWith('config.js')) return route.fulfill({contentType: 'text/javascript', body: fs.readFileSync(f, 'utf8').replace('TEAM_EMAIL_HASHES = [', "TEAM_EMAIL_HASHES = ['" + hash + "',").replace('REQUESTS_ENABLED: true', 'REQUESTS_ENABLED: false')});      // η προεπισκόπηση χωρίς βάση
    return route.fulfill({path: f});
  });
  await p.addInitScript(({ref, user, seed}) => {
    window.SpeechRecognition = class {
      start(){ setTimeout(() => this.onresult?.({results: [Object.assign([{transcript: 'Μία μπαταρία νιπτήρα εργασία 80 ευρώ'}], {isFinal: true})]}), 50); }
      stop(){ setTimeout(() => this.onend?.(), 10); }
      abort(){ this.stop(); }
    };
    if(!localStorage['test.seeded']) for(const [k, v] of Object.entries({...seed, 'test.seeded': '1'})) localStorage.setItem(k, v);
    const uid = localStorage['test.uid'] ?? '00000000-0000-4000-8000-000000000001';      // '' = αποσυνδεδεμένος
    localStorage.removeItem('sb-' + ref + '-auth-token');
    if(user && uid) localStorage.setItem('sb-' + ref + '-auth-token', JSON.stringify({refresh_token: 'fixture', access_token: 'fixture',
      expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: uid, email: user}}));
  }, {ref, user, seed});
  await p.goto('http://localhost:8710/' + dir + '/' + query);
  return p;
}

try {
  for(const [w, h] of [[360, 780], [320, 680]]) for(const mode of ['light', 'dark']){
    const p = await open('max', '?preview=play', team, w, h, mode);
    let n = 0;
    // Σε κάθε οθόνη: χωρίς οριζόντια κύλιση και χωρίς εσωτερικά ονόματα.
    const step = async name => {
      n++;
      await p.waitForTimeout(250);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name + ' ' + w);
      const text = await p.evaluate(() => document.querySelector('#app').innerText);
      assert.doesNotMatch(text, /\bMax\b|\bPro\b|pilot|Πιλοτικ|Εσωτερικ|μάστορ|\bClub\b|Network/i, name);
      if(shots && w === 360) await p.screenshot({path: path.join(shots, String(n).padStart(2, '0') + '-' + name + '-' + mode + '.png')});
    };
    await p.waitForSelector('#s-roles.on');
    assert.equal(await p.isVisible('#navBack'), false);
    await step('roles');
    await p.click('#playTech');
    await p.waitForSelector('#s-welcome.on');
    await p.click('#navBack');
    await p.waitForSelector('#s-roles.on');
    await p.click('#playTech');
    await step('welcome');
    await p.click('#playBegin');
    await p.waitForSelector('#s-profile.on');
    await p.fill('#pfName', 'Γιώργος Παπαδάκης');
    await p.fill('#pfTrade', 'Υδραυλικός');
    await p.fill('#pfPhone', '6900000000');
    await p.evaluate(() => scrollTo(0, 0));
    await step('profile');
    await p.click('#pfSave');
    await p.waitForSelector('#s-start.on');
    await step('home');
    assert.equal(await p.isVisible('#photo'), false);
    assert.equal(await p.locator('#clubOpen,#networkOpen,#roleTech,#contactOpen,#clubCompare').count(), 0);
    assert.equal(await p.isVisible('#mapOpen'), false);
    await p.locator('#roleChange').scrollIntoViewIfNeeded();
    await step('home-more');
    // Άνοιγμα και κλείσιμο των στοιχείων πελάτη: το μικρόφωνο δεν μετακινείται και δεν ξεκινά.
    await p.evaluate(() => scrollTo(0, 0));
    const micAt = () => p.evaluate(() => document.querySelector('#mic').getBoundingClientRect().top + scrollY);
    const top = await micAt();
    for(let i = 0; i < 4; i++){ await p.click('#playClient summary'); assert.equal(await micAt(), top); }
    assert.equal(await p.locator('#s-start.on').count(), 1);
    const before = await p.evaluate(() => JSON.stringify(localStorage));
    await p.click('#roleChange');
    await p.waitForSelector('#s-roles.on');
    await p.click('#playFind');
    await p.waitForSelector('#s-wait.on');
    await step('find-trade');
    await p.click('[data-trade="Υδραυλικός"]');
    await p.click('#s-wait [data-next]');
    assert.match(await p.innerText('#s-wait [role=alert]'), /Διάλεξε μία δουλειά/);
    await p.click('[data-v="Διαρροή"]');
    await p.fill('#fd-text', '<img src=x> Στάζει ο σωλήνας κάτω από τον νεροχύτη');
    await p.setInputFiles('[data-photo]', {name: 'a.png', mimeType: 'image/png', buffer: fs.readFileSync('icons/icon-192.png')});
    await p.waitForSelector('.fd-photos img');
    await step('find-job');
    await p.click('#s-wait [data-next]');
    await p.fill('#fd-area', 'Παγκράτι');
    for(const v of ['Σπίτι', 'Τις επόμενες μέρες', 'Απόγευμα']) await p.click(`[data-v="${v}"]`);
    await step('find-where');
    await p.click('#s-wait [data-next]');
    for(const v of ['Εγγύηση στη δουλειά', 'Απόδειξη ή τιμολόγιο', '100–300 €', 'Έως 3 προσφορές']) await p.click(`[data-v="${v}"]`);
    await step('find-want');
    await p.click('#s-wait [data-next]');
    await p.fill('#fd-name', 'Μαρία');
    await p.fill('#fd-phone', '6900000000');
    await p.click('#s-wait [data-next]');
    assert.match(await p.innerText('#s-wait [role=alert]'), /συγκατάθεσ/);
    await p.check('[data-ok]');
    await step('find-contact');
    await p.click('#s-wait [data-next]');
    assert.equal(await p.locator('.fd-sum img').count(), 0);
    assert.match(await p.innerText('.fd-sum'), /Παγκράτι · Σπίτι/);
    await step('find-summary');
    await p.click('#navBack');                      // ένα βήμα πίσω, με τις απαντήσεις στη θέση τους
    assert.equal(await p.inputValue('#fd-phone'), '6900000000');
    await p.click('#s-wait [data-next]');
    await p.click('#s-wait [data-next]');
    await p.waitForSelector('.fd-track');
    await step('find-done');
    assert.equal(await p.evaluate(() => JSON.stringify(localStorage)), before);
    // Το ίδιο αίτημα από την πλευρά του τεχνικού, χωρίς όνομα και τηλέφωνο.
    await p.click('[data-tech]');
    await p.waitForSelector('#s-start.on');
    await p.click('#adsOpen');
    await p.waitForSelector('#s-ads.on');
    assert.match(await p.innerText('#s-ads article'), /Νέο αίτημα/);
    await step('ads');
    await p.click('[data-open=own]');
    assert.equal(await p.locator('#s-ads img').count(), 0);
    assert.doesNotMatch(await p.innerHTML('#s-ads'), /Μαρία|690/);
    await step('ad');
    await p.fill('#pjWhen', 'Αύριο στις 6');
    await p.fill('#pjPrice', '60–80');
    await p.click('#s-ads [type=submit]');
    assert.doesNotMatch(await p.innerHTML('#s-ads'), /Μαρία|690/);
    // Ο πελάτης βλέπει την απάντηση και διαλέγει.
    await p.click('[data-client]');
    await p.waitForSelector('#s-wait.on');
    assert.match(await p.innerText('#s-wait'), /Γιώργος Παπαδάκης[^]*Αύριο στις 6/);
    await step('client-replies');
    await p.click('[data-pick=me]');
    await p.click('[data-tech]');
    await p.waitForSelector('#adsOpen.hot');
    await p.click('#adsOpen');
    await p.click('[data-open=own]');
    assert.match(await p.innerText('.pj-won'), /Μαρία[^]*6900000000/);
    await step('ad-picked');
    await p.click('[data-quote]');
    await p.waitForSelector('#s-start.on');
    assert.deepEqual([await p.inputValue('#client'), await p.inputValue('#clientPhone')], ['Μαρία', '6900000000']);
    await p.click('#mic');
    await p.waitForFunction(() => document.querySelector('#transcript').textContent.includes('μπαταρία'));
    await step('voice');
    await p.click('#ctaBtn');
    await p.waitForFunction(() => document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές');
    await p.click('#ctaBtn');
    await p.waitForSelector('#s-lines.on');
    await step('lines');
    await p.click('#ctaBtn');
    await p.waitForSelector('#s-pdf.on');
    await step('pdf');
    await p.click('#signOpen');
    await p.waitForSelector('#signPad:not([hidden])');
    await p.fill('#signName', 'Μαρία Δοκιμαστική');
    const box = await p.locator('#signCanvas').boundingBox();
    await p.mouse.move(box.x + 50, box.y + 90);
    await p.mouse.down();
    for(let i = 0; i < 40; i++) await p.mouse.move(box.x + 50 + i * 4.5, box.y + 90 + Math.sin(i / 2.2) * 26);
    await p.mouse.up();
    await step('signature');
    await p.click('#signSave');
    await p.waitForSelector('#signPad', {state: 'hidden'});
    await p.goto('http://localhost:8710/max/?preview=play');
    await p.waitForSelector('#s-start.on');           // ίδια καρτέλα: το καλωσόρισμα δεν ξαναβγαίνει
    // Η προσφορά γυρίζει στον πελάτη, την αποδέχεται, και μπαίνει στις εργασίες του τεχνικού.
    await p.click('#roleChange');
    await p.click('#playFind');
    await p.waitForSelector('.fd-total');
    await step('client-quote');
    await p.click('[data-accept]');
    await p.waitForSelector('.pj-ok');
    await step('client-accepted');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage['ergolav.quotes'])[0].status), 'won');
    await p.click('#navBack');
    await p.click('#playTech');
    await p.waitForSelector('#adsOpen.hot');
    await p.click('#quotesOpen');
    await p.waitForSelector('#s-history.on');
    await step('quotes');
    await p.click('#navBack');
    await p.click('#clientsOpen');
    await p.waitForSelector('#s-clients.on');
    await step('clients');
    await p.click('#navBack');
    await p.click('#jobsOpen');
    await p.waitForSelector('#s-jobs.on');
    await step('jobs');
    if(await p.locator('#s-jobs .ghost.wide').count()){
      await p.locator('#s-jobs .ghost.wide').first().click();
      await p.waitForSelector('#jobDue');
      await step('job');
    }
    assert.deepEqual(p.errors, []);
    await p.close();
    console.log('play', w, mode, 'OK');
  }
  // Υπάρχων πελάτης με το ίδιο μικρό όνομα μένει όπως ήταν, και άλλος λογαριασμός στην ίδια καρτέλα δεν βλέπει τίποτα.
  for(const [w, h] of [[360, 780], [320, 680]]){
    const real = {id: '11111111-1111-4111-8111-111111111111', name: 'Μαρία', phone: '', address: 'Οδός Δοκιμής 5', area: 'Βόλος', notes: '', created: 1e12, updated: 1e12, last_job: null, uid: '00000000-0000-4000-8000-000000000001'};
    const p = await open('max', '?preview=play', team, w, h, 'light', {'ergolav.clients': JSON.stringify([real])});
    const url = 'http://localhost:8710/max/?preview=play';
    await p.click('#playTech'); await p.click('#playBegin');
    await p.fill('#pfName', 'Τεχνικός Α'); await p.fill('#pfTrade', 'Υδραυλικός'); await p.click('#pfSave');
    await p.waitForSelector('#s-start.on');
    const next = () => p.click('#s-wait [data-next]');
    await p.click('#roleChange'); await p.click('#playFind'); await p.click('[data-trade="Υδραυλικός"]'); await p.click('[data-v="Διαρροή"]'); await next();
    await p.fill('#fd-area', 'Παγκράτι'); await p.click('[data-v="Σπίτι"]'); await p.click('[data-v="Τις επόμενες μέρες"]'); await next(); await next();
    await p.fill('#fd-name', 'Μαρία'); await p.fill('#fd-phone', '6900000009'); await p.check('[data-ok]'); await next(); await next();
    await p.click('[data-tech]'); await p.click('#adsOpen'); await p.click('[data-open=own]'); await p.fill('#pjWhen', 'Αύριο'); await p.click('#s-ads [type=submit]');
    await p.click('[data-client]'); await p.click('[data-pick=me]'); await p.click('[data-tech]'); await p.click('#adsOpen'); await p.click('[data-open=own]'); await p.click('[data-quote]');
    await p.click('#mic'); await p.waitForFunction(() => document.querySelector('#transcript').textContent.includes('μπαταρία'));
    await p.click('#ctaBtn'); await p.waitForFunction(() => document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές'); await p.click('#ctaBtn');
    await p.waitForSelector('#s-lines.on'); await p.click('#ctaBtn'); await p.waitForSelector('#s-pdf.on');
    const all = await p.evaluate(() => JSON.parse(localStorage['ergolav.clients'])), kept = all.find(c => c.id === real.id);
    assert.equal(all.length, 2); assert.deepEqual([kept.phone, kept.address, kept.area], ['', real.address, 'Βόλος']);
    for(const uid of ['00000000-0000-4000-8000-000000000002', '']){
      await p.evaluate(() => { localStorage['test.uid'] = '00000000-0000-4000-8000-000000000001'; });
      await p.goto(url); await p.evaluate(u => {
        sessionStorage['ergolav.play.owner'] = '00000000-0000-4000-8000-000000000001';
        sessionStorage['ergolav.play.contact'] = JSON.stringify({name: 'Μαρία', phone: '6900000009'});
        sessionStorage['ergolav.play.request'] = JSON.stringify({trade: 'Υδραυλικός', jobs: ['Διαρροή'], hours: [], want: [], area: 'Παγκράτι', when: 'x', reply: {name: 'Τεχνικός Α', when: 'x'}, picked: 'me', pickedAt: 1, quote: null});
        localStorage['test.uid'] = u; }, uid);
      await p.goto(url); await p.waitForSelector('.screen.on'); await p.waitForTimeout(300);
      const left = await p.evaluate(() => { const t = JSON.stringify(sessionStorage) + '|' + [...document.querySelectorAll('.screen')].map(x => x.id + ':' + x.innerHTML).join('|'); return (t.match(/.{60}(6900000009|Τεχνικός Α<|Σε διάλεξε πελάτης).{20}/gs) || []); });
      assert.deepEqual(left, [], 'uid ' + uid);
    }
    assert.deepEqual(p.errors, []);
    await p.close();
  }
  console.log('account switch OK');
  // «Οι αποστολές μου»: γραμμή στην αρχική, δική της οθόνη, και ό,τι δείχνει ανήκει μόνο σε αυτόν τον λογαριασμό.
  const pid = n => '00000000-0000-4000-8000-0000000002' + String(n).padStart(2, '0'), me = '00000000-0000-4000-8000-000000000001', other = '00000000-0000-4000-8000-000000000002';
  const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Athens'}).format(new Date()), past = new Date(Date.parse(today + 'T12:00:00Z') - 40 * 864e5).toISOString().slice(0, 10);
  const offer = (n, client) => ({id: pid(n), no: n, at: Date.now() - n * 6e4, title: 'Εργασίες', client, vatRate: 24, sum: {mat: 0, lab: 0, net: 0, vat: 0, total: 17856}, rows: [{name: 'Μπαταρία', qty: 1, unit: 'τεμ.', mat: 1000}], profile: {name: 'Τεχνικός', trade: '', phone: ''}, status: 'sent'});
  for(const [w, h] of [[360, 780], [320, 680], [414, 896]]){
    const p = await open('max', '?preview=play', team, w, h, 'light', {
      'ergolav.profile': JSON.stringify({name: 'Τεχνικός Α', trade: 'Υδραυλικός', phone: '6900000000'}),
      'ergolav.quotes': JSON.stringify([offer(1, '<b>Μαρία</b> Δοκιμαστική'), offer(2, 'Διαχείριση Πολυκατοικίας Αγίου Δημητρίου 14, Χαλάνδρι')]),
      ['ergolav.max.sent.' + me + '.' + pid(1)]: today, ['ergolav.max.sent.' + me + '.' + pid(9)]: today, ['ergolav.max.sent.' + me + '.' + pid(8)]: past, ['ergolav.max.sent.' + other + '.' + pid(7)]: today});
    const line = () => p.innerText('#sendsOpen small'), fits = async name => assert.deepEqual(await p.evaluate(() => [document.documentElement.scrollWidth > innerWidth, [...document.querySelectorAll('.screen.on :is(button,b,small,strong)')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.textContent)]), [false, []], name + ' ' + w);
    await p.click('#playTech'); if(await p.isVisible('#playBegin')) await p.click('#playBegin'); await p.waitForSelector('#s-start.on');
    await p.waitForFunction(() => /^2 προσφορές τον /.test(document.querySelector('#sendsOpen small').textContent));
    const box = await p.locator('#sendsOpen').boundingBox(), jobs = await p.locator('#jobsOpen').boundingBox();
    assert.ok(box.height >= 64 && box.height <= 72, 'ύψος ' + box.height); assert.deepEqual([box.x, box.width], [jobs.x, jobs.width]); assert.ok(box.y - jobs.y - jobs.height <= 12);
    assert.equal(await p.locator('#s-start details:has(> summary:text-is("Οι αποστολές μου"))').count(), 0); await fits('home');
    const nets = []; p.on('request', r => { if(!r.url().startsWith('http://localhost:8710/')) nets.push(r.url()); });
    // Ανοίγει οθόνη. Διαγραμμένη προσφορά: μετράει, γράφεται, δεν πατιέται.
    await p.locator('#sendsOpen').scrollIntoViewIfNeeded(); const at = await p.evaluate(() => scrollY); await p.click('#sendsOpen'); await p.waitForSelector('#s-sends.on');
    assert.match(await p.innerText('.sd-total'), /^2\s+προσφορές έστειλες τον /); assert.equal(await p.locator('.sd-weeks li').count() >= 4, true); await fits('sends');
    assert.match(await p.innerText('.sd-gone'), /Διαγραμμένη προσφορά/); assert.equal(await p.locator('.sd-gone button').count(), 0);
    assert.equal(await p.locator('.sd-list b b').count(), 0); assert.match(await p.innerText('.sd-list button'), /<b>Μαρία<\/b> Δοκιμαστική[^]*178,56 €/);
    for(const b of await p.locator('#s-sends button:visible').all()) assert.ok((await b.boundingBox()).height >= 48, 'στόχος αφής');
    await p.click('.sd-list button'); await p.waitForSelector('#s-pdf.on'); await p.click('#navBack'); await p.waitForSelector('#s-sends.on');
    await p.click('#navBack'); await p.waitForSelector('#s-start.on');
    assert.equal(await p.evaluate(() => scrollY), at, 'άλλο σημείο στην αρχική'); assert.equal(await p.evaluate(() => document.activeElement.id), 'sendsOpen');
    // Απόρρητο: ολόκληρο το κείμενο. Διαγραφή με επιβεβαίωση μέσα στη σελίδα, μόνο του ίδιου λογαριασμού.
    p.on('dialog', d => { p.errors.push('dialog'); d.dismiss(); });
    const keys = () => p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ergolav.max.sent.')).length);
    await p.focus('#sendsOpen'); await p.keyboard.press('Enter'); await p.waitForSelector('#s-sends.on'); assert.equal(await p.isVisible('#sdInfo'), false);
    await p.click('[data-info]'); assert.match(await p.innerText('#sdInfo'), /Μετράμε μόνο όσα επιβεβαιώνεις[^]*Χωρίς στοιχεία πελάτη\. Δεν στέλνουμε τη μέτρηση στην ομάδα\.[^]*μέχρι να τη διαγράψεις\./);
    await p.click('[data-clear]'); assert.match(await p.innerText('#sdAsk'), /Οι προσφορές παραμένουν/); await fits('ask'); await p.click('[data-no]'); assert.equal(await keys(), 4);
    await p.click('[data-clear]'); await p.click('[data-yes]'); assert.match(await p.innerText('#sdInfo'), /Οι μετρήσεις διαγράφηκαν/); assert.equal(await keys(), 1);
    assert.match(await p.innerText('.sd-empty'), /Μόλις στείλεις μια προσφορά και πατήσεις «Ναι, το έστειλα», θα τη δεις εδώ/); assert.equal(await p.locator('.sd-weeks').count(), 0); await fits('empty');
    await p.click('[data-new]'); await p.waitForSelector('#s-start.on'); assert.equal(await line(), 'Καμία ακόμα αυτόν τον μήνα');
    // Μόλις πατήσει «Ναι, το έστειλα», ο αριθμός αλλάζει αμέσως. Με μία, χωρίς μπάρες.
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.click('#mic'); await p.waitForFunction(() => document.querySelector('#transcript').textContent.includes('μπαταρία')); await p.click('#ctaBtn');
    await p.waitForFunction(() => document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές'); await p.click('#ctaBtn'); await p.waitForSelector('#s-lines.on'); await p.click('#ctaBtn'); await p.waitForSelector('#s-pdf.on');
    await p.evaluate(() => Object.defineProperty(navigator, 'canShare', {value: () => false, configurable: true}));
    await p.waitForFunction(() => document.querySelector('#ctaBtn').textContent.startsWith('Στείλε') && !document.querySelector('#ctaBtn').disabled, null, {timeout: 20000});
    await p.click('#ctaBtn'); if(await p.isVisible('#ncSkip')) await p.click('#ncSkip');
    await p.waitForSelector('#sheet.on'); await p.click('[data-send=download]');
    await p.waitForSelector('#pilotConfirm:enabled'); await p.click('#pilotConfirm'); assert.match(await p.evaluate(() => document.querySelector('#sendsOpen small').textContent), /^1 προσφορά τον /);
    // Άλλος λογαριασμός στην ίδια συσκευή: ο δικός του αριθμός, τίποτα από τον προηγούμενο.
    await p.evaluate(u => { localStorage['test.uid'] = u; }, other); await p.goto('http://localhost:8710/max/?preview=play'); await p.waitForSelector('.screen.on');
    if(await p.isVisible('#playTech')) await p.click('#playTech'); if(await p.isVisible('#playBegin')) await p.click('#playBegin'); await p.waitForSelector('#s-start.on');
    await p.waitForFunction(() => /^1 προσφορά τον /.test(document.querySelector('#sendsOpen small').textContent)); await p.click('#sendsOpen');
    assert.match(await p.innerText('.sd-list'), /Διαγραμμένη προσφορά/); assert.doesNotMatch(await p.innerText('#s-sends'), /Μαρία|178,56/); assert.equal(await p.locator('.sd-weeks').count(), 0);
    assert.deepEqual(nets.filter(u => !/supabase\.co\/auth/.test(u)), [], 'κάτι στάλθηκε στο δίκτυο'); assert.deepEqual(p.errors, []);
    await p.close();
  }
  console.log('sends OK');
  // Χωρίς λογαριασμό: πρώτα ο ρόλος, μετά ο λογαριασμός. Καμία οθόνη της εφαρμογής δεν ανοίγει κλειδωμένη.
  for(const [w, h] of [[360, 780], [320, 680]]){
    const p = await open('max', '?preview=play', null, w, h, 'light');
    await p.waitForSelector('#s-roles.on');
    assert.equal(await p.isVisible('#navBack'), false);
    await p.click('#playFind');
    await p.waitForSelector('#s-wait.on');
    await p.click('#navBack');
    // Αίτημα χωρίς λογαριασμό: δεν μένει στην καρτέλα για όποιον συνδεθεί μετά, από όπου κι αν συνδεθεί.
    await p.click('#playFind'); await p.click('[data-trade="Υδραυλικός"]'); await p.click('[data-v="Διαρροή"]'); await p.click('#s-wait [data-next]');
    await p.fill('#fd-area', 'Παγκράτι'); await p.click('[data-v="Σπίτι"]'); await p.click('[data-v="Τις επόμενες μέρες"]'); await p.click('#s-wait [data-next]'); await p.click('#s-wait [data-next]');
    await p.fill('#fd-name', 'Μαρία'); await p.fill('#fd-phone', '6900000009'); await p.check('[data-ok]'); await p.click('#s-wait [data-next]'); await p.click('#s-wait [data-next]');
    await p.waitForSelector('.fd-track');
    assert.match(await p.evaluate(() => JSON.stringify(sessionStorage)), /6900000009/);
    for(const dir of ['app/', 'max/', 'max/?preview=play']){ await p.goto('http://localhost:8710/' + dir); assert.doesNotMatch(await p.evaluate(() => JSON.stringify(sessionStorage)), /6900000009|Μαρία/, dir); }
    // Αντιγραμμένη καρτέλα (ίδιο sessionStorage, χωρίς λογαριασμό): ούτε εκεί.
    await p.goto('http://localhost:8710/max/');
    await p.evaluate(() => { sessionStorage['ergolav.play.contact'] = '{"name":"Μαρία","phone":"6900000009"}'; });
    await p.goto('http://localhost:8710/max/?preview=play');
    await p.waitForSelector('#s-roles.on');
    assert.doesNotMatch(await p.evaluate(() => JSON.stringify(sessionStorage)), /6900000009|Μαρία/, 'αντίγραφο');
    await p.click('#playTech');
    await p.waitForSelector('#s-welcome.on');
    await p.click('#playBegin');
    await p.waitForSelector('#s-login.on');
    assert.equal(await p.isVisible('#pUp'), true);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if(shots && w === 360) await p.screenshot({path: path.join(shots, '00-login-light.png')});
    await p.click('#navBack');
    await p.waitForSelector('#s-roles.on');
    assert.deepEqual(p.errors, []);
    await p.close();
  }
  console.log('signed out OK');
  // Αλλού δεν φορτώνεται και δεν αλλάζει τίποτα.
  for(const [dir, query, user] of [['app', '?preview=play', team], ['max', '?preview=play', 'other@example.test'], ['max', '', team], ['max', '?pilot=1', team], ['app', '?preview=play', null], ['max', '', null]]){
    const p = await open(dir, query, user, 360, 780, 'light');
    await p.waitForSelector('.screen.on');
    await p.waitForTimeout(300);
    assert.equal(p.modules.some(m => m.includes('play-preview')), false, dir + query);
    assert.equal(await p.locator('html.play,#s-welcome,#s-wait,#playTech').count(), 0, dir + query);
    assert.deepEqual(p.errors, []);
    await p.close();
  }
  console.log('no leak OK');
} finally { await browser.close(); }
