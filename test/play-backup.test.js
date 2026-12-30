// «Αντίγραφο σε PDF» (src/play-backup.js): τι μετρά και με ποια σειρά. Η οθόνη και το αρχείο: tests/play-live.mjs (change).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { counts, inOrder } from '../src/play-backup.js';

test('μετρά προσφορές και διαφορετικούς πελάτες', () => {
  assert.deepEqual(counts([]), ['0 προσφορές', '0 πελάτες']);
  assert.deepEqual(counts([{client: 'Μαρία', client_id: 'α'}]), ['1 προσφορά', '1 πελάτης']);
  assert.deepEqual(counts([{client: 'Μαρία', client_id: 'α'}, {client: 'Μαρία', client_id: 'β'}, {client: 'Νίκος '}, {client: 'νίκος'}, {client: ''}]), ['5 προσφορές', '3 πελάτες']);
});
test('με τη σειρά του αριθμού, χωρίς να πειράζει τη λίστα', () => {
  const l = [{no: 3, at: 1}, {no: 1, at: 9}, {no: 1, at: 2}]; assert.deepEqual(inOrder(l).map(q => [q.no, q.at]), [[1, 2], [1, 9], [3, 1]]); assert.equal(l[0].no, 3);
});
