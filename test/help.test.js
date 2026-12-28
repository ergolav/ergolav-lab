// «Βοήθεια» στον λογαριασμό (src/help.js) και τα τελευταία σφάλματα που κρατά η συσκευή (src/monitor.js · keepErrors): τίποτα δεν φεύγει μόνο
// του, και μέσα στο μήνυμα δεν υπάρχει ποτέ όνομα, τηλέφωνο ή διεύθυνση.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { details, helpUrl, mountHelp, HELP_EMAIL } from '../src/help.js';
import { keepErrors, keptErrors, KEPT, MAX_EVENTS } from '../src/monitor.js';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36';
const win = {navigator: {userAgent: UA}, location: {pathname: '/max/'}, innerWidth: 390, innerHeight: 844};
const NOW = Date.parse('2027-01-05T08:07:00Z');
function memory(){ const m = new Map(), store = () => ({getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v)}); return {store, raw: () => m.get(KEPT) ?? ''}; }
function page(o = {}){ const on = {}, mem = memory(); const api = keepErrors({release: 'abc1234', win: {addEventListener: (e, f) => { on[e] = f; }}, store: mem.store, now: () => NOW, ...o}); return {on, mem, api, list: () => keptErrors(mem.store)}; }

test('τα σφάλματα μένουν στη συσκευή χωρίς DSN: τύπος, αρχείο, γραμμή, έκδοση και ώρα Ελλάδας, ποτέ στοιχεία προσώπων', () => {
  const p = page(), e = new TypeError('Λάθος στην προσφορά του Γιώργου Παπαδόπουλου, Ερμού 25, τηλ. 6912345678');
  e.stack = 'TypeError: x\n    at renderPdf (https://ergolav.app/max/src/app.js?v=abc1234:880:12)'; p.on.error({error: e});
  assert.equal(p.list().length, 1); const {at, text} = p.list()[0];
  assert.equal(at, '5/1 10:07'); assert.match(text, /^TypeError: .*\(app\.js:880\) \[abc1234\]$/);
  p.on.unhandledrejection({reason: 'ο πελάτης giorgos@example.com'}); p.on.error({message: 'Script error.'});
  for(const who of ['Γιώργ', 'Παπαδ', 'Ερμού', '6912345678', 'giorgos', 'πελάτης']) assert.ok(!p.mem.raw().includes(who), who);
  assert.deepEqual(p.list().map(e => e.text.split(':')[0]), ['Error', 'UnhandledRejection', 'TypeError'], 'το πιο πρόσφατο πρώτο');
});

test('έως πέντε, το ίδιο μία φορά, έως MAX_EVENTS ανά άνοιγμα, και χαλασμένη ή κλειστή μνήμη δεν πετά σφάλμα', () => {
  const p = page(); for(const n of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'a']) p.api.report({name: 'SyncError', message: n});
  assert.deepEqual(p.list().map(e => e.text), ['a', 'g', 'f', 'e', 'd'].map(n => `SyncError: ${n} [abc1234]`));
  let writes = 0; const q = page({store: () => ({getItem: () => null, setItem: () => { writes++; }})}); for(let i = 0; i < MAX_EVENTS + 20; i++) q.on.error({error: new Error('loop')}); assert.equal(writes, MAX_EVENTS);
  for(const junk of ['{', 'null', '5', '{"a":1}', '[null,5,{"at":1,"text":"x"},{"at":"1/1","text":"ok"}]']) assert.equal(keptErrors(() => ({getItem: () => junk})).length, junk.includes('ok') ? 1 : 0, junk);
  const shut = () => { throw new Error('SecurityError'); }; assert.deepEqual(keptErrors(shut), []); page({store: shut}).on.error({error: new Error('x')});
});

test('μήνυμα βοήθειας: έκδοση, συσκευή και σφάλματα φαίνονται μέσα στο μήνυμα· τίποτα για πελάτες ή προσφορές', () => {
  const text = details({build: 'abc1234', view: 'δοκιμή', win, errors: [{at: '5/1 10:07', text: 'TypeError: x (app.js:880) [abc1234]'}]});
  assert.equal(text, `Έκδοση: abc1234 · /max/ · δοκιμή\nΣυσκευή: ${UA}\nΟθόνη: 390×844 · Από εικονίδιο: όχι · Σήμα: ναι\nΣφάλματα:\n5/1 10:07 TypeError: x (app.js:880) [abc1234]`);
  assert.match(details({win, errors: []}), /Σφάλματα: κανένα$/);
  const url = new URL(helpUrl({build: 'abc1234', win, errors: []}));
  assert.deepEqual([url.protocol, url.pathname, url.searchParams.get('subject')], ['mailto:', HELP_EMAIL, 'ergolav: βοήθεια']);
  assert.match(decodeURIComponent(url.search), /&body=Τι έγινε:\n\n\n\n———\n[^\n]*σβήσ’ το αν δεν θέλεις[^\n]*\nΈκδοση: abc1234 · \/max\/\n/); assert.ok(!url.search.includes('+'), 'το κενό ως %20: κάποιες εφαρμογές email δείχνουν το +');
});

test('το κουμπί φτιάχνει το μήνυμα τη στιγμή που το πατά· η διεύθυνση φαίνεται και χωρίς εφαρμογή email', () => {
  const a = {href: '', addEventListener: (type, f) => { a.click = f; }}; let view = 'δοκιμή';
  globalThis.localStorage = {getItem: () => null};
  try { mountHelp({build: 'v1', view: () => view, doc: {getElementById: id => id === 'helpMail' ? a : null}}); assert.equal(a.href, ''); view = 'ομάδα'; a.click(); } finally { delete globalThis.localStorage; }
  assert.match(decodeURIComponent(a.href), /Έκδοση: v1[^\n]*· ομάδα\n/);
  const html = read('index.html'), card = html.slice(html.indexOf('id="helpBox"'), html.indexOf('id="acctPwOpen"'));
  assert.match(card, /<span class="help-mail">myergolav@gmail\.com<\/span>/); assert.match(card, /id="helpMail" href="mailto:myergolav@gmail\.com"/);
  for(const page of ['terms', 'privacy']) assert.match(card, new RegExp(`href="legal/${page}\\.html"`));
  for(const f of ['legal/privacy.html', 'legal/terms.html', 'landing/index.html', 'landing/delete-account/index.html']) assert.ok(read(f).includes(HELP_EMAIL), f + ': ίδια διεύθυνση');
});
