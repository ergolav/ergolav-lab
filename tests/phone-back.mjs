// Το «πίσω» του κινητού (src/phone-back.js) στην έκδοση της ομάδας (/max/), στο pilot και στη δημόσια (/app/): κάθε οθόνη και κάθε παράθυρο.
// Κάθε πάτημα γυρίζει ακριβώς ένα βήμα, και από την πρώτη οθόνη βγαίνει με το πρώτο. Η προεπισκόπηση: PLAY_ONLY=back node tests/play-live.mjs.
// Εκτέλεση από τη ρίζα, χρειάζεται playwright και Chromium. Τοπικό build, πλασματικά στοιχεία, κανένα εξωτερικό αίτημα.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {build} from '../tools/build-pages.mjs';
import {emailHash} from '../src/team.js';
import {SUPABASE_URL} from '../src/config.js';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const team = 'tech@example.test', hash = await emailHash(team), ref = new URL(SUPABASE_URL).hostname.split('.')[0], ORIGIN = 'http://localhost:8712';
const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'back-')), version: 'abc1234'});
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined});

const DAY = 864e5, NOW = Date.now(), today = new Date(NOW).toLocaleDateString('en-CA'), profile = {name: 'Νίκος', trade: 'Υδραυλικός', phone: '6900000001'};
const C = n => `${n}`.repeat(8) + `-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-` + `${n}`.repeat(12), L = n => 'aaaaaaaa-1111-4111-8111-00000000000' + n, old = {created: NOW - 9 * DAY, updated: NOW - 9 * DAY};
const quote = (no, o) => ({id: 'bbbbbbbb-0000-4000-8000-00000000000' + no, no, at: NOW - DAY, updated: NOW - DAY, title: 'Δουλειά ' + no, client: 'Πελάτης ' + no, rows: [{name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 18000}],
  sum: {mat: 18000, lab: 5000, net: 23000, vat: 5520, total: 28520}, vatRate: 24, profile, scheduled_date: today, duration_days: 1, status: 'sent', ...o});
const DATA = {'ergolav.profile': profile, 'ergolav.quoteNo': 2,
  'ergolav.clients': [1, 2].map(n => ({id: C(n), name: 'Πελάτης ' + n, address: 'Ολύμπου 15', area: 'Αθήνα', ...old})),
  'ergolav.locations': [{id: L(1), client_id: C(1), label: 'Σπίτι', address_text: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι', lat: 38.0213, lng: 23.7998, geo_status: 'confirmed', ...old}],
  'ergolav.quotes': [quote(1, {client_id: C(1), location_id: L(1), scheduled_time: '13:00'}), quote(2, {client_id: C(2)})],
  'ergolav.workArea': {'': {city: 'athens', shop: {address: 'Κύπρου 7', area: 'Χαλάνδρι', lat: 38.0251, lng: 23.8012}}}};

async function open(url, user){
  const p = await browser.newPage({viewport: {width: 360, height: 780}, hasTouch: true, serviceWorkers: 'block', locale: 'el-GR'});
  p.setDefaultTimeout(5000);
  p.errors = [];
  p.on('pageerror', e => { if(!/localStorage/.test(e.message)) p.errors.push(e.message); });
  p.on('dialog', d => d.accept());
  await p.route('**/*', route => {
    const u = new URL(route.request().url());
    if(u.origin !== ORIGIN) return route.fulfill({status: 503, headers: {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}, contentType: 'application/json', body: '{}'});
    if(u.pathname === '/prev') return route.fulfill({contentType: 'text/html', body: '<title>prev</title>'});
    const f = path.join(out, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
    if(!f.startsWith(out + path.sep) || !fs.existsSync(f)) return route.abort();
    if(f.endsWith('config.js')) return route.fulfill({contentType: 'text/javascript', body: fs.readFileSync(f, 'utf8').replace('TEAM_EMAIL_HASHES = [', `TEAM_EMAIL_HASHES = ['${hash}',`)});
    return route.fulfill({path: f});
  });
  await p.addInitScript(({ref, user, data}) => {
    window.SpeechRecognition = class {
      start(){ setTimeout(() => this.onresult?.({results: [Object.assign([{transcript: 'Μία λεκάνη και τρεις πρίζες, εργασία 80 ευρώ'}], {isFinal: true})]}), 50); }
      stop(){ setTimeout(() => this.onend?.(), 10); }
      abort(){ this.stop(); }
    };
    Object.defineProperty(navigator, 'canShare', {value: () => false});
    if(location.pathname === '/prev' || localStorage['test.seeded']) return;
    for(const [k, v] of Object.entries({...data, 'test.seeded': 1})) localStorage[k] = JSON.stringify(v);
    if(user) localStorage['sb-' + ref + '-auth-token'] = JSON.stringify({refresh_token: 'fixture', access_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: '00000000-0000-4000-8000-000000000001', email: user}});
  }, {ref, user, data: DATA});
  await p.goto(ORIGIN + '/prev');
  await p.goto(ORIGIN + url);
  await p.waitForSelector('.screen.on');
  return p;
}

const at = p => p.evaluate(() => {
  if(location.pathname === '/prev') return 'έξω';
  const o = [...document.querySelectorAll('dialog[open]')].pop() || document.querySelector('.sheet.on') || ['signPad', 'mapFix', 'cityAsk'].map(id => document.getElementById(id)).find(e => e && !e.hidden);
  const s = document.querySelector('.screen.on')?.id, on = id => s === 's-map' && document.getElementById(id)?.getAttribute('aria-pressed') === 'true' ? ' ' + id : '';
  return s + on('mapFull') + on('mapShowAll') + (s === 's-login' ? ' ' + [...document.querySelectorAll('#s-login h1')].find(e => e.getClientRects().length)?.textContent : '') + (o ? ' ' + o.id : '');
}).catch(() => '');
async function until(p, want, how){
  let now;
  for(let i = 0; i < 80; i++){ now = await at(p); if(now === want) break; await p.waitForTimeout(50); }
  await p.waitForTimeout(120);      // και δεν φεύγει από εκεί
  now = await at(p);
  assert.equal(now, want, `${p.name}: ${how}`);
}
const BACK = 'πίσω', CLOSE = 'κλείσιμο';
/** steps: [κουμπί, πού βγάζει] · BACK = «πίσω» του κινητού · [κουμπί, CLOSE] = γυρίζει με δικό της κουμπί · [κουμπί, CLOSE, πού] = και στη θέση της ανοίγει άλλη ·
 *  [BACK, πού] = «πίσω» ως εκεί με ένα πάτημα · [κουμπί] = μένει εδώ. */
async function walk(name, url, user, steps){
  const p = await open(url, user), way = [await at(p)];
  p.name = name;
  for(const step of steps){
    const [what, to, next] = [step].flat(), how = `${way.join(' → ')}, ${what}`;
    if(what === BACK) await p.goBack();
    else {
      if(way.at(-1) === 's-pdf') await p.waitForTimeout(750);      // η εφαρμογή αγνοεί πάτημα < 0,7″ μετά την προεπισκόπηση
      await p.locator(what).first().tap().catch(() => assert.fail(`${name}: δεν πατιέται, ${how}`));
    }
    if(what === BACK && to) way.length = way.lastIndexOf(to) + 1;
    else {
      if(what === BACK || to === CLOSE) way.pop();
      if(next || (to && to !== CLOSE)) way.push(next || to);
    }
    await until(p, way.at(-1), how);
  }
  // Όσα βήματα μένουν, τόσα πατήματα ακριβώς, και μετά έξω.
  while(way.length){ await p.goBack(); way.pop(); await until(p, way.at(-1) || 'έξω', 'μέχρι έξω, ' + way.join(' → ')); }
  assert.deepEqual(p.errors, [], name);
  await p.close();
  console.log('phone-back ' + name + ' OK');
}
const text = (root, t) => `${root} button:has-text("${t}")`, tech = ['#roleTech', 's-start'];

try {
  const done = await Promise.allSettled([
    walk('πελάτες και προσφορά', '/max/', team, [tech, ['#clientsOpen', 's-clients'], [text('#s-clients', 'Πελάτης 1'), 's-client'], [text('#s-client', 'Πλοήγηση'), 's-client goAsk'], BACK,
      [text('#s-client', 'Διόρθωση στον χάρτη'), 's-client mapFix'], BACK, [text('#s-client', 'Διόρθωση στον χάρτη'), 's-client mapFix'], ['[data-fix-cancel]', CLOSE],
      [text('#s-client', 'Αρ. 1'), 's-pdf'], ['#signOpen', 's-pdf signPad'], BACK, ['#signOpen', 's-pdf signPad'], ['#signCancel', CLOSE], ['#ctaBtn', 's-pdf sheet'], BACK, ['#ctaBtn', 's-pdf sheet'], ['[data-send="download"]', CLOSE, 's-done']]),
    walk('ημερολόγιο', '/max/', team, [tech, ['#historyOpen', 's-history'], [text('#s-history', 'Ημερομηνία'), 's-history calSheet'], BACK, [text('#s-history', 'Κατάσταση'), 's-history calSheet'], [text('#calSheet', 'Άκυρο'), CLOSE],
      ['.q-open:visible', 's-pdf'], ['#acctBtn', 's-account'], ['#brand', 's-profile'], ['#pfRules', 's-rules'], BACK, BACK, BACK, ['#histBack', CLOSE], BACK, ['#quotesOpen', 's-history'], ['.q-open:visible', 's-pdf'], BACK, BACK, ['#statsOpen', 's-history']]),
    walk('χάρτης και ομάδα', '/max/', team, [tech, ['#mapOpen', 's-map'], ['#mapGear', 's-map mapSheet'], BACK, ['#mapFull', 's-map mapFull'], BACK, ['#mapGear', 's-map mapSheet'], ['#mapSheet [data-close]', CLOSE], BACK,
      ['#jobsOpen', 's-jobs'], BACK, ['#contactOpen', 's-contact'], BACK, ['#clubOpen', 's-club'], BACK, ['#networkOpen', 's-network'], ['#navBack', CLOSE], BACK, ['#roleFind', 's-requester'], ['#acctBtn', 's-account'], BACK]),
    // Με αριθμό προσφοράς, το «πίσω» από το κείμενο ανοίγει νέα προσφορά: η σελίδα ξεκινά από την αρχή, όπως με το ‹.
    walk('νέα προσφορά και ανάλυση', '/max/', team, [tech, ['#mic', 's-listen'], ['#ctaBtn'], ['#ctaBtn:has-text("Βγάλε τιμές")', 's-lines'], ['#ctaBtn:has-text("φτιάξε")', 's-pdf'], ['#anOpen', 's-analysis'], ['.an-change', 's-analysis botDialog'], BACK,
      ['.an-change', 's-analysis botDialog'], ['#botDialog button:has-text("×")', CLOSE], BACK, ['#anOpen', 's-analysis'], ['#anBack', CLOSE], BACK, BACK, [BACK, 's-roles']]),
    walk('δημόσια', '/app/', 'x@example.test', [['#brand', 's-profile'], BACK, ['#acctBtn', 's-account'], BACK, ['#mic', 's-listen'], BACK, ['#mic', 's-listen'], ['#ctaBtn'], ['#ctaBtn:has-text("Βγάλε τιμές")', 's-lines'], ['#ctaBtn:has-text("φτιάξε")', 's-pdf'], ['#ctaBtn', 's-pdf sheet']]),
    walk('pilot', '/max/?pilot=1', team, [['#quotesOpen', 's-history'], BACK, ['#clientsOpen', 's-clients'], BACK, ['#mic', 's-listen'], BACK, ['#acctBtn', 's-account'], ['#navBack', CLOSE]]),
    walk('δημόσια χωρίς σύνδεση', '/app/', null, [['#inForgot', 's-login Ξέχασα τον κωδικό'], BACK, ['#inForgot', 's-login Ξέχασα τον κωδικό'], ['#navBack', CLOSE]])
  ]);
  const bad = done.filter(r => r.status === 'rejected');
  if(bad.length) throw new Error(bad.map(r => r.reason.message.split('\n')[0]).join('\n'));
  console.log('phone-back OK');
} finally {
  await browser.close();
}
