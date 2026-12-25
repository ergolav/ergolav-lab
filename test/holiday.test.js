// Χριστουγεννιάτικο λογότυπο (src/holiday.js): ως και τις 6/1/2027 και μετά ποτέ, χωρίς νέο ανέβασμα. Στον browser: tests/holiday.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isHoliday, dressUp } from '../src/holiday.js';
import { isOff } from '../tools/sw-manifest.mjs';

const at = s => Date.parse(s), read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('ως και τις 6/1 ώρα Ελλάδας, από τις 7/1 όχι· κενή ή λάθος ημερομηνία: ποτέ', () => {
  assert.equal(isHoliday(at('2026-12-25T12:00:00+02:00')), true);
  assert.equal(isHoliday(at('2027-01-06T23:59:59+02:00')), true, 'όλη η 6η μέσα');
  assert.equal(isHoliday(at('2027-01-07T00:00:00+02:00')), false, 'μεσάνυχτα: τέλος');
  assert.equal(isHoliday(at('2027-12-25T12:00:00+02:00')), false, 'δεν ξαναγυρίζει του χρόνου');
  for(const until of ['', undefined, 'αύριο']) assert.equal(isHoliday(at('2026-12-25T12:00:00+02:00'), until ?? ''), false);
});

test('ντύνει και ξεντύνει μόνο το εικονίδιο της καρτέλας και την κλάση του <html>', () => {
  const set = new Set(), tab = {href: 'icons/icon-192.png', getAttribute: () => tab.href, setAttribute: (_, v) => { tab.href = v; }}, asked = [];
  const doc = {documentElement: {classList: {toggle: (c, on) => { on ? set.add(c) : set.delete(c); }}}, querySelector: q => { asked.push(q); return tab; }};
  assert.equal(dressUp(doc, at('2027-01-06T20:00:00+02:00')), 'icons/holiday-mark.png');
  assert.deepEqual([[...set], tab.href], [['holiday'], 'icons/holiday-mark.png']);
  assert.equal(dressUp(doc, at('2027-01-07T00:00:01+02:00')), '');
  assert.deepEqual([[...set], tab.href], [[], 'icons/icon-192.png'], 'όπως ήταν');
  assert.deepEqual([...new Set(asked)], ['link[rel=icon]'], 'ποτέ το εικονίδιο της αρχικής οθόνης: στο iPhone θα έμενε και μετά τις γιορτές');
});

test('οι εικόνες υπάρχουν, είναι μικρές, και τις ξέρει ο service worker (φαίνονται και χωρίς σήμα)', () => {
  const sw = read('sw.js'), html = read('index.html');
  for(const [f, size] of [['icons/holiday-mark.png', 128], ['icons/holiday-logo.png', 216]]){
    const png = fs.readFileSync(new URL('../' + f, import.meta.url));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size], f);
    assert.ok(png.length < 20000, f);
    if(!isOff(sw)) assert.ok(sw.includes(f), f);      // με τον διακόπτη ανάγκης (tools/sw-off.js) δεν υπάρχει λίστα
  }
  assert.match(html, /\.holiday \.lg-logo\{background-image:url\(icons\/holiday-logo\.png\)\}/);
  assert.ok(!/holiday/.test(read('manifest.webmanifest')), 'η εγκατάσταση κρατά το κανονικό εικονίδιο');
});
