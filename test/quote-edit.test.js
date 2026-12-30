// Διόρθωση, αντιγραφή (src/quote-edit.js) και «Οι όροι μου» (src/terms.js). Μόνο ψεύτικα στοιχεία.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const store = new Map();
globalThis.localStorage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), get length(){ return store.size; }, key: i => [...store.keys()][i] ?? null};
const E = await import('../src/quote-edit.js'), T = await import('../src/terms.js'), H = await import('../src/history.js'), S = await import('../src/signature.js');
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €', PNG = 'data:image/png;base64,iVBORw0KGgo=', AT = Date.UTC(2026, 11, 30, 12);
const profile = {name: 'Υδραυλικά Δοκιμή', trade: 'Υδραυλικός', phone: '6900000000'};
const quote = (more = {}) => ({id: H.newId(), no: 4, at: AT - 864e5, title: 'μπάνιο', client: 'Μαρία Δοκιμή', vatRate: 24, profile, rows: [
  {name: 'Μπαταρία νιπτήρα', qty: 1, unit: 'τεμ.', mat: 6400}, {name: 'Σωλήνας', qty: 3, unit: 'μ.', mat: 1000}, {name: 'Σιλικόνη', qty: 1, unit: 'τεμ.', mat: 0}],
  sum: {mat: 7400, lab: 8000, net: 15400, vat: 3696, total: 19096}, scheduled_date: '2027-01-04', scheduled_time: '09:00', duration_days: 2, status: 'sent',
  client_id: H.newId(), client_phone: '6900000001', client_address: 'Οδός Δοκιμής 1', ...more});
const sign = q => ({...q, signature: S.makeSignature(q, {png: PNG, name: 'Μαρία Δοκιμή'}, AT).signature});

test('χωρίς αλλαγή τα ποσά μένουν ακριβώς ίδια, και + μετά − γυρίζει στο ίδιο ποσό', () => {
  const q = quote(), d = E.draftOf(q);
  assert.deepEqual(E.sumsOf(d), q.sum); assert.equal(E.changed(q, d), false);
  const r = d.rows[1]; r.qty = E.stepQty(r.qty, 1); assert.equal(E.matOf(r), 1333); assert.equal(E.changed(q, d), true);
  r.qty = E.stepQty(r.qty, -1); assert.equal(E.matOf(r), 1000); assert.equal(E.changed(q, d), false);
  assert.equal(q.rows[1].qty, 3, 'η αποθηκευμένη δεν πειράζεται');
});
test('ποσότητες: δεκαδικά χωρίς ουρές, ποτέ μηδέν ή αρνητικό', () => {
  assert.deepEqual([E.stepQty(0.1, 1), E.stepQty(2.3, -1), E.stepQty(1, -1), E.stepQty(0.5, -1), E.stepQty(E.MAX_QTY, 1)], [1.1, 1.3, 1, 0.5, E.MAX_QTY]);
  const d = E.draftOf(quote()); d.rows[2].qty = 9; assert.equal(E.matOf(d.rows[2]), 0, 'υλικό «στην εργασία»');
});
test('διόρθωση: ίδια προσφορά, νέα σύνολα, «Πρόχειρη», και αποθηκεύεται πάνω στην παλιά', () => {
  store.clear(); const q = quote(); assert.ok(H.saveQuote(q)); const d = E.draftOf(H.getQuote(q.id));
  d.rows[0].qty = 2; d.rows.splice(1, 1); d.lab = 9000;
  const n = E.edited(H.getQuote(q.id), d, {at: AT, profile}); assert.ok(H.saveQuote(n)); const [got, ...rest] = H.listQuotes();
  assert.equal(rest.length, 0); assert.deepEqual([got.id, got.no, got.client, got.client_id, got.scheduled_date, got.at, got.status], [q.id, 4, q.client, q.client_id, '2027-01-04', AT, 'draft']);
  assert.deepEqual(got.sum, {mat: 12800, lab: 9000, net: 21800, vat: 5232, total: 27032});
  assert.equal(E.edited(quote({status: 'won'}), d, {at: AT, profile}).status, 'won');
});
test('διόρθωση υπογεγραμμένης: η υπογραφή ακυρώνεται και δεν μπαίνει στο PDF', () => {
  const q = sign(quote()), d = E.draftOf(q); assert.equal(S.signatureState(q), 'valid'); d.lab = 8100;
  const n = H.clean(E.edited(q, d, {at: AT, profile})); assert.equal(S.signatureState(n), 'changed'); assert.equal(S.acceptanceHtml(n, eur), '');
});
test('αντίγραφο: τίποτα από τον παλιό πελάτη', () => {
  const q = sign(quote({terms: {days: 7, dep: 50, note: 'παλιός όρος'}})), id = H.newId();
  const c = H.clean(E.copied(q, E.draftOf(q), {id, no: 5, at: AT, client: 'Γιώργος Δοκιμή', profile, terms: {days: 30, dep: 0, note: ''}}));
  assert.doesNotMatch(JSON.stringify(c), /Μαρία|6900000001|Οδός|signature|παλιός|client_id/); assert.deepEqual([c.id, c.no, c.scheduled_date, c.status, c.terms.days], [id, 5, null, 'draft', 30]); assert.deepEqual(c.sum, q.sum);
  assert.equal('terms' in E.copied(q, E.draftOf(q), {id, no: 5, at: AT, client: 'Χ', profile}), false);
});
test('όροι: οι συνηθισμένοι δεν γράφονται πουθενά, και το PDF λέει ό,τι έλεγε', () => {
  assert.equal(T.cleanTerms({days: 15, dep: 0, note: '  '}), null); assert.equal(T.cleanTerms(null), null); assert.equal('terms' in H.clean(quote({terms: T.DEFAULT})), false);
  assert.equal(T.footHtml(undefined), 'Η προσφορά ισχύει για 15 ημέρες. Περιλαμβάνει υλικά και εργασία τοποθέτησης.'); assert.equal(T.depositHtml(undefined, 19346, eur), '');
});
test('όροι στο PDF: προκαταβολή στο σύνολο με ΦΠΑ, σημείωση με escape, άκυρες τιμές αγνοούνται', () => {
  const t = {days: 30, dep: 30, note: ' Χωρίς\n μερεμέτια <b>x</b> '};
  assert.equal(T.depositHtml(t, 19344, eur), '<div class="dep"><span>Προκαταβολή 30%</span><span>58,03 €</span></div>');
  assert.equal(T.footHtml(t), 'Η προσφορά ισχύει για 30 ημέρες. Περιλαμβάνει υλικά και εργασία τοποθέτησης.<br>Χωρίς μερεμέτια &lt;b&gt;x&lt;/b&gt;');
  assert.deepEqual(T.cleanTerms({days: 999, dep: '50', note: 'α'.repeat(300)}), {days: 15, dep: 0, note: 'α'.repeat(200)});
});
test('όροι και υπογραφή: όσες υπογράφηκαν πριν μένουν έγκυρες, άλλος όρος την ακυρώνει', () => {
  const q = quote(); assert.equal(S.contentOf(q), JSON.stringify([4, 'μπάνιο', 'Μαρία Δοκιμή', 24, q.rows.map(r => [r.name, r.qty, r.unit, r.mat]), [7400, 8000, 15400, 3696, 19096]]));
  const s = sign(quote({terms: {days: 30, dep: 30, note: ''}})); assert.equal(S.signatureState(H.clean(s)), 'valid'); assert.equal(S.signatureState({...s, terms: {days: 30, dep: 50, note: ''}}), 'changed');
});
test('όροι ανά λογαριασμό· μνήμη που δεν γράφει το λέει', () => {
  store.clear(); let who = 'α'; T.setViewer(() => who); assert.equal(T.setTerms({days: 7, dep: 0, note: ''}), true); who = 'β'; assert.equal(T.getTerms(), null); T.setTerms({days: 30, dep: 0, note: ''});
  T.wipeTerms('β'); assert.equal(T.getTerms(), null); who = 'α'; assert.equal(T.getTerms().days, 7); T.setTerms(T.DEFAULT); assert.equal(store.has(T.KEY), false);
  const set = localStorage.setItem; localStorage.setItem = () => { throw new Error('quota'); }; try { assert.equal(T.setTerms({days: 7}), false); } finally { localStorage.setItem = set; T.setViewer(null); }
});
test('το /app/ δεν τα έχει: οθόνες μόνο με τη νέα έκδοση, όροι στην προσφορά μόνο με PLAY', () => {
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8'), page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /import [^\n]*play-quotes/); assert.match(app, /\.\.\.\(PLAY && getTerms\(\) && \{terms: getTerms\(\)\}\)/); assert.match(app, /tools: PLAY && !ENDED \? /);
  assert.doesNotMatch(page, /id="(s-qedit|s-terms|termsOpen|pdfActs)"/);
});
