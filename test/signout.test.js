// «Αποσύνδεση από όλες τις συσκευές» όταν ο server της Supabase αποτυγχάνει, αρνείται ή δεν απαντά: η οθόνη δεν λέει ποτέ ότι έγινε αν δεν
// το επιβεβαίωσε εκείνος. Για κάποιον που έχασε το κινητό του, ένα ψεύτικο «έγινε» σημαίνει ότι αυτό μένει συνδεδεμένο χωρίς να το ξέρει.
// Αληθινά: η βιβλιοθήκη (vendor/), το account.js και το account-ui.js. Ψεύτικα: ο server και η σελίδα (μόνο ό,τι αγγίζει το account-ui.js).
// Σε αληθινό browser: tests/browser/account.e2e.mjs (8γ) και tests/play-live.mjs (signout).
import { test as run, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createAccount, loadClient, LIB_URL, MSG } from '../src/account.js';
import { mountAccount, NOTICES } from '../src/account-ui.js';

const CFG = {AUTH_ENABLED: true, SUPABASE_URL: 'https://abcdefgh.supabase.co', SUPABASE_ANON_KEY: 'test-key'}, KEY = 'sb-abcdefgh-auth-token';
const LIB = new Function(fs.readFileSync(new URL('../' + LIB_URL, import.meta.url), 'utf8') + '\nreturn supabase;')();
const user = {id: '00000000-0000-4000-8000-0000000000aa', email: 'a@example.com', app_metadata: {provider: 'email', providers: ['email']}, identities: [], user_metadata: {}};
let n = 0;
const session = (expiresIn = 3600) => ({access_token: 'jwt' + ++n, refresh_token: 'r' + n, token_type: 'bearer', expires_in: expiresIn, expires_at: Math.floor(Date.now() / 1000) + expiresIn, user});
const settle = () => new Promise(ok => setTimeout(ok, 20));
const test = (name, f) => run(name, {timeout: 5000}, f);      // κουμπί που περιμένει για πάντα = αποτυχία, όχι test που κολλάει

// ── Ο server ──
const json = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});
const OK = () => json(204);
let server;
const logouts = () => server.asked.filter(x => x.startsWith('logout')).map(x => x.split('=')[1]);
async function fetchFake(url){
  const u = new URL(url), what = u.pathname.replace(/^\/\w+\/v1\//, '') + u.search;
  server.asked.push(what);
  if(what.startsWith('logout')) return server.logout(u.searchParams.get('scope'));
  if(what === 'token?grant_type=refresh_token') return server.refresh();
  if(what === 'user') return server.user();
  return what.startsWith('token') ? json(200, session()) : json(200, []);
}

// ── Η συσκευή και η σελίδα ──
const memory = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i] ?? null, get length(){ return m.size; }}; };
let on, els;      // η οθόνη που φαίνεται, και τα στοιχεία της σελίδας
const el = id => { if(!els.has(id)) els.set(id, {id, hidden: false, disabled: false, checked: false, textContent: '', value: '', dataset: {}, classList: {add(){}, remove(){}, toggle(){}},
  setAttribute(){}, removeAttribute(){}, addEventListener(){}, focus(){}, scrollIntoView(){ this.inView = true; }, querySelectorAll: () => [], closest: s => el(id + s)}); return els.get(id); };
globalThis.document = {getElementById: el, querySelector: s => s === '.screen.on' ? {id: on} : el(s), querySelectorAll: () => []};
let token; globalThis.turnstile = {render: (_, o) => { token = () => o.callback('tok'); token(); return 1; }, reset: () => token()};
const every = globalThis.setInterval; globalThis.setInterval = (...a) => every(...a).unref();
const text = id => el(id).hidden ? '' : el(id).textContent;
const press = async id => { await el(id).onclick(); };
/** Η οθόνη λέει κάπου ότι αποσυνδέθηκαν όλες; */
const claims = () => [...els.values()].some(e => !e.hidden && /Αποσυνδέθηκες από όλες/.test(e.textContent));

/** Ανοίγει (ή ξαναφορτώνει) η εφαρμογή στην ίδια συσκευή. left: τι άκουσαν οι ειδοποιήσεις (leaving). */
async function open({timeoutMs = 3000} = {}){
  els = new Map(); on = '';
  // Οι ρυθμίσεις είναι της εφαρμογής (loadClient). Στο Node η βιβλιοθήκη θέλει να της πούμε πού είναι η μνήμη.
  const win = {localStorage, navigator: {}, location: new URL('https://ergolav.app/app/'), history: {replaceState(){}}, fetch: fetchFake,
    supabase: {createClient: (url, key, o) => LIB.createClient(url, key, {...o, auth: {...o.auth, storage: localStorage}})}};
  const left = [], account = createAccount({config: CFG, win, timeoutMs, getClient: c => loadClient(c, win)});
  mountAccount({show: id => { on = id; }, cta(){}, here: () => () => {}, home: () => { on = 's-start'; }, leaving: async how => { left.push(how); }, account});
  await settle();
  return {left, account};
}
const openAccount = async o => { const d = await open(o); await press('acctBtn'); assert.equal(on, 's-account'); return d; };
async function signIn(){ el('inEmail').value = user.email; el('inPw').value = 'ergolav2026'; await press('lgSubmit'); }

beforeEach(() => {
  globalThis.localStorage = memory(); globalThis.sessionStorage = memory();
  localStorage.setItem(KEY, JSON.stringify(session())); localStorage.setItem('ergolav.profile', '{"name":"Δοκιμή"}');
  server = {asked: [], logout: OK, refresh: () => json(200, session()), user: () => json(200, user)};
});

const DOWN = {
  'σφάλμα του server (500)': () => json(500, {error_code: 'unexpected_failure', msg: 'x'}),
  'σελίδα σφάλματος αντί για απάντηση (503)': () => new Response('<h1>503</h1>', {status: 503, headers: {'Content-Type': 'text/html'}}),
  'κομμένη σύνδεση': () => { throw new TypeError('Failed to fetch'); },
  'καμία απάντηση': () => new Promise(() => {}),
  'πολλά αιτήματα (429)': () => json(429, {error_code: 'over_request_rate_limit', msg: 'x'}),
  'δεν δέχεται το κλειδί της εφαρμογής (401)': () => json(401, {message: 'Invalid API key'})
};
for(const [name, answer] of Object.entries(DOWN)) test(`από όλες, ${name}: ποτέ «έγινε»· μένει συνδεδεμένη, και κάθε πάτημα ρωτά ξανά τον server`, async () => {
  const {left} = await openAccount({timeoutMs: 60});
  server.logout = answer;
  for(const n of [1, 2]){
    await press('acctSignOutAll');
    assert.equal(claims(), false, `πάτημα ${n}: είπε ότι έγινε`);
    assert.equal(on, 's-account');
    assert.match(text('acctError'), /Αυτή η συσκευή είναι ακόμα συνδεδεμένη, και μπορεί να είναι και οι άλλες/);
    assert.equal(el('acctError').inView, true, 'σε μικρή οθόνη το μήνυμα μένει έξω από την οθόνη');
    assert.ok(localStorage.getItem(KEY), 'η οθόνη λέει «συνδεδεμένη» και συνεδρία δεν υπάρχει');
    assert.deepEqual(logouts(), Array(n).fill('others'), 'δεν ρώτησε τον server');
    assert.equal(el('acctSignOutAll').disabled, false);
  }
  assert.deepEqual(left, ['all', 'stay', 'all', 'stay'], 'οι ειδοποιήσεις ξανανοίγουν');
  server.logout = OK;
  await press('acctSignOutAll');
  assert.deepEqual([on, text('lgStatus'), text('lgError'), text('acctLabel')], ['s-login', NOTICES.all, '', 'Σύνδεση']);
  assert.deepEqual(logouts(), ['others', 'others', 'others', 'local']);
  assert.equal(localStorage.getItem(KEY), null);
});

const only = () => { assert.equal(claims(), false, 'είπε ότι έγινε'); assert.deepEqual([on, text('lgError'), text('lgStatus')], ['s-login', MSG.onlyHere, '']); assert.equal(localStorage.getItem(KEY), null); };
for(const code of ['session_not_found', 'bad_jwt', 'user_not_found']) test(`από όλες, ο server αρνείται τη συνεδρία (403 ${code}): αποσύνδεση μόνο εδώ, και το λέει`, async () => {
  const {left} = await openAccount();
  server.logout = () => json(403, {error_code: code, msg: 'x'});
  await press('acctSignOutAll');
  only();
  assert.match(MSG.onlyHere, /μόνο από αυτή τη συσκευή[^]*άλλες μπορεί να είναι ακόμα συνδεδεμένες[^]*συνδέσου ξανά/);
  assert.deepEqual(left, ['all']);
});

test('από όλες, η συνεδρία έφυγε στο μεταξύ (άλλη καρτέλα, ή ο server δεν την ανανεώνει): αποσύνδεση μόνο εδώ', async () => {
  await openAccount();
  localStorage.removeItem(KEY);
  await press('acctSignOutAll');
  only(); assert.deepEqual(logouts(), []);
  localStorage.setItem(KEY, JSON.stringify(session()));
  await openAccount();
  localStorage.setItem(KEY, JSON.stringify(session(-60)));
  server.refresh = () => json(400, {error_code: 'refresh_token_not_found', msg: 'x'});
  await press('acctSignOutAll');
  only(); assert.deepEqual(logouts(), []);
});

test('από όλες, ληγμένη συνεδρία που δεν μπόρεσε να ανανεωθεί: μένει συνδεδεμένη', async () => {
  await openAccount({timeoutMs: 60});
  localStorage.setItem(KEY, JSON.stringify(session(-60)));
  server.refresh = () => new Promise(() => {});
  await press('acctSignOutAll');
  assert.deepEqual([on, text('acctError'), logouts()], ['s-account', MSG.allFailed, []]);
  assert.ok(localStorage.getItem(KEY));
});

test('από όλες, οι άλλες έκλεισαν και απέτυχε μόνο το τελευταίο βήμα: έγινε, γιατί εδώ η συνεδρία σβήνεται έτσι κι αλλιώς', async () => {
  await openAccount();
  server.logout = scope => scope === 'others' ? OK() : json(500, {msg: 'x'});
  await press('acctSignOutAll');
  assert.deepEqual([on, text('lgStatus'), localStorage.getItem(KEY)], ['s-login', NOTICES.all, null]);
});

test('το αποτέλεσμα φαίνεται και όταν η σελίδα ξαναφορτώσει (/max/), μία φορά, και ποτέ σε επόμενη αποσύνδεση', async () => {
  await openAccount(); await press('acctSignOutAll');
  await open(); assert.deepEqual([on, text('lgStatus')], ['s-login', NOTICES.all]);
  await open(); assert.deepEqual([on, text('lgStatus'), text('lgError')], ['s-login', '', '']);
  localStorage.setItem(KEY, JSON.stringify(session()));
  await openAccount(); server.logout = () => json(403, {error_code: 'session_not_found', msg: 'x'}); await press('acctSignOutAll');
  await open(); only();
  server.logout = OK;
  await signIn(); await press('acctBtn'); await press('acctSignOutAll'); assert.equal(text('lgStatus'), NOTICES.all);
  // Σύνδεση και απλή αποσύνδεση, στην ίδια σελίδα: το παλιό «από όλες» δεν ξαναβγαίνει μετά από ξαναφόρτωμα.
  await signIn(); assert.equal(on, 's-start'); await press('acctBtn'); await press('acctSignOut'); assert.equal(claims(), false);
  await open(); assert.equal(on, 's-login'); assert.equal(claims(), false);
  // Σύνδεση με Google: η σελίδα φεύγει και γυρίζει. Δεν λέει «αποσυνδέθηκες» σε κάποιον που μόλις συνδέεται.
  await signIn(); await press('acctBtn'); await press('acctSignOutAll'); await press('lgGoogle');
  await open(); assert.deepEqual([on, text('lgStatus'), text('lgError')], ['s-login', '', '']);
});

test('απλή αποσύνδεση χωρίς απάντηση: δεν περιμένει για πάντα, και η αργοπορημένη απάντηση δεν διώχνει όποιον συνδέθηκε στο μεταξύ', async () => {
  await openAccount({timeoutMs: 60});
  const late = [];
  server.logout = () => new Promise(ok => { late.push(() => ok(OK())); });
  await press('acctSignOut');
  assert.deepEqual([on, localStorage.getItem(KEY)], ['s-login', null]);
  assert.match(text('lgStatus'), /^Αποσυνδέθηκες\./);
  await signIn(); assert.equal(on, 's-start');
  assert.equal(late.length, 1); late.forEach(f => f());
  await settle();
  assert.equal(on, 's-start'); assert.ok(localStorage.getItem(KEY), 'η νέα συνεδρία σβήστηκε');
});

test('αποσύνδεση όσο η βιβλιοθήκη ανανεώνει ακόμα την παλιά, ληγμένη συνεδρία: όποιος συνδεθεί στο μεταξύ μένει συνδεδεμένος', async () => {
  localStorage.setItem(KEY, JSON.stringify(session(-60)));
  let late; server.refresh = () => new Promise(ok => { late = () => ok(json(200, session())); });
  await openAccount({timeoutMs: 60});
  await press('acctSignOut');
  assert.deepEqual([on, localStorage.getItem(KEY)], ['s-login', null]);
  const again = signIn(); await settle();
  const mine = localStorage.getItem(KEY); assert.ok(mine);
  late(); await again; await settle();
  assert.deepEqual([on, localStorage.getItem(KEY)], ['s-start', mine]);
});

test('η συνεδρία έκλεισε από άλλη συσκευή: αλλαγή κωδικού ή email λέει «συνδέσου ξανά», όχι «ξαναδοκίμασε σε λίγο»', async () => {
  const {account} = await openAccount();
  for(const code of ['session_not_found', 'bad_jwt']){
    server.user = () => json(403, {error_code: code, msg: 'x'});
    assert.equal((await account.setPassword('ergolav2027', 'ergolav2027', {current: 'ergolav2026'})).error, MSG.session, code);
    assert.equal((await account.changeEmail('neo@example.com')).error, MSG.session, code);
  }
});
