// Το χαρτί της προσφοράς στη νέα έκδοση: λογότυπο χωρίς παραμόρφωση, υπογραφή που είναι υπογραφή και χωρά στο χαρτί, και ο σωστός πελάτης όταν το
// όνομα υπάρχει ήδη. Εκτέλεση από τη ρίζα, χρειάζεται playwright. Πλασματικά στοιχεία, κανένα εξωτερικό αίτημα. PLAY_SHOTS=φάκελος → εικόνες και PDF.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {build} from '../tools/build-pages.mjs';
import {emailHash} from '../src/team.js';
import {SUPABASE_URL} from '../src/config.js';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const user = 'paper@example.test', hash = await emailHash(user), ref = new URL(SUPABASE_URL).hostname.split('.')[0], ORIGIN = 'http://localhost:8711', shots = process.env.PLAY_SHOTS;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-')), out = build({out: path.join(tmp, 'site'), version: 'abc1234'}), browser = await chromium.launch();
if(shots) fs.mkdirSync(shots, {recursive: true});

async function phone(w, h, colorScheme, where = 'max'){
  const p = await browser.newPage({viewport: {width: w, height: h}, hasTouch: true, serviceWorkers: 'block', colorScheme, deviceScaleFactor: shots ? 2 : 1, locale: 'el-GR'});
  p.setDefaultTimeout(6000); p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
  p.shot = n => shots && p.screenshot({path: path.join(shots, `${w}-${n}.png`)});
  await p.route('**/*', r => {
    const u = new URL(r.request().url()), f = path.join(out, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
    if(u.origin !== ORIGIN) return /^(data|blob):/.test(u.href) ? r.continue() : r.fulfill({status: 503, headers: {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}, contentType: 'application/json', body: '{}'});
    if(!f.startsWith(out + path.sep) || !fs.existsSync(f)) return r.abort();
    return f.endsWith('config.js') ? r.fulfill({contentType: 'text/javascript', body: fs.readFileSync(f, 'utf8').replace('TEAM_EMAIL_HASHES = [', `TEAM_EMAIL_HASHES = ['${hash}',`).replace(/, REQUEST\w*_ENABLED: true/g, '')}) : r.fulfill({path: f});
  });
  await p.addInitScript(({ref, user, where}) => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    localStorage.setItem('sb-' + ref + '-auth-token', JSON.stringify({refresh_token: 'fixture', access_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: sessionStorage['test.uid'] || '00000000-0000-4000-8000-000000000001', email: where === 'max' ? user : 'public@example.test'}}));
  }, {ref, user, where});
  p.home = ORIGIN + (where === 'max' ? '/max/?preview=play' : '/app/');
  await p.goto(p.home);
  if(where === 'max'){ await p.click('#playTech'); await p.click('#playBegin'); }
  await p.waitForSelector('#s-profile.on');
  await p.fill('#pfName', 'Τεχνική Δοκιμή Παπαδάκης'); await p.fill('#pfTrade', 'Υδραυλικός'); await p.fill('#pfPhone', '6900000000'); if(await p.isVisible('#pfCity')) await p.fill('#pfCity', 'Αθήνα');
  return p;
}
/** Λογότυπο με γνωστό σχήμα: κύκλος στη μέση, για να φαίνεται με το μάτι αν τεντώθηκε. */
const picture = async (p, w, h) => { const b = await p.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), r = Math.min(w, h) / 2;
  x.fillStyle = '#1b5cff'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffd400'; x.beginPath(); x.arc(w / 2, h / 2, r * .8, 0, 7); x.fill(); return c.toDataURL('image/png').split(',')[1]; }, [w, h]); return {name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(b, 'base64')}; };
/** Γράφει μια δουλειά και φτάνει στο κουμπί που φτιάχνει το PDF. */
async function lines(p, client, {tel = '', address = ''} = {}){
  await p.waitForSelector('#s-start.on'); await p.fill('#client', client);
  if(tel || address){ if(!await p.isVisible('#clientPhone')) await p.click('#playClient summary'); await p.fill('#clientPhone', tel); await p.fill('#clientAddress', address); }
  await p.click('#mic'); await p.waitForFunction(() => document.getElementById('transcript').contentEditable === 'true');
  await p.locator('#transcript').fill('Μία μπαταρία νιπτήρα εργασία 80 ευρώ'); await p.click('#ctaBtn'); await p.waitForSelector('#s-lines.on'); await p.click('#ctaBtn');
}
const again = async p => { await p.goto(ORIGIN + '/max/?preview=play'); await p.waitForSelector('#s-start.on'); };
const cards = p => p.evaluate(() => JSON.parse(localStorage['ergolav.clients'] || '[]')), last = p => p.evaluate(() => JSON.parse(localStorage['ergolav.quotes'])[0]);
const wide = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);

async function run([w, h, scheme]){
  const p = await phone(w, h, scheme);
  await p.setInputFiles('#pfLogoInput', await picture(p, 800, 160)); await p.waitForSelector('#pfLogoPreview img'); await p.click('#pfSave');
  // Πρώτη φορά αυτό το όνομα: καμία ερώτηση.
  await lines(p, 'Γιώργος', {address: 'Οδός Δοκιμής 1'}); await p.waitForSelector('#s-pdf.on');
  const logo = () => p.locator('#pdf .pdf-head .logo img').first().evaluate(async i => { await i.decode(); const r = i.getBoundingClientRect(); return {w: r.width, h: r.height, shape: r.width / r.height, real: i.naturalWidth / i.naturalHeight}; });
  let l = await logo(); assert.ok(Math.abs(l.shape / l.real - 1) < .03 && l.w > 80 && l.w <= 120, 'πλατύ λογότυπο ' + JSON.stringify(l)); assert.equal(await wide(p), false); await p.shot('logo-wide');
  // Το αληθινό αρχείο PDF, όπως φεύγει στον πελάτη.
  const pdf = async name => { const b = await p.evaluate(async () => { const {makePdf} = await import('/max/src/share.js'), f = await makePdf(document.getElementById('pdf'), 'x.pdf'), a = new Uint8Array(await f.arrayBuffer()); let s = ''; for(let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); }); const f = Buffer.from(b, 'base64'); assert.equal(f.subarray(0, 4).toString(), '%PDF'); if(shots) fs.writeFileSync(path.join(shots, `${w}-${name}.pdf`), f); };
  // Υπογραφή: η τελεία δεν περνά, η κανονική περνά και χωρά στο χαρτί.
  await p.click('#signOpen'); await p.fill('#signName', 'Γιώργος Δοκιμαστικός'); const b = await p.locator('#signCanvas').boundingBox();
  await p.mouse.click(b.x + 80, b.y + 60); await p.click('#signSave'); assert.match(await p.innerText('#signErr'), /μόνο ένα σημάδι/); assert.equal(await p.isVisible('#signPad'), true); assert.equal((await last(p)).signature, undefined); await p.shot('dot');
  await p.click('#signClear'); assert.equal(await p.isVisible('#signErr'), false); await p.click('#signSave'); assert.match(await p.innerText('#signErr'), /δεν έχει υπογράψει ακόμα/);
  await p.mouse.move(b.x + 6, b.y + 60); await p.mouse.down(); for(let i = 0; i <= 60; i++) await p.mouse.move(b.x + 6 + i * (b.width - 14) / 60, b.y + 60 + Math.sin(i / 3) * 30); await p.mouse.up();
  await p.click('#signSave'); await p.waitForSelector('#signPad', {state: 'hidden'}); assert.ok((await last(p)).signature?.png);
  const fit = await p.evaluate(() => { const s = document.querySelector('#pdf .sig').getBoundingClientRect(), d = document.querySelector('#pdf').getBoundingClientRect(); return {in: s.left >= d.left && s.right <= d.right, w: s.width}; });
  assert.ok(fit.in && fit.w > 60, 'η υπογραφή στο χαρτί ' + JSON.stringify(fit)); assert.equal(await wide(p), false, 'η σελίδα δεν κουνιέται στο πλάι'); await p.locator('#pdf .sig').first().scrollIntoViewIfNeeded(); await p.shot('signed'); await pdf('wide');

  // Ίδιο όνομα, τίποτα άλλο: ρωτά. Κλείσιμο χωρίς απάντηση = δεν βγαίνει προσφορά.
  const [one] = await cards(p); await again(p); await lines(p, 'γιωργος'); await p.waitForSelector('#sameAsk[open]');
  assert.match(await p.innerText('#sameAsk'), /Έχεις ήδη πελάτη «Γιώργος»\. Είναι ο ίδιος;[^]*Ναι, ο ίδιος[^]*Οδός Δοκιμής 1[^]*Όχι, είναι άλλος/); await p.shot('same');
  for(const x of await p.locator('#sameAsk button').all()) assert.ok((await x.boundingBox()).height >= 48);
  await p.keyboard.press('Escape'); await p.waitForSelector('#sameAsk', {state: 'hidden'}); assert.equal(await p.locator('#s-lines.on').count(), 1); assert.equal(await p.evaluate(() => JSON.parse(localStorage['ergolav.quotes']).length), 1);
  await p.click('#ctaBtn'); await p.click('#sameNo'); await p.waitForSelector('#s-pdf.on');
  let all = await cards(p), two = all.find(c => c.id !== one.id); assert.equal(all.length, 2); assert.equal(all.find(c => c.id === one.id).address, 'Οδός Δοκιμής 1'); assert.equal((await last(p)).client_id, two.id); assert.equal((await last(p)).client_address, undefined, 'η διεύθυνση του άλλου δεν μπήκε στην προσφορά');
  // Τώρα υπάρχουν δύο: δείχνει και τους δύο, και κρατά αυτόν που διάλεξε. Η ίδια προσφορά δεν ξαναρωτά.
  await again(p); await lines(p, 'Γιώργος'); await p.waitForSelector('#sameAsk[open]'); assert.equal(await p.locator('[data-same]').count(), 2); await p.shot('same-two');
  await p.click(`[data-same="${one.id}"]`); await p.waitForSelector('#s-pdf.on'); assert.deepEqual([(await last(p)).client_id, (await last(p)).client_address, (await cards(p)).length], [one.id, 'Οδός Δοκιμής 1', 2]);
  // Τον διάλεξε από τις προτάσεις, ή έγραψε ίδια διεύθυνση ή νέο τηλέφωνο με νέο όνομα: καμία ερώτηση.
  await again(p); await p.locator('#client').pressSequentially('Γιώρ'); await p.click(`#clientSug [data-id="${one.id}"]`); const full = await p.inputValue('#client');
  await p.click('#mic'); await p.waitForFunction(() => document.getElementById('transcript').contentEditable === 'true'); await p.locator('#transcript').fill('Μία μπαταρία νιπτήρα εργασία 80 ευρώ'); await p.click('#ctaBtn'); await p.waitForSelector('#s-lines.on'); await p.click('#ctaBtn'); await p.waitForSelector('#s-pdf.on');
  assert.deepEqual([full, (await last(p)).client_id, (await cards(p)).length], ['Γιώργος', one.id, 2]);
  assert.deepEqual(p.errors, []); await p.close();
  console.log('paper', w, 'OK');
}
/** Ψηλό λογότυπο: δεν ξεχειλίζει στον τίτλο. */
async function tall(){
  const p = await phone(360, 780, 'light'); await p.setInputFiles('#pfLogoInput', await picture(p, 150, 500)); await p.waitForSelector('#pfLogoPreview img'); await p.click('#pfSave'); await lines(p, 'Μαρία'); await p.waitForSelector('#s-pdf.on');
  const r = await p.locator('#pdf .pdf-head .logo img').first().evaluate(async i => { await i.decode(); const a = i.getBoundingClientRect(), h = document.querySelector('#pdf .pdf-head').getBoundingClientRect(); return {shape: a.width / a.height, real: i.naturalWidth / i.naturalHeight, in: a.bottom <= h.bottom, h: a.height}; });
  assert.ok(Math.abs(r.shape / r.real - 1) < .05 && r.in && r.h <= 52, 'ψηλό λογότυπο ' + JSON.stringify(r)); await p.shot('logo-tall');
  if(shots){ const b = await p.evaluate(async () => { const {makePdf} = await import('/max/src/share.js'), a = new Uint8Array(await (await makePdf(document.getElementById('pdf'), 'x.pdf')).arrayBuffer()); let s = ''; for(let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); }); fs.writeFileSync(path.join(shots, '360-tall.pdf'), Buffer.from(b, 'base64')); }
  assert.deepEqual(p.errors, []); await p.close(); console.log('tall OK');
}
/** Κλείνει η εφαρμογή στη μέση: η αρχική προσφέρει τη μισή προσφορά, με ποσότητες και τιμές. Μετά το PDF δεν ξαναβγαίνει. */
async function half(where){
  const p = await phone(where === 'max' ? 360 : 320, 740, where === 'max' ? 'light' : 'dark', where), again = async () => { await p.goto(p.home); if(await p.locator('#playTech:visible').count()) await p.click('#playTech'); await p.waitForSelector('#s-start.on'); };
  await p.click('#pfSave'); await p.waitForSelector('#s-start.on'); assert.equal(await p.isVisible('#workBox'), false);
  await p.fill('#client', 'Μαρία Δοκιμή'); await p.click('#mic'); await p.waitForFunction(() => document.getElementById('transcript').contentEditable === 'true'); await p.locator('#transcript').fill('δύο μπαταρίες νιπτήρα και πέντε πρίζες');
  await again(); await p.waitForSelector('#workBox:not([hidden])'); assert.match(await p.innerText('#workText'), /Μαρία Δοκιμή: δύο μπαταρίες νιπτήρα και πέντε πρίζες/); assert.equal(await wide(p), false); await p.shot('work-' + where);
  for(const b of await p.locator('#workBox button').all()) assert.ok((await b.boundingBox()).height >= 48);
  await p.click('#workGo'); await p.waitForSelector('#s-listen.on'); assert.match(await p.innerText('#transcript'), /πέντε πρίζες/); await p.click('#ctaBtn'); await p.waitForSelector('#s-lines.on');
  // Αλλάζει τιμή και ποσότητα, και η εφαρμογή κλείνει.
  await p.locator('.ln').first().locator('button:has-text("Ακριβή")').first().click(); await p.locator('.ln').nth(1).locator('button:text-is("+")').first().click(); const total = () => p.locator('#totals .big .num').textContent(), was = await total();
  await again(); await p.click('#workGo'); await p.waitForSelector('#s-lines.on'); assert.equal(await total(), was, 'ίδιο σύνολο'); assert.equal(await p.inputValue('#client'), 'Μαρία Δοκιμή'); assert.equal(await p.locator('.ln').count(), 2);
  await p.locator('.ln').first().locator('button:has-text("Οικονομική")').first().click(); assert.notEqual(await total(), was, 'οι επιλογές δουλεύουν ακόμα');
  // Άλλος λογαριασμός στην ίδια συσκευή δεν τη βλέπει.
  const swap = to => p.evaluate(to => { sessionStorage.setItem('test.uid', to); }, to); await swap('00000000-0000-4000-8000-000000000002'); await p.goto(p.home); await p.waitForTimeout(900); assert.equal(await p.isVisible('#workBox'), false, 'άλλος λογαριασμός'); await swap('');
  await again(); await p.click('#workGo'); await p.waitForSelector('#s-lines.on'); await p.click('#ctaBtn'); await p.waitForSelector('#s-pdf.on'); await again(); assert.equal(await p.isVisible('#workBox'), false, 'έγινε PDF: δεν ξαναβγαίνει');
  await p.click('#mic'); await p.waitForFunction(() => document.getElementById('transcript').contentEditable === 'true'); await p.locator('#transcript').fill('τρεις πρίζες'); await again(); await p.click('#workDrop'); assert.equal(await p.isVisible('#workBox'), false); await again(); assert.equal(await p.isVisible('#workBox'), false, 'σβήστηκε');
  assert.deepEqual(p.errors, []); await p.close(); console.log('half', where, 'OK');
}
try { await Promise.all([half('max'), half('app'), run([360, 780, 'light']), run([320, 680, 'dark']), tall()]); } finally { await browser.close(); fs.rmSync(tmp, {recursive: true, force: true}); }
