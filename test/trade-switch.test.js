// Σκέτος «διακόπτης»: νερού για όλους, φωτός για ηλεκτρολόγο (src/parse.js · forTrade).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse, forTrade } from '../src/parse.js';
const said = (text, trade) => forTrade(parse(text).lines, trade).map(l => `${l.qty} ${l.name}`);

test('ηλεκτρολόγος: ο σκέτος διακόπτης είναι φωτός, με τη δική του τιμή', () => {
  for(const t of ['Ηλεκτρολόγος', 'ΗΛΕΚΤΡΟΛΟΓΟΣ', 'Ηλεκτρολογικές εγκαταστάσεις']) assert.deepEqual(said('τρεις πρίζες και δύο διακόπτες', t), ['3 Πρίζα σούκο χωνευτή', '2 Διακόπτης φωτός χωνευτός'], t);
  const [l] = forTrade(parse('δύο διακόπτες 4 ευρώ ο ένας').lines, 'Ηλεκτρολόγος');
  assert.deepEqual([l.code, l.mat, l.quoted?.cents, l.options.length], ['ΚΩΔ. 60010', 650, 400, 6]);
});
test('ό,τι ειπώθηκε μένει, και για τους άλλους δεν αλλάζει τίποτα', () => {
  for(const [t, want] of [['γωνιακός διακόπτης', '1 Διακόπτης γωνιακός'], ['κεντρικός διακόπτης', '1 Διακόπτης σφαιρικός κεντρικός 3/4"'], ['διπλός διακόπτης', '1 Διακόπτης διπλός φωτός χωνευτός']]) assert.deepEqual(said(t, 'Ηλεκτρολόγος'), [want]);
  for(const t of ['', undefined, 'Υδραυλικός', 'Υδραυλικός - Ηλεκτρολόγος', 'Ανακαινίσεις']) assert.deepEqual(said('δύο διακόπτες', t), ['2 Διακόπτης γωνιακός'], t);
});
test('η εφαρμογή το περνά και στα τσιπάκια και στις γραμμές', () => {
  assert.equal(fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8').match(/parse\(text\); forTrade\(\w+\.lines, PROFILE\?\.trade\)/g)?.length, 2);
});
