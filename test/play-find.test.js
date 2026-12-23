import test from 'node:test';
import assert from 'node:assert/strict';
import {TRADES, blank, missing, summary} from '../src/play-find.js';
import {tradeOf, SAMPLES} from '../src/play-jobs.js';
import {keepRequest, readRequest, setReply, setPicked, contactIfPicked, syncQuote, acceptQuote, receive, link, onRequest, clearRequest} from '../src/play-request.js';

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
  const m = new Map(), store = () => ({setItem: (k, v) => m.set(k, v), getItem: k => m.get(k) ?? null, removeItem: k => m.delete(k)});
  const d = Object.assign(blank(), {trade: 'Υδραυλικός', jobs: ['Διαρροή'], area: 'Παγκράτι', name: 'Μαρία', phone: '6900000000'});
  keepRequest(d, store);
  assert.doesNotMatch(JSON.stringify(readRequest(store)), /Μαρία|6900000000|phone|contact/);
  assert.equal(contactIfPicked(store), null);
  assert.equal(setPicked('me', store), false, 'χωρίς απάντηση δεν διαλέγεται');
  assert.ok(setReply({name: 'Γ', when: 'αύριο'}, store)); assert.equal(contactIfPicked(store), null);
  assert.ok(setPicked('me', store)); assert.equal(contactIfPicked(store).phone, '6900000000');
  assert.equal(setReply({name: 'Χ'}, store), false, 'μετά την επιλογή η απάντηση κλειδώνει');
  const at = readRequest(store).pickedAt;
  const q = (client, at, id) => ({client, at, id, sum: {total: 5000, lab: 1000}, rows: []});
  syncQuote([q('Μαρία', at - 1, 'a'), q('Άλλη', at + 1, 'b')], store); assert.equal(readRequest(store).quote, null, 'παλιά ή ξένη προσφορά δεν φεύγει');
  syncQuote([q('Μαρία', at + 1, 'c')], store); assert.equal(readRequest(store).quote.id, 'c');
  acceptQuote(store); assert.equal(readRequest(store).quote.status, 'won');
  assert.equal(readRequest(store).area, 'Παγκράτι');
  assert.equal(readRequest(() => ({getItem: () => '{"trade":"x"}'})), null);
  assert.equal(tradeOf('Υδραυλικές εργασίες'), 'Υδραυλικός'); assert.equal(tradeOf('ΗΛΕΚΤΡΟΛΟΓΟΣ'), 'Ηλεκτρολόγος'); assert.equal(tradeOf(''), '');
  assert.ok(SAMPLES.every(s => s.sample && TRADES.some(t => t[0] === s.trade)));
});

test('Σύνδεση δύο συσκευών: οι αλλαγές φεύγουν μία φορά και ό,τι έρχεται δεν ξαναστέλνεται', () => {
  const mk = () => { const m = new Map(); return () => ({setItem: (k, v) => m.set(k, v), getItem: k => m.get(k) ?? null, removeItem: k => m.delete(k)}); };
  const a = mk(), b = mk(), out = [];
  link({create: (r, c) => out.push(['create', r, c]), patch: p => out.push(['patch', p]), clear: () => out.push(['clear'])});
  let n = 0; const off = onRequest(() => n++);
  keepRequest(Object.assign(blank(), {trade: 'Υδραυλικός', name: 'Μαρία', phone: '6900000000'}), a);
  assert.equal(out.length, 1); assert.doesNotMatch(JSON.stringify(out[0][1]), /Μαρία|690/);
  receive(out[0][1], null, b); assert.equal(out.length, 1); assert.equal(n, 2);
  receive(out[0][1], null, b); assert.equal(n, 2, 'ίδιο περιεχόμενο: καμία ειδοποίηση');
  setReply({name: 'Γ', when: 'αύριο'}, b); assert.deepEqual(Object.keys(out[1][1]), ['reply']);
  clearRequest(b); assert.equal(out[2][0], 'clear'); assert.equal(readRequest(b), null);
  off(); link(null);
});
