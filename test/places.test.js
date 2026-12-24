// Τι κείμενο φεύγει στην πλοήγηση: οδός, αριθμός, γνωστή περιοχή. Ποτέ όνομα, τηλέφωνο ή ό,τι άλλο γράφτηκε μετά το κόμμα.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapText, knownArea, telOf } from '../src/places.js';
import { dayItems } from '../src/day-jobs.js';

test('ονόματα και τηλέφωνα στο πεδίο «Όνομα πελάτη, περιοχή» δεν φεύγουν', () => {
  const deps = {getLocation: () => null, locationsOf: () => [], getClient: () => null}, D = '2026-12-24';
  const address = (client, client_address) => dayItems([{id: 'x', no: 1, client, client_address, status: 'sent', duration_days: 1, scheduled_date: D}], D, deps)[0].address;
  assert.equal(address('Παπαδόπουλος, Γιάννης 6971234567', 'Νίκης 5'), 'Νίκης 5');
  assert.equal(address('Παπαδόπουλος, Γιάννης', 'Νίκης 5'), 'Νίκης 5'); assert.equal(address('Μαρία, Μελίσσια', 'Νίκης 5'), 'Νίκης 5, Μελίσσια');
  assert.equal(address('Μαρία, Μελίσσια', ''), '', 'μόνο περιοχή: δεν στέλνουμε κάπου στο περίπου');
  assert.equal(mapText('Νίκης 5, 697 123 4567', 'Χαλάνδρι'), 'Νίκης 5, Χαλάνδρι'); assert.equal(mapText('Νίκης 5 +30 210-1234567'), 'Νίκης 5'); assert.equal(mapText('6971234567', 'Χαλάνδρι'), '');
  assert.equal(mapText('Νίκης 5, Χαλάνδρι', 'Χαλάνδρι'), 'Νίκης 5, Χαλάνδρι', 'όχι δύο φορές'); assert.equal(mapText('Λεωφ. Μεσογείων 415', 'Αγ. Παρασκευή'), 'Λεωφ. Μεσογείων 415, Αγ. Παρασκευή');
});
test('γνωστές περιοχές: τόνοι, κεφαλαία, συντομογραφίες, ΤΚ', () => {
  for(const a of ['Χαλάνδρι', 'ΧΑΛΑΝΔΡΙ', 'Ν. Σμύρνη', 'Ν.Σμύρνη', 'Αγ. Παρασκευή', 'Παλαιό Φάληρο', 'Π. Φάληρο', 'Χαλάνδρι 15232', 'Χαλάνδρι 152 32', 'Λάρισα', 'Αθήνα']) assert.equal(knownArea(a), true, a);
  for(const a of ['', 'Γιάννης', 'κουδούνι 3', 'Χαλάνδρι 6971234567', '3ος όροφος', 'Μαρία Χαλάνδρι', '.']) assert.equal(knownArea(a), false, a);
});
test('κλήση: ένας αριθμός, ο πρώτος', () => {
  assert.deepEqual(['6971234567 2109876543', '697 123 4567', '+30 697-123-4567', '0030 2101234567', '210 1234567 / 6971234567', '112', 'δεν έχει', '', null].map(telOf), ['6971234567', '6971234567', '+306971234567', '00302101234567', '2101234567', '112', '', '', '']);
});
