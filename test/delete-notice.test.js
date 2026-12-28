// Διαγραφή λογαριασμού ΜΑΖΙ με τα δεδομένα της συσκευής: η εφαρμογή ξαναφορτώνει, και η οθόνη σύνδεσης λέει ότι η
// διαγραφή έγινε (πριν: ξαναφόρτωμα χωρίς κανένα μήνυμα). Σε πραγματικό browser: tests/browser/account.e2e.mjs, 9β.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { keepNotice, takeNotice, NOTICE, NOTICES } from '../src/account-ui.js';

function fakeWin(){
  const data = {};
  return {data, sessionStorage: {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; }}};
}

test('το μήνυμα κρατιέται για ένα ξαναφόρτωμα και διαβάζεται ΜΙΑ φορά', () => {
  const w = fakeWin();
  keepNotice('deleted', w);
  assert.equal(w.data[NOTICE], 'deleted', 'αποθηκεύεται μόνο το κλειδί, όχι το κείμενο');
  assert.match(takeNotice(w), /διαγράφηκε/);
  assert.equal(takeNotice(w), '', 'δεύτερη φορά: τίποτα');
  assert.equal(w.data[NOTICE], undefined);
});

test('μόνο γνωστά μηνύματα: άγνωστο ή πειραγμένο κλειδί δεν δείχνει τίποτα', () => {
  const w = fakeWin();
  keepNotice('<img src=x onerror=alert(1)>', w);
  assert.equal(w.data[NOTICE], undefined);
  for(const k of ['<b>x</b>', '__proto__', 'constructor', 'toString']){
    w.data[NOTICE] = k;
    assert.equal(takeNotice(w), '', k);
  }
  assert.deepEqual(Object.keys(NOTICES), ['deleted', 'gone', 'maybe', 'erasedSynced', 'erased', 'erasedShared', 'eraseFailed', 'all', 'full', 'onlyHere', 'other']);
});

test('χωρίς sessionStorage (ιδιωτική λειτουργία, μπλοκαρισμένη αποθήκευση): κανένα σφάλμα', () => {
  const w = {get sessionStorage(){ throw new Error('blocked'); }};
  assert.doesNotThrow(() => keepNotice('deleted', w));
  assert.equal(takeNotice(w), '');
});

test('το «σβήσε τη συσκευή» δεν σβήνει το μήνυμα: είναι στο sessionStorage, όχι στο localStorage', () => {
  const ui = fs.readFileSync(new URL('../src/account-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /if\(r\.wiped\)\{ keepNotice\('deleted'\); return reload\(\); \}/);
  assert.match(ui, /const notice = takeNotice\(\);[^\n]*\n\s*if\(locked\) openLogin\(said\(notice\)\);/);
  assert.match(NOTICE, /^ergolav\./);
  const acc = fs.readFileSync(new URL('../src/account.js', import.meta.url), 'utf8');
  const wipe = acc.slice(acc.indexOf('if(wipeLocal){'), acc.indexOf('if(wipeLocal){') + 300);
  assert.match(wipe, /const s = store\(\)/);
  assert.doesNotMatch(wipe, /sessionStorage/);
});
