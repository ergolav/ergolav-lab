// Αποσύνδεση με «σβήσε τα»: φεύγουν όλα του λογαριασμού, και τίποτα άλλου. Μόνο ψεύτικα στοιχεία.
import { test } from 'node:test';
import assert from 'node:assert/strict';
class Mem { constructor(){ this.m = new Map(); } get length(){ return this.m.size; } key(i){ return [...this.m.keys()][i] ?? null; } getItem(k){ return this.m.get(k) ?? null; } setItem(k, v){ this.m.set(k, String(v)); } removeItem(k){ this.m.delete(k); } }
globalThis.localStorage = new Mem();
const { localData, eraseLocal, sharedWith } = await import('../src/device-data.js'), H = await import('../src/history.js'), C = await import('../src/clients.js'), X = await import('../src/expenses.js');
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const quote = (n, client) => ({id: id('b', n), no: n, at: 1e12 + n, title: 'Δουλειά', client, rows: [], sum: {mat: 0, lab: 1, net: 1, vat: 0, total: 1}, vatRate: 24, status: 'sent', scheduled_date: null, scheduled_time: null, duration_days: 1});
let who = A; for(const m of [H, C, X]) m.setViewer(() => who);
function fill(two){
  localStorage.m.clear(); const S = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)), all = [[A, 1, 'Μαρία Μυστική'], ...(two ? [[B, 2, 'Νίκος Άλλος']] : [])];
  S('ergolav.quotes', all.map(([, n, c]) => quote(n, c))); S('ergolav.sync.owners', Object.fromEntries(all.map(([u, n]) => [id('b', n), u]))); S('ergolav.quotes.backup.2026-12-01', all.map(([, n, c]) => quote(n, c)));
  S('ergolav.clients', all.map(([uid, n, name]) => ({id: id('c', n), name, phone: '690000000' + n, address: 'Μυστική Οδός ' + n, area: '', notes: '', created: 1e12, updated: 1e12, last_job: null, uid})));
  S('ergolav.locations', all.map(([uid, n, label]) => ({id: id('a', n), client_id: id('c', n), label, address_text: 'Μυστική Οδός ' + n, area: '', postal_code: '', lat: null, lng: null, geo_status: 'none', access_notes: 'κωδικός 1234', created: 1e12, updated: 1e12, uid})));
  for(const k of ['ergolav.workArea', 'ergolav.stamp', 'ergolav.terms', 'ergolav.play.links']) S(k, Object.fromEntries(all.map(([u]) => [u, {x: 'του ' + u}]))); S('ergolav.expenses', Object.fromEntries(all.map(([u]) => [u, [{id: 1, what: 'Βενζίνη', sum: 5, month: '2026-12'}]])));
  for(const [u] of all) S('ergolav.max.job.' + u + '.1', 'x'); S('ergolav.profile', {name: 'Μυστικά Υδραυλικά'}); S('ergolav.prices', '{"x":1}'); S('ergolav.quoteNo', '7'); S('ergolav.calView', 'list'); S('sb-x-auth-token', 'μένει');
}
test('τι έχει στη συσκευή, με λόγια· τίποτα → καμία ερώτηση', () => {
  who = A; fill(true); assert.equal(localData(who), '1 προσφορά, 1 πελάτης, έξοδα, σφραγίδα, όροι προσφοράς, σημειώσεις εργασιών'); localStorage.m.clear(); assert.equal(localData(who), '');
});
test('μόνος του στη συσκευή: φεύγουν όλα, μένει ο αριθμός προσφοράς και οι ρυθμίσεις οθόνης', () => {
  fill(false); assert.equal(eraseLocal(A), true);
  const left = JSON.stringify([...localStorage.m]); assert.doesNotMatch(left, /Μυστικ|69000|1234|Βενζίνη|ergolav\.prices/); assert.ok(!left.includes(A), left);
  assert.deepEqual([...localStorage.m.keys()].sort(), ['ergolav.calView', 'ergolav.quoteNo', 'sb-x-auth-token']); assert.equal(localStorage.getItem('ergolav.quoteNo'), '7');
});
test('κοινή συσκευή: του άλλου μένουν όλα, και οι κοινές τιμές', () => {
  fill(true); eraseLocal(A); const left = JSON.stringify([...localStorage.m]); assert.doesNotMatch(left, /Μαρία|Μυστική Οδός 1|6900000001|Μυστικά Υδραυλικά/); assert.ok(!left.includes(A));
  who = B; assert.equal(localData(who), '1 προσφορά, 1 πελάτης, έξοδα, σφραγίδα, όροι προσφοράς, σημειώσεις εργασιών, δικές σου τιμές'); assert.equal(H.listQuotes()[0].client, 'Νίκος Άλλος'); for(const k of ['ergolav.workArea', 'ergolav.stamp', 'ergolav.terms', 'ergolav.play.links']) assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem(k))), [B], k);
  assert.ok(localStorage.getItem('ergolav.max.job.' + B + '.1')); assert.equal(localStorage.getItem('ergolav.prices'), '{"x":1}'); who = A;
});
test('χωρίς λογαριασμό δεν σβήνει τίποτα', () => { fill(true); const n = localStorage.length; assert.equal(eraseLocal(null), false); assert.equal(localStorage.length, n); });
test('κοινή συσκευή, ο άλλος έχει μόνο πελάτη ή έξοδα: οι κοινές τιμές μένουν', () => {
  for(const [k, v] of [['ergolav.clients', [{id: id('c', 2), name: 'Νίκος Άλλος', uid: B}]], ['ergolav.expenses', {[B]: [{id: 1}]}], ['ergolav.sync.device', B]]){
    fill(false); localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); assert.deepEqual(sharedWith(A), [B], k); assert.equal(eraseLocal(A), true, k); assert.equal(localStorage.getItem('ergolav.prices'), '{"x":1}', k); assert.ok(localStorage.getItem(k).includes(B), k);
  }
  fill(false); assert.deepEqual(sharedWith(A), []);
});
test('μετρά μόνο τα δικά του, ακόμα κι αν κανείς δεν έχει πει ποιος κοιτάζει (/app/)', () => {
  fill(true); C.setViewer(null); assert.equal(localData(A), '1 προσφορά, 1 πελάτης, έξοδα, σφραγίδα, όροι προσφοράς, σημειώσεις εργασιών'); assert.equal(localData(null), ''); C.setViewer(() => who);
  localStorage.m.clear(); localStorage.setItem('ergolav.prices', '{"x":1}'); assert.equal(localData(A), 'δικές σου τιμές');
});
test('κοινή συσκευή: φεύγουν λογότυπο, αναλύσεις, αντίγραφο στοιχείων, ειδοποιήσεις του· του άλλου μένουν', () => {
  fill(true); const S = (k, v) => localStorage.setItem(k, JSON.stringify(v)), q = JSON.parse(localStorage.getItem('ergolav.quotes')), mark = c => ({name: 'Μυστικά Υδραυλικά', trade: '', phone: '', logo: c.repeat(8)});
  q[0].profile = mark('a'); q[1].profile = {...mark('b'), name: 'Άλλος'}; S('ergolav.quotes', q); S('ergolav.profile', mark('a')); S('ergolav.logos', {aaaaaaaa: {url: 'α', at: 1}, bbbbbbbb: {url: 'β', at: 1}}); S('ergolav.quoteAnalyses', {1: {at: 1}, 2: {at: 1}});
  S('ergolav.profile.backup.1', {at: 1, profile: JSON.stringify(mark('a'))}); S('ergolav.profile.backup.2', {at: 1, profile: JSON.stringify({name: 'Άλλος'})}); S('ergolav.push', {uid: A, trades: ['x']});
  assert.equal(eraseLocal(A), true); const J = k => Object.keys(JSON.parse(localStorage.getItem(k)));
  assert.deepEqual([J('ergolav.logos'), J('ergolav.quoteAnalyses'), localStorage.getItem('ergolav.profile.backup.1'), !!localStorage.getItem('ergolav.profile.backup.2'), localStorage.getItem('ergolav.push')], [['bbbbbbbb'], ['2'], null, true, null]);
});
test('δεν λέει «σβήστηκαν» όταν κάτι έμεινε: χαλασμένος κατάλογος, ή μνήμη που δεν γράφει', () => {
  fill(true); localStorage.setItem('ergolav.sync.owners', '{χαλασμένο'); assert.equal(eraseLocal(A), false); assert.ok(localStorage.getItem('ergolav.quotes').includes('Μυστική'));
  fill(true); const set = Mem.prototype.setItem; Mem.prototype.setItem = () => { throw new Error('quota'); }; try { assert.equal(eraseLocal(A), false); } finally { Mem.prototype.setItem = set; }
});
test('κοινή συσκευή: το λογότυπό του φεύγει και από το αντίγραφο του άλλου, μαζί με το κλειδί AI· αν δεν γραφτεί, το λέει', () => {
  const ready = () => { fill(true); const S = (k, v) => localStorage.setItem(k, JSON.stringify(v)); S('ergolav.profile', {name: 'Μυστικά Υδραυλικά', logo: 'aaaaaaaa'}); S('ergolav.logos', {aaaaaaaa: {url: 'α', at: 1}, bbbbbbbb: {url: 'β', at: 1}}); S('ergolav.apiKey', 'x');
    S('ergolav.profile.backup.2', {at: 1, profile: JSON.stringify({name: 'Άλλος', logo: 'bbbbbbbb'}), logos: JSON.stringify({aaaaaaaa: {url: 'α'}, bbbbbbbb: {url: 'β'}})}); };
  ready(); assert.equal(eraseLocal(A), true); const b = localStorage.getItem('ergolav.profile.backup.2'); assert.ok(b.includes('bbbbbbbb') && !b.includes('aaaaaaaa')); assert.equal(localStorage.getItem('ergolav.apiKey'), null);
  const set = Mem.prototype.setItem; for(const bad of ['ergolav.logos', 'ergolav.profile.backup.2']){ ready(); Mem.prototype.setItem = function(k, v){ if(k === bad) throw new Error('quota'); set.call(this, k, v); }; try { assert.equal(eraseLocal(A), false, bad); } finally { Mem.prototype.setItem = set; } }
});

test('με συγχρονισμό: λέει τι ΔΕΝ ανεβαίνει στον λογαριασμό, και μόνο του ίδιου', async () => {
  const { deviceOnly } = await import('../src/device-data.js'); globalThis.localStorage = new Mem();
  assert.equal(deviceOnly(A), ''); assert.equal(deviceOnly(null), '');
  localStorage.setItem('ergolav.expenses', JSON.stringify({[A]: [{id: 1, sum: 500, month: '2026-12'}], [B]: []})); localStorage.setItem('ergolav.stamp', JSON.stringify({[A]: 'x'})); localStorage.setItem('ergolav.work.' + A, '{}');
  localStorage.setItem('ergolav.terms', JSON.stringify({[A]: {days: 30}})); assert.equal(deviceOnly(A), 'τα έξοδα, η σφραγίδα, οι όροι σου, η προσφορά που έχεις στη μέση'); assert.equal(deviceOnly(B), '');
  // Θέσεις: μόνο ό,τι δεν ξαναβγαίνει από την καρτέλα του πελάτη.
  const loc = x => { localStorage.setItem('ergolav.locations', JSON.stringify([{id: id('d', 1), uid: B, client_id: id('c', 1), address_text: 'Οδός Δοκιμής 5', ...x}])); return deviceOnly(B); };
  localStorage.setItem('ergolav.clients', JSON.stringify([{id: id('c', 1), uid: B, name: 'Δοκιμή', address: 'Οδός Δοκιμής 5'}]));
  assert.equal(loc({}), ''); assert.equal(loc({lat: 37.9, lng: 23.7}), 'οι διευθύνσεις με τις σημειώσεις πρόσβασης'); assert.equal(loc({access_notes: 'δοκιμή'}), 'οι διευθύνσεις με τις σημειώσεις πρόσβασης'); assert.equal(loc({address_text: 'Άλλη 7'}), 'οι διευθύνσεις με τις σημειώσεις πρόσβασης'); assert.equal(loc({uid: A}), '');
});

test('κοινό κινητό, οι τιμές είναι του Α με όνομα: φεύγουν μαζί του, του Β στην άκρη μένουν', () => {
  fill(true); localStorage.setItem('ergolav.sync.device', A); localStorage.setItem('ergolav.sync.settings', JSON.stringify({[A]: {pushed: {}}})); localStorage.setItem('ergolav.kept.' + B + '.ergolav.vat', '13');
  assert.equal(eraseLocal(A), true); assert.equal(localStorage.getItem('ergolav.prices'), null); assert.equal(localStorage.getItem('ergolav.sync.device'), null); assert.equal(localStorage.getItem('ergolav.kept.' + B + '.ergolav.vat'), '13');
});

test('τιμές που δεν ξέρουμε ποιανού είναι: το σβήσιμο ενός λογαριασμού δεν τις παίρνει', () => {
  fill(false); localStorage.setItem('ergolav.kept.nobody.ergolav.prices', '{"y":1}'); localStorage.setItem('ergolav.sync.device', A); localStorage.setItem('ergolav.kept-asked.' + A, '1');
  assert.equal(eraseLocal(A), true); assert.equal(localStorage.getItem('ergolav.kept.nobody.ergolav.prices'), '{"y":1}'); assert.equal(localStorage.getItem('ergolav.kept-asked.' + A), null);
});
