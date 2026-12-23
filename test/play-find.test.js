import test from 'node:test';
import assert from 'node:assert/strict';
import {TRADES, blank, missing, summary} from '../src/play-find.js';
import {keepRequest, readRequest, tradeOf, SAMPLES} from '../src/play-jobs.js';

test('Ψάχνω τεχνικό: κάθε βήμα ζητά μόνο τα απαραίτητα', () => {
  const d = blank();
  assert.match(missing(0, d), /ειδικότητα/);
  d.trade = TRADES[0][0];
  assert.equal(missing(0, d), '');
  assert.ok(missing(1, d)); d.text = 'Στάζει'; assert.equal(missing(1, d), '');
  assert.match(missing(2, d), /περιοχή/); Object.assign(d, {area: 'Παγκράτι', place: 'Σπίτι'});
  assert.match(missing(2, d), /πότε/); d.when = 'Μόνο για τιμή'; assert.equal(missing(2, d), '');
  assert.equal(missing(3, d), '', 'οι προτιμήσεις είναι προαιρετικές');
  Object.assign(d, {name: 'Μαρία', phone: '690'}); assert.match(missing(4, d), /10 ψηφία/);
  d.phone = '690 000 0000'; assert.match(missing(4, d), /συγκατάθεσ/); d.ok = true; assert.equal(missing(4, d), '');
  assert.equal(summary(d, 2)[1][2], 'Στάζει · 2 φωτογραφίες');
  assert.equal(summary(d)[3][2], 'Χωρίς προτιμήσεις');
});

test('Δουλειές κοντά σου: ο τεχνικός δεν παίρνει ποτέ στοιχεία επικοινωνίας', () => {
  const m = new Map(), store = () => ({setItem: (k, v) => m.set(k, v), getItem: k => m.get(k) ?? null});
  const d = Object.assign(blank(), {trade: 'Υδραυλικός', jobs: ['Διαρροή'], area: 'Παγκράτι', name: 'Μαρία', phone: '6900000000'});
  keepRequest(d, store);
  assert.doesNotMatch([...m.values()].join(), /Μαρία|6900000000|name|phone|contact/);
  assert.equal(readRequest(store).area, 'Παγκράτι');
  assert.equal(readRequest(() => ({getItem: () => '{"trade":"x"}'})), null);
  assert.equal(tradeOf('Υδραυλικές εργασίες'), 'Υδραυλικός'); assert.equal(tradeOf('ΗΛΕΚΤΡΟΛΟΓΟΣ'), 'Ηλεκτρολόγος'); assert.equal(tradeOf(''), '');
  assert.ok(SAMPLES.every(s => s.sample && TRADES.some(t => t[0] === s.trade)));
});
