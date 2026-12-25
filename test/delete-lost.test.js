// Διαγραφή λογαριασμού όταν η απάντηση χάνεται στον δρόμο ή ο server αποτυγχάνει. Πριν: ο λογαριασμός είχε σβηστεί, η οθόνη έλεγε «δεν υπάρχει
// σύνδεση» και μετά «λάθος κωδικός», άρα ο χρήστης νόμιζε ότι υπάρχει ακόμα. Τώρα «έγινε» και «δεν έγινε» το λέει μόνο ο server· ώσπου να
// απαντήσει, η εφαρμογή λέει ότι δεν ξέρει, και η συσκευή δεν σβήνεται.
// Αληθινά η βιβλιοθήκη και ο κώδικας, ψεύτικα ο server και η σελίδα: test/account-page.mjs. Σε αληθινό browser: tests/browser/account.e2e.mjs (9γ).
import { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MSG, DELETING } from '../src/account.js';
import { NOTICES } from '../src/account-ui.js';
import { markOnline } from '../src/net.js';
import { test, server, json, KEY, user, session, on, el, text, says, press, type, open, openAccount, signIn, settle, reset } from './account-page.mjs';

const FAST = {deleteMs: {run: 150, ask: 10, retry: 15}};      // στην εφαρμογή: 30″, 3″, 20″ (DELETE_MS)
const cut = () => { throw new TypeError('Failed to fetch'); };
/** Ο λογαριασμός σβήστηκε στον server. Οι απαντήσεις όπως του αληθινού (supabase/auth, internal/api: auth.go, token.go). */
function erased(){
  server.user = () => json(403, {code: 403, error_code: 'user_not_found', msg: 'User from sub claim in JWT does not exist'});
  server.password = () => json(400, {code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials'});
  server.refresh = () => json(400, {code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found'});
}
const asks = what => server.asked.filter(x => x === what).length;
const marked = () => localStorage.getItem(DELETING) !== null;
const mine = () => localStorage.getItem('ergolav.quotes');
const until = async (f, what) => { for(let i = 0; i < 200; i++){ if(f()) return; await settle(10); } assert.fail(what); };
/** Ανοίγει τη φόρμα, γράφει κωδικό, και πατά «Ναι, σβήσε τον λογαριασμό». */
async function erase({wipe = false, pw = 'ergolav2026'} = {}){
  await press('acctDelete');
  type('acctDelPw', pw); el('acctWipe').checked = wipe;
  await press('acctDelYes');
}
const signedOut = notice => {
  assert.deepEqual([on, text('lgStatus'), text('lgError')], ['s-login', notice, '']);
  assert.deepEqual([localStorage.getItem(KEY), marked(), text('acctLabel')], [null, false, 'Σύνδεση']);
};
const stillIn = () => { assert.ok(localStorage.getItem(KEY), 'έφυγε η συνεδρία'); assert.equal(says(/διαγράφηκε\./), false, 'είπε ότι έγινε'); assert.ok(mine(), 'σβήστηκαν προσφορές'); };

beforeEach(() => { reset(); localStorage.setItem('ergolav.quotes', '[{"no":1}]'); });

// ── Σβήστηκε, και η απάντηση δεν ήρθε ή δεν ήταν καθαρή ──
const GONE = {
  'κόπηκε η σύνδεση': cut,
  'καμία απάντηση': () => new Promise(() => {}),
  'σφάλμα του server (500)': () => json(500, {error: 'delete_failed'}),
  'ο browser το ξαναζήτησε και ο server δεν βρίσκει πια τον χρήστη (401)': () => json(401, {error: 'not_signed_in'}),
  'σελίδα αντί για απάντηση (200)': () => new Response('<h1>Wi-Fi</h1>', {headers: {'Content-Type': 'text/html'}})
};
for(const [name, answer] of Object.entries(GONE)) for(const wipe of [false, true]) test(`σβήστηκε, αλλά ${name}${wipe ? ', με σβήσιμο της συσκευής' : ''}: λέει ότι έγινε`, async () => {
  const app = await openAccount({...FAST, timeoutMs: 60});
  server.erase = () => { erased(); return answer(); };
  await erase({wipe});
  assert.equal(asks('delete-account'), 1);
  assert.deepEqual(app.left, [`gone ${user.id}`], 'οι ειδοποιήσεις της συσκευής έμειναν');
  assert.equal(says(/Δεν υπάρχει σύνδεση|Λάθος email/), false);
  if(!wipe){ signedOut(NOTICES.gone); assert.equal(app.reloads, 0); assert.ok(mine(), 'οι προσφορές μένουν'); }
  else { assert.equal(app.reloads, 1); assert.deepEqual([localStorage.getItem(KEY), mine(), marked()], [null, null, false]); }
  // Και όταν η σελίδα ξαναφορτώσει (με σβήσιμο πάντα, στο /max/ σε κάθε αλλαγή λογαριασμού): το ίδιο μήνυμα, μία φορά.
  await open(FAST); signedOut(wipe ? NOTICES.deleted : NOTICES.gone);
  await open(FAST); signedOut('');
});

test('ο server σβήνει ακόμα όταν κόβεται η σύνδεση: «υπάρχει» δεν σημαίνει «δεν σβήστηκε», το λέει μόλις τελειώσει', async () => {
  await openAccount({deleteMs: {...FAST.deleteMs, run: 60000}});
  server.erase = cut;
  await erase();
  assert.deepEqual([on, text('acctError'), el('acctError').inView], ['s-account', MSG.delUnknown, true]);
  stillIn();
  await until(() => asks('user') >= 3, 'δεν ξαναρωτά'); await settle(); stillIn(); assert.equal(text('acctError'), MSG.delUnknown);
  erased();
  await until(() => on === 's-login', 'δεν το κατάλαβε'); signedOut(NOTICES.gone); assert.ok(mine());
});

// ── Δεν σβήστηκε ──
test('η απάντηση κόπηκε και ο λογαριασμός υπάρχει: λέει ότι δεν ολοκληρώθηκε, τίποτα δεν σβήνεται, και ξαναδοκιμάζει', async () => {
  const app = await openAccount(FAST);
  server.erase = cut;
  await erase({wipe: true});
  assert.equal(text('acctError'), `${MSG.delUnknown} ${MSG.delWipes}`);
  await until(() => text('acctError') === MSG.delFailed, 'δεν είπε ποτέ τι έγινε');
  stillIn(); assert.deepEqual([on, marked(), app.reloads, app.left], ['s-account', false, 0, []]);
  const n = asks('user'); await settle(50); assert.equal(asks('user'), n, 'ρωτά για πάντα');
  assert.equal(el('acctDelYes').disabled, false);
  server.erase = () => { erased(); return json(200, {deleted: true}); };
  await press('acctDelYes');
  assert.deepEqual([app.reloads, mine(), localStorage.getItem(KEY)], [1, null, null]);
});

test('σελίδα αντί για απάντηση (200) και ο λογαριασμός υπάρχει: δεν λέει «έγινε» και δεν σβήνει τη συσκευή', async () => {
  await openAccount(FAST);
  server.erase = () => new Response('<h1>Wi-Fi</h1>', {headers: {'Content-Type': 'text/html'}});
  await erase({wipe: true});
  assert.match(text('acctError'), /δεν ξέρουμε ακόμα/); stillIn();
  await until(() => text('acctError') === MSG.delFailed, 'δεν είπε ποτέ τι έγινε'); stillIn();
});

for(const status of [500, 503, 404, 401]) test(`ο server απαντά με σφάλμα (${status}) και ο λογαριασμός υπάρχει: το λέει αμέσως, χωρίς αναμονή`, async () => {
  await openAccount();                                        // με τους χρόνους της εφαρμογής
  server.erase = () => json(status, {error: 'x'});
  await erase({wipe: true});
  assert.deepEqual([on, text('acctError'), asks('user'), marked()], ['s-account', MSG.delFailed, 1, false]);
  stillIn();
});

test('ο server ζητά πρόσφατη σύνδεση (403): όπως πριν, και δεν μένει τίποτα σε εκκρεμότητα', async () => {
  await openAccount(FAST);
  server.erase = () => json(403, {error: 'reauth_required'});
  await erase({wipe: true});
  assert.deepEqual([on, text('acctError'), asks('user'), marked()], ['s-account', MSG.reauth, 0, false]);
  stillIn();
});

test('λάθος κωδικός: σφάλμα στο πεδίο, δεν ζητείται διαγραφή', async () => {
  await openAccount(FAST);
  server.password = () => json(400, {error_code: 'invalid_credentials', msg: 'x'});
  await erase({wipe: true, pw: 'lathos-999'});
  assert.deepEqual([text('acctDelPwErr'), asks('delete-account'), marked()], [MSG.badLogin, 0, false]);
  stillIn();
});

test('κόπηκε η σύνδεση στον έλεγχο του κωδικού: δεν ζητήθηκε διαγραφή, και δεν περιμένει δεύτερη απάντηση', async () => {
  await openAccount(FAST);
  server.password = cut;
  await erase({wipe: true});
  assert.deepEqual([text('acctDelPwErr'), asks('delete-account'), asks('user'), marked()], [MSG.offline, 0, 0, false]);
  stillIn();
});

test('όσο ρωτά και η απάντηση αργεί, τα κουμπιά δουλεύουν: η «Αποσύνδεση» αποσυνδέει αμέσως', async () => {
  await openAccount(FAST);
  server.erase = cut; server.user = cut;
  await erase();
  server.user = () => new Promise(() => {}); const asked = asks('user'); await until(() => asks('user') > asked, 'δεν ξαναρώτησε');
  await press('acctSignOut'); assert.deepEqual([on, localStorage.getItem(KEY)], ['s-login', null]);
});

test('απάντηση που άργησε και αφορά την προηγούμενη προσπάθεια δεν μετράει για την καινούργια', async () => {
  await openAccount(FAST);
  server.erase = cut; server.user = cut;
  await erase();
  await settle(FAST.deleteMs.run + 20);
  let late; server.user = () => new Promise(ok => { late = ok; }); await until(() => late, 'δεν ξαναρώτησε');
  server.erase = () => { erased(); server.user = cut; return cut(); };      // ξαναδοκιμάζει: σβήνεται, και χάνεται πάλι η απάντηση
  await erase({wipe: true});
  late(json(200, user)); await settle();
  assert.match(text('acctError'), /δεν ξέρουμε ακόμα/); assert.equal(marked(), true); stillIn();
  erased(); await until(() => says(/διαγράφηκε/) && !marked(), 'δεν είπε ποτέ ότι διαγράφηκε');
});

// ── Ο λογαριασμός δεν υπάρχει πια πριν το ζητήσει εδώ (άλλη συσκευή, ή προηγούμενη προσπάθεια) ──
test('ξαναδοκιμάζει για λογαριασμό που δεν υπάρχει: «διαγράφηκε», όχι «λάθος email ή κωδικός»', async () => {
  const app = await openAccount(FAST);
  erased();
  await erase({wipe: true});
  assert.deepEqual([asks('delete-account'), app.reloads, mine(), app.left], [0, 1, null, [`gone ${user.id}`]]);
  await open(FAST); signedOut(NOTICES.deleted);
});

test('λογαριασμός Google: πρώτα ρωτά αν υπάρχει, αλλιώς το Google θα έφτιαχνε καινούργιο', async () => {
  const google = {...user, app_metadata: {provider: 'google', providers: ['google']}}, went = () => sessionStorage.getItem('ergolav.account.reauth') !== null;
  localStorage.setItem(KEY, JSON.stringify(session(3600, google)));
  await openAccount(FAST);
  await press('acctDelete'); await press('acctDelYes');
  assert.equal(went(), true, 'υπάρχει: πάει στο Google');
  sessionStorage.removeItem('ergolav.account.reauth');
  await openAccount(FAST);
  erased();
  await press('acctDelete'); await press('acctDelYes');
  assert.equal(went(), false, 'πήγε στο Google για λογαριασμό που δεν υπάρχει');
  signedOut(NOTICES.gone); assert.equal(asks('delete-account'), 0);
});

// ── Χωρίς σήμα, και κλειστή εφαρμογή ──
/** Το σήμα: όσο λείπει δεν περνά τίποτα, ούτε ο μικρός έλεγχος του net.js. */
function noSignal(){
  const was = {...server}; for(const k of ['user', 'password', 'refresh', 'erase']) server[k] = cut;
  globalThis.__ergolavFetch = async () => cut();
  return () => { Object.assign(server, {user: was.user, password: was.password, refresh: was.refresh, erase: was.erase}); globalThis.__ergolavFetch = async () => new Response(''); };
}
test('χωρίς σήμα μετά τη διαγραφή: λέει ότι δεν ξέρει ακόμα, και μόλις γυρίσει το σήμα τελειώνει ό,τι ζήτησε', async () => {
  const app = await openAccount({...FAST, net: true});
  let back; server.erase = () => { erased(); back = noSignal(); return cut(); };
  await erase({wipe: true});
  await settle(120);
  assert.deepEqual([on, text('acctError'), text('acctNet') !== '', el('acctDelYes').disabled], ['s-account', `${MSG.delUnknown} ${MSG.delWipes}`, true, true]);
  stillIn(); assert.equal(says(/Δεν υπάρχει σύνδεση|δεν ολοκληρώθηκε/), false);
  // Φεύγει από την οθόνη και ξαναγυρίζει: το μήνυμα είναι ακόμα εκεί.
  app.ui.back(); assert.notEqual(on, 's-account'); await press('acctBtn'); assert.match(text('acctError'), /δεν ξέρουμε ακόμα/);
  back(); await until(() => app.reloads === 1, 'το σήμα γύρισε και δεν το έλεγξε');
  assert.deepEqual([mine(), localStorage.getItem(KEY)], [null, null]);
  await open(FAST); signedOut(NOTICES.deleted);
});

test('έκλεισε η εφαρμογή πριν μάθει: στο επόμενο άνοιγμα το ελέγχει, το λέει, και σβήνει τη συσκευή μόνο αν το είχε ζητήσει', async () => {
  for(const wipe of [false, true]){
    reset(); localStorage.setItem('ergolav.quotes', '[{"no":1}]');
    await openAccount({...FAST, net: true});
    let back; server.erase = () => { erased(); back = noSignal(); return cut(); };
    await erase({wipe});
    await open({...FAST, net: true}); await settle(40);
    assert.deepEqual([on === 's-login', marked()], [false, true], 'χωρίς σήμα δεν κλειδώνει');
    stillIn();
    back(); markOnline();
    const app = await open({...FAST, net: true});
    if(wipe){ await until(() => app.reloads === 1, 'δεν το έλεγξε'); assert.equal(mine(), null); }
    else { await until(() => on === 's-login', 'δεν το έλεγξε'); signedOut(NOTICES.gone); assert.ok(mine()); }
    assert.deepEqual(app.left, [`gone ${user.id}`]);
  }
});

test('έκλεισε η εφαρμογή και ο λογαριασμός υπάρχει ακόμα: στο επόμενο άνοιγμα το λέει στον λογαριασμό, και το «‹ Πίσω» γυρίζει εκεί που ήταν', async () => {
  localStorage.setItem(DELETING, JSON.stringify({id: user.id, at: Date.now() - 60000, wipe: true}));
  const app = await open();
  assert.deepEqual([on, text('acctError'), asks('user'), marked()], ['s-account', MSG.delFailed, 1, false]);
  stillIn();
  app.ui.back(); assert.notEqual(on, 's-account');
  await press('acctBtn'); assert.equal(text('acctError'), '', 'το λέει μία φορά');
  await open(); assert.notEqual(on, 's-account');
});

test('γύρισε μετά από μέρες, και η συνεδρία τελείωσε πριν μάθουμε: το λέει όπως είναι, και δεν σβήνει τη συσκευή χωρίς επιβεβαίωση', async () => {
  localStorage.setItem(DELETING, JSON.stringify({id: user.id, at: Date.now() - 3 * 864e5, wipe: true}));
  localStorage.setItem(KEY, JSON.stringify(session(-60)));
  erased();
  const app = await open();
  assert.deepEqual([on, text('lgError'), text('lgStatus'), marked(), app.reloads], ['s-login', MSG.delMaybe, '', false, 0]);
  assert.ok(mine()); assert.equal(says(/Συνδέσου ξανά για να συνεχίσεις/), false);
  await open(); assert.equal(text('lgError'), MSG.delMaybe, 'χάθηκε στο ξαναφόρτωμα (/max/)');
  await open(); assert.equal(text('lgError'), '');
  // Τελικά συνδέεται: ο λογαριασμός υπάρχει, και τίποτα δεν σβήνεται αργότερα.
  Object.assign(server, {user: () => json(200, user), password: () => json(200, session())});
  await signIn(); await until(() => on === 's-start', 'δεν μπήκε στην εφαρμογή'); await settle(40); assert.equal(on, 's-start'); stillIn();
});

test('αποσυνδέεται πριν μάθουμε: η οθόνη σύνδεσης λέει ότι μάλλον διαγράφηκε, και οι προσφορές μένουν', async () => {
  await openAccount(FAST);
  server.erase = cut; server.user = cut;
  await erase({wipe: true});
  await press('acctSignOut'); assert.equal(on, 's-login');
  await until(() => text('lgError') === MSG.delMaybe, 'δεν είπε τι ξέρει για τη διαγραφή');
  assert.deepEqual([marked(), localStorage.getItem(KEY)], [false, null]); assert.ok(mine());
});

test('ανοιχτή σε δύο καρτέλες, και το έμαθε πρώτα η άλλη: το κουμπί δεν κολλάει, και εδώ λέει ό,τι είπε ο server', async () => {
  // Η άλλη καρτέλα έσβησε το σημάδι της διαγραφής (και τη συνεδρία, αν διαγράφηκε) την ώρα που ρωτούσε αυτή.
  const other = (gone, answer) => () => { localStorage.removeItem(DELETING); if(gone) localStorage.removeItem(KEY); return answer(); };
  const start = async () => { reset(); localStorage.setItem('ergolav.quotes', '[{"no":1}]'); await openAccount(FAST); server.erase = cut; };
  await start(); erased(); server.user = other(true, server.user);
  await erase(); signedOut(NOTICES.gone);
  await start(); server.erase = other(false, () => json(500, {error: 'delete_failed'}));
  await erase(); assert.equal(text('acctError'), MSG.delFailed); stillIn(); assert.equal(el('acctDelYes').disabled, false);
  await start(); server.user = other(true, cut);
  await erase(); await until(() => text('lgError') === MSG.delMaybe, 'δεν είπε τι ξέρει'); assert.deepEqual([on, marked()], ['s-login', false]);
  await start(); const b = {...user, id: '00000000-0000-4000-8000-0000000000bb'};
  server.erase = () => { localStorage.setItem(KEY, JSON.stringify(session(3600, b))); return cut(); };      // συνδέθηκε άλλος
  await erase({wipe: true}); assert.deepEqual([text('acctError'), marked()], [MSG.delMaybe, false]); stillIn();
});

test('στη συσκευή συνδέθηκε άλλος λογαριασμός: η διαγραφή που εκκρεμούσε δεν τον αγγίζει', async () => {
  const other = {...user, id: '00000000-0000-4000-8000-0000000000bb', email: 'b@example.com'};
  localStorage.setItem(DELETING, JSON.stringify({id: user.id, at: Date.now() - 60000, wipe: true}));
  localStorage.setItem(KEY, JSON.stringify(session(3600, other)));
  erased();
  const app = await open();
  assert.deepEqual([on === 's-login', marked(), app.reloads, asks('user')], [false, false, 0, 0]);
  stillIn();
});

test('ο server δεν δέχεται πια το token (λάθος ώρα στο κινητό): ανανέωση. Αν τη δώσει, ο λογαριασμός υπάρχει· αν όχι, δεν ξέρουμε', async () => {
  const old = {id: user.id, at: Date.now() - 60000, wipe: true};
  server.user = () => json(403, {error_code: 'bad_jwt', msg: 'token is expired'});
  localStorage.setItem(DELETING, JSON.stringify(old));
  await open(); assert.deepEqual([on, text('acctError'), marked()], ['s-account', MSG.delFailed, false]); stillIn();
  localStorage.setItem(DELETING, JSON.stringify(old));
  server.refresh = () => json(400, {error_code: 'refresh_token_not_found', msg: 'x'});
  await open(); assert.deepEqual([on, text('lgError'), marked(), localStorage.getItem(KEY)], ['s-login', MSG.delMaybe, false, null]); assert.ok(mine());
  // Αν δεν απάντησε καν για την ανανέωση, δεν ξέρουμε ακόμα: μένει συνδεδεμένος.
  localStorage.setItem(KEY, JSON.stringify(session())); localStorage.setItem(DELETING, JSON.stringify(old)); server.refresh = () => json(429, {error_code: 'over_request_rate_limit', msg: 'x'});
  await open(); assert.deepEqual([on === 's-login', marked()], [false, true]); stillIn();
});

test('γεμάτη μνήμη, δεν χωρά ούτε το σημάδι της διαγραφής: ο έλεγχος γίνεται όσο είναι ανοιχτή η εφαρμογή', async () => {
  const set = localStorage.setItem; localStorage.setItem = (k, v) => { if(k === DELETING) throw new Error('QuotaExceededError'); set(k, v); };
  await openAccount(FAST);
  server.erase = cut;
  await erase();
  assert.deepEqual([text('acctError'), marked()], [MSG.delUnknown, false]);
  erased();
  await until(() => on === 's-login', 'το ξέχασε'); signedOut(NOTICES.gone);
});

test('την ώρα που μιλά στο μικρόφωνο δεν τον διακόπτει: ο έλεγχος περιμένει', async () => {
  let talking = true;
  localStorage.setItem(DELETING, JSON.stringify({id: user.id, at: Date.now() - 60000, wipe: false}));
  erased();
  await open({busy: () => talking}); await settle(60);
  assert.deepEqual([on === 's-login', asks('user'), marked()], [false, 0, true]);
  talking = false;
  await until(() => on === 's-login', 'δεν το ξανάδε'); signedOut(NOTICES.gone);
});
