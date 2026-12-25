// Η εφαρμογή για τα tests του λογαριασμού που αφορούν τον server (signout.test.js, delete-lost.test.js, which-version.test.js).
// Αληθινά: η βιβλιοθήκη (vendor/), το account.js και το account-ui.js. Ψεύτικα: ο server και η σελίδα (μόνο ό,τι αγγίζει το account-ui.js).
import { test as run } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createAccount, loadClient, LIB_URL } from '../src/account.js';
import { mountAccount } from '../src/account-ui.js';
import { watchNet, _reset } from '../src/net.js';

const CFG = {AUTH_ENABLED: true, SUPABASE_URL: 'https://abcdefgh.supabase.co', SUPABASE_ANON_KEY: 'test-key'};
export const KEY = 'sb-abcdefgh-auth-token';
const LIB = new Function(fs.readFileSync(new URL('../' + LIB_URL, import.meta.url), 'utf8') + '\nreturn supabase;')();
export const user = {id: '00000000-0000-4000-8000-0000000000aa', email: 'a@example.com', app_metadata: {provider: 'email', providers: ['email']}, identities: [], user_metadata: {}};
let n = 0;
export const session = (expiresIn = 3600, who = user) => ({access_token: 'jwt' + ++n, refresh_token: 'r' + n, token_type: 'bearer', expires_in: expiresIn, expires_at: Math.floor(Date.now() / 1000) + expiresIn, user: who});
export const settle = (ms = 20) => new Promise(ok => later(ok, ms));
export const test = (name, f) => run(name, {timeout: 5000}, f);      // κουμπί που περιμένει για πάντα = αποτυχία, όχι test που κολλάει

// ── Ο server ──
export const json = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});
export const OK = () => json(204);
/** Τι ρωτήθηκε (asked), και τι απαντά: κάθε test αλλάζει ό,τι χρειάζεται. */
export const server = {};
async function fetchFake(url, {method = 'GET', body} = {}){
  const u = new URL(url), what = u.pathname.replace(/^\/\w+\/v1\//, '') + u.search;
  server.asked.push(what);
  if(what.startsWith('logout')) return server.logout(u.searchParams.get('scope'));
  if(what === 'token?grant_type=refresh_token') return server.refresh();
  if(what === 'user') return server.user();
  if(what === 'delete-account') return server.erase();
  if(what.startsWith('profiles')) return server.profiles(method, body && JSON.parse(body));
  return what.startsWith('token') ? server.password() : json(200, []);
}

// ── Η συσκευή και η σελίδα ──
const memory = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i] ?? null, get length(){ return m.size; }}; };
/** Η μνήμη της συσκευής όπως τη βλέπει μία σελίδα: όταν κλείσει, ό,τι έμεινε να τρέχει δεν βρίσκει και δεν γράφει τίποτα. */
const pageOf = m => { let open = true; return {close(){ open = false; clocks.forEach(clearTimeout); clocks.clear(); }, getItem: k => open ? m.getItem(k) : null, setItem: (k, v) => { if(open) m.setItem(k, v); }, removeItem: k => { if(open) m.removeItem(k); },
  key: i => open ? m.key(i) : null, get length(){ return open ? m.length : 0; }}; };
export let on;      // η οθόνη που φαίνεται
let els, page;      // τα στοιχεία της σελίδας
export const el = id => { if(!els.has(id)) els.set(id, {id, hidden: false, disabled: false, checked: false, textContent: '', value: '', dataset: {}, classList: {add(){}, remove(){}, toggle(){}},
  setAttribute(){}, removeAttribute(){}, addEventListener(ev, f){ this[ev] = f; }, focus(){}, scrollIntoView(){ this.inView = true; }, querySelectorAll: () => [], closest: s => el(id + s)}); return els.get(id); };
globalThis.document = {getElementById: el, querySelector: s => s === '.screen.on' ? {id: on} : el(s), querySelectorAll: () => []};
let token; globalThis.turnstile = {render: (_, o) => { token = () => o.callback('tok'); token(); return 1; }, reset: () => token()};
// Τα ρολόγια μιας σελίδας σταματούν όταν κλείσει, όπως στον browser: αλλιώς η παλιά σελίδα κλειδώνει τα κουμπιά της καινούργιας.
// Κι όσα ξεπερνούν το όριο ενός test δεν κρατούν ανοιχτό όλο το αρχείο.
const clocks = new Set(), every = globalThis.setInterval, later = globalThis.setTimeout, keep = t => { clocks.add(t); return t; };
globalThis.setInterval = (...a) => keep(every(...a).unref());
globalThis.setTimeout = (f, ms, ...a) => { const t = keep(later(f, ms, ...a)); return ms > 5000 ? t.unref() : t; };
export const text = id => el(id).hidden ? '' : el(id).textContent;
export const press = async id => { await el(id).onclick(); };
/** Γράφει σε πεδίο της οθόνης του λογαριασμού. */
export const type = (id, value) => { el(id).value = value; el('s-account').input({target: el(id)}); };
/** Φαίνεται κάπου στην οθόνη αυτό το κείμενο; */
export const says = re => [...els.values()].some(e => !e.hidden && re.test(e.textContent));

/**
 * Ανοίγει (ή ξαναφορτώνει) η εφαρμογή στην ίδια συσκευή. left: τι άκουσαν οι ειδοποιήσεις (leaving). reloads: πόσες φορές ζήτησε ξαναφόρτωμα.
 * shown: οι οθόνες που άνοιξαν, με τη σειρά. onLogin: τι απαντά η εφαρμογή μόλις συνδεθεί κάποιος.
 * net: το αληθινό net.js καταλαβαίνει μόνο του πότε χάθηκε το σήμα.
 */
export async function open({net = false, busy, onLogin, ...opts} = {}){
  page?.close(); _reset();
  els = new Map(); on = '';
  const mine = page = pageOf(localStorage), left = [], app = {left, reloads: 0, shown: []};
  // Οι ρυθμίσεις είναι της εφαρμογής (loadClient). Στο Node η βιβλιοθήκη θέλει να της πούμε πού είναι η μνήμη.
  const win = {localStorage: mine, sessionStorage, navigator: {}, location: new URL('https://ergolav.app/app/'), history: {replaceState(){}}, fetch: fetchFake,
    supabase: {createClient: (url, key, o) => LIB.createClient(url, key, {...o, auth: {...o.auth, storage: mine}})}};
  if(net) watchNet({win});
  app.account = createAccount({config: CFG, win, timeoutMs: 3000, getClient: c => loadClient(c, win), ...opts});
  const show = id => { on = id; app.shown.push(id); };
  app.ui = mountAccount({show, cta(){}, here: () => { const was = on; return () => show(was); }, home: () => show('s-start'), needProfile: () => show('s-profile'), busy, onLogin,
    leaving: async (how, uid) => { left.push(how === 'gone' ? `gone ${uid}` : how); }, reload: () => { app.reloads++; }, account: app.account});
  await settle();
  return app;
}
export const openAccount = async o => { const app = await open(o); await press('acctBtn'); assert.equal(on, 's-account'); return app; };
export async function signIn(){ el('inEmail').value = user.email; el('inPw').value = 'ergolav2026'; await press('lgSubmit'); }

/** Πριν από κάθε test: άλλη συσκευή, συνδεδεμένη, και server που δουλεύει. */
export function reset(){
  page?.close();
  globalThis.localStorage = memory(); globalThis.sessionStorage = memory();
  localStorage.setItem(KEY, JSON.stringify(session())); localStorage.setItem('ergolav.profile', '{"name":"Δοκιμή"}');
  Object.assign(server, {asked: [], logout: OK, refresh: () => json(200, session()), user: () => json(200, user), password: () => json(200, session()), erase: () => json(200, {deleted: true}), profiles: () => json(200, [])});
}
