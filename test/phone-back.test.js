// «Πίσω» του κινητού (src/phone-back.js) με ψεύτικο browser, που εφαρμόζει τους κανόνες που μετρήθηκαν σε Chromium και WebKit.
// Η αληθινή διαδρομή σε browser: tests/play-live.mjs (PLAY_ONLY=back) και tests/phone-back.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mountPhoneBack} from '../src/phone-back.js';

/** Μία καρτέλα: το ιστορικό ζει όσο κι αυτή, η σελίδα ξαναφτιάχνεται σε κάθε φόρτωση. Θέση 0 = η σελίδα πριν από την εφαρμογή. */
function tab(t, {lag = 10} = {}){
  t.mock.timers.enable({apis: ['setTimeout', 'Date'], now: 1e6});
  const entries = [null, {state: null}], wrong = [], b = {at: 1, out: false, hops: 0, wrong, entries};
  let on = {}, watch = [], active = false, touchedAt = -Infinity, reloading = false, load = null;
  const fire = (type, e = {}) => { for(const f of on[type] || []) f(e); };
  // Δύο κινήσεις στη σειρά αθροίζονται: η δεύτερη μετράει από εκεί που έφτασε η πρώτη, όπως στους αληθινούς browser.
  const move = (n, ui) => setTimeout(() => {
    const to = b.at + n;
    if(b.out || to < 0 || to >= entries.length || b.lose) return;
    if(reloading) wrong.push('το ξαναφόρτωμα ακυρώθηκε');
    b.at = to;
    if(ui) active = false;
    if(!entries[to]) b.out = true; else fire('popstate');
  }, lag);
  const win = () => ({
    document: {readyState: 'complete', body: {hidden: false}},
    history: {
      get state(){ return entries[b.at].state; },
      replaceState(s){ entries[b.at].state = structuredClone(s); },
      pushState(s){
        if(!active) wrong.push('pushState χωρίς άγγιγμα μετά το τελευταίο «πίσω»: το Chrome θα προσπερνούσε όλες τις θέσεις');
        if(Date.now() - touchedAt > 10000) wrong.push('pushState πάνω από 10″ μετά το άγγιγμα: το Safari θα την προσπερνούσε');
        entries.length = b.at + 1; entries.push({state: structuredClone(s)}); b.at++;
      },
      go(n){ b.hops++; if(!n) wrong.push('history.go(0) ξαναφορτώνει τη σελίδα'); if(reloading) wrong.push('history.go μετά το reload το ακυρώνει'); move(n); }
    },
    location: {reload(){ b.reloads = (b.reloads || 0) + 1; b.reload(); }},
    addEventListener(type, f){ (on[type] ||= []).push(f); },
    MutationObserver: class { constructor(f){ this.f = f; } observe(){ watch.push(this.f); } }
  });
  return Object.assign(b, {
    /** Φορτώνει την εφαρμογή. app(b) → ό,τι θέλει το mountPhoneBack. */
    open(app){ load = () => { on = {}; watch = []; active = false; reloading = false; mountPhoneBack({...app(b), win: win()}); }; load(); },
    reload(ms = 40){ if(!reloading){ reloading = true; setTimeout(() => load(), ms); } },
    paint(){ for(const f of watch) f([], {}); },
    touch(){ active = true; touchedAt = Date.now(); fire('pointerup', {isTrusted: true}); fire('click', {isTrusted: true}); },
    key(key, isTrusted = true){ fire('keydown', {isTrusted, key}); },
    hash(){ entries.length = b.at + 1; entries.push({state: null}); b.at++; fire('popstate'); },      // σύνδεσμος με #
    back(){ move(-1, true); },
    forward(){ move(1, true); },
    async wait(ms = 400){ for(let i = 0; i < ms; i += 10){ t.mock.timers.tick(10); for(let k = 0; k < 4; k++) await null; } }
  });
}

/** Μικρή εφαρμογή: το μονοπάτι των ανοιχτών οθονών. Το «πίσω» της κλείνει την τελευταία, εκτός αν η οθόνη αρνηθεί. */
function app(b, start = ['roles']){
  const a = {path: [...start], calls: 0, refuse: false, slow: 0, leaving: false};
  a.show = (...path) => { a.path = path; b.paint(); };
  a.enter = name => { b.touch(); a.show(...a.path, name); };
  a.arrow = () => { b.touch(); a.show(...a.path.slice(0, -1)); };                 // το ‹ της εφαρμογής
  a.deps = {place: () => a.path.at(-1), atTop: () => a.path.at(-1) === 'roles', leaving: () => a.leaving,
    async back(){ a.calls++; if(a.onBack) return a.onBack(); if(a.slow) await new Promise(r => setTimeout(r, a.slow)); if(!a.refuse) a.show(...a.path.slice(0, -1)); }};
  b.open(() => { a.loads = (a.loads || 0) + 1; a.leaving = false; return a.deps; });
  return a;
}

test('πίσω ένα βήμα κάθε φορά, και από την πρώτη οθόνη βγαίνει με το πρώτο πάτημα', async t => {
  const b = tab(t), a = app(b);
  for(const s of ['start', 'listen', 'lines', 'pdf']){ a.enter(s); await b.wait(); }
  for(const s of ['lines', 'listen', 'start', 'roles']){ b.back(); await b.wait(); assert.equal(a.path.at(-1), s); assert.equal(b.out, false); }
  assert.equal(a.calls, 4);
  b.back(); await b.wait();
  assert.equal(b.out, true); assert.deepEqual(b.wrong, []);
});

test('το ‹ της εφαρμογής παίρνει μαζί του και το ιστορικό: δεν μένουν πατήματα που δεν κάνουν τίποτα', async t => {
  const b = tab(t), a = app(b);
  for(let i = 0; i < 6; i++){ a.enter('start'); await b.wait(); a.enter('clients'); await b.wait(); a.arrow(); await b.wait(); a.arrow(); await b.wait(); }
  assert.equal(b.at, 1); b.back(); await b.wait(); assert.equal(b.out, true); assert.deepEqual(b.wrong, []);
});

test('«Άκυρο» στην ερώτηση κρατά την οθόνη όσες φορές κι αν πατηθεί', async t => {
  const b = tab(t), a = app(b);
  a.enter('listen'); await b.wait(); a.refuse = true;
  for(let i = 1; i <= 8; i++){ b.back(); await b.wait(); assert.equal(a.path.at(-1), 'listen'); assert.equal(a.calls, i); assert.equal(b.out, false); }
  a.refuse = false; b.back(); await b.wait(); assert.equal(a.path.at(-1), 'roles'); assert.deepEqual(b.wrong, []);
});

test('ποτέ νέα θέση χωρίς πρόσφατο άγγιγμα, και πάλι δεν φεύγει από τη σελίδα', async t => {
  const b = tab(t), a = app(b);
  a.enter('start'); await b.wait(); a.enter('ads'); await b.wait(); b.back(); await b.wait();
  a.show('roles', 'start', 'μόνη της'); await b.wait(); b.back(); await b.wait(); assert.equal(a.path.at(-1), 'start'); assert.equal(b.out, false);
  a.enter('ads'); await b.wait(15000); a.show('roles', 'start', 'ads', 'αργά'); await b.wait();      // 15″ μετά το άγγιγμα
  b.back(); await b.wait(); assert.equal(a.path.at(-1), 'ads'); assert.equal(b.out, false); assert.deepEqual(b.wrong, []);
});

test('άνοιξε κατευθείαν σε μέσα οθόνη: φυλάγεται από το πρώτο άγγιγμα, και το Escape δεν είναι άγγιγμα', async t => {
  const b = tab(t), a = app(b, ['roles', 'wait', 'σύνοψη']);
  await b.wait(); assert.equal(b.entries.length, 2); b.key('Escape'); b.key('Enter', false); await b.wait(); assert.equal(b.entries.length, 2);
  b.touch(); await b.wait();
  for(const s of ['wait', 'roles']){ b.back(); await b.wait(); assert.equal(a.path.at(-1), s); assert.equal(b.out, false); }
  b.back(); await b.wait(); assert.equal(b.out, true); assert.deepEqual(b.wrong, []);
});

test('ξαναφόρτωμα: το ιστορικό δεν το ακυρώνει ποτέ, και οι παλιές θέσεις δεν μαζεύονται', async t => {
  const b = tab(t), a = app(b);
  for(let i = 0; i < 12; i++){
    if(a.path.length === 1) a.enter('start');
    for(const s of ['listen', 'lines', 'pdf']){ await b.wait(); a.enter(s); }
    await b.wait(); b.touch(); a.path = ['roles', 'start']; a.leaving = true; b.reload(); b.paint(); await b.wait();       // «Νέα προσφορά»
    assert.equal(b.at, 2, 'μαζεύτηκαν θέσεις');
  }
  b.back(); await b.wait(); assert.equal(a.path.at(-1), 'roles'); b.back(); await b.wait(); assert.equal(b.out, true); assert.deepEqual(b.wrong, []);
});

test('το «πίσω» που ζητά ξαναφόρτωμα, και δεύτερο πάτημα στη μέση: η σελίδα ξαναφορτώνει κανονικά', async t => {
  for(const second of [false, true]) await t.test(second ? 'δύο πατήματα' : 'ένα', async t => {
    const b = tab(t), a = app(b);
    a.enter('start'); await b.wait(); a.enter('listen'); await b.wait();
    a.onBack = () => { a.onBack = null; a.path = ['roles', 'start']; a.leaving = true; b.reload(60); };
    b.back(); await b.wait(20); if(second){ b.back(); b.wrong.length = 0; } await b.wait();
    assert.equal(a.loads, 2); assert.equal(a.path.at(-1), 'start'); assert.equal(b.out, false);
    assert.deepEqual(b.wrong.filter(w => !second || !/ακυρώθηκε/.test(w)), []);      // το δεύτερο πάτημα το ακυρώνει ο ίδιος ο browser, και εμείς το ξαναζητάμε
  });
});

test('όσο η εφαρμογή σκέφτεται (π.χ. κλείνει το μικρόφωνο): δεύτερο «πίσω» δεν μετράει, και τίποτα δεν κινείται στο ιστορικό', async t => {
  const b = tab(t), a = app(b);
  a.enter('start'); await b.wait(); a.enter('listen'); await b.wait(); a.slow = 300;
  b.back(); await b.wait(60); b.paint(); b.back(); await b.wait(100); b.paint(); assert.equal(b.hops, 0); assert.equal(a.path.at(-1), 'listen');
  await b.wait(1000); assert.equal(a.calls, 1); assert.equal(a.path.at(-1), 'start'); assert.equal(b.out, false);
  // «Άκυρο», και στο μεταξύ «μπροστά»: είναι ήδη στη θέση της. Ένα history.go(0) εδώ θα ξαναφόρτωνε τη σελίδα.
  a.enter('listen'); await b.wait(1000); a.refuse = true; b.back(); await b.wait(60); b.forward(); await b.wait(1000);
  assert.equal(a.path.at(-1), 'listen'); assert.equal(b.out, false); assert.deepEqual(b.wrong, []);
});

test('πολύ αργό κινητό: η δική μας κίνηση έρχεται μετά από δευτερόλεπτα και δεν μετράει ως πάτημα', async t => {
  for(const lag of [1000, 2500, 6000]) await t.test(lag + ' ms', async t => {
    const b = tab(t, {lag}), a = app(b);
    for(const s of ['wait0', 'wait1', 'wait2', 'login']){ a.enter(s); await b.wait(); }
    b.touch(); a.path = ['roles', 'wait0', 'wait1', 'wait2']; a.leaving = true; b.reload();      // σύνδεση: ξαναφορτώνει, με το αίτημα ανοιχτό
    for(let i = 0; i < 40; i++){ await b.wait(200); b.paint(); }
    assert.equal(a.calls, 0); assert.equal(a.path.at(-1), 'wait2'); assert.equal(b.hops, 1); assert.equal(b.at, 2);
    a.arrow(); await b.wait(300); a.enter('wait2'); await b.wait(8000); assert.equal(a.calls, 0); assert.equal(a.path.at(-1), 'wait2');      // και άλλο άγγιγμα όσο περιμένει
    for(const s of ['wait1', 'wait0', 'roles']){ b.back(); await b.wait(16000); assert.equal(a.path.at(-1), s); assert.equal(b.out, false); }
    b.back(); await b.wait(8000); assert.equal(b.out, true); assert.deepEqual(b.wrong, []);
  });
});

test('αργό κινητό: μία κίνηση κάθε φορά, αλλιώς δύο μαζί θα έβγαζαν από την εφαρμογή', async t => {
  const b = tab(t, {lag: 200}), a = app(b);
  for(const s of ['start', 'ads', 'ad']){ a.enter(s); await b.wait(500); }
  b.touch(); a.show('roles'); for(let i = 0; i < 6; i++){ await b.wait(60); b.paint(); }
  await b.wait(1000); assert.equal(b.out, false); assert.equal(b.at, 1); assert.equal(b.hops, 1);
});

test('πάτημα πριν προλάβει να γυρίσει το ιστορικό: καμία θέση παραπάνω', async t => {
  for(const gap of [10, 40, 60, 80]) await t.test('μετά από ' + gap + ' ms', async t => {
    const b = tab(t, {lag: 40}), a = app(b);
    a.enter('start'); await b.wait(); a.enter('clients'); await b.wait(); a.arrow(); await b.wait(gap); a.enter('ads'); await b.wait();
    for(const s of ['start', 'roles']){ b.back(); await b.wait(); assert.equal(a.path.at(-1), s); }
    assert.equal(b.at, 1); b.back(); await b.wait(); assert.equal(b.out, true); assert.deepEqual(b.wrong, []);
  });
});

test('σύνδεσμος με #, και κίνηση που χάθηκε: κοστίζει το πολύ ένα πάτημα, ποτέ λάθος βήμα', async t => {
  const b = tab(t), a = app(b);
  a.enter('start'); await b.wait(); a.enter('ads'); await b.wait(); b.touch(); b.hash(); await b.wait(); assert.equal(a.calls, 0);
  b.back(); await b.wait(); assert.equal(a.path.at(-1), 'start'); assert.equal(a.calls, 1);
  a.enter('clients'); await b.wait(); b.lose = true; a.arrow(); await b.wait(300); b.lose = false; await b.wait(2000);      // το ‹ ζήτησε κίνηση που δεν έγινε
  a.enter('ads'); await b.wait(); b.back(); await b.wait(); assert.equal(a.path.at(-1), 'ads'); b.back(); await b.wait(); assert.equal(a.path.at(-1), 'start'); assert.equal(b.out, false);
  b.back(); await b.wait(); assert.equal(a.path.at(-1), 'roles'); b.back(); await b.wait(); assert.equal(b.out, true); assert.deepEqual(b.wrong, []);
});

test('τυχαίες διαδρομές: κάθε «πίσω» είναι ένα βήμα, ποτέ έξω από μέσα οθόνη, ποτέ παγίδα στην πρώτη', async t => {
  const kids = {roles: ['start', 'wait0'], start: ['ads', 'listen', 'clients'], ads: ['ad'], ad: ['photo'], listen: ['lines'], lines: ['pdf'], pdf: ['sheet'], clients: ['client'],
    wait0: ['wait1'], wait1: ['wait2'], wait2: ['login'], login: [], photo: [], sheet: [], client: []};
  for(let seed = 1; seed <= 150; seed++) await t.test('διαδρομή ' + seed, async t => {
    let x = seed * 2654435761 % 2147483647; const rnd = n => (x = x * 48271 % 2147483647) % n, pick = l => l[rnd(l.length)];
    const lag = seed % 5 ? 5 + rnd(60) : 300 + rnd(1500), b = tab(t, {lag}), a = app(b), log = []; let safe = true;      // safe: άγγιξε τη σελίδα από τότε που άνοιξε μέσα οθόνη
    for(let i = 0; i < 60 && !b.out; i++){
      const here = a.path.at(-1), top = here === 'roles', what = rnd(20), calls = a.calls, hops = b.hops; a.slow = rnd(4) ? 0 : 30;
      log.push(what + ':' + here);
      if(what < 8 && kids[here].length){ a.enter(pick(kids[here])); safe = true; }
      else if(what < 10 && !top){ a.arrow(); safe = true; }
      else if(what < 15){
        if(top && rnd(3)) continue;      // όχι έξω πολύ νωρίς
        a.refuse = !top && !rnd(4); b.back(); await b.wait(600 + 2 * lag);
        if(top) assert.equal(b.out, true, 'παγίδα στην πρώτη οθόνη ' + log); else if(safe){ assert.equal(b.out, false, 'βγήκε από τη σελίδα ' + log); assert.equal(a.calls, calls + 1, 'όχι ένα βήμα ' + log); assert.equal(a.path.at(-1) === here, a.refuse, log.join()); }
        a.refuse = false;
      }
      else if(what === 15 && !top && safe && lag < 100){ b.back(); await b.wait(150 + rnd(100)); if(a.path.at(-1) !== 'roles'){ b.back(); await b.wait(600); assert.equal(b.out, false, 'δύο γρήγορα το έβγαλαν ' + log); } }
      else if(what === 16){ b.forward(); await b.wait(400 + 2 * lag); assert.equal(a.path.at(-1), here, 'το «μπροστά» άλλαξε οθόνη ' + log); }
      else if(what === 17 && kids[here].length && lag < 100){ a.show(...a.path, kids[here][0]); if(top) safe = false; }      // άλλαξε μόνη της, χωρίς άγγιγμα
      else if(what === 18){ a.leaving = true; b.reload(30); await b.wait(400 + 2 * lag); }
      else if(what === 19) await b.wait(12000);
      await b.wait((rnd(5) ? 400 : 1700) + 2 * lag);
      assert.ok(b.hops - hops <= 6, 'πολλές κινήσεις στο ιστορικό ' + log); assert.ok(b.entries.length <= 22, 'μαζεύτηκαν θέσεις ' + log);
      assert.deepEqual(b.wrong, [], log.join());
      if(!b.out && a.path.at(-1) === 'roles') assert.equal(b.at, 1, 'δική μας θέση στην πρώτη οθόνη ' + log);
    }
  });
});
