// Ειδοποιήσεις στο κινητό για νέα αιτήματα (REQUEST_PUSH_ENABLED, docs/push.md): η συσκευή, χωρίς οθόνες (αυτές: src/play-push.js).
// - Η επιλογή μένει στη συσκευή, χωριστά για κάθε λογαριασμό. Ο server ξέρει μόνο όσες συσκευές είπαν «ναι».
// - Ο browser δίνει ΜΙΑ συνδρομή σε κάθε service worker, όχι σε κάθε λογαριασμό. Άρα: στην αποσύνδεση σβήνεται, και όποιος δεν είπε
//   «ναι» δεν αφήνει ποτέ τη συνδρομή κάποιου άλλου που χρησιμοποίησε την ίδια συσκευή.
// - «Ανοιχτή» λέμε μόνο αφού το επιβεβαιώσει η βάση. Αλλιώς ξαναδοκιμάζει μόνο του.
import { canRegister } from './offline.js';
import { isIos, iosBrowser } from './offline-ui.js';
import { onNet } from './net.js';

export const KEY = 'ergolav.push', JOB = 'ergolav.play.job';
const JOB_MS = 30 * 60e3, DAY = 864e5, WORKER_MS = 90e3, CALL_MS = 20e3, LEAVE_MS = 3000, RETRY_MS = 30e3;
const AGAIN = [0, 5e3, 30e3, 90e3];      // ο server ξαναδίνει μισή αποστολή μετά από 1 λεπτό
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fail = m => { throw new Error(m); };

/** user(): ο συνδεδεμένος τώρα ή null. db(): {client, userId}, ή null χωρίς σήμα. url, anonKey: της Supabase. */
export function createPush({user, db, url, anonKey, win = globalThis}){
  let trades = () => [], changed = () => {}, memory = null;
  let epoch = 0, running = 0, queue = Promise.resolve(), did = '', tried = {}, why = '', hello = false;
  const nav = win.navigator, sleep = ms => new Promise(ok => win.setTimeout(ok, ms));
  const within = (p, ms) => Promise.race([p, sleep(ms).then(() => fail('timeout'))]);
  const here = () => new URL('./', win.location.href);

  // ── Η επιλογή, στη συσκευή: {on, ok, at, asked, picks} ανά λογαριασμό και σελίδα (/app/ και /max/ έχουν κοινή μνήμη) ──
  const all = () => { if(memory) return memory; try { const v = JSON.parse(win.localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  const slot = uid => uid + '@' + here().pathname;
  const read = (uid = user()) => (uid && all()[slot(uid)]) || {};
  const store = v => { try { win.localStorage.setItem(KEY, JSON.stringify(v)); } catch { memory = v; } };      // ιδιωτική ή γεμάτη: ισχύει όσο είναι ανοιχτή η σελίδα
  const save = (change, uid = user()) => { if(uid) store({...all(), [slot(uid)]: {...read(uid), ...change}}); };

  /** '' = γίνεται. install = iPhone στον browser (μόνο από το εικονίδιο), old = παλιό iOS, none = αυτός ο browser δεν μπορεί. */
  function support(){
    if(!canRegister(win)) return 'none';
    return win.PushManager && win.Notification ? '' : iosBrowser(win) ? 'install' : isIos(win) ? 'old' : 'none';
  }
  const permission = () => win.Notification.permission;
  /** none, old, install, blocked, off, on, busy, late. */
  function state(){
    const s = support(), v = read();
    if(s) return s;
    if(permission() === 'denied') return 'blocked';
    return !v.on || permission() !== 'granted' ? 'off' : v.ok ? 'on' : running ? 'busy' : 'late';
  }

  // ── Supabase ──
  async function client(){ const d = await db(); return d && d.userId === user() ? d.client : fail('offline'); }
  async function rpc(fn, args){ const {error} = await within((await client()).rpc(fn, args), CALL_MS); if(error) throw error; }
  /** Η Edge Function job-push. keepalive: φεύγει κι αν κλείσει τη σελίδα εκείνη τη στιγμή. */
  async function call(body, keepalive = false){
    const {data} = await (await client()).auth.getSession();
    const r = await within(win.fetch(`${url}/functions/v1/job-push`, {method: 'POST', keepalive, body: JSON.stringify(body),
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${data?.session?.access_token}`, apikey: anonKey}}), CALL_MS);
    return {status: r.status, data: await r.json().catch(() => null)};
  }

  // ── Η συσκευή ──
  async function worker(ms = 0){
    for(const end = Date.now() + ms;;){
      const r = await nav.serviceWorker.getRegistration();
      if(r?.active && r.scope === here().href) return r;
      if(Date.now() >= end) return null;
      await sleep(500);
    }
  }
  /** Φέρνει browser και βάση εκεί που λέει η επιλογή. */
  async function ensure(){
    const uid = user(), my = epoch, same = () => my === epoch && uid === user();
    const on = () => read(uid).on && permission() === 'granted';
    // Πρώτο άνοιγμα: κατεβαίνει όλη η εφαρμογή (~3 MB), σε αργό δίκτυο κάνει ώρα.
    const reg = await worker(on() ? WORKER_MS : 0);
    if(!reg) return on() ? fail('late') : undefined;
    let sub = await reg.pushManager.getSubscription();
    if(!same()) fail('changed');
    if(!on()) return void await sub?.unsubscribe();
    if(!sub) save({ok: false}, uid);
    if(!sub || !(Date.now() - read(uid).at < DAY)){
      const key = await call({}).then(r => /^B[\w-]{86}$/.test(r.data?.key) && r.data.key, e => sub ? '' : fail(e.message));
      if(!sub && !key) fail('not_ready');
      // Άλλο κλειδί στον server: η παλιά συνδρομή δεν δέχεται πια τίποτα.
      if(sub && key && sub.options?.applicationServerKey && b64u(sub.options.applicationServerKey) !== key){
        void rpc('job_push_off', {p_endpoint: sub.endpoint}).catch(() => {});
        save({ok: false}, uid);
        await sub.unsubscribe(); sub = null;
      }
      if(!same()) fail('changed');
      sub ??= await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: key}).catch(() => fail('refused'));
      if(!same()){ await sub.unsubscribe(); fail('changed'); }
      if(key) save({at: Date.now()}, uid);
    }
    const {endpoint, keys} = sub.toJSON(), list = trades();
    // Άλλαξε την ειδικότητά του σε κάτι που δεν ξέρουμε: όχι ειδοποιήσεις για την παλιά, μέχρι να διαλέξει.
    if(!list.length){ save({ok: false}, uid); await rpc('job_push_off', {p_endpoint: endpoint}); fail('no_trade'); }
    await rpc('job_push_on', {p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_trades: list});
    if(!same()) fail('changed');
    save({ok: true}, uid);
    if(!hello) return;
    // Μόλις την άνοιξε: βλέπει αμέσως πώς θα είναι, και αν την κρύβει το ίδιο το κινητό.
    hello = false;
    await reg.showNotification('Οι ειδοποιήσεις είναι ανοιχτές', {body: 'Έτσι θα σου έρχεται κάθε νέο αίτημα: ' + list.join(', ') + '.', lang: 'el', tag: 'job-hello', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png'}).catch(() => {});
  }
  /** Μία φορά σε κάθε άνοιγμα, και ξανά όταν αλλάξει λογαριασμός, επιλογή, άδεια ή ειδικότητα. now: πάτημα του χρήστη. */
  function check(now = false){
    if(!user() || support()) return Promise.resolve();
    const goal = () => JSON.stringify([user(), !!read().on, permission(), read().on ? trades() : 0]), first = goal();
    if(first === did || (!now && first === tried.goal && Date.now() - tried.at < RETRY_MS)) return Promise.resolve();
    tried = {goal: first, at: Date.now()}; running++; why = '';
    changed();
    return queue = queue.then(async () => {
      const g = goal();
      try { if(user() && g !== did){ await ensure(); did = g; } }
      catch(e) { why = e?.message || 'other'; }
      running--;
      changed();
    });
  }
  /** Αυτή η συσκευή παύει να λαμβάνει. Κι αν δεν το μάθει η βάση, η διεύθυνση δεν ισχύει πια: η υπηρεσία το λέει στην επόμενη αποστολή. */
  async function drop(how = 'out'){
    epoch++; did = ''; hello = false;
    const sub = support() ? null : await (await worker())?.pushManager.getSubscription();
    // 'gone': οι συσκευές έσβησαν ήδη μαζί με τον λογαριασμό.
    await Promise.allSettled([how !== 'gone' && (sub || how === 'all') && rpc('job_push_off', {p_endpoint: how === 'all' ? null : sub.endpoint}), sub?.unsubscribe()]);
  }

  // ── Πάτημα σε ειδοποίηση: ποιο αίτημα θέλει να δει. Περιμένει στην καρτέλα έως μισή ώρα, αν πρέπει πρώτα να συνδεθεί ──
  const tapped = () => { try { const v = JSON.parse(win.sessionStorage.getItem(JOB)); return typeof v?.id === 'string' && Date.now() - v.at < JOB_MS ? v.id : null; } catch { return null; } };
  const keep = id => { try { win.sessionStorage.setItem(JOB, JSON.stringify({id: /^[0-9a-f-]{36}$/.test(id) ? id : '', at: Date.now()})); } catch { /* ιδιωτική περιήγηση */ } };

  const told = new Set();
  return {
    state,
    /** Γιατί είναι σε 'late': offline, timeout, late, refused, no_trade, not_ready, job_not_member… */
    why: () => why,
    check,
    /** Μόνο ΜΕΣΑ σε πάτημα: αλλιώς ο browser δεν ρωτά. true = δόθηκε η άδεια. */
    async turnOn(){
      const uid = user(), p = await new Promise(ok => ok(win.Notification.requestPermission())).catch(permission);
      if(p !== 'granted' || uid !== user()){ changed(); return false; }
      save({on: true, ok: false}); did = ''; hello = true;
      await check(true);
      return true;
    },
    async turnOff(){ save({on: false, ok: false}); changed(); await drop().catch(() => {}); await check(true); },
    /** Ό,τι διάλεξε με το χέρι όποιος έχει στο προφίλ ειδικότητα που δεν ξέρουμε. */
    picks: () => { const p = read().picks; return Array.isArray(p) ? p : []; },
    pick(list){ save({picks: list}); changed(); return check(true); },
    /** Η ερώτηση στην αρχή: μία φορά. Αν την κλείσει χωρίς να απαντήσει, άλλη μία. */
    mayAsk: () => !!user() && ['off', 'install'].includes(state()) && !(read().asked >= 2),
    asked(answered){ save({asked: answered ? 9 : (read().asked || 0) + 1}); },
    /** Πριν από την αποσύνδεση ('out', ή 'all' από όλες τις συσκευές): η επιλογή μένει για όταν ξανασυνδεθεί ο ίδιος. 'stay': η
     *  αποσύνδεση δεν έγινε. 'gone': μετά τη διαγραφή του λογαριασμού, και όταν η σελίδα ανοίγει χωρίς λογαριασμό (έληξε, έκλεισε από
     *  αλλού). Ποτέ σφάλμα, και ποτέ πάνω από LEAVE_MS. */
    async leave(how, uid = user()){
      if(how === 'stay') return void check(true);
      if(how === 'gone'){ const {[slot(uid)]: gone, ...rest} = all(); if(gone) store(rest); }
      else if(read(uid).on) save({ok: false}, uid);
      await within(drop(how), LEAVE_MS).catch(() => {});
    },
    /** Το αίτημα από τη διεύθυνση (?job=, sw.js): φεύγει από εκεί, ώστε ένα ξαναφόρτωμα να μην τον ξαναπηγαίνει. '' = η λίστα. */
    arrive(){
      const u = new URL(win.location.href), id = u.searchParams.get('job');
      if(id === null) return;
      u.searchParams.delete('job');
      win.history.replaceState(win.history.state, '', u.pathname + u.search + u.hash);
      keep(id);
    },
    keep,
    waits: () => tapped() !== null,
    take(){ const id = tapped(); try { win.sessionStorage.removeItem(JOB); } catch { /* τίποτα */ } return id; },
    /** Νέο αίτημα από αυτή τη συσκευή: ο server ειδοποιεί τους τεχνικούς. Ο πελάτης δεν περιμένει και δεν βλέπει τίποτα· το αίτημά του
     *  έχει ήδη καταχωρηθεί. Δεύτερη κλήση για το ίδιο δεν στέλνει δεύτερη ειδοποίηση (job_push_take). */
    async announce(id){
      if(told.has(id)) return;
      told.add(id);
      const uid = user();
      for(const ms of AGAIN){
        if(ms) await sleep(ms);
        if(uid !== user()) return;
        try { const {status} = await call({request: id}, !ms); if(status < 500 && status !== 429) return; } catch { /* χωρίς σήμα: ξανά σε λίγο */ }
      }
    },
    /** Είδε τις δουλειές μέσα στην εφαρμογή: οι ειδοποιήσεις τους φεύγουν από την οθόνη. */
    async clear(){ try { for(const n of await (await worker())?.getNotifications() || []) if(n.tag.startsWith('job-')) n.close(); } catch { /* τίποτα */ } },
    /** Από την οθόνη του τεχνικού: τι θέλει, και ποιος ξαναζωγραφίζει. */
    start(o){
      ({trades, changed} = o);
      win.document.addEventListener('visibilitychange', () => { if(!win.document.hidden){ changed(); void check(); } });      // γύρισε από τις ρυθμίσεις
      win.addEventListener('storage', e => { if(e.key === KEY || e.key === null) changed(); });
      onNet(on => { if(on) void check(true); });
    }
  };
}
