// Όταν η εφαρμογή δεν ανοίγει (src/no-start.js): παλιό iPhone, παλιός browser, αρχείο που δεν κατέβηκε ή έχει λάθος. Ποτέ άδεια σελίδα.
// PLAYWRIGHT_MODULE=…/playwright/index.mjs node tests/no-start.mjs · χωρίς server, κανένα εξωτερικό αίτημα. NO_START_SHOTS=φάκελος για εικόνες.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {build} from '../tools/build-pages.mjs';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright'), SHOTS = process.env.NO_START_SHOTS;
const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'no-start-')), version: 'abc1234'}), O = 'https://ergolav.test';
const MIME = {js: 'text/javascript', html: 'text/html', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', woff2: 'font/woff2'};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.2 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 5.1; SM-G900F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/95.0.4638.74 Mobile Safari/537.36';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
if(SHOTS) fs.mkdirSync(SHOTS, {recursive: true});

/** at: «app» ή «max». old: λείπει ό,τι έλειπε πριν από το iOS 15.4. files: {τέλος διεύθυνσης: τι συμβαίνει στο αίτημα}. */
async function open(at, {ua, old = false, w = 360, files = {}} = {}){
  const c = await b.newContext({viewport: {width: w, height: 760}, locale: 'el-GR', serviceWorkers: 'block', ...(ua && {userAgent: ua})}), p = await c.newPage(); p.files = files;
  if(old) await p.addInitScript(() => { delete Array.prototype.at; delete Array.prototype.findLast; delete Object.hasOwn; delete window.structuredClone; });
  await c.route('**/*', async r => {
    const u = new URL(r.request().url()); if(u.origin !== O) return r.abort();
    const odd = Object.entries(p.files).find(([k]) => u.pathname.endsWith(k)); if(odd && await odd[1](r) !== 'ok') return;
    const f = path.join(out, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
    return fs.existsSync(f) ? r.fulfill({contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f)}) : r.fulfill({status: 404, body: ''});
  });
  await p.goto(O + at, {waitUntil: 'commit'});
  return p;
}
const BOX = '#noStart', shot = (p, name) => SHOTS && p.screenshot({path: path.join(SHOTS, name + '.png')});
const mail = async p => decodeURIComponent(await p.getAttribute(BOX + ' a', 'href')), wide = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
const quiet = async p => { await p.waitForSelector('.screen.on'); await p.waitForTimeout(1500); assert.equal(await p.locator(BOX).count(), 0); assert.equal(await p.isVisible('#app'), true); };
const broken = r => r.fulfill({contentType: 'text/javascript', body: 'export const PHONE = /(?<)/g;'});

await Promise.all([
  // Σημερινό κινητό: δεν φαίνεται ποτέ τίποτα.
  ...['/app/', '/max/', '/max/?preview=play'].map(async at => { const p = await open(at); await quiet(p); await p.context().close(); }),

  // Παλιό iPhone: τι να κάνει, αμέσως. Η υπόλοιπη εφαρμογή δεν φαίνεται, ακόμα κι αν ξεκινήσει.
  ...[360, 320].map(async w => {
    const p = await open('/max/?preview=play', {ua: IPHONE, old: true, w}); await p.waitForSelector(BOX);
    assert.match(await p.innerText(BOX), /Το iPhone θέλει ενημέρωση[^]*iOS 15\.4 ή νεότερο[^]*Ενημέρωση λογισμικού[^]*νεότερο κινητό[^]*myergolav@gmail\.com/); assert.equal(await p.locator(BOX + ' button').count(), 0);
    await p.waitForTimeout(1500); assert.equal(await p.isVisible('#app'), false); assert.equal(await wide(p), false); assert.match(await mail(p), /iPhone OS 15_2/); await shot(p, 'iphone-' + w); await p.context().close();
  }),
  (async () => { const p = await open('/app/', {ua: ANDROID, old: true}); await p.waitForSelector(BOX); assert.match(await p.innerText(BOX), /Ο browser είναι παλιός[^]*Ενημέρωσε το Chrome από το Google Play/); await shot(p, 'android'); await p.context().close(); })(),

  // Ένα αρχείο με σύνταξη που δεν ξέρει (όπως ήταν το lookbehind), ή που δεν κατέβηκε: το λέει γρήγορα, και το «Δοκίμασε ξανά» ανοίγει μόλις διορθωθεί.
  ...[['/src/rewrite-client.js', broken], ['/src/parse.js', r => r.abort()], ['/src/app.js', r => r.fulfill({status: 404, body: ''})]].map(async ([file, how]) => {
    const p = await open('/app/', {files: {[file]: how}}); await p.waitForSelector(BOX, {timeout: 6000});
    assert.match(await p.innerText(BOX), /Το ergolav δεν άνοιξε[^]*Έλεγξε το σήμα σου[^]*μένει σε αυτή τη συσκευή[^]*Δοκίμασε ξανά[^]*Αν συνεχίσει, γράψε μας/); assert.match(await mail(p), /Σταμάτησε στο: [\w-]+\.js/);
    if(file.includes('app')) await shot(p, 'failed'); p.files = {}; await p.click(BOX + ' button'); await quiet(p); await p.context().close();
  }),

  // Αργό δίκτυο χωρίς λάθος: μετά από 8″ το λέει, και φεύγει μόνο του μόλις ανοίξει.
  (async () => {
    let go; const gate = new Promise(ok => { go = ok; }), p = await open('/max/?preview=play', {files: {'/src/play-preview.js': async () => { await gate; return 'ok'; }}});
    await p.waitForTimeout(5000); assert.equal(await p.locator(BOX).count(), 0, 'όχι από την αρχή'); await p.waitForSelector(BOX, {timeout: 9000}); go(); await p.waitForSelector('.screen.on', {state: 'attached'}); await quiet(p); await p.context().close();
  })(),
]);
await b.close();
console.log('no-start OK');
