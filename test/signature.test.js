// Υπογραφή πελάτη (SIGNATURE_ENABLED): αποτύπωμα του περιεχομένου, «Αποδοχή» στο PDF, άκυρη όταν αλλάξει η προσφορά,
// κανείς άλλος δεν βλέπει την εικόνα (στη συσκευή εδώ· στη βάση: supabase/tests/signatures-rls.sql), συγχρονισμός.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

let data;
function env(){
  data = {};
  globalThis.localStorage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; },
    key: i => Object.keys(data)[i] ?? null, get length(){ return Object.keys(data).length; }};
}
const sig = await import('../src/signature.js');
const { sha256 } = await import('../src/sha256.js');
const h = await import('../src/history.js');
const qs = await import('../src/sync.js');
const CONFIG = await import('../src/config.js');
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const eur = c => (c / 100).toLocaleString('el-GR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €';

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const AT = Date.UTC(2026, 11, 18, 12, 5);           // 14:05 ώρα Ελλάδας
const quote = (extra = {}) => ({id: 'aaaaaaaa-0000-4000-8000-000000000001', no: 12, at: AT, title: 'ανακαίνιση μπάνιου', client: 'Γ. Παπαδόπουλος',
  rows: [{name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 12000}], sum: {mat: 12000, lab: 5000, net: 17000, vat: 4080, total: 21080},
  vatRate: 24, profile: {name: 'Νίκος', trade: 'Υδραυλικός', phone: '6912345678'}, scheduled_date: '2026-12-20', status: 'sent', ...extra});
const signed = (q = quote()) => ({...q, signature: sig.makeSignature(q, {png: PNG, name: '  Γιώργος   Παπαδόπουλος '}, AT).signature});

let who = A;
beforeEach(() => { env(); who = A; h.setViewer(() => who); });
afterEach(() => h.setViewer(null));

test('flag: SIGNATURE_ENABLED κλειστό, μόνο μέσω FLAGS, ΠΟΤΕ στο demo', () => {
  assert.equal(CONFIG.SIGNATURE_ENABLED, false);
  assert.equal(CONFIG.MAX_FLAGS.SIGNATURE_ENABLED, true, 'μόνο η ομάδα στο /max/ (απόφαση Άγγελου)');
  const app = read('src/app.js');
  assert.match(app, /const SIGNATURE_ENABLED = FLAGS\.SIGNATURE_ENABLED === true && !DEMO_MODE;/);
  assert.doesNotMatch(app, /CONFIG\.SIGNATURE_ENABLED/);
  assert.match(app, /const signPad = SIGNATURE_ENABLED \? mountSignaturePad\(/);
  const html = read('index.html');
  const hidden = [...html.matchAll(/([^{}]*\.demo-basic[^{}]+)\{\s*display:\s*none\s*!important\s*\}/g)].flatMap(m => m[1].split(',').map(x => x.trim()));
  for(const id of ['signEntry', 'signPad']){ assert.ok(hidden.includes(`.demo-basic #${id}`), id); assert.match(html, new RegExp(`id="${id}"[^>]*hidden`), id); }
});

test('sha256: ίδιο με το crypto του Node (και για ελληνικά, και στα όρια των 64 bytes)', () => {
  for(const s of ['', 'abc', 'Αποδέχομαι την προσφορά #12', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), '€'.repeat(1000)])
    assert.equal(sha256(s), crypto.createHash('sha256').update(s).digest('hex'), `μήκος ${s.length}`);
});

test('υπογραφή: χρειάζεται όνομα και PNG· κρατά όνομα, ώρα και αποτύπωμα του περιεχομένου', () => {
  assert.equal(sig.makeSignature(quote(), {png: PNG, name: '  '}).error, 'Γράψε το ονοματεπώνυμο του πελάτη.');
  assert.equal(sig.makeSignature(quote(), {png: '', name: 'Χ'}).error, 'Ο πελάτης δεν έχει υπογράψει ακόμα.');
  assert.match(sig.makeSignature(quote(), {png: 'data:image/png;base64,' + 'A'.repeat(sig.MAX_PNG), name: 'Χ'}).error, /πολύ μεγάλη/);
  assert.ok(sig.makeSignature(quote(), {png: 'data:image/svg+xml;base64,PHN2Zz4=', name: 'Χ'}).error, 'όχι SVG');
  const s = signed().signature;
  assert.deepEqual([s.name, s.at, s.png], ['Γιώργος Παπαδόπουλος', AT, PNG]);
  assert.equal(s.hash, sig.hashQuote(quote()));
  assert.match(s.hash, /^[0-9a-f]{64}$/);
  assert.equal(sig.acceptText(quote(), eur), 'Αποδέχομαι την προσφορά #12, σύνολο 210,80 €');
});

test('PDF: η ενότητα «Αποδοχή» έχει την υπογραφή, το όνομα, ημερομηνία και ώρα (Ελλάδας)', () => {
  const html = sig.acceptanceHtml(signed(), eur);
  assert.match(html, /<h3>Αποδοχή<\/h3>/);
  assert.match(html, /Αποδέχομαι την προσφορά #12, σύνολο 210,80 €/);
  assert.ok(html.includes(`<img class="sig" src="${PNG}"`));
  assert.match(html, /<b>Γιώργος Παπαδόπουλος<\/b>/);
  assert.match(html, /18\/12\/2026,? 14:05/);
  assert.equal(sig.acceptanceHtml(quote(), eur), '', 'χωρίς υπογραφή: τίποτα');
  // Το όνομα μπαίνει με escape.
  const bad = {...quote(), signature: sig.makeSignature(quote(), {png: PNG, name: '<img src=x onerror=alert(1)>'}, AT).signature};
  assert.doesNotMatch(sig.acceptanceHtml(bad, eur), /<img src=x/);
  // Η εφαρμογή τη βάζει μέσα στο #pdf (αυτό γίνεται PDF), μόνο με το flag.
  const app = read('src/app.js');
  const render = app.slice(app.indexOf('function renderPdf(q){'), app.indexOf('// ─── Υπογραφή πελάτη'));
  assert.match(render, /\$\('pdf'\)\.innerHTML = `/);
  // κάτω δεξιά (η υπογραφή/σφραγίδα του τεχνικού κάτω αριστερά: test/pdf-parts.test.js)
  assert.match(render, /\$\{SIGNATURE_ENABLED \? signsHtml\(\{stamp: getStamp\(\), techName: q\.profile\.name, acceptance: acceptanceHtml\(q, eur\)\}\) : ''\}`;/);
  // Μετά την αποθήκευση το PDF ξαναφτιάχνεται.
  assert.match(app, /renderPdf\(SHOWN\);\s*preparePdf\(\);\s*\/\/ το PDF ξαναφτιάχνεται με την «Αποδοχή»/);
});

test('άκυρη: αν αλλάξει η προσφορά μετά την υπογραφή → «changed», όχι στο PDF· κατάσταση/ημερομηνία δεν την ακυρώνουν', () => {
  const q = signed();
  assert.equal(sig.signatureState(q), 'valid');
  for(const change of [
    {sum: {...q.sum, lab: 6000, net: 18000, vat: 4320, total: 22320}},
    {rows: [{...q.rows[0], qty: 2}]},
    {rows: [...q.rows, {name: 'Σιφώνι', qty: 1, unit: 'τεμ.', mat: 900}]},
    {title: 'άλλη δουλειά'}, {client: 'Άλλος πελάτης'}, {vatRate: 13},
  ]){
    const changed = {...q, ...change};
    assert.equal(sig.signatureState(changed), 'changed', JSON.stringify(change));
    assert.equal(sig.acceptanceHtml(changed, eur), '');
  }
  for(const same of [{status: 'won'}, {scheduled_date: '2027-01-05'}, {at: AT + 3600000}, {updated: AT + 9}])
    assert.equal(sig.signatureState({...q, ...same}), 'valid', JSON.stringify(same));
  // Στη συσκευή: υπογραφή → νέο PDF της ίδιας προσφοράς με άλλη εργασία (η εφαρμογή κρατά την υπογραφή) → άκυρη.
  assert.ok(h.saveQuote(quote()));
  assert.ok(h.signQuote(quote().id, signed().signature));
  assert.equal(sig.signatureState(h.getQuote(quote().id)), 'valid');
  assert.ok(h.updateQuote(quote().id, {status: 'won'}));
  assert.equal(sig.signatureState(h.getQuote(quote().id)), 'valid', 'αλλαγή κατάστασης: μένει έγκυρη');
  const prev = h.getQuote(quote().id);
  assert.ok(h.saveQuote({...quote({sum: {mat: 12000, lab: 9000, net: 21000, vat: 5040, total: 26040}}), signature: prev.signature}));
  assert.equal(sig.signatureState(h.getQuote(quote().id)), 'changed');
  // Νέα υπογραφή στο νέο περιεχόμενο: ξανά έγκυρη.
  const now = h.getQuote(quote().id);
  assert.ok(h.signQuote(now.id, sig.makeSignature(now, {png: PNG, name: 'Γ. Π.'}, AT + 5).signature));
  assert.equal(sig.signatureState(h.getQuote(now.id)), 'valid');
  // Η εφαρμογή περνά την παλιά υπογραφή στο νέο PDF (για να φανεί «άκυρη»), δεν τη σβήνει σιωπηλά.
  assert.match(read('src/app.js'), /\.\.\.\(SIGNATURE_ENABLED && getQuote\(quoteId\)\?\.signature && \{signature: getQuote\(quoteId\)\.signature\}\)/);
});

test('κανένας άλλος χρήστης δεν βλέπει την εικόνα της υπογραφής (κοινή συσκευή)', () => {
  who = A;
  h.saveQuote(quote());
  h.signQuote(quote().id, signed().signature);
  who = B;
  assert.equal(h.getQuote(quote().id), null);
  assert.ok(!h.listQuotes().some(q => q.signature));
  assert.equal(h.signQuote(12, signed().signature), false, 'ο Β δεν βρίσκει την προσφορά του Α με τον αριθμό της');
  who = A;
  assert.equal(h.getQuote(quote().id).signature.png, PNG);
});

test('αποθήκευση: άκυρη/μισή υπογραφή δεν μπαίνει ποτέ· παλιές προσφορές χωρίς υπογραφή μένουν όπως ήταν', () => {
  const s = signed().signature;
  for(const bad of [{...s, name: ''}, {...s, png: 'https://x/y.png'}, {...s, hash: 'abc'}, {...s, at: 0}, {...s, png: 'data:image/png;base64,' + 'A'.repeat(sig.MAX_PNG)}])
    assert.ok(!('signature' in h.clean({...quote(), signature: bad})));
  assert.ok(!('signature' in h.clean(quote())));
  assert.equal(h.signQuote('δεν-υπάρχει', s), false);
});

function fakeDb(rows = []){
  const log = {select: [], upsert: []};
  const chain = {select(cols){ log.select.push(cols); return chain; }, eq(){ return chain; }, gte(){ return chain; }, order(){ return chain; },
    limit(){ return Promise.resolve({data: rows, error: null}); }, upsert(list){ log.upsert.push(list); return Promise.resolve({error: null}); }};
  return {log, client: {from: () => chain}};
}

test('συγχρονισμός: η υπογραφή στις δικές της στήλες (όχι στο data) και πίσω· χωρίς το flag ακριβώς όπως πριν', async () => {
  h.saveQuote(signed());
  const on = fakeDb();
  await qs.syncQuotes({client: on.client, userId: A}, {signatureColumns: true});
  const row = on.log.upsert[0][0];
  assert.deepEqual([row.signature_png, row.signed_name, row.signed_at, row.signed_hash],
    [PNG, 'Γιώργος Παπαδόπουλος', new Date(AT).toISOString(), sig.hashQuote(quote())]);
  assert.ok(!('signature' in row.data));
  assert.match(on.log.select[0], /signature_png,signed_name,signed_at,signed_hash/);
  // pull σε άλλο κινητό: η υπογραφή ξαναγίνεται έγκυρη υπογραφή της προσφοράς
  env(); who = A;
  const remote = fakeDb([{id: row.id, data: row.data, updated_at: row.updated_at, synced_at: 's', ...row}]);
  await qs.syncQuotes({client: remote.client, userId: A}, {signatureColumns: true});
  assert.equal(sig.signatureState(h.getQuote(row.id)), 'valid');
  // χωρίς το flag
  env(); who = A;
  h.saveQuote(quote());
  const off = fakeDb();
  await qs.syncQuotes({client: off.client, userId: A});
  assert.ok(!('signature_png' in off.log.upsert[0][0]));
  assert.doesNotMatch(off.log.select[0], /signature/);
});

test('migration: στήλες στο quotes (ίδιο RLS), όλα μαζί ή κανένα, μόνο PNG, καμία σε σβησμένη', () => {
  const sql = read('supabase/migrations/20261218000001_quote_signatures.sql');
  for(const c of ['signature_png text', 'signed_name text', 'signed_at timestamptz', 'signed_hash text'])
    assert.match(sql, new RegExp(`add column if not exists ${c}`), c);
  assert.match(sql, /deleted_at is null and signature_png is not null/);
  assert.match(sql, /\^data:image\/png;base64,/);
  assert.doesNotMatch(sql, /storage\.|grant /i, 'κανένα νέο δικαίωμα, κανένα δημόσιο αρχείο');
  assert.match(read('supabase/tests/run-local.sh'), /signatures-rls\.sql/);
});

test('συγχρονισμός: καρτέλα πελάτη + υπογραφή μαζί — καθένα στη στήλη του, τίποτα από τα δύο μέσα στο data', async () => {
  const C = '11111111-1111-4111-8111-111111111111';
  h.saveQuote({...signed(), client_id: C});
  const db = fakeDb();
  await qs.syncQuotes({client: db.client, userId: A}, {signatureColumns: true, clientColumn: true});
  const row = db.log.upsert[0][0];
  assert.equal(row.client_id, C);
  assert.equal(row.signature_png, PNG);
  assert.ok(!('client_id' in row.data) && !('signature' in row.data));
  assert.match(db.log.select[0], /client_id,signature_png/);
  // μόνο το ένα από τα δύο: το άλλο μένει μέσα στο data, όπως πριν
  env(); who = A; h.saveQuote({...signed(), client_id: C});
  const one = fakeDb();
  await qs.syncQuotes({client: one.client, userId: A}, {clientColumn: true});
  assert.equal(one.log.upsert[0][0].client_id, C);
  assert.equal(one.log.upsert[0][0].data.signature.png, PNG);
  assert.ok(!('signature_png' in one.log.upsert[0][0]));
});

test('τελεία, πατήματα ή μικρή γραμμή δεν είναι υπογραφή· μονογραφή και κανονική υπογραφή είναι', async () => {
  const {looksSigned} = await import('../src/signature.js'), P = (...a) => a.map(([x, y]) => ({x, y}));
  assert.equal(looksSigned([]), false); assert.equal(looksSigned(undefined), false);
  assert.equal(looksSigned([P([50, 50])]), false, 'τελεία');
  assert.equal(looksSigned([P([50, 50], [51, 50], [51, 51])]), false, 'τελεία που κουνήθηκε');
  assert.equal(looksSigned([P([10, 10]), P([90, 40]), P([150, 80])]), false, 'πατήματα σε διάφορα σημεία');
  assert.equal(looksSigned([P([10, 50], [200, 50])]), false, 'ίσια γραμμή');
  assert.equal(looksSigned([P([10, 60], [10, 10], [45, 12])]), true, 'μονογραφή «Γ»');
  assert.equal(looksSigned([Array.from({length: 40}, (_, i) => ({x: 50 + i * 4.5, y: 90 + Math.sin(i / 2.2) * 26}))]), true);
});
