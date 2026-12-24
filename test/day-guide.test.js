// Ο βοηθός του Χάρτη: μία πρόταση για τη μέρα, και όλη η μέρα δυνατά. Έτοιμες προτάσεις, κανένα αίτημα.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { daySentence, dayAloud, atTime } from '../src/day-guide.js';

const job = (n, time, area, title = '', name = `Πελάτης ${n}`) => ({n, time, name, area, title});
test('μία πρόταση για τη μέρα', () => {
  assert.equal(daySentence([job(1, '09:00', 'Μελίσσια'), job(2, '12:30', ''), job(3, '17:00', '')]), 'Σήμερα έχεις 3 δουλειές. Ξεκινάς στις 9 από Μελίσσια.');
  assert.equal(daySentence([job(1, '10:00', 'Κυψέλη')]), 'Σήμερα έχεις 1 δουλειά, στις 10, Κυψέλη.');
  assert.equal(daySentence([job(1, '10:15', '')], 'Αύριο'), 'Αύριο έχεις 1 δουλειά, στις 10:15.');
  assert.equal(daySentence([job(1, '', 'Α'), job(2, '', 'Β')]), 'Σήμερα έχεις 2 δουλειές, χωρίς ώρα ακόμα.');
  assert.equal(daySentence([]), 'Σήμερα δεν έχεις δουλειές.');
  assert.deepEqual(['01:00', '01:30', '13:00', '09:05'].map(atTime), ['στη 1', 'στη 1:30', 'στις 13', 'στις 9:05']);
});
test('όλη η μέρα δυνατά, με μία φορά', () => {
  assert.equal(dayAloud([job(1, '09:00', 'Μελίσσια', 'Διαρροή.'), job(2, '12:30', 'Χαλάνδρι', 'Τι;', 'Παπάς Α.Ε.'), job(3, '', 'Μαρούσι', '...')]),
    'Σήμερα έχεις 3 δουλειές. Πρώτη, στις 9, Μελίσσια. Πελάτης 1. Διαρροή. Μετά, στις 12:30, Χαλάνδρι. Παπάς Α.Ε. Τι; Τελευταία, Μαρούσι. Πελάτης 3.');
  assert.equal(dayAloud([job(1, '10:00', 'Κυψέλη', 'Μπάνιο')]), 'Σήμερα έχεις 1 δουλειά, στις 10, Κυψέλη. Πελάτης 1. Μπάνιο.');
});
test('δεν μιλά με κανέναν: ούτε δίκτυο ούτε AI, και διαβάζει δυνατά μόνο με φωνή της συσκευής', () => {
  const read = f => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.doesNotMatch(read('day-guide.js'), /fetch|import|https?:/);
  assert.match(read('map-section.js'), /getVoices\(\)\.find\(v => v\.localService && /);
});
