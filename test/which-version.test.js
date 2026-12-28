// Ποια έκδοση ανοίγει μετά τη σύνδεση. Η νέα (/max/?preview=play) και η παλιά έχουν ίδια πρώτη οθόνη, άρα όποιος κατέληγε στην παλιά νόμιζε ότι
// η νέα ανοίγει «κάποιες φορές». Εδώ οι κανόνες και η σύνδεση· τι ζωγραφίζεται σε αληθινό browser: tests/play-live.mjs (outside, google, opening).
import { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as CONFIG from '../src/config.js';
import { cameBack, createAccount, FROM, FROM_MS } from '../src/account.js';
import { NOTICES } from '../src/account-ui.js';
import { outsideFor, introFor, playFor } from '../src/team.js';
import { test, server, json, KEY, user, on, el, text, open, signIn, settle, reset } from './account-page.mjs';

const MAX = {...CONFIG, INTERNAL_BUILD: true}, APP = {...CONFIG, INTERNAL_BUILD: false}, T = 1e12;
beforeEach(reset);

test('νέα έκδοση: κάθε επισκέπτης βλέπει κάτι δικό της. Χωρίς σύνδεση τις πρώτες οθόνες, η ομάδα ολόκληρη, οι άλλοι ότι δεν είναι στη δοκιμή', () => {
  const sees = (team, signedIn, search, cfg) => [introFor(!signedIn, search, cfg) && 'πρώτες', playFor(team, search, cfg) && 'όλη', outsideFor(team, signedIn, search, cfg) && 'εκτός'].filter(Boolean);
  for(const search of ['?preview=play', '?preview=play&code=abc', '?x=1&preview=play'])
    assert.deepEqual([sees(false, false, search, MAX), sees(true, true, search, MAX), sees(false, true, search, MAX)], [['πρώτες'], ['όλη'], ['εκτός']], search);
  // Απλό /max/, άλλη τιμή, και η δημόσια εφαρμογή: τίποτα από αυτά.
  for(const [search, cfg] of [['', MAX], ['?preview=1', MAX], ['?pilot=1', MAX], ['?preview=play', APP]]) for(const signedIn of [true, false]) assert.deepEqual(sees(false, signedIn, search, cfg), [], search);
});

/** Μία καρτέλα σε αυτή τη διεύθυνση, στην ίδια συσκευή με τις άλλες. */
const at = url => ({location: new URL(url), localStorage, sessionStorage, history: {replaceState(){}}, navigator: {}});
const leave = async (url, cfg, now = T, o) => {
  const asked = [], a = createAccount({config: {...cfg, AUTH_ENABLED: true}, win: at(url), now: () => now, getClient: async () => ({auth: {onAuthStateChange(){}, signInWithOAuth: async x => { asked.push(x); return {error: null}; }}})});
  assert.equal((await a.signInGoogle(o)).error, ''); return asked[0].options;
};
const back = (url, cfg, now = T + 60e3) => cameBack(cfg, at(url), now);
const SITE = 'https://ergolav.app';

test('Google: όπου κι αν γυρίσει, συνεχίζει στην έκδοση από την οποία έφυγε', async () => {
  const PLAY = SITE + '/max/?preview=play';
  for(const [from, cfg, to, cfg2, want] of [
    [PLAY, MAX, '/max/?code=a&state=b#x', MAX, '/max/?preview=play&code=a&state=b#x'],
    [PLAY, MAX, '/app/?code=a', APP, '../max/?preview=play&code=a'],
    [PLAY, MAX, '/app/?error=access_denied&error_description=x', APP, '../max/?preview=play&error=access_denied&error_description=x'],
    [PLAY, MAX, '/max/?preview=play&code=a', MAX, ''],                      // είναι ήδη εκεί
    [SITE + '/max/', MAX, '/max/?code=a', MAX, ''],                          // έφυγε από το απλό /max/
    [SITE + '/max/?preview=1', MAX, '/app/?code=a', APP, '../max/?code=a'],
    [SITE + '/app/', APP, '/app/?code=a', APP, '']
  ]){ await leave(from, cfg); assert.equal(back(SITE + to, cfg2), want, from + ' → ' + to); assert.equal(localStorage.getItem(FROM), null, 'μία χρήση'); }
});

test('Google: το σημάδι ισχύει μία φορά, για μισή ώρα, και μόνο σε επιστροφή', async () => {
  const PLAY = SITE + '/max/?preview=play';
  await leave(PLAY, MAX);
  assert.equal(back(SITE + '/app/', APP), '', 'απλό άνοιγμα του /app/'); assert.ok(localStorage.getItem(FROM), 'το απλό άνοιγμα δεν το σβήνει');
  assert.notEqual(back(SITE + '/app/?code=a', APP), ''); assert.equal(back(SITE + '/app/?code=a', APP), '', 'δεύτερη φορά');
  await leave(PLAY, MAX); assert.equal(back(SITE + '/app/?code=a', APP, T + FROM_MS), '', 'πέρασε η ώρα');
  // Άφησε τη νέα έκδοση στη μέση, και μετά συνδέθηκε στο /app/: μένει εκεί.
  await leave(PLAY, MAX); await leave(SITE + '/app/', APP); assert.equal(back(SITE + '/app/?code=a', APP), '');
  for(const junk of ['{', 'null', '5', '{"play":true}', '{"at":"x","play":true}']){ localStorage.setItem(FROM, junk); assert.equal(back(SITE + '/app/?code=a', APP), '', junk); }
  assert.equal(cameBack(APP, {get localStorage(){ throw new Error('SecurityError'); }, location: new URL(SITE + '/app/?code=a')}), '');
});

test('Google: ποιον λογαριασμό θέλει το ρωτά μόνο όταν ζήτησε άλλον· η διεύθυνση επιστροφής δεν αλλάζει', async () => {
  const redirectTo = SITE + '/max/';
  assert.deepEqual(await leave(redirectTo + '?preview=play', MAX), {redirectTo});
  assert.deepEqual(await leave(redirectTo + '?preview=play', MAX, T, {choose: true}), {redirectTo, queryParams: {prompt: 'select_account'}});
});

const ROW = {business_name: 'Υδραυλικά Δοκιμή', specialty: 'Υδραυλικός', phone: '6911111111', logo_path: null};
const signedOut = o => { localStorage.removeItem(KEY); return open(o); };
/** Τι άνοιξε από τη σύνδεση και μετά. */
const login = async app => { app.shown.length = 0; await signIn(); return app.shown; };

test('ο λογαριασμός έχει άλλες οθόνες: μένει στη σύνδεση με μήνυμα και ξαναφορτώνει. Ποτέ η αρχική ή η φόρμα αυτής της σελίδας', async () => {
  for(const profile of ['{"name":"Δοκιμή"}', null]){
    reset(); if(!profile) localStorage.removeItem('ergolav.profile');
    const app = await signedOut({onLogin: async () => true});
    assert.deepEqual(await login(app), ['s-login']); assert.equal(app.reloads, 1);
    assert.deepEqual([text('lgTitle'), text('lgStatus'), app.ui.canBack('s-login'), app.ui.back(), on], ['Μπήκες', 'Ανοίγει το ergolav…', false, true, 's-login']);
  }
});

test('ο λογαριασμός έχει τις ίδιες οθόνες (/app/): όπως πριν, και χωρίς ξαναφόρτωμα', async () => {
  for(const onLogin of [undefined, async () => false, async () => undefined, async () => { throw new Error('x'); }, () => { throw new Error('x'); }]){
    reset(); let app = await signedOut({onLogin}); assert.deepEqual(await login(app), ['s-start']); assert.equal(app.reloads, 0);
    reset(); localStorage.removeItem('ergolav.profile'); app = await signedOut({onLogin}); assert.deepEqual(await login(app), ['s-profile']); assert.equal(app.reloads, 0);
  }
});

test('τα στοιχεία του λογαριασμού έρχονται πριν από το ξαναφόρτωμα: αλλιώς θα τα ξαναζητούσε, και ό,τι έγραφε θα έμπαινε στη θέση τους', async () => {
  localStorage.removeItem('ergolav.profile'); let answer; server.profiles = () => new Promise(ok => { answer = () => ok(json(200, [ROW])); });
  const app = await signedOut({onLogin: async () => true}), going = login(app);
  while(!answer) await settle(5);
  await settle(); assert.deepEqual([app.reloads, on, text('lgStatus')], [0, 's-login', 'Ανοίγει το ergolav…']);
  answer(); assert.deepEqual(await going, ['s-login']);
  assert.equal(app.reloads, 1); assert.equal(JSON.parse(localStorage.getItem('ergolav.profile')).name, ROW.business_name);
});

test('το κινητό έχει στοιχεία άλλου λογαριασμού: ρωτά πρώτα ποια κρατά. Λογαριασμός χωρίς στοιχεία: παίρνει του κινητού', async () => {
  server.profiles = () => json(200, [ROW]);
  let app = await signedOut({onLogin: async () => true}); assert.deepEqual(await login(app), ['s-login', 's-pchoice']); assert.equal(app.reloads, 0); assert.equal(app.ui.canBack('s-pchoice'), false, '‹ που δεν κάνει τίποτα');
  reset(); const saved = []; server.profiles = (method, row) => { if(method === 'POST') saved.push([row.id, row.business_name]); return json(method === 'POST' ? 201 : 200, []); };
  app = await signedOut({onLogin: async () => true}); await login(app); assert.deepEqual([saved, app.reloads], [[[user.id, 'Δοκιμή']], 1]);
});

test('ο server δεν δίνει τα στοιχεία: ανοίγει χωρίς αυτά. Δεν απαντά, ή ο browser σταμάτησε το ξαναφόρτωμα: σε λίγο βγαίνει κουμπί', async t => {
  server.profiles = () => json(400, {message: 'x'}); let app = await signedOut({onLogin: async () => true}); assert.deepEqual(await login(app), ['s-login']); assert.equal(app.reloads, 1);
  reset(); server.profiles = () => new Promise(() => {}); app = await signedOut({onLogin: async () => true});
  const late = [], real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => ms === 8000 ? (late.push(f), 0) : real(f, ms, ...a); t.after(() => { globalThis.setTimeout = real; });
  void login(app); while(!late.length) await settle(5);
  late[0](); assert.deepEqual([el('lgSubmit').textContent, el('lgSubmit').disabled, app.reloads], ['Άνοιξέ το', false, 0]);
  el('lgSubmit').onclick(); assert.equal(app.reloads, 1);
});

test('«Μπες με άλλον λογαριασμό»: αποσύνδεση μόνο εδώ, τίποτα δεν σβήνεται, και το μήνυμα μένει μετά το ξαναφόρτωμα', async () => {
  localStorage.setItem('ergolav.quotes', '[1]'); let app = await open(); await app.ui.change(el('x'));
  assert.deepEqual([on, text('lgStatus'), app.left, server.asked.filter(x => x.startsWith('logout'))], ['s-login', NOTICES.other, ['out'], ['logout?scope=local']]);
  assert.deepEqual([localStorage.getItem(KEY), localStorage.getItem('ergolav.quotes'), localStorage.getItem('ergolav.profile')], [null, '[1]', '{"name":"Δοκιμή"}']);
  app = await open(); assert.deepEqual([on, text('lgStatus'), app.ui.notice], ['s-login', NOTICES.other, NOTICES.other]);
  await open(); assert.equal(text('lgStatus'), '', 'μία φορά');
});

test('η οθόνη «δεν είναι στη δοκιμή»: το email του γράφεται ως κείμενο, και το αίτημα αναφέρεται μόνο αν υπήρχε', async () => {
  const { mountOutside } = await import('../src/play-outside.js'), was = globalThis.document;
  for(const unsent of [true, false]){
    const box = {querySelector: () => ({})}, shown = [], bar = {}; let added;
    globalThis.document = {documentElement: {classList: {add(){}}}, getElementById: () => bar, createElement: () => box, querySelector: () => ({append: e => { added = e; }})};
    try { mountOutside({show: id => shown.push(id), cta(){}, email: '<img src=x>@a.gr', unsent, change(){}}); } finally { globalThis.document = was; }
    assert.equal(added, box); assert.deepEqual([shown, box.id, bar.textContent], [['s-outside'], 's-outside', 'Προεπισκόπηση']);
    assert.match(box.innerHTML, /&lt;img src=x&gt;@a\.gr/); assert.doesNotMatch(box.innerHTML, /<img/); assert.equal(/δεν στάλθηκε/.test(box.innerHTML), unsent);
  }
});

test('εφαρμογή: η επιστροφή από το Google αποφασίζεται πριν διαβαστεί η διεύθυνση, και από το /app/ δεν τρέχει τίποτα άλλο', () => {
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8'), pos = x => { const i = app.indexOf(x); assert.ok(i > 0, x); return i; };
  const steps = ['const cameFrom = cameBack();', 'if(cameFrom && CONFIG.INTERNAL_BUILD !== true){ location.replace(cameFrom); await new Promise(() => {}); }', "if(cameFrom) window.history.replaceState(window.history.state, '', cameFrom);", 'const TEAM =', 'const trial = await trialFor(', 'const vision = visionFor(TEAM, location.search);', 'const INTRO =', 'const OUTSIDE = !TRIAL && outsideFor(TEAM, !!storedSession(), location.search);'].map(pos);
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b)); assert.ok(app.slice(0, steps[0]).split('\n').every(l => !/location\.search/.test(l)), 'κάτι διάβασε τη διεύθυνση νωρίτερα');
  // Μόλις συνδεθεί, και για λογαριασμό εκτός δοκιμής: καμία οθόνη αυτής της σελίδας, από οπουδήποτε κι αν ζητηθεί.
  assert.match(app, /else if\(\(moving \|\| OUTSIDE\) && !\['s-login', 's-account', 's-pchoice'\]\.includes\(id\)\) \[id, step\] = moving \? \['s-login', 'Σύνδεση'\] : \['s-outside', 'Δοκιμή'\];/);
  assert.match(app, /if\(OUTSIDE\)\{\s*outsideModule\.mountOutside\(/);
});
