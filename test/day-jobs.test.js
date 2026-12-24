// Οι δουλειές της μέρας στον Χάρτη: μέρες, σειρά, ποια είναι η επόμενη, η ετικέτα. Ώρα Ελλάδας.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayTabs, dayItems, dayName, nextJob, nextBusyDay, mapLabel, clock, dayRoute, withoutDay } from '../src/day-jobs.js';
import { navUrlStops } from '../src/nav.js';
import { clientDots } from '../src/map-section.js';

const D = '2026-12-24', NEXT = '2026-12-25';
const at = (h, m = 0) => Date.UTC(2026, 11, 24, h - 2, m);      // ώρα Ελλάδας, χειμώνας
const q = (no, o = {}) => ({id: 'q' + no, no, client: `Πελάτης ${no}, Χαλάνδρι`, status: 'sent', duration_days: 1, scheduled_date: D, scheduled_time: null, ...o});
const L = {l1: {id: 'l1', client_id: 'c1', geo_status: 'confirmed', lat: 38, lng: 23.8, address_text: 'Α 1', area: 'Μαρούσι', access_notes: '3ος'},
  l2: {id: 'l2', client_id: 'c2', geo_status: 'auto', lat: 38.1, lng: 23.7, address_text: 'Β 2', area: ''}, l3: {id: 'l3', client_id: 'c3', geo_status: 'none', lat: null, lng: null, address_text: 'Γ 3', area: 'Ψυχικό'}};
const deps = {getLocation: id => L[id] ?? null, locationsOf: c => Object.values(L).filter(l => l.client_id === c), getClient: id => id === 'c9' ? {phone: '6900000009', address: '', area: 'Κηφισιά'} : null};
const pick = (list, now, day = D) => { const {item, past} = nextJob(dayItems(list, day, deps), day, now); return [item?.q.no ?? null, past]; };

test('επόμενη με ώρα: η πρώτη που η ώρα της δεν πέρασε πάνω από μία ώρα', () => {
  const list = [q(1, {scheduled_time: '09:00'}), q(2, {scheduled_time: '12:30'}), q(3, {scheduled_time: '17:00'})];
  assert.deepEqual(pick(list, at(8)), [1, false]);
  assert.deepEqual(pick(list, at(10, 0)), [1, false], 'ακριβώς μία ώρα: ακόμα αυτή');
  assert.deepEqual(pick(list, at(10, 1)), [2, false]);
  assert.deepEqual(pick(list, at(18, 0)), [3, false]);
  assert.deepEqual(pick(list, at(18, 1)), [3, true], 'πέρασαν όλες: η τελευταία, και το λέμε');
});
test('χωρίς ώρα: η πρώτη στη σειρά· με ανάμικτες, όσες δεν έχουν ώρα δεν περνάνε ποτέ', () => {
  assert.deepEqual(pick([q(5), q(4)], at(20)), [4, false]);
  assert.deepEqual(pick([q(1, {scheduled_time: '09:00'}), q(2)], at(20)), [2, false]);
  assert.deepEqual(pick([], at(9)), [null, false]);
});
test('άλλη μέρα: η πρώτη της, ό,τι ώρα κι αν είναι τώρα· η «σημερινή» μέρα αλλάζει στα μεσάνυχτα Ελλάδας', () => {
  const list = [q(1, {scheduled_time: '00:30'}), q(2, {scheduled_time: '23:50'}), q(3, {scheduled_date: NEXT, scheduled_time: '00:10'}), q(4, {scheduled_date: NEXT, scheduled_time: '09:00'})];
  assert.deepEqual(pick(list, at(20), NEXT), [3, false]);
  const late = Date.UTC(2026, 11, 24, 21, 59), after = Date.UTC(2026, 11, 24, 22, 1);      // 23:59 και 00:01
  assert.equal(dayName(D, late), 'Σήμερα'); assert.equal(dayName(NEXT, late), 'Αύριο'); assert.equal(dayName(NEXT, after), 'Σήμερα');
  assert.deepEqual(pick(list, late), [2, false]); assert.deepEqual(pick(list, after, NEXT), [3, false]);
  assert.equal(clock(Date.UTC(2026, 6, 1, 6, 5)), 9 * 60 + 5, 'θερινή ώρα');
});
test('οι δουλειές της μέρας: όλες μαζί με τη σειρά, όχι οι «Χάθηκε»· οι πολυήμερες κάθε μέρα τους', () => {
  const list = [q(1, {scheduled_time: '13:00', location_id: 'l1'}), q(2, {scheduled_time: '08:30', client_id: 'c2'}), q(3, {status: 'lost'}), q(4, {client_id: 'c3', client_phone: '210 1'}), q(5, {scheduled_date: '2026-12-22', scheduled_time: '07:00', duration_days: 3, client_id: 'c9'}), q(6, {client: 'Νίκος', client_address: 'Δ 4'})];
  const items = dayItems(list, D, deps);
  assert.deepEqual(items.map(i => [i.n, i.q.no, i.time, i.pinned, i.faint, i.address, i.area, i.phone, i.notes]), [
    [1, 2, '08:30', true, true, 'Β 2, Χαλάνδρι', 'Χαλάνδρι', '', ''], [2, 1, '13:00', true, false, 'Α 1, Μαρούσι', 'Μαρούσι', '', '3ος'], [3, 4, '', false, false, 'Γ 3, Ψυχικό', 'Ψυχικό', '210 1', ''],
    [4, 5, '', false, false, '', 'Κηφισιά', '6900000009', ''], [5, 6, '', false, false, 'Δ 4', '', '', '']]);
  assert.equal(mapLabel(items, D, at(9)), '5 δουλειές σήμερα · 3 χωρίς θέση');
  assert.equal(mapLabel(items.slice(0, 1), D, at(9)), '1 δουλειά σήμερα');
  assert.equal(mapLabel(items.slice(0, 2), '2026-12-26', at(9)), '2 δουλειές · Σάβ 26'); assert.equal(mapLabel(items.slice(0, 2), NEXT, at(9)), '2 δουλειές αύριο');
});
test('επτά μέρες με τις δουλειές τους, και η επόμενη μέρα με δουλειά', () => {
  const list = [q(1), q(2), q(3, {status: 'lost'}), q(4, {scheduled_date: '2026-12-26', duration_days: 2}), q(5, {scheduled_date: null})];
  assert.deepEqual(dayTabs(list, at(9)).map(t => `${t.name}:${t.n}`), ['Σήμερα:2', 'Αύριο:0', 'Σάβ 26:1', 'Κυρ 27:1', 'Δευ 28:0', 'Τρί 29:0', 'Τετ 30:0']);
  assert.equal(nextBusyDay(list, D), '2026-12-26'); assert.equal(nextBusyDay(list, '2026-12-27'), null);
});
test('όλοι οι πελάτες: μία κουκίδα ανά θέση', () => {
  const dots = clientDots([{id: 'c1', name: 'Α', phone: '1'}, {id: 'c2', name: 'Β'}, {id: 'c3', name: 'Γ'}], deps.locationsOf);
  assert.deepEqual(dots.map(d => [d.name, d.faint, d.address, d.phone]), [['Α', false, 'Α 1, Μαρούσι', '1'], ['Β', true, 'Β 2', '']]);
});
test('όλη η μέρα στο Google Maps: από την επόμενη και μετά, με τη σειρά, μόνο θέση ή διεύθυνση', () => {
  const list = [q(1, {scheduled_time: '09:00', location_id: 'l1'}), q(2, {scheduled_time: '11:00', client: 'Παππάς, Γιάννης 6971234567', client_phone: '6971234567', client_address: 'Νίκης 5, κουδούνι Παππά'}), q(3, {scheduled_time: '12:00', client_address: 'Νίκης 5'}), q(4, {scheduled_time: '13:00'}), q(5, {scheduled_time: '17:00', client_address: 'Ερμού 8'})];
  const items = dayItems(list, D, deps), all = dayRoute(items, D, at(8));
  assert.deepEqual([all.stops.map(s => s.to), all.missing, all.rest], [['38.000000,23.800000', 'Νίκης 5', 'Νίκης 5, Χαλάνδρι', 'Ερμού 8, Χαλάνδρι'], 1, false]);
  assert.deepEqual([dayRoute(items, D, at(11, 30)).stops.map(s => s.to), dayRoute(items, D, at(11, 30)).rest], [['Νίκης 5', 'Νίκης 5, Χαλάνδρι', 'Ερμού 8, Χαλάνδρι'], true]);
  assert.deepEqual(dayRoute(items, D, at(19)).stops, [], 'πέρασαν όλες'); assert.equal(dayRoute(items, NEXT, at(19)).stops.length, 4, 'άλλη μέρα: όλες');
  assert.equal(dayRoute([items[2], items[2]], D, at(8)).stops.length, 1, 'ίδια στάση μία φορά');
});
test('όρια της Google: 3 ενδιάμεσες στο κινητό, 9 αλλού, 2.048 χαρακτήρες', () => {
  const stops = Array.from({length: 12}, (_, i) => `38.${100000 + i},23.${100000 + i}`), parts = u => { const p = new URL(u).searchParams; return [p.get('waypoints').split('|').length, p.get('destination')]; };
  assert.deepEqual([navUrlStops(stops).n, ...parts(navUrlStops(stops).url)], [4, 3, stops[3]]); assert.deepEqual([navUrlStops(stops, 10).n, ...parts(navUrlStops(stops, 10).url)], [10, 9, stops[9]]);
  assert.equal(navUrlStops(stops.slice(0, 1)), null);
  const long = Array.from({length: 10}, (_, i) => `Λεωφόρος Βασιλέως Κωνσταντίνου ${i}, Παλαιό Φάληρο`), r = navUrlStops(long, 10); assert.ok(r.url.length <= 2048 && r.n >= 2 && r.n < 10, `${r.n} στάσεις, ${r.url.length}`);
  assert.doesNotMatch(r.url, /origin/, 'ξεκινά από εκεί που είναι');
});
test('κλεισμένες χωρίς μέρα: μόνο οι «Κλείστηκε»', () => {
  assert.deepEqual(withoutDay([q(3, {status: 'won', scheduled_date: null}), q(1, {status: 'won', scheduled_date: null}), q(2, {status: 'won'}), q(4, {scheduled_date: null})]).map(x => x.no), [1, 3]);
});
