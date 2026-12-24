// Διεύθυνση με προτάσεις: ο αριθμός που έγραψε ο τεχνικός μένει, και το «βρέθηκε» δεν λέγεται για ό,τι δεν βρέθηκε.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let data;
beforeEach(() => { data = {}; globalThis.localStorage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; }}; });
const B = await import('../src/address-box.js');
const H = await import('../src/history.js');
const R = (o = {}) => ({label: 'x', street: 'Ερμού', housenumber: '', area: 'Αθήνα', postal_code: '10563', lat: 37.97, lng: 23.72, ...o});

test('έγραψε αριθμό και η πρόταση δεν έχει: μένει ο δικός του, και η θέση είναι κατά προσέγγιση', () => {
  assert.deepEqual(B.fromPick(R(), 'Ερμού 512'), {address_text: 'Ερμού 512', area: 'Αθήνα', postal_code: '10563', geo_status: 'auto', lat: 37.97, lng: 23.72});
  assert.equal(B.streetOf(R(), 'Ερμού 15Α, Αθήνα'), 'Ερμού 15Α'); assert.equal(B.streetOf(R({street: '28ης Οκτωβρίου'}), '28ης Οκτωβρίου 12'), '28ης Οκτωβρίου 12'); assert.equal(B.streetOf(R(), 'Ερμού'), 'Ερμού');
  assert.equal(B.streetOf(R({housenumber: '5'}), 'Ερμού 5'), 'Ερμού 5');
});
test('σίγουρη θέση μόνο όταν βρέθηκε ο ίδιος ο αριθμός', () => {
  assert.equal(B.pickStatus(R({housenumber: '5'}), 'Ερμού 5'), 'confirmed'); assert.equal(B.pickStatus(R({housenumber: '5'}), 'Ερμού'), 'confirmed'); assert.equal(B.pickStatus(R({housenumber: '12Α'}), 'Ερμού 12 α'), 'confirmed');
  assert.equal(B.pickStatus(R({housenumber: '7'}), 'Ερμού 5'), 'auto'); assert.equal(B.pickStatus(R({housenumber: '5', approx: true}), 'Ερμού 5'), 'auto'); assert.equal(B.pickStatus(R(), 'Ερμού'), 'auto');
  const only = B.fromPick(R({street: '', area: 'Χαλάνδρι'}), 'Αγίας Παρασκευής 999'); assert.deepEqual([only.address_text, only.area, only.geo_status, only.lat], ['Αγίας Παρασκευής 999', 'Χαλάνδρι', 'none', null], 'το κέντρο ενός δήμου δεν είναι η πόρτα του πελάτη');
});
test('κείμενο χωρίς πρόταση: μένει όπως γράφτηκε, η γνωστή περιοχή χωρίζεται', () => {
  assert.deepEqual(B.splitAddress('  Ολύμπου 15,  Κυψέλη 113 61 '), {address_text: 'Ολύμπου 15', area: 'Κυψέλη', postal_code: '11361'});
  assert.deepEqual(B.splitAddress('Ολύμπου 15, κουδούνι Χ'), {address_text: 'Ολύμπου 15, κουδούνι Χ', area: '', postal_code: ''}); assert.deepEqual(B.splitAddress('Ολύμπου 15'), {address_text: 'Ολύμπου 15', area: '', postal_code: ''});
});
test('υπηρεσία που δεν απαντά: δεν ξαναρωτιέται σε κάθε γράμμα, και ξαναδοκιμάζεται αργότερα', () => {
  B.markSearch('not_found', 1000); assert.equal(B.searchDown(1001), false); B.markSearch('unavailable', 1000); assert.equal(B.searchDown(1001), true); assert.equal(B.searchDown(1000 + 11 * 60e3), false); B.markSearch('unavailable', 1000); B.markSearch(null); assert.equal(B.searchDown(1001), false);
});
test('σύνδεση προσφοράς με τοποθεσία: μόνο οι κωδικοί, τίποτα από το περιεχόμενο', () => {
  const id = 'bbbbbbbb-0000-4000-8000-000000000001', L1 = 'aaaaaaaa-1111-4111-8111-000000000001', C1 = '11111111-1111-4111-8111-111111111111';
  H.saveQuote({id, no: 1, at: 1e12, title: 'Τ', client: 'Κ', rows: [], sum: {mat: 0, lab: 0, net: 0, vat: 0, total: 0}, vatRate: 24, profile: {name: 'Π'}, scheduled_date: '2026-12-24', scheduled_time: '09:00', duration_days: 1, status: 'won'});
  const before = H.getQuote(id); assert.equal(H.linkQuote(id, {client_id: C1, location_id: L1}), true); const {updated, client_id, location_id, ...rest} = H.getQuote(id), {updated: u0, ...was} = before;
  assert.deepEqual(rest, was); assert.deepEqual([client_id, location_id], [C1, L1]); assert.ok(updated > u0); assert.equal(H.linkQuote('bbbbbbbb-0000-4000-8000-000000000009', {client_id: C1}), false);
});
test('η άδεια τοποθεσίας ζητιέται μόνο στο πάτημα «Είμαι εκεί τώρα»', () => {
  const s = fs.readFileSync(new URL('../src/where-sheet.js', import.meta.url), 'utf8'); assert.equal([...s.matchAll(/getCurrentPosition/g)].length, 1);
  assert.ok(s.indexOf('getCurrentPosition') > s.indexOf("$('mapWhereHere').onclick")); assert.doesNotMatch(s, /watchPosition|fetch\(/);
});
