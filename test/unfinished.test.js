// Μισή προσφορά: κρατιέται ανά λογαριασμό, λήγει, σβήνει στην αποσύνδεση με σβήσιμο, και γυρίζει με τις τιμές που είχε διαλέξει.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, lineFor } from '../src/parse.js';
const m = new Map(); globalThis.localStorage = {get length(){ return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }};
const { saveWork, readWork, dropWork, packLine, unpackLine, WORK, KEEP_MS } = await import('../src/unfinished.js'), { eraseLocal } = await import('../src/device-data.js');
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', w = {text: 'δύο μπαταρίες νιπτήρα', client: 'Μαρία', phone: '6900000000', address: 'Οδός 1', screen: 's-listen'};

test('αποθήκευση ανά λογαριασμό· κενό κείμενο δεν γράφεται· λήγει σε 7 ημέρες· χαλασμένο δεν σπάει τίποτα', () => {
  assert.equal(saveWork(A, w, 1000), true); assert.equal(readWork(A, 2000).client, 'Μαρία'); assert.equal(readWork(B, 2000), null, 'άλλος λογαριασμός δεν τη βλέπει');
  assert.equal(saveWork(A, {...w, text: '   '}, 3000), false); assert.equal(readWork(A, 3000).text, w.text, 'το κενό δεν πατά ό,τι υπήρχε');
  assert.equal(readWork(A, 1000 + KEEP_MS), null); assert.equal(m.has(WORK + A), false);
  m.set(WORK + A, '{χαλασμένο'); assert.equal(readWork(A), null); saveWork(A, w); dropWork(A); assert.equal(readWork(A), null);
  assert.equal(saveWork(A, {...w, notes: 'x'.repeat(500_000)}), false, 'δεν γεμίζει τη μνήμη');
});
test('αποσύνδεση με σβήσιμο: φεύγει και η μισή προσφορά, όχι του άλλου', () => {
  saveWork(A, w); saveWork(B, w); assert.equal(eraseLocal(A), true); assert.equal(readWork(A), null); assert.ok(readWork(B)); dropWork(B);
});
test('οι γραμμές γυρίζουν όπως τις άφησε: ποσότητα, τιμή, τύπος, γραμμή που σβήστηκε', () => {
  const build = () => parse('δύο μπαταρίες νιπτήρα, πέντε πρίζες και μία λεκάνη').lines.map((l, i) => Object.assign(l, {n0: i})), now = build();
  Object.assign(now[0], {qty: 3, tier: 'custom', mat: 7150}); Object.assign(now[2], now[2].pick(now[2].options[1])); delete now[2].flag;
  const kept = JSON.parse(JSON.stringify([now[0], now[2]].map(packLine))), base = build(), back = kept.map(s => unpackLine(base[s.n0], s));
  assert.deepEqual(back.map(l => [l.id, l.qty, l.mat, l.name, l.tier]), [['mixer', 3, 7150, now[0].name, 'custom'], ['wc', 1, now[2].mat, now[2].name, undefined]]);
  assert.equal(typeof back[1].pick, 'function', 'μπορεί ακόμα να αλλάξει τύπο'); assert.equal('flag' in back[1], false);
  assert.ok(JSON.stringify(kept).length < 2000, 'μικρό: χωρίς τους τύπους του καταλόγου'); assert.equal(unpackLine(lineFor('shower', 1), {id: 'shower', qty: 2}).qty, 2);
});
