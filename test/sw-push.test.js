// Ειδοποιήσεις μέσα στον service worker (sw.js): τι δείχνει όταν έρχεται μήνυμα και τι ανοίγει στο πάτημα.
// Με αληθινό service worker σε browser: tests/play-live.mjs (push).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {ROOT, isOff} from '../tools/sw-manifest.mjs';

const code = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const on = isOff(code) ? test.skip : test;      // διακόπτης ανάγκης: δεν υπάρχουν ειδοποιήσεις
const ID = '00000000-0000-4000-8000-000000000001', HOME = 'https://ergolav.app/max/';
const JOB = {id: ID, trade: 'Ηλεκτρολόγος', job: 'Πέφτει το ρελέ', area: 'Κυψέλη', when: 'Σήμερα'};

/** Ο service worker με ανοιχτά παράθυρα τα windows. */
function worker(windows = []){
  const handlers = {}, did = [];
  const self = {
    registration: {scope: HOME, async showNotification(title, options){ did.push({title, ...options}); }},
    clients: {
      async matchAll(o){ assert.equal(o.type, 'window'); assert.equal(o.includeUncontrolled, true, 'και παράθυρα που άνοιξαν πριν από τον service worker'); return windows; },
      async openWindow(url){ did.push(['open', new URL(url, HOME).href]); }
    },
    addEventListener: (type, f) => { handlers[type] = f; }
  };
  vm.runInNewContext(code, {self, URL, Set, Promise, caches: {}, Request: class {}});
  const fire = async (type, e) => { let p; handlers[type]({...e, waitUntil: x => { p = x; }}); assert.ok(p, 'waitUntil: αλλιώς ο browser τον κλείνει στη μέση'); await p; return JSON.parse(JSON.stringify(did.splice(0))); };
  return {
    push: data => fire('push', {data: data === undefined ? null : {json: () => JSON.parse(typeof data === 'string' ? data : JSON.stringify(data))}}),
    click: data => fire('notificationclick', {notification: {data, close: () => did.push('close')}}),
    did
  };
}
const win = (url, did, broken = false) => ({url, async focus(){ if(broken) throw new Error('InvalidAccessError'); did.push(['focus', url]); }, postMessage: m => did.push(['post', url, {...m}])});

on('νέο αίτημα: ειδικότητα στον τίτλο, δουλειά, περιοχή και πότε από κάτω', async () => {
  const [n, more] = await worker().push(JOB);
  assert.equal(more, undefined);
  assert.deepEqual(n, {title: 'Νέο αίτημα: Ηλεκτρολόγος', body: 'Πέφτει το ρελέ · Κυψέλη · Σήμερα', lang: 'el', tag: 'job-' + ID, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png',
    data: {id: ID, url: './?preview=play&job=' + ID}, navigate: './?preview=play&job=' + ID});
  for(const f of [n.icon, n.badge]) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
});

on('χαλασμένο ή άδειο μήνυμα: ποτέ σιωπή, γιατί το iPhone παίρνει πίσω την άδεια', async () => {
  for(const bad of [undefined, 'όχι json', 'null', '[]', {}, {id: '../../evil', trade: 5, job: {}, area: null}]){
    const all = await worker().push(bad);
    assert.equal(all.length, 1, String(bad));
    assert.deepEqual([all[0].title, all[0].body, all[0].data.url], ['Νέο αίτημα στο ergolav', 'Άνοιξε το ergolav για να το δεις.', './?preview=play&job='], String(bad));
  }
  const [n] = await worker().push({...JOB, job: '  ', when: undefined});
  assert.equal(n.body, 'Κυψέλη');
});

on('ανοιχτή εφαρμογή: χωρίς navigate, που θα ξαναφόρτωνε τη σελίδα και θα έχανε ό,τι γράφει', async () => {
  const shown = async (...urls) => (await worker(urls.map(u => win(u, []))).push(JOB))[0].navigate;
  assert.equal(await shown(HOME + '?preview=play'), undefined);
  assert.equal(await shown(HOME + 'index.html?preview=play&job=x'), undefined);
  for(const other of [HOME, HOME + '?preview=roles', HOME + 'legal/terms.html?preview=play', 'https://ergolav.app/app/?preview=play', 'https://ergolav.app/']) assert.ok(await shown(other), other);
});

on('πάτημα: έρχεται μπροστά η ανοιχτή εφαρμογή και ανοίγει το αίτημα, χωρίς νέο παράθυρο', async () => {
  const windows = [], w = worker(windows);
  windows.push(win(HOME, w.did), win(HOME + '?preview=play', w.did), win(HOME + '?preview=play&x=1', w.did));
  assert.deepEqual(await w.click({id: ID, url: 'x'}), ['close', ['focus', HOME + '?preview=play'], ['post', HOME + '?preview=play', {job: ID}]]);
});

on('πάτημα με κλειστή εφαρμογή, ή παράθυρο που δεν έρχεται μπροστά: ανοίγει κατευθείαν το αίτημα', async () => {
  const url = './?preview=play&job=' + ID, opened = HOME + '?preview=play&job=' + ID;
  assert.deepEqual(await worker().click({id: ID, url}), ['close', ['open', opened]]);
  const windows = [], w = worker(windows);
  windows.push(win(HOME + '?preview=play', w.did, true));
  assert.deepEqual(await w.click({id: ID, url}), ['close', ['open', opened]]);
  // Το δείγμα «είναι ανοιχτές» δεν έχει αίτημα: ανοίγει τη λίστα.
  assert.deepEqual(await worker().click(null), ['close', ['open', HOME + '?preview=play&job=']]);
});
