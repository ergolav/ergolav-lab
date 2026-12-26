// Ειδοποιήσεις, η πλευρά της συσκευής (src/push.js), με ψεύτικο browser και ψεύτικη βάση. Οι οθόνες και ο αληθινός service worker:
// tests/play-live.mjs (push). Η αποστολή: test/job-push-function.test.js. Η βάση: supabase/tests/job-push-rls.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPush, KEY, JOB} from '../src/push.js';

const PAGE = 'https://a.test/max/?preview=play', ANNA = 'anna', NIKOS = 'nikos';
const KEY1 = 'B' + 'k'.repeat(86), KEY2 = 'B' + 'm'.repeat(86), ID = '00000000-0000-4000-8000-000000000001';
const store = () => { const m = new Map(); return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
const bytes = k => Uint8Array.from(Buffer.from(k, 'base64url')).buffer;

/** Μία συσκευή: ο browser, η μνήμη της και ο service worker μένουν, η σελίδα ξαναφορτώνει με load(). */
function device(t, {trades = ['Ηλεκτρολόγος'], updates = false} = {}){
  t.mock.timers.enable({apis: ['setTimeout', 'Date'], now: 1e12});
  const d = {
    updates, uid: ANNA, online: true, key: KEY1, keyStatus: 200, sendStatus: [], answer: 'granted', permission: 'default', worker: true, trades, calls: [], shown: [], sub: null, made: 0,
    rpcError: null, hang: '', local: store(), session: store(), href: PAGE, paints: 0, dbs: 0
  };
  const log = (...x) => d.calls.push(x.length === 1 ? x[0] : x);
  const reg = {
    active: {}, scope: 'https://a.test/max/',
    pushManager: {
      getSubscription: async () => d.sub,
      async subscribe(o){
        log('subscribe');
        assert.equal(o.userVisibleOnly, true, 'το iPhone δεν δέχεται άλλο');
        if(d.hang === 'subscribe') await new Promise(ok => { d.release = ok; });
        if(d.refuse) throw new Error('AbortError');
        const n = ++d.made;
        return d.sub = {options: {applicationServerKey: bytes(o.applicationServerKey)}, endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, toJSON(){ return {endpoint: this.endpoint, keys: {p256dh: 'p' + n, auth: 'a' + n}}; },
          async unsubscribe(){ log('unsubscribe'); if(d.sub === this) d.sub = null; return true; }};
      }
    },
    async showNotification(title, o){ d.shown.push({title, ...o}); },
    getNotifications: async () => d.shown.filter(n => !n.gone).map(n => ({tag: n.tag, close(){ n.gone = true; }}))
  };
  d.reg = reg;
  const client = {
    auth: {getSession: async () => ({data: {session: {access_token: 'jwt-' + d.uid}}})},
    async rpc(fn, a){
      log(fn, a);
      if(d.hang === fn) await new Promise(ok => { d.release = ok; });
      return {error: d.rpcError && {message: d.rpcError}};
    }
  };
  d.load = () => {
    const on = {}, listen = (type, f) => { (on[type] ||= []).push(f); };
    d.fire = (type, e = {}) => { for(const f of on[type] || []) f(e); };
    const win = {
      location: {get href(){ return d.href; }, protocol: 'https:', hostname: 'a.test'},
      history: {state: {ergolav: 3}, replaceState(s, _, url){ d.state = s; d.href = new URL(url, d.href).href; }},
      navigator: {userAgent: d.ua || 'Mozilla/5.0 (Linux; Android 15) Chrome/140', standalone: d.standalone, serviceWorker: {getRegistration: async () => d.worker ? reg : undefined}},
      document: {hidden: false, addEventListener: listen}, addEventListener: listen,
      localStorage: d.local, sessionStorage: d.session,
      setTimeout: (f, ms) => setTimeout(f, ms),
      async fetch(url, o){
        const body = JSON.parse(o.body);
        const [kind, id] = Object.entries(body)[0] || [];
        log(kind ? 'send' : 'key', ...(kind ? [id, o.keepalive, ...(kind === 'request' ? [] : [kind])] : []));
        if(!d.online) throw new TypeError('Failed to fetch');
        assert.equal(url, 'https://db.test/functions/v1/job-push');
        assert.deepEqual([o.method, o.headers.Authorization, o.headers.apikey], ['POST', 'Bearer jwt-' + d.uid, 'public']);
        const status = kind ? d.sendStatus.shift() ?? 200 : d.keyStatus;
        return {status, json: async () => status === 200 ? kind ? {ok: true} : {key: d.key} : {error: 'x'}};
      }
    };
    if(!d.noPush) win.PushManager = class {};
    if(!d.noPush) win.Notification = {get permission(){ return d.permission; }, requestPermission(){ log('ask'); d.permission = d.answer; return Promise.resolve(d.answer); }};
    d.push = createPush({win, user: () => d.uid, db: async () => { d.dbs++; return d.online && d.uid ? {client, userId: d.dbUid || d.uid} : null; }, url: 'https://db.test', anonKey: 'public', updates: d.updates});
    d.push.start({trades: () => d.trades, changed: () => { d.paints++; }});
    return d.push;
  };
  d.wait = async (ms = 0) => { for(let i = 0; i <= ms; i += 250){ if(i) t.mock.timers.tick(250); for(let k = 0; k < 30; k++) await null; } };
  /** Ό,τι έγινε από την τελευταία φορά. */
  d.since = () => d.calls.splice(0);
  d.pref = (uid = d.uid) => JSON.parse(d.local.getItem(KEY) || '{}')[uid + '@/max/'];
  d.load();
  return d;
}
const names = calls => calls.map(c => Array.isArray(c) ? c[0] : c);
const on = async d => { const ok = d.push.turnOn(); await d.wait(); assert.equal(await ok, true); assert.equal(d.push.state(), 'on'); return d; };

test('«ναι»: πρώτα ρωτά το κινητό μέσα στο πάτημα, μετά κλειδί, συνδρομή, βάση, και μία ειδοποίηση για να δει πώς είναι', async t => {
  const d = device(t);
  assert.equal(d.push.state(), 'off');
  const ok = d.push.turnOn();
  assert.deepEqual(d.calls, ['ask'], 'χωρίς καμία αναμονή πριν: αλλιώς το iPhone δεν ρωτά');
  await d.wait();
  assert.equal(await ok, true);
  assert.deepEqual(d.calls, ['ask', 'key', 'subscribe', ['job_push_on', {p_endpoint: 'https://fcm.googleapis.com/fcm/send/1', p_p256dh: 'p1', p_auth: 'a1', p_trades: ['Ηλεκτρολόγος']}]]);
  assert.equal(d.push.state(), 'on');
  assert.deepEqual(d.shown.map(n => [n.title, n.body, n.tag]), [['Οι ειδοποιήσεις είναι ανοιχτές', 'Έτσι θα σου έρχεται κάθε νέο αίτημα: Ηλεκτρολόγος.', 'job-hello']]);
});

test('«όχι» στο κινητό: τίποτα δεν φεύγει, και λέει ότι είναι κλειστές στη συσκευή', async t => {
  const d = device(t);
  d.answer = 'denied';
  assert.equal(await d.push.turnOn(), false);
  assert.deepEqual([d.push.state(), d.calls, d.pref()], ['blocked', ['ask'], undefined]);
});

test('έκλεισε την ερώτηση του κινητού χωρίς απάντηση: μένει κλειστό και μπορεί να ξαναδοκιμάσει', async t => {
  const d = device(t);
  d.answer = 'default';
  assert.equal(await d.push.turnOn(), false);
  assert.equal(d.push.state(), 'off');
  d.answer = 'granted';
  await on(d);
});

test('ποιος browser μπορεί: iPhone μόνο από την αρχική οθόνη, παλιό iOS, άλλος browser', async t => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X)', state = x => Object.assign(d, {noPush: true, ua: '', standalone: false}, x).load().state();
  const d = device(t);
  assert.equal(state({ua: iphone}), 'install');
  assert.equal(state({ua: iphone, standalone: true}), 'old');
  assert.equal(state({ua: iphone, standalone: true, noPush: false}), 'off');
  assert.equal(state({}), 'none');
  await d.push.check(true);
  assert.deepEqual(d.calls, [], 'δεν ζητά τίποτα από τον server');
});

test('ο server δεν είναι έτοιμος: δεν λέει «ανοιχτές», και στο επόμενο άνοιγμα τελειώνει μόνο του', async t => {
  const d = device(t);
  d.keyStatus = 503;
  d.push.turnOn(); await d.wait();
  assert.deepEqual([d.push.state(), d.push.why(), d.shown.length], ['late', 'not_ready', 0]);
  d.keyStatus = 200;
  d.load(); d.push.check(); await d.wait();
  assert.equal(d.push.state(), 'on');
  assert.equal(d.shown.length, 0, 'το δείγμα μόνο αμέσως μετά το πάτημα');
});

test('χωρίς σήμα στο πάτημα: περιμένει, και με το «Δοκίμασε ξανά» ολοκληρώνεται', async t => {
  const d = device(t);
  d.online = false;
  d.push.turnOn(); await d.wait();
  assert.deepEqual([d.push.state(), d.push.why()], ['late', 'offline']);
  d.online = true;
  d.push.check(true); await d.wait();
  assert.equal(d.push.state(), 'on');
});

test('ο browser δεν δίνει συνδρομή: το λέει, χωρίς ατελείωτες προσπάθειες', async t => {
  const d = device(t);
  d.refuse = true;
  d.push.turnOn(); await d.wait();
  assert.deepEqual([d.push.state(), d.push.why()], ['late', 'refused']);
  d.since();
  for(let i = 0; i < 40; i++){ d.push.check(); await d.wait(1000); }
  assert.deepEqual(names(d.since()), ['key', 'subscribe'], 'μία προσπάθεια κάθε μισό λεπτό, όχι σε κάθε οθόνη');
});

test('πρώτο άνοιγμα, η εφαρμογή κατεβαίνει ακόμα: «ενεργοποιούνται», και τελειώνει μόλις ετοιμαστεί', async t => {
  const d = device(t);
  d.worker = false;
  d.push.turnOn(); await d.wait(20e3);
  assert.equal(d.push.state(), 'busy');
  assert.deepEqual(names(d.calls), ['ask']);
  d.worker = true;
  await d.wait(1000);
  assert.equal(d.push.state(), 'on');
});

test('service worker άλλου φακέλου του ίδιου site δεν μετράει', async t => {
  const d = device(t);
  d.reg.scope = 'https://a.test/';
  d.push.turnOn(); await d.wait(100e3);
  assert.deepEqual([d.push.state(), d.push.why(), d.sub], ['late', 'late', null]);
});

test('κάθε άνοιγμα: το λέει στη βάση μία φορά· το κλειδί το ξαναρωτά μία φορά τη μέρα', async t => {
  const d = await on(device(t));
  const opened = async () => { d.since(); d.load(); for(let i = 0; i < 5; i++){ d.push.check(); await d.wait(); } return names(d.since()); };
  assert.deepEqual(await opened(), ['job_push_on']);
  await d.wait(3600e3);
  assert.deepEqual(await opened(), ['job_push_on']);
  t.mock.timers.tick(86400e3);
  assert.deepEqual(await opened(), ['key', 'job_push_on']);
  assert.deepEqual(await opened(), ['job_push_on']);
});

test('άνοιγμα χωρίς σήμα ή με χαλασμένο server: μένουν «ανοιχτές», γιατί είναι', async t => {
  const d = await on(device(t));
  d.online = false; d.load(); d.push.check(); await d.wait();
  assert.equal(d.push.state(), 'on');
  t.mock.timers.tick(86400e3);
  d.online = true; d.keyStatus = 503; d.since(); d.load(); d.push.check(); await d.wait();
  assert.deepEqual([d.push.state(), names(d.since())], ['on', ['key', 'job_push_on']], 'χωρίς κλειδί δεν πειράζει τη συνδρομή που δουλεύει');
});

test('άλλαξε το κλειδί στον server: νέα συνδρομή, και η παλιά φεύγει από τη βάση', async t => {
  const d = await on(device(t));
  t.mock.timers.tick(86400e3);
  d.key = KEY2; d.since(); d.load(); d.push.check(); await d.wait();
  const calls = d.since(), at = fn => calls.find(c => c[0] === fn)[1].p_endpoint;
  assert.deepEqual(names(calls).filter(n => n !== 'job_push_off'), ['key', 'unsubscribe', 'subscribe', 'job_push_on']);
  assert.equal(at('job_push_off'), 'https://fcm.googleapis.com/fcm/send/1');
  assert.equal(at('job_push_on'), 'https://fcm.googleapis.com/fcm/send/2');
  assert.equal(d.push.state(), 'on');
});

test('ο browser πέταξε τη συνδρομή: δεν λέει «ανοιχτές» μέχρι να ξαναγραφτεί', async t => {
  const d = await on(device(t));
  d.sub = null; d.online = false; d.load(); d.push.check(); await d.wait();
  assert.equal(d.push.state(), 'late');
  d.online = true; d.push.check(true); await d.wait();
  assert.equal(d.push.state(), 'on');
});

test('πήρε πίσω την άδεια από τις ρυθμίσεις του κινητού και την ξανάδωσε', async t => {
  const d = await on(device(t));
  d.permission = 'denied'; d.sub = null; d.load();
  assert.equal(d.push.state(), 'blocked');
  const before = d.paints;
  d.permission = 'granted'; d.fire('visibilitychange'); await d.wait();
  assert.ok(d.paints > before, 'η οθόνη το δείχνει μόλις γυρίσει');
  assert.equal(d.push.state(), 'on');
  // Επαναφορά αδειών: το κινητό θα ξαναρωτήσει. Μέχρι τότε δεν έρχεται τίποτα, άρα ο διακόπτης δείχνει κλειστός.
  d.permission = 'default'; d.load();
  assert.equal(d.push.state(), 'off');
});

test('κλείνει τον διακόπτη: φεύγει από τη βάση και από τον browser, και δεν ξανανοίγει μόνο του', async t => {
  const d = await on(device(t));
  d.since(); d.push.turnOff(); await d.wait();
  assert.deepEqual(d.since(), ['unsubscribe', ['job_push_off', {p_endpoint: 'https://fcm.googleapis.com/fcm/send/1'}]]);
  assert.equal(d.push.state(), 'off');
  d.load(); d.push.check(); await d.wait();
  assert.deepEqual([d.push.state(), d.since(), d.sub], ['off', [], null]);
});

test('κλείνει τον διακόπτη χωρίς σήμα: η συσκευή παύει να λαμβάνει αμέσως', async t => {
  const d = await on(device(t));
  d.online = false; d.push.turnOff(); await d.wait();
  assert.deepEqual([d.push.state(), d.sub], ['off', null]);
});

for(const at of ['subscribe', 'job_push_on']) test(`κλείνει τον διακόπτη ή αποσυνδέεται ενώ ανοίγουν ακόμα (${at}): κερδίζει το τελευταίο`, async t => {
  for(const how of ['off', 'out']){
    t.mock.timers.reset();
    const d = device(t);
    d.hang = at; d.push.turnOn(); await d.wait();
    assert.equal(d.push.state(), 'busy');
    d.hang = '';
    if(how === 'off') d.push.turnOff(); else { d.push.leave('out'); await d.wait(); d.uid = null; }
    await d.wait(); d.release(); await d.wait(4000);
    assert.equal(d.sub, null, how);
    assert.ok(!d.pref(ANNA).ok, how);
    if(how === 'off') assert.equal(d.push.state(), 'off');
  }
});

test('αποσύνδεση: η συσκευή σταματά, η επιλογή μένει για όταν ξανασυνδεθεί ο ίδιος', async t => {
  const d = await on(device(t));
  d.since(); const out = d.push.leave('out'); await d.wait(); await out;
  assert.deepEqual(names(d.since()), ['unsubscribe', 'job_push_off']);
  d.uid = null; d.load(); d.push.check(true); await d.wait();
  assert.deepEqual([d.push.state(), d.since()], ['off', []]);
  d.uid = ANNA; d.load();
  assert.equal(d.push.state(), 'late');
  d.push.check(); await d.wait();
  assert.equal(d.push.state(), 'on');
});

test('αποσύνδεση με δίκτυο που δεν απαντά: το πολύ 3″, και ποτέ σφάλμα', async t => {
  const d = await on(device(t));
  d.hang = 'job_push_off';
  let done = false;
  const out = d.push.leave('out').then(() => { done = true; });
  await d.wait(2750); assert.equal(done, false);
  await d.wait(500); assert.equal(done, true);
  await out;
  assert.equal(d.sub, null);
});

test('από όλες τις συσκευές: σβήνουν όλες· αν η αποσύνδεση αποτύχει, αυτή ξαναγράφεται', async t => {
  const d = await on(device(t));
  d.since(); d.push.leave('all'); await d.wait();
  assert.deepEqual(d.since(), ['unsubscribe', ['job_push_off', {p_endpoint: null}]]);
  d.push.leave('stay'); await d.wait();
  assert.equal(d.push.state(), 'on');
  // Και από συσκευή που δεν τις έχει ανοίξει ποτέ.
  t.mock.timers.reset();
  const other = device(t);
  other.push.leave('all'); await other.wait();
  assert.deepEqual(other.since(), [['job_push_off', {p_endpoint: null}]]);
});

test('διαγραφή λογαριασμού: δεν μένει ούτε συνδρομή ούτε επιλογή', async t => {
  const d = await on(device(t));
  d.since(); d.uid = null; d.push.leave('gone', ANNA); await d.wait();
  assert.deepEqual([d.since(), d.sub, d.pref(ANNA)], [['unsubscribe'], null, undefined]);
});

test('η σελίδα ανοίγει χωρίς λογαριασμό: η συσκευή δεν λαμβάνει, και ο ίδιος ξαναρχίζει μόλις συνδεθεί', async t => {
  const d = await on(device(t));
  d.uid = null; d.dbs = 0; d.since(); d.load(); d.push.leave('gone'); await d.wait();
  assert.deepEqual([d.since(), d.sub, d.pref(ANNA).on, d.dbs], [['unsubscribe'], null, true, 0]);
  d.uid = ANNA; d.load(); d.push.check(); await d.wait();
  assert.equal(d.push.state(), 'on');
});

test('ίδια συσκευή, άλλος λογαριασμός: ποτέ με τη συνδρομή του προηγούμενου', async t => {
  const d = await on(device(t));
  // Η συνεδρία της Άννας έληξε, χωρίς αποσύνδεση. Ο Νίκος δεν είπε ποτέ «ναι».
  d.uid = NIKOS; d.since(); d.load(); d.push.check(); await d.wait();
  assert.deepEqual([d.push.state(), d.since(), d.sub], ['off', ['unsubscribe'], null]);
  await on(d);
  assert.equal(d.pref(ANNA).on, true, 'η επιλογή της Άννας δεν αλλάζει');
  // Αλλάζει λογαριασμός στη μέση μιας κλήσης: τίποτα δεν γράφεται στον λάθος.
  d.since(); d.load(); d.dbUid = ANNA; d.push.check(); await d.wait();
  assert.deepEqual(names(d.since()), []);
});

test('αλλάζει λογαριασμός ενώ περιμένει κάτι: η συσκευή δεν γράφεται ποτέ στον επόμενο', async t => {
  const d = device(t);
  // Όσο ήταν ανοιχτή η ερώτηση του κινητού.
  const ok = d.push.turnOn(); d.uid = NIKOS; await d.wait();
  assert.deepEqual([await ok, d.pref(NIKOS), d.since()], [false, undefined, ['ask']]);
  // Όσο κατέβαινε η εφαρμογή.
  d.uid = ANNA; await on(d);
  d.worker = false; d.since(); d.load(); d.push.check(); await d.wait(1000);
  d.uid = NIKOS; d.worker = true; await d.wait(1000);
  assert.deepEqual(names(d.since()), []);
});

test('αλλάζει ειδικότητα: η βάση το μαθαίνει αμέσως· άγνωστη ειδικότητα: όχι ειδοποιήσεις για την παλιά', async t => {
  const d = await on(device(t));
  d.since(); d.trades = ['Υδραυλικός', 'Κλιματισμός']; d.push.check(); await d.wait();
  assert.deepEqual(d.since(), [['job_push_on', {p_endpoint: 'https://fcm.googleapis.com/fcm/send/1', p_p256dh: 'p1', p_auth: 'a1', p_trades: ['Υδραυλικός', 'Κλιματισμός']}]]);
  d.trades = []; d.push.check(); await d.wait();
  assert.deepEqual([names(d.since()), d.push.state(), d.push.why()], [['job_push_off'], 'late', 'no_trade']);
  d.trades = ['Πλακάς']; d.push.pick(['Πλακάς']); await d.wait();
  assert.deepEqual([d.push.state(), d.push.picks()], ['on', ['Πλακάς']]);
});

test('ερώτηση στην αρχή: μία φορά ανά λογαριασμό· αν την κλείσει χωρίς απάντηση, άλλη μία', async t => {
  const d = device(t);
  assert.equal(d.push.mayAsk(), true);
  d.push.asked(true); d.load();
  assert.equal(d.push.mayAsk(), false);
  d.uid = NIKOS;
  assert.equal(d.push.mayAsk(), true);
  d.push.asked(false); assert.equal(d.push.mayAsk(), true);
  d.push.asked(false); assert.equal(d.push.mayAsk(), false);
  d.uid = 'maria'; await on(d);
  assert.equal(d.push.mayAsk(), false, 'τις άνοιξε ήδη από τις ρυθμίσεις');
  d.uid = null;
  assert.equal(d.push.mayAsk(), false);
});

test('ιδιωτική περιήγηση, χωρίς μνήμη: δουλεύει όσο είναι ανοιχτή η σελίδα', async t => {
  const d = device(t);
  d.local = {getItem(){ throw new Error('blocked'); }, setItem(){ throw new Error('blocked'); }};
  d.load(); await on(d);
  d.push.turnOff(); await d.wait();
  assert.equal(d.push.state(), 'off');
});

test('νέο αίτημα: μία κλήση, με keepalive· ξανά μόνο όταν το πρόβλημα περνάει μόνο του', async t => {
  const d = device(t);
  d.push.announce(ID); d.push.announce(ID); await d.wait(200e3);
  assert.deepEqual(d.since(), [['send', ID, true]]);
  const tries = async (...status) => { d.sendStatus = status; d.load(); d.push.announce(ID); await d.wait(200e3); return d.since().length; };
  assert.equal(await tries(502, 429, 200), 3);
  assert.equal(await tries(500, 500, 500, 500, 500), 4, 'όχι για πάντα');
  for(const final of [400, 401, 404]) assert.equal(await tries(final), 1, String(final));
  d.sendStatus = []; d.online = false; d.load(); d.push.announce(ID); await d.wait(1000);
  d.online = true; await d.wait(6000);
  assert.equal(names(d.since()).at(-1), 'send', 'χάθηκε το σήμα για λίγο');
});

test('νέο αίτημα: άλλαξε λογαριασμός στο μεταξύ → δεν φεύγει με άλλον', async t => {
  const d = device(t);
  d.sendStatus = [500]; d.push.announce(ID); await d.wait();
  d.uid = NIKOS; d.since(); await d.wait(100e3);
  assert.deepEqual(d.since(), []);
});

test('πάτημα σε ειδοποίηση: το αίτημα φεύγει από τη διεύθυνση, περιμένει μισή ώρα και ανοίγει μία φορά', t => {
  const d = device(t);
  assert.equal(d.push.waits(), false);
  d.push.arrive(); assert.equal(d.href, PAGE, 'χωρίς ?job= δεν αγγίζει τη διεύθυνση'); assert.equal(d.state, undefined);
  d.href = PAGE + '&job=' + ID + '#x'; d.load(); d.push.arrive();
  assert.deepEqual([d.href, d.state], [PAGE + '#x', {ergolav: 3}], 'το ιστορικό του «Πίσω» μένει');
  d.load();
  assert.equal(d.push.waits(), true);
  assert.equal(d.push.take(), ID); assert.equal(d.push.waits(), false); assert.equal(d.push.take(), null);
  d.push.keep(ID); t.mock.timers.tick(31 * 60e3); assert.equal(d.push.waits(), false);
  d.push.keep('<script>'); assert.equal(d.push.take(), '', 'άκυρο αίτημα = η λίστα');
  d.session.setItem(JOB, '{χαλασμένο'); assert.equal(d.push.waits(), false);
});

test('είδε τις δουλειές: φεύγουν οι δικές μας ειδοποιήσεις, όχι άλλες', async t => {
  const d = await on(device(t));
  d.shown.push({tag: 'job-1'}, {tag: 'other'});
  await d.push.clear();
  assert.deepEqual(d.shown.filter(n => !n.gone).map(n => n.tag), ['other']);
});

// ── Προσωπικές ειδοποιήσεις (REQUEST_UPDATES_ENABLED): απάντηση, επιλογή, προσφορά, αποδοχή ──
const both = d => [d.push.state(), d.push.state('mine')], asks = d => d.since().filter(c => Array.isArray(c) && c[0].startsWith('job_'));
const reg = (trades, mine, n = 1) => ['job_note_on', {p_endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, p_p256dh: 'p' + n, p_auth: 'a' + n, p_trades: trades, p_mine: mine}];
/** Πελάτης, χωρίς ειδικότητα, που είπε «ναι» στο αίτημά του. */
const client = async t => { const d = device(t, {trades: [], updates: true}), ok = d.push.turnOn('mine', {body: 'Δείγμα', client: true}); await d.wait(); assert.equal(await ok, true); return d; };

test('κλειστός διακόπτης: καμία προσωπική ειδοποίηση, και η συσκευή γράφεται όπως πριν', async t => {
  const d = await on(device(t));
  assert.deepEqual([d.push.updates, d.push.state('mine'), d.push.mayAsk('mine'), d.push.closing(), d.push.closing('mine')], [false, 'off', false, '', '']);
  assert.deepEqual(names(asks(d)), ['job_push_on']);
  for(const [kind, part] of [['reply'], ['pick'], ['quote', 1], ['won']]) d.push.announce(ID, kind, part);
  await d.wait(200e3); assert.deepEqual(d.since(), []);
  d.push.turnOff(); await d.wait(); assert.deepEqual([d.pref().on, 'mine' in d.pref(), d.sub], [false, false, null]);
});

test('πελάτης: γράφεται χωρίς καμία ειδικότητα, και το δείγμα ανοίγει το αίτημά του', async t => {
  const d = await client(t);
  assert.deepEqual(d.since(), ['ask', 'key', 'subscribe', reg([], true)]);
  assert.deepEqual([both(d), d.push.why()], [['off', 'on'], '']);
  assert.deepEqual(d.shown.map(n => [n.body, n.tag, n.data]), [['Δείγμα', 'mine-hello', {id: '', url: './?preview=play&mine=', mine: true}]]);
  // Κάθε άνοιγμα το λέει ξανά στη βάση, μία φορά.
  d.load(); for(let i = 0; i < 3; i++){ d.push.check(); await d.wait(); } assert.deepEqual([asks(d), both(d)], [[reg([], true)], ['off', 'on']]);
  d.push.turnOff('mine'); await d.wait();
  assert.deepEqual([d.since(), d.sub, both(d)], [['unsubscribe', ['job_push_off', {p_endpoint: 'https://fcm.googleapis.com/fcm/send/1'}]], null, ['off', 'off']]);
  assert.equal(d.push.mayAsk('mine'), false, 'τις έκλεισε ο ίδιος: δεν ξαναρωτά');
});

test('τεχνικός που είχε ήδη πει «ναι»: στο επόμενο άνοιγμα παίρνει και το «σε διάλεξε», χωρίς ερώτηση και χωρίς κενό', async t => {
  const d = await on(device(t));
  d.updates = true; d.since(); d.load();
  assert.deepEqual([both(d), d.push.mayAsk(), d.push.mayAsk('mine')], [['on', 'late'], false, false]);
  d.push.check(); await d.wait();
  assert.deepEqual([d.since(), both(d), d.made], [[reg(['Ηλεκτρολόγος'], true)], ['on', 'on'], 1]);
  // Και αν ο διακόπτης της εφαρμογής ξανακλείσει, μένει ό,τι είχε.
  d.updates = false; d.load(); d.push.check(); await d.wait(); assert.deepEqual([names(d.since()), d.push.state()], [['job_push_on'], 'on']);
});

test('κλείνει το ένα, μένει το άλλο, με την ίδια συνδρομή· και τα δύο κλειστά: σταματά η συσκευή', async t => {
  const d = device(t, {updates: true}), ok = d.push.turnOn('both'); await d.wait(); assert.equal(await ok, true);
  assert.deepEqual([asks(d), both(d)], [[reg(['Ηλεκτρολόγος'], true)], ['on', 'on']]);
  d.push.turnOff(); assert.deepEqual([both(d), d.push.closing(), d.push.closing('mine')], [['off', 'on'], 'now', '']); await d.wait();
  assert.deepEqual([d.since(), both(d), d.push.closing()], [[reg([], true)], ['off', 'on'], '']);
  d.push.turnOn(); await d.wait(); assert.deepEqual([asks(d), both(d)], [[reg(['Ηλεκτρολόγος'], true)], ['on', 'on']]);
  d.push.turnOff('mine'); await d.wait(); assert.deepEqual([asks(d), both(d)], [[reg(['Ηλεκτρολόγος'], false)], ['on', 'off']]);
  // Ανοίγει ξανά τις δουλειές από τον διακόπτη τους: οι προσωπικές, που τις έκλεισε ο ίδιος, μένουν κλειστές.
  d.push.turnOff(); await d.wait(); assert.deepEqual([names(d.since()), d.sub, both(d)], [['unsubscribe', 'job_push_off'], null, ['off', 'off']]);
  d.push.turnOn(); await d.wait(); assert.deepEqual([asks(d), both(d)], [[reg(['Ηλεκτρολόγος'], false, 2)], ['on', 'off']]);
  // Η ερώτηση όμως λέει και για τα δύο, άρα το «ναι» εκεί τα ανοίγει και τα δύο.
  d.push.turnOn('both'); await d.wait(); assert.deepEqual(both(d), ['on', 'on']);
});

test('κλείνει το ένα χωρίς σήμα: λέει ότι δεν έκλεισε ακόμα, και κλείνει μόνο του μόλις μπορέσει', async t => {
  const d = device(t, {updates: true}); d.push.turnOn('both'); await d.wait();
  d.online = false; d.since(); d.push.turnOff(); await d.wait();
  assert.deepEqual([both(d), d.push.closing(), d.push.why(), !!d.sub], [['off', 'on'], 'late', 'offline', true], 'οι προσωπικές δεν σταματούν');
  d.load(); assert.deepEqual([both(d), d.push.closing()], [['off', 'on'], 'late'], 'το ξέρει και μετά από ξαναφόρτωμα');
  d.online = true; d.push.check(true); await d.wait();
  assert.deepEqual([asks(d), d.push.closing()], [[reg([], true)], '']);
});

test('κόπηκε το δίκτυο στη μέση: λέει «χωρίς σύνδεση», όπως κι αν το λέει ο κάθε browser', async t => {
  for(const said of ['TypeError: Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed']){
    t.mock.timers.reset();
    const d = device(t, {updates: true}); d.rpcError = said; d.push.turnOn('mine'); await d.wait();
    assert.deepEqual([d.push.state('mine'), d.push.why()], ['late', 'offline'], said);
  }
});

test('πατά γρήγορα πολλές φορές: ισχύει το τελευταίο, και η βάση συμφωνεί με την οθόνη', async t => {
  for(const [presses, want] of [[['off', 'on'], [true, true]], [['off mine', 'on mine', 'off mine'], [true, false]], [['off', 'off mine', 'on mine'], [false, true]], [['off', 'off mine'], [false, false]]]){
    t.mock.timers.reset();
    const d = device(t, {updates: true}); d.push.turnOn('both'); await d.wait(); d.since();
    d.hang = 'job_note_on';
    for(const p of presses){ const [what, kind = 'jobs'] = p.split(' '); what === 'on' ? d.push.turnOn(kind) : d.push.turnOff(kind); await d.wait(); }
    d.hang = ''; for(let i = 0; i < 4; i++){ d.release?.(); await d.wait(250); }
    const last = asks(d).at(-1), name = presses.join(', ');
    assert.deepEqual(both(d), want.map(w => w ? 'on' : 'off'), name);
    if(want.includes(true)) assert.deepEqual([last[0], last[1].p_trades.length > 0, last[1].p_mine], ['job_note_on', ...want], name); else assert.equal(d.sub, null, name);
    assert.deepEqual([d.push.closing(), d.push.closing('mine')], ['', ''], name);
  }
});

test('άγνωστη ειδικότητα: οι προσωπικές μένουν ανοιχτές, και δεν ξαναρωτά τη βάση σε κάθε οθόνη', async t => {
  const d = device(t, {updates: true}); d.push.turnOn('both'); await d.wait(); d.since();
  d.trades = []; for(let i = 0; i < 40; i++){ d.push.check(); await d.wait(1000); }
  assert.deepEqual([asks(d), both(d), d.push.why()], [[reg([], true)], ['late', 'on'], 'no_trade']);
  d.trades = ['Πλακάς']; d.push.pick(['Πλακάς']); await d.wait(); assert.deepEqual([asks(d), both(d), d.push.why()], [[reg(['Πλακάς'], true)], ['on', 'on'], '']);
});

test('αποσύνδεση και επιστροφή, άλλος λογαριασμός, άρνηση του κινητού: ίδιοι κανόνες και για τον πελάτη', async t => {
  const d = await client(t); d.since();
  const out = d.push.leave('out'); await d.wait(); await out; assert.deepEqual([names(d.since()), d.sub], [['unsubscribe', 'job_push_off'], null]);
  d.uid = null; d.load(); d.uid = ANNA; d.load(); assert.equal(d.push.state('mine'), 'late'); d.push.check(); await d.wait(); assert.equal(d.push.state('mine'), 'on');
  d.uid = NIKOS; d.since(); d.load(); d.push.check(); await d.wait(); assert.deepEqual([both(d), d.since(), d.sub], [['off', 'off'], ['unsubscribe'], null], 'ποτέ με τη συνδρομή του προηγούμενου');
  d.answer = 'denied'; assert.equal(await d.push.turnOn('mine'), false); assert.deepEqual([both(d), d.pref(NIKOS)], [['blocked', 'blocked'], undefined]);
  d.uid = null; d.push.leave('gone', ANNA); await d.wait(); assert.equal(d.pref(ANNA), undefined);
});

test('ερώτηση στον πελάτη: δική της, μία φορά, άσχετα με το τι είπε για τις δουλειές', async t => {
  const d = device(t, {updates: true});
  d.push.asked(true); assert.deepEqual([d.push.mayAsk(), d.push.mayAsk('mine')], [false, true]);
  d.push.asked(false, 'mine'); assert.equal(d.push.mayAsk('mine'), true); d.push.asked(false, 'mine'); assert.equal(d.push.mayAsk('mine'), false);
  d.uid = NIKOS; assert.deepEqual([d.push.mayAsk(), d.push.mayAsk('mine')], [true, true]); d.push.asked(true, 'mine'); assert.deepEqual([d.push.mayAsk(), d.push.mayAsk('mine')], [true, false]);
  d.uid = null; assert.equal(d.push.mayAsk('mine'), false);
});

test('απάντηση, επιλογή, προσφορά, αποδοχή: μία κλήση για το καθένα, ούτε σε επόμενο άνοιγμα· ξανά μόνο αν δεν πέτυχε', async t => {
  const d = device(t, {updates: true}), say = async () => { d.push.announce(ID, 'reply'); d.push.announce(ID, 'pick'); d.push.announce(ID, 'quote', 1); d.push.announce(ID, 'quote', 1); d.push.announce(ID, 'won'); await d.wait(200e3); return d.since(); };
  assert.deepEqual(await say(), [['send', ID, true, 'reply'], ['send', ID, true, 'pick'], ['send', ID, true, 'quote'], ['send', ID, true, 'won']]);
  assert.deepEqual(await say(), []); d.load(); assert.deepEqual(await say(), [], 'η ίδια προσφορά μένει μέρες στη λίστα, και η αποδοχή τρεις μήνες');
  d.push.announce(ID, 'quote', 2); await d.wait(); assert.deepEqual(d.since(), [['send', ID, true, 'quote']], 'την άλλαξε');
  const other = '00000000-0000-4000-8000-000000000002';
  d.sendStatus = [502, 502, 502, 502]; d.push.announce(other, 'quote', 1); await d.wait(200e3); assert.equal(d.since().length, 4);
  d.load(); d.push.announce(other, 'quote', 1); await d.wait(200e3); assert.equal(d.since().length, 1, 'στο επόμενο άνοιγμα ξαναδοκιμάζει');
  // Τα νέα αιτήματα όπως πριν: ούτε μένουν στη συσκευή ούτε εξαρτώνται από αυτό.
  d.push.announce(ID); await d.wait(); assert.deepEqual(d.since(), [['send', ID, true]]); assert.ok(!d.pref().said.some(k => k === ID)); assert.ok(d.pref().said.length <= 50);
  for(let i = 0; i < 60; i++) d.push.announce('x' + i, 'reply'); await d.wait(); assert.equal(d.pref().said.length, 50, 'δεν μεγαλώνει για πάντα');
  // Χαλασμένη μνήμη: δεν σταματά τίποτα.
  d.local.setItem(KEY, JSON.stringify({[ANNA + '@/max/']: {said: {x: 1}}})); d.load(); d.since(); d.push.announce(ID, 'pick'); await d.wait(); assert.equal(d.since().length, 1);
});

test('πάτημα σε ειδοποίηση για δικό του αίτημα: περιμένει χωριστά από τις δουλειές', t => {
  const d = device(t, {updates: true});
  d.href = PAGE + '&mine=' + ID; d.load(); d.push.arrive();
  assert.deepEqual([d.href, d.push.waits(), d.push.waits('mine')], [PAGE, false, true]);
  assert.equal(d.push.take(), ID); assert.equal(d.push.waits('mine'), false);
  d.push.keep(ID); assert.deepEqual([d.push.waits(), d.push.waits('mine')], [true, false]);
  d.session.setItem(JOB, JSON.stringify({id: ID, at: Date.now()})); assert.equal(d.push.waits(), true, 'από την προηγούμενη έκδοση');
});

test('είδε το αίτημά του: φεύγουν μόνο οι ειδοποιήσεις αυτού του αιτήματος', async t => {
  const d = await client(t), other = '00000000-0000-4000-8000-000000000002', left = () => d.shown.filter(n => !n.gone).map(n => n.tag);
  d.shown = []; const show = (tag, id) => d.shown.push({tag, data: {id}});
  d.reg.getNotifications = async () => d.shown.filter(n => !n.gone).map(n => ({tag: n.tag, data: n.data, close(){ n.gone = true; }}));
  show('mine-reply-1', ID); show('mine-quote-' + ID, ID); show('mine-reply-2', other); show('job-3', '3'); d.shown.push({tag: 'mine-χωρίς'});
  await d.push.clear('mine', ID); assert.deepEqual(left(), ['mine-reply-2', 'job-3', 'mine-χωρίς']);
  await d.push.clear(); assert.deepEqual(left(), ['mine-reply-2', 'mine-χωρίς']);
});
