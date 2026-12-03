// Monitoring (στόχος 15): το φίλτρο αφαιρεί ονόματα, τηλέφωνα και διευθύνσεις πριν φύγει οτιδήποτε προς το Sentry,
// και το event περιέχει ΜΟΝΟ τα επιτρεπόμενα πεδία.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scrub, frames, buildEvent, envelopeUrl, installMonitor, MAX_EVENTS } from '../src/monitor.js';
import * as CONFIG from '../src/config.js';

// Στοιχεία προσώπων που ΔΕΝ πρέπει να φύγουν ποτέ (ελληνικά και λατινικά, όπως τα γράφει ένας τεχνίτης).
const PERSONAL = ['Γιώργος', 'Παπαδόπουλος', 'Giorgos', 'Papadopoulos', 'Ερμού', 'Πάτρα', 'Patra', '6912345678', '+30 691 234 5678',
  '210-1234567', 'giorgos@example.com', '26221', 'Κυρία Μαρία', 'Λεωφ. Κηφισίας 120'];

test('scrub: κανένα όνομα, τηλέφωνο, email ή διεύθυνση δεν μένει στο μήνυμα', () => {
  const messages = [
    'Cannot read properties of undefined (reading "Γιώργος Παπαδόπουλος")',
    'Invalid quote for Giorgos Papadopoulos, Patra 26221',
    'Πελάτης: Κυρία Μαρία, Λεωφ. Κηφισίας 120, τηλ. 6912345678',
    'call +30 691 234 5678 or 210-1234567 / giorgos@example.com',
    `TypeError: x is not a function at «Οδός Ερμού 25, Πάτρα»`,
    'Failed to fetch https://myyecdraxrkkwojppglb.supabase.co/rest/v1/quotes?client=Giorgos&phone=6912345678',
  ];
  for(const m of messages){
    const out = scrub(m);
    for(const p of PERSONAL) assert.ok(!out.includes(p), `«${p}» έμεινε στο: ${out}`);
    assert.doesNotMatch(out.replace(/\[(λέξη|κείμενο|αριθμός|email|url)\]/g, ''), /\p{Script=Greek}/u, out);
    assert.doesNotMatch(out, /\d{4,}/, out);
  }
  // Τα χρήσιμα για τον κώδικα μένουν.
  assert.match(scrub('TypeError: Cannot read properties of undefined'), /TypeError: Cannot read properties of undefined/);
  assert.equal(scrub('Failed to fetch https://x.supabase.co/rest/v1/quotes?select=*'), 'Failed to fetch https://x.supabase.co/rest/v1/quotes');
});

test('frames: μόνο αρχείο χωρίς query, γραμμή, στήλη, συνάρτηση', () => {
  const stack = `TypeError: boom
    at renderPdf (https://ergolav.github.io/ergolav-lab/src/app.js?v=85d812f:880:12)
    at https://ergolav.github.io/ergolav-lab/src/calendar-ui.js?v=85d812f:120:3
    at Γιώργος (https://evil.example/x.js#6912345678:1:1)`;
  const f = frames(stack);
  assert.deepEqual(f.map(x => [x.filename, x.function, x.lineno]), [
    ['/x.js', '?', 1], ['/ergolav-lab/src/calendar-ui.js', '?', 120], ['/ergolav-lab/src/app.js', 'renderPdf', 880]]);
  assert.ok(!JSON.stringify(f).includes('6912345678') && !JSON.stringify(f).includes('Γιώργος'));
});

test('buildEvent: μόνο τα επιτρεπόμενα πεδία· κανένα user, request, breadcrumbs, contexts, extra', () => {
  const err = Object.assign(new Error('Δεν βρέθηκε ο πελάτης Νίκος (6912345678)'), {name: 'TypeError', client: 'Νίκος', email: 'a@b.gr'});
  const ev = buildEvent(err, {release: 'abc1234', id: () => 'f'.repeat(32), now: 1_800_000_000_000});
  assert.deepEqual(Object.keys(ev).sort(), ['environment', 'event_id', 'exception', 'level', 'platform', 'release', 'timestamp']);
  const s = JSON.stringify(ev);
  for(const p of ['Νίκος', '6912345678', 'a@b.gr', 'πελάτης']) assert.ok(!s.includes(p), p);
  assert.equal(ev.release, 'ergolav@abc1234');
  assert.equal(ev.exception.values[0].type, 'TypeError');
  // Όνομα σφάλματος που δεν είναι τύπος (π.χ. γράφτηκε κείμενο): γίνεται «Error».
  assert.equal(buildEvent({name: 'Γιώργος Παπαδόπουλος', message: 'x'}).exception.values[0].type, 'Error');
});

test('envelopeUrl: μόνο DSN του Sentry μέσω https', () => {
  assert.equal(envelopeUrl('https://abc123@o42.ingest.de.sentry.io/7'), 'https://o42.ingest.de.sentry.io/api/7/envelope/?sentry_version=7&sentry_key=abc123');
  for(const bad of ['', 'http://abc@o1.ingest.sentry.io/1', 'https://abc@evil.example/1', 'https://o1.ingest.sentry.io/1', 'https://k@o1.ingest.sentry.io/x', 'κάτι'])
    assert.equal(envelopeUrl(bad), null, bad);
});

test('installMonitor: χωρίς DSN τίποτα· με DSN στέλνει καθαρό event, έως MAX_EVENTS, χωρίς cookies και referrer', async () => {
  const listeners = {};
  const win = {addEventListener: (e, f) => { listeners[e] = f; }};
  assert.equal(installMonitor({dsn: '', win}), null);
  assert.deepEqual(Object.keys(listeners), []);
  const calls = [];
  const st = installMonitor({dsn: 'https://k@o1.ingest.de.sentry.io/2', release: 'v1', win, fetchImpl: async (url, init) => { calls.push([url, init]); }});
  listeners.error({error: new Error('Λάθος στην προσφορά του Γιώργου, τηλ. 6912345678')});
  listeners.unhandledrejection({reason: 'ο πελάτης Ερμού 25'});
  for(let i = 0; i < 20; i++) listeners.error({error: new Error('loop')});
  assert.equal(calls.length, MAX_EVENTS);
  assert.equal(st.sent, MAX_EVENTS);
  const [url, init] = calls[0];
  assert.match(url, /^https:\/\/o1\.ingest\.de\.sentry\.io\/api\/2\/envelope\//);
  assert.equal(init.credentials, 'omit');
  assert.equal(init.referrerPolicy, 'no-referrer');
  for(const [, i] of calls.slice(0, 2)) for(const p of ['Γιώργου', '6912345678', 'Ερμού', 'πελάτης']) assert.ok(!i.body.includes(p), p);
});

test('report: σφάλμα συγχρονισμού που έπιασε η εφαρμογή φτάνει ως event, με το ίδιο φίλτρο και όριο', async () => {
  const win = {addEventListener: () => {}};
  const calls = [];
  const st = installMonitor({dsn: 'https://k@o1.ingest.de.sentry.io/2', win, fetchImpl: async (url, init) => { calls.push(init); }});
  st.report({name: 'SyncError', message: 'quotes PGRST301'});
  assert.equal(calls.length, 1);
  assert.match(calls[0].body, /SyncError/);
  assert.match(calls[0].body, /quotes/);
});

test('ρυθμίσεις: το DSN, αν μπει, είναι του Sentry και το host του είναι στο connect-src (αλλιώς τίποτα)', () => {
  const dsn = CONFIG.SENTRY_DSN ?? '';
  const csp = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/connect-src ([^;]+)/)[1];
  if(!dsn){ assert.doesNotMatch(csp, /sentry/); return; }
  assert.ok(envelopeUrl(dsn), 'SENTRY_DSN δεν είναι DSN του Sentry');
  assert.ok(csp.split(/\s+/).includes(`https://${new URL(dsn).hostname}`), 'λείπει το host του Sentry από το connect-src');
});
