// Αποσύνδεση με «σβήσε τα»: φεύγουν όλα του λογαριασμού, και τίποτα άλλου. Μόνο ψεύτικα στοιχεία.
import { test } from 'node:test';
import assert from 'node:assert/strict';
class Mem { constructor(){ this.m = new Map(); } get length(){ return this.m.size; } key(i){ return [...this.m.keys()][i] ?? null; } getItem(k){ return this.m.get(k) ?? null; } setItem(k, v){ this.m.set(k, String(v)); } removeItem(k){ this.m.delete(k); } }
globalThis.localStorage = new Mem();
const { localData, eraseLocal } = await import('../src/device-data.js'), H = await import('../src/history.js'), C = await import('../src/clients.js'), X = await import('../src/expenses.js');
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const quote = (n, client) => ({id: id('b', n), no: n, at: 1e12 + n, title: 'Δουλειά', client, rows: [], sum: {mat: 0, lab: 1, net: 1, vat: 0, total: 1}, vatRate: 24, status: 'sent', scheduled_date: null, scheduled_time: null, duration_days: 1});
let who = A; for(const m of [H, C, X]) m.setViewer(() => who);
function fill(two){
  localStorage.m.clear(); const S = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)), all = [[A, 1, 'Μαρία Μυστική'], ...(two ? [[B, 2, 'Νίκος Άλλος']] : [])];
  S('ergolav.quotes', all.map(([, n, c]) => quote(n, c))); S('ergolav.sync.owners', Object.fromEntries(all.map(([u, n]) => [id('b', n), u]))); S('ergolav.quotes.backup.2026-12-01', all.map(([, n, c]) => quote(n, c)));
  S('ergolav.clients', all.map(([uid, n, name]) => ({id: id('c', n), name, phone: '690000000' + n, address: 'Μυστική Οδός ' + n, area: '', notes: '', created: 1e12, updated: 1e12, last_job: null, uid})));
  S('ergolav.locations', all.map(([uid, n, label]) => ({id: id('a', n), client_id: id('c', n), label, address_text: 'Μυστική Οδός ' + n, area: '', postal_code: '', lat: null, lng: null, geo_status: 'none', access_notes: 'κωδικός 1234', created: 1e12, updated: 1e12, uid})));
  for(const k of ['ergolav.workArea', 'ergolav.stamp', 'ergolav.play.links']) S(k, Object.fromEntries(all.map(([u]) => [u, {x: 'του ' + u}]))); S('ergolav.expenses', Object.fromEntries(all.map(([u]) => [u, [{id: 1, what: 'Βενζίνη', sum: 5, month: '2026-12'}]])));
  for(const [u] of all) S('ergolav.max.job.' + u + '.1', 'x'); S('ergolav.profile', {name: 'Μυστικά Υδραυλικά'}); S('ergolav.prices', '{"x":1}'); S('ergolav.quoteNo', '7'); S('ergolav.calView', 'list'); S('sb-x-auth-token', 'μένει');
}
test('τι έχει στη συσκευή, με λόγια· τίποτα → καμία ερώτηση', () => {
  who = A; fill(true); assert.equal(localData(), '1 προσφορά, 1 πελάτης, έξοδα'); localStorage.m.clear(); assert.equal(localData(), '');
});
test('μόνος του στη συσκευή: φεύγουν όλα, μένει ο αριθμός προσφοράς και οι ρυθμίσεις οθόνης', () => {
  fill(false); assert.equal(eraseLocal(A), true);
  const left = JSON.stringify([...localStorage.m]); assert.doesNotMatch(left, /Μυστικ|69000|1234|Βενζίνη|ergolav\.prices/); assert.ok(!left.includes(A), left);
  assert.deepEqual([...localStorage.m.keys()].sort(), ['ergolav.calView', 'ergolav.quoteNo', 'sb-x-auth-token']); assert.equal(localStorage.getItem('ergolav.quoteNo'), '7');
});
test('κοινή συσκευή: του άλλου μένουν όλα, και οι κοινές τιμές', () => {
  fill(true); eraseLocal(A); const left = JSON.stringify([...localStorage.m]); assert.doesNotMatch(left, /Μαρία|Μυστική Οδός 1|6900000001|Μυστικά Υδραυλικά/); assert.ok(!left.includes(A));
  who = B; assert.equal(localData(), '1 προσφορά, 1 πελάτης, έξοδα'); assert.equal(H.listQuotes()[0].client, 'Νίκος Άλλος'); for(const k of ['ergolav.workArea', 'ergolav.stamp', 'ergolav.play.links']) assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem(k))), [B], k);
  assert.ok(localStorage.getItem('ergolav.max.job.' + B + '.1')); assert.equal(localStorage.getItem('ergolav.prices'), '{"x":1}'); who = A;
});
test('χωρίς λογαριασμό δεν σβήνει τίποτα', () => { fill(true); const n = localStorage.length; assert.equal(eraseLocal(null), false); assert.equal(localStorage.length, n); });
