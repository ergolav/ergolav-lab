// Προσφορές της νέας έκδοσης: Κέρδη, έξοδα, αργίες και ελεύθερες μέρες. Μόνο ψεύτικα στοιχεία.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const store = new Map();
globalThis.localStorage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => { if(globalThis.full) throw new Error('QuotaExceededError'); store.set(k, String(v)); }, removeItem: k => store.delete(k)};
const X = await import('../src/expenses.js'), { easter, holidays, freeDays, fits, isOff } = await import('../src/free-days.js'), { monthMoney, moneyMarkup } = await import('../src/play-calendar.js');
const q = (no, scheduled_date, status = 'won', lab = 5000, mat = 3000, o = {}) => { const net = lab + mat, vat = Math.round(net * .24); return {no, id: 'id' + no, client: 'Δοκιμή', scheduled_date, status, duration_days: 1, sum: {lab, mat, net, vat, total: net + vat}, ...o}; };

test('Πάσχα και αργίες', () => {
  assert.deepEqual([2024, 2025, 2026, 2027, 2028].map(easter), ['2024-05-05', '2025-04-20', '2026-04-12', '2027-05-02', '2028-04-16']);
  const h = holidays(2027); assert.deepEqual([h.get('2027-03-15'), h.get('2027-04-30'), h.get('2027-05-03'), h.get('2027-06-21')], ['Καθαρά Δευτέρα', 'Μεγάλη Παρασκευή', 'Δευτέρα του Πάσχα', 'Αγίου Πνεύματος']);
  assert.equal(isOff('2026-12-27'), true, 'Κυριακή'); assert.equal(isOff('2026-12-28'), false);
});

test('ελεύθερες μέρες: από αύριο, χωρίς Κυριακές και αργίες, πολυήμερη πιάνει όλες τις μέρες της, χαμένη καμία', () => {
  const l = [q(1, '2026-12-28'), q(2, '2026-12-29', 'sent', 1, 1, {duration_days: 2}), q(3, '2026-12-31', 'lost'), q(4, null)];
  assert.deepEqual(freeDays(l, '2026-12-26', 3), ['2026-12-31', '2027-01-02', '2027-01-04']);
  assert.deepEqual(freeDays(l, '2026-12-26', 4, {off: true}), ['2026-12-27', '2026-12-31', '2027-01-01', '2027-01-02']);
  // Τριήμερη: και οι τρεις μέρες ελεύθερες. Μπορεί να περάσει πάνω από Κυριακή, όχι να αρχίσει.
  assert.deepEqual(freeDays(l, '2026-12-26', 2, {days: 3}), ['2026-12-31', '2027-01-02']); assert.deepEqual([fits(l, '2026-12-28', 1), fits(l, '2026-12-27', 1), fits(l, '2026-12-27', 2), fits(l, '2026-12-31', 9)], [false, true, false, true]);
  assert.deepEqual(freeDays([q(1, '2026-12-01', 'won', 1, 1, {duration_days: 400})], '2026-12-26', 3), [], 'γεμάτος: σταματά');
});

test('κέρδη: μόνο κλεισμένες του μήνα, η εργασία μείον τα έξοδα, και τα μέρη βγάζουν το σύνολο', () => {
  const l = [q(1, '2026-12-05'), q(2, '2026-12-31', 'won', 10000, 0), q(3, '2027-01-01'), q(4, '2026-12-10', 'sent', 7000), q(5, '2026-12-11', 'lost'), q(6, '2026-12-12', 'draft'), q(7, null)];
  const s = monthMoney(l, '2026-12', [{id: 1, what: 'Βενζίνη', sum: 1250, month: '2026-12'}]);
  assert.deepEqual([s.won, s.wait, s.lost, s.lab, s.mat, s.out, s.left, s.hope, s.loose], [2, 1, 1, 15000, 3000, 1250, 13750, 7000, 1]);
  assert.equal(s.lab + s.mat + s.vat, s.total);
  const html = moneyMarkup(l, '2026-12', [{id: 1, what: '<img src=x>', sum: 20000, month: '2026-12'}]); assert.match(html, /Είσαι μέσα περίπου<\/span><strong class="num">50\u00a0€/); assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(moneyMarkup([], '2026-12', []), /NaN|Infinity|undefined/);
});

test('μηνιαίο έξοδο: μετράει από τον μήνα του, και αλλαγή ή σβήσιμο αργότερα δεν πειράζει τους προηγούμενους', () => {
  let l = X.withExpense([], {what: 'Τηλέφωνο', sum: 1500, every: true}, '2026-11'); const sum = m => X.expensesOf(l, m).reduce((n, x) => n + x.sum, 0);
  assert.deepEqual(['2026-10', '2026-11', '2027-03'].map(sum), [0, 1500, 1500]);
  l = X.withExpense(l, {id: 1, what: 'Τηλέφωνο', sum: 2000, every: true}, '2027-01'); assert.deepEqual(['2026-12', '2027-01', '2027-02'].map(sum), [1500, 2000, 2000]);
  l = X.without(l, 2, '2027-02'); assert.deepEqual(['2026-12', '2027-01', '2027-02'].map(sum), [1500, 2000, 0]);
  l = X.withExpense(l, {what: 'Βενζίνη', sum: 100, every: false}, '2027-02'); assert.equal(sum('2027-02'), 100); l = X.without(l, 3, '2027-02'); assert.equal(sum('2027-02'), 0);
});

test('έξοδα: χωριστά ανά λογαριασμό, χαλασμένα αγνοούνται, γεμάτη μνήμη το λέει, σβήσιμο μόνο του ενός', () => {
  let who = 'A'; X.setViewer(() => who);
  assert.equal(X.setExpenses([{id: 1, what: ' Βενζίνη ', sum: 100, month: '2026-12'}]), true); who = 'B'; assert.deepEqual(X.listExpenses(), []); X.setExpenses([{id: 1, what: '', sum: 5, month: '2026-12'}]); assert.equal(X.listExpenses()[0].what, 'Έξοδο');
  globalThis.full = true; assert.equal(X.setExpenses([{id: 9, what: 'x', sum: 1, month: '2026-12'}]), false); globalThis.full = false; assert.equal(X.listExpenses()[0].id, 1);
  X.wipeExpenses('B'); assert.deepEqual(X.listExpenses(), []); who = 'A'; assert.deepEqual(X.listExpenses(), [{id: 1, what: 'Βενζίνη', sum: 100, month: '2026-12'}]);
  store.set(X.KEY, JSON.stringify({A: [null, {id: 1, sum: -5, month: '2026-12'}, {id: 2, sum: 1.5, month: '2026-12'}, {id: 3, sum: 5, month: 'x'}, {id: 4, sum: 5, month: '2026-12', what: 7}]})); assert.deepEqual(X.listExpenses().map(x => x.id), [4]);
  store.set(X.KEY, '{χαλασμένο'); assert.deepEqual(X.listExpenses(), []);
});

test('αναίρεση ημερομηνίας σε παλιά προσφορά: ξαναγίνεται «ημ. δημιουργίας»', async () => {
  const H = await import('../src/history.js'); store.clear(); H.setViewer(null);
  store.set('ergolav.quotes', JSON.stringify([{no: 1, id: '11111111-1111-4111-8111-111111111111', at: 1e12, title: '', client: 'Δοκιμή', rows: [], sum: {mat: 0, lab: 1, net: 1, vat: 0, total: 1}, vatRate: 24, status: 'sent', scheduled_date: '2026-12-01', scheduled_time: null, duration_days: 1, scheduled_from_created: true}]));
  const before = H.listQuotes()[0]; H.updateQuote(1, {scheduled_date: '2026-12-05'}); assert.equal(H.listQuotes()[0].scheduled_from_created, undefined);
  H.updateQuote(1, {scheduled_date: '2026-12-01', scheduled_time: null, duration_days: 1, scheduled_from_created: true}); assert.deepEqual({...H.listQuotes()[0], updated: 0}, {...before, updated: 0});
});
