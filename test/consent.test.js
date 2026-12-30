// Αποδοχή των όρων της δοκιμής (src/consent.js) και κλειστές μετρήσεις για όποιον είναι στη δοκιμή.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION, KEY, accepted, accept, record } from '../src/consent.js';
import { track, metrics, setMetering, METRICS } from '../src/allaxe-store.js';

const A = 'user-a', B = 'user-b', mem = new Map();
globalThis.localStorage = {getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k)};
const db = (userId, answer = {error: null}, sent = []) => ({sent, get: async () => ({userId, client: {from: t => ({insert: async row => { sent.push([t, row]); return answer; }})}})});
beforeEach(() => { mem.clear(); });

test('η έκδοση είναι η ημερομηνία που γράφουν οι όροι της δοκιμής, και τη δέχεται η βάση', () => {
  const months = ['Ιανουαρίου', 'Φεβρουαρίου', 'Μαρτίου', 'Απριλίου', 'Μαΐου', 'Ιουνίου', 'Ιουλίου', 'Αυγούστου', 'Σεπτεμβρίου', 'Οκτωβρίου', 'Νοεμβρίου', 'Δεκεμβρίου'];
  const [y, m, d] = VERSION.split('-').map(Number);
  const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  assert.ok(read('legal/trial.html').includes(`Τελευταία αλλαγή: ${d} ${months[m - 1]} ${y}`));
  assert.ok(VERSION >= read('supabase/migrations/20261231000000_trial_join.sql').match(/a\.version >= '([\d-]+)'/)[1]);
});

test('πριν τη σύνδεση περιμένει, μετά δένεται με τον λογαριασμό και στέλνεται μία φορά, χωρίς χρήστη και ώρα', async () => {
  accept(); assert.equal(accepted(''), true); assert.equal(await record(async () => { throw 0; }, ''), false);
  const x = db(A);
  assert.equal(await record(x.get, A), true); assert.equal(await record(x.get, A), true);
  assert.deepEqual(x.sent, [['legal_acceptances', {document: 'trial', version: VERSION}]]);
  assert.equal(accepted(A), true); assert.equal(accepted(B), false, 'άλλος λογαριασμός δέχεται χωριστά');
});

test('χωρίς πίνακα, χωρίς σήμα ή με άλλον συνδεδεμένο: ξαναδοκιμάζει, ποτέ σφάλμα. Διπλή = έγινε', async () => {
  accept(A);
  assert.equal(await record(db(A, {error: {code: 'PGRST205'}}).get, A), false);
  assert.equal(await record(async () => { throw new Error('offline'); }, A), false);
  const other = db(B); assert.equal(await record(other.get, A), false); assert.deepEqual(other.sent, []);
  assert.equal(await record(db(A, {error: {code: '23505'}}).get, A), true);
});

test('παλιά έκδοση: ρωτά ξανά', () => { mem.set(KEY, JSON.stringify({v: '2026-01-01', uid: A, sent: true})); assert.equal(accepted(A), false); });

test('στη δοκιμή δεν γράφεται και δεν φεύγει καμία μέτρηση', () => {
  mem.delete(METRICS); track({ev: 'open'}); assert.equal(metrics().length, 1);
  setMetering(false); track({ev: 'open'}); assert.deepEqual(metrics(), []);
  setMetering(true); assert.equal(metrics().length, 1);
});
