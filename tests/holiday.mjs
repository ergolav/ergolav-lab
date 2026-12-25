// Χριστουγεννιάτικο λογότυπο (src/holiday.js) στον browser: φαίνεται ως και τις 6/1, φεύγει μόνο του στις 7/1 και από σελίδα που έμεινε ανοιχτή,
// δεν σκεπάζει δικό του λογότυπο, και δεν μπαίνει στο PDF του πελάτη ούτε στο εικονίδιο της αρχικής οθόνης. Σβήνεται μαζί με το src/holiday.js.
// PLAYWRIGHT_MODULE=…/playwright/index.mjs node tests/holiday.mjs · χωρίς server, πλασματικά στοιχεία, κανένα εξωτερικό αίτημα.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {build} from '../tools/build-pages.mjs';
import {emailHash} from '../src/team.js';
import {SUPABASE_URL} from '../src/config.js';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'holiday-')), version: 'abc1234'}), O = 'https://ergolav.test', ref = new URL(SUPABASE_URL).hostname.split('.')[0];
const XMAS = '2026-12-25T18:00:00+02:00', LAST = '2027-01-06T23:59:30+02:00', AFTER = '2027-01-07T00:00:30+02:00';
const user = {id: '00000000-0000-4000-8000-0000000000b1', aud: 'authenticated', role: 'authenticated', email: 'team@example.test', app_metadata: {provider: 'email'}, user_metadata: {}, identities: []}, hash = await emailHash(user.email);
const MIME = {js: 'text/javascript', mjs: 'text/javascript', html: 'text/html', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2'};
const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const biz = logo => ({'ergolav.profile': JSON.stringify({name: 'Παπαδόπουλος Υδραυλικά', trade: 'Υδραυλικός', phone: '6900000000', ...(logo && {logo: 'aaaaaaaa'})}), ...(logo && {'ergolav.logos': JSON.stringify({aaaaaaaa: {url: DOT, at: 1}})})});
const b = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), errors = [];

/** Μια συσκευή, με το ρολόι της στο when. login: συνδεδεμένος. device: ό,τι έχει ήδη στη μνήμη της. */
async function phone(where, when, {login = true, device = {}, w = 360} = {}){
  const c = await b.newContext({viewport: {width: w, height: 760}, locale: 'el-GR', timezoneId: 'Europe/Athens', serviceWorkers: 'block'}), p = await c.newPage(), now = Math.floor(Date.parse(when) / 1000), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  p.on('pageerror', e => errors.push(e.message));
  await p.clock.setFixedTime(new Date(when));
  const token = `${b64({alg: 'HS256', typ: 'JWT'})}.${b64({sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 864e4})}.x`;
  const store = {...device, ...(login && {[`sb-${ref}-auth-token`]: JSON.stringify({access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 864e4, expires_at: now + 864e4, user})})};
  await p.addInitScript(o => { window.SpeechRecognition = window.webkitSpeechRecognition = undefined; for(const [k, v] of Object.entries(o)) if(localStorage.getItem(k) === null) localStorage.setItem(k, v); }, store);
  await c.route('**/*', r => {
    const u = new URL(r.request().url()), headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'};
    if(u.origin === O){
      const f = path.join(out, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
      if(!fs.existsSync(f)){ errors.push('λείπει ' + u.pathname); return r.fulfill({status: 404, body: ''}); }
      const body = f.endsWith('src/config.js') ? fs.readFileSync(f, 'utf8').replace('TEAM_EMAIL_HASHES = [', `TEAM_EMAIL_HASHES = ['${hash}',`) : fs.readFileSync(f);
      return r.fulfill({status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body});
    }
    if(!u.hostname.endsWith('.supabase.co')) return r.abort();
    const body = u.pathname.endsWith('/user') ? user : u.pathname.endsWith('job_sync') ? {member: true, mine: [], near: []} : u.pathname.endsWith('/job_testers') ? [{user_id: user.id}] : [];
    return r.fulfill({status: 200, contentType: 'application/json', headers, body: JSON.stringify(body)});
  });
  await p.goto(O + where); await p.waitForSelector('.screen.on');
  return p;
}
/** Τι βλέπει: head = το τετραγωνάκι της κεφαλίδας, big = το μεγάλο λογότυπο, tab = εικονίδιο καρτέλας, home = εικονίδιο αρχικής οθόνης. */
async function look(p){
  await p.waitForFunction(() => { const i = document.querySelector('#brandLogo img'); return !i || i.complete; });
  return p.evaluate(() => {
    const box = document.querySelector('#brandLogo'), img = box.querySelector('img'), big = document.querySelector('.screen.on .lg-logo'), href = q => document.querySelector(q).getAttribute('href');
    return {head: !box.checkVisibility() ? '' : !img ? box.textContent : img.naturalWidth ? img.getAttribute('src').slice(0, 30) : 'δεν φόρτωσε', big: big ? getComputedStyle(big).backgroundImage.match(/icons\/([\w-]+)\.png/)[1] : '',
      tab: href('link[rel=icon]'), home: href('link[rel=apple-touch-icon]'), wide: document.documentElement.scrollWidth > innerWidth};
  });
}
const NEW = '/max/?preview=play', MARK = 'icons/holiday-mark.png', home = 'icons/apple-touch-icon.png';
const on = {head: MARK, big: '', tab: MARK, home, wide: false}, off = {head: '', big: '', tab: 'icons/icon-192.png', home, wide: false};

await Promise.all([
  ...[360, 320].map(async w => {
    let p = await phone(NEW, XMAS, {login: false, w});
    assert.deepEqual(await look(p), on, 'πριν από τη σύνδεση, πρώτη οθόνη');
    await p.click('#playTech'); await p.waitForSelector('#s-welcome.on');
    assert.deepEqual(await look(p), {...on, head: '', big: 'holiday-logo'}, 'όπου υπάρχει το μεγάλο, όχι και δεύτερο στην κεφαλίδα');
    p = await phone('/app/', XMAS, {login: false, w}); await p.waitForSelector('#s-login.on');
    assert.deepEqual(await look(p), {...on, head: '', big: 'holiday-logo'}, 'σύνδεση στο /app/');
    for(const where of [NEW, '/app/', '/max/']) assert.deepEqual(await look(await phone(where, XMAS, {device: biz(), w})), on, 'με στοιχεία επιχείρησης, στη θέση των αρχικών: ' + where);
    assert.deepEqual(await look(await phone(NEW, XMAS, {w})), on, 'χωρίς στοιχεία επιχείρησης');
    assert.deepEqual(await look(await phone(NEW, XMAS, {device: biz(true), w})), {...on, head: DOT.slice(0, 30)}, 'το δικό του λογότυπο μένει');
  }),
  (async () => {
    const p = await phone(NEW, LAST, {device: biz()});
    assert.deepEqual(await look(p), on, '6/1 στις 23:59');
    await p.clock.setFixedTime(new Date(AFTER)); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.deepEqual(await look(p), {...off, head: 'ΠΥ'}, 'η ίδια σελίδα, ανοιχτή από χθες: γύρισε το κανονικό');
  })(),
  (async () => {
    assert.deepEqual(await look(await phone(NEW, AFTER, {device: biz()})), {...off, head: 'ΠΥ'}, '7/1: τα αρχικά, όπως πριν');
    assert.deepEqual(await look(await phone(NEW, AFTER, {login: false})), off, '7/1 χωρίς σύνδεση: σκέτο «ergolav», όπως πριν');
    const p = await phone('/app/', AFTER, {login: false}); await p.waitForSelector('#s-login.on');
    assert.deepEqual(await look(p), {...off, big: 'apple-touch-icon'}, '7/1 σύνδεση: το κανονικό λογότυπο');
  })(),
  (async () => {
    const p = await phone('/app/', XMAS, {device: biz()});
    await p.click('#mic'); await p.waitForFunction(() => document.getElementById('transcript').contentEditable === 'true');
    await p.locator('#transcript').fill('2 μπαταρίες νιπτήρα, εργασία 80 ευρώ'); await p.click('#ctaBtn'); await p.waitForSelector('#s-lines.on'); await p.click('#ctaBtn'); await p.waitForSelector('#s-pdf.on');
    await p.waitForSelector('#pdf .pdf-head .logo');
    assert.deepEqual(await p.evaluate(() => [document.querySelector('#pdf .pdf-head .logo').textContent, /holiday/.test(document.querySelector('#pdf').innerHTML), document.querySelector('#brandLogo img')?.getAttribute('src')]),
      ['ΠΥ', false, MARK], 'στο PDF του πελάτη τα αρχικά του τεχνικού, όχι το χριστουγεννιάτικο');
  })(),
]);
await b.close(); fs.rmSync(out, {recursive: true, force: true});
assert.deepEqual(errors, []);
console.log('holiday OK');
