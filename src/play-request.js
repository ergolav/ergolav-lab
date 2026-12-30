// Το αίτημα, κοινό για τις δύο πλευρές. Δύο τρόποι:
// - REQUESTS_ENABLED κλειστό: μένει ΜΟΝΟ στην καρτέλα (sessionStorage), καμία κλήση στο δίκτυο.
// - ανοιχτό: createLive() πιο κάτω· πολλά αιτήματα και πολλές απαντήσεις, από τη βάση, για κάθε συσκευή.
// Τα στοιχεία επικοινωνίας είναι σε χωριστό κλειδί: ο τεχνικός τα διαβάζει μόνο με το contactIfPicked.
import { isB64, src } from './play-photos.js';
const REQ = 'ergolav.play.request', CON = 'ergolav.play.contact', OWNER = 'ergolav.play.owner';
const PUBLIC = ['trade', 'jobs', 'text', 'area', 'place', 'floor', 'when', 'hours', 'want', 'budget', 'offers'];
const tab = () => sessionStorage;
const read = (k, store) => { try { return JSON.parse(store().getItem(k)); } catch { return null; } };
const write = (k, v, store) => { try { store().setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

const subs = new Set();
/** f() σε κάθε αλλαγή του αιτήματος, από όποια πλευρά. */
export const onRequest = f => { subs.add(f); return () => subs.delete(f); };
const emit = () => { for(const f of subs) f(); };
/** Το αίτημα ανήκει στον λογαριασμό που το είδε. Αποσύνδεση ή άλλος λογαριασμός στην ίδια καρτέλα: σβήνει, μαζί με τα στοιχεία
 *  του πελάτη. Ό,τι γράφτηκε ΠΡΙΝ από τη σύνδεση το παίρνει ο πρώτος που συνδέεται. Καλείται πριν διαβάσει οποιαδήποτε οθόνη. */
export function ownTab(uid, store = tab){
  let had = '';
  try { had = store().getItem(OWNER) || ''; } catch { return; }
  if(had && had !== (uid || '')){ wipe(store); try { store().removeItem(OWNER); } catch { /* τίποτα */ } emit(); }
  if(uid) try { store().setItem(OWNER, uid); } catch { /* τίποτα */ }
}
/** Φεύγει από τη σελίδα χωρίς να έχει συνδεθεί: αίτημα χωρίς λογαριασμό δεν περιμένει στην καρτέλα τον επόμενο που θα συνδεθεί.
 *  Στη σύνδεση το ownTab έχει ήδη γράψει τον λογαριασμό πριν από το ξαναφόρτωμα, άρα τότε δεν χάνεται. */
export function dropUnowned(store = tab){
  try { if(!store().getItem(OWNER)) wipe(store); } catch { /* τίποτα */ }
  if(!read(DRAFT, store)?.uid && !leftForGoogle(store)) dropDraft(store);
}
function wipe(store){ try { store().removeItem(REQ); store().removeItem(CON); } catch { /* τίποτα */ } }
function patch(change, store){
  if(!write(REQ, {...readRequest(store), ...change}, store)) return false;
  emit();
  return true;
}

/** Ό,τι επιτρέπεται να δει τεχνικός πριν τον διαλέξουν. */
export const publicPart = d => Object.fromEntries(PUBLIC.map(k => [k, d[k]]));
export function keepRequest(d, store = tab){
  const contact = {name: d.name.trim(), phone: d.phone.trim(), contact: d.contact};
  const req = {...publicPart(d), reply: null, picked: '', quote: null, at: Date.now()};
  if(!write(CON, contact, store) || !write(REQ, req, store)) return false;
  emit();
  return true;
}
export function readRequest(store = tab){
  const d = read(REQ, store), q = d?.quote;
  // Μισό ή χαλασμένο αίτημα δεν ανοίγει καθόλου: καλύτερα άδεια οθόνη παρά κολλημένη εφαρμογή.
  return d && typeof d.trade === 'string' && Array.isArray(d.jobs) && Array.isArray(d.hours) && Array.isArray(d.want)
    && (d.picked !== 'me' || (d.reply && typeof d.reply === 'object')) && (!q || (Array.isArray(q.rows) && q.rows.every(x => x && typeof x === 'object') && Number.isFinite(q.total) && d.picked === 'me')) ? d : null;
}
/** Η απάντηση του τεχνικού. Μετά την επιλογή δεν αλλάζει. */
export function setReply(reply, store = tab){ const d = readRequest(store); return !!d && !d.picked && patch({reply}, store); }
/** Ο πελάτης διαλέγει: 'me' ο τεχνικός που απάντησε, αλλιώς παράδειγμα. */
export function setPicked(who, store = tab){ const d = readRequest(store); return !!d && (who !== 'me' || !!d.reply) && patch({picked: who, pickedAt: Date.now()}, store); }
export const contactIfPicked = (store = tab) => readRequest(store)?.picked === 'me' ? read(CON, store) : null;
export function clearRequest(store = tab){ wipe(store); emit(); }

/** Πλευρά του τεχνικού: η προσφορά που έγραψε για αυτόν τον πελάτη, αφού τον διάλεξε, μπαίνει στο αίτημα. */
export function syncQuote(quotes, store = tab){
  const d = readRequest(store), c = contactIfPicked(store);
  if(!c?.name || !d.pickedAt || d.quote?.status === 'won') return;
  const q = quotes.find(q => q.client === c.name && q.at >= d.pickedAt);
  if(!q || (d.quote?.id === q.id && d.quote.total === q.sum.total)) return;
  patch({quote: {id: q.id, total: q.sum.total, lab: q.sum.lab, rows: q.rows.map(r => ({name: r.name, mat: r.mat})), status: 'sent'}}, store);
}
/** Πλευρά του πελάτη. */
export function acceptQuote(store = tab){ const d = readRequest(store); return !!d?.quote && patch({quote: {...d.quote, status: 'won'}}, store); }

/** «μόλις τώρα», «πριν 12 λεπτά», «πριν 3 ώρες», «πριν 2 μέρες». */
export function ago(at, now = Date.now()){
  const m = Math.floor((now - Date.parse(at)) / 60e3), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return !(m >= 1) ? 'μόλις τώρα' : m < 60 ? `πριν ${m} ${m === 1 ? 'λεπτό' : 'λεπτά'}` : h < 24 ? `πριν ${h} ${h === 1 ? 'ώρα' : 'ώρες'}` : `πριν ${d} ${d === 1 ? 'μέρα' : 'μέρες'}`;
}
/** Η τιμή είναι ελεύθερο κείμενο: «70», «70€» και «60–80 ευρώ» δείχνουν το ίδιο, και λέξεις («Δωρεάν») μένουν χωρίς €. */
export function priceText(v){
  const t = String(v || '').replace(/\s*(?:€|ευρ[ώω]|euros?|eur)\s*$/iu, '').trim();
  return /\d$/.test(t) ? t + ' €' : t;
}

// ══ Σύνδεση με τη βάση (REQUESTS_ENABLED, migration 20261223000000_job_requests) ══
// Ό,τι ήρθε από τη βάση μένει στη μνήμη της σελίδας, ποτέ στη συσκευή. Ποιος βλέπει τι το αποφασίζει η βάση (RLS).
export const JOB_MSG = {
  offline: 'Δεν υπάρχει σύνδεση. Δεν στάλθηκε τίποτα.',
  timeout: 'Δεν πήραμε απάντηση. Δεν ξέρουμε αν στάλθηκε. Δοκίμασε ξανά, δεν θα σταλεί δύο φορές.',
  job_not_member: 'Ο λογαριασμός σου δεν συμμετέχει ακόμα στη δοκιμή.',
  job_limit_open: 'Έχεις ήδη 3 ανοιχτά αιτήματα. Κλείσε ένα για να στείλεις νέο.',
  job_limit_day: 'Έφτασες το όριο για σήμερα. Δοκίμασε ξανά αύριο.',
  job_not_open: 'Η δουλειά δεν είναι πια διαθέσιμη.',
  job_taken: 'Έχεις ήδη διαλέξει τεχνικό.',
  job_already_replied: 'Έχεις ήδη απαντήσει σε αυτό το αίτημα.',
  job_quote_changed: 'Η προσφορά άλλαξε. Δες την ξανά πριν την αποδεχτείς.',
  job_quote_locked: 'Η προσφορά έχει ήδη κλείσει και δεν αλλάζει.',
  job_invalid: 'Κάτι δεν είναι σωστό στα στοιχεία. Έλεγξέ τα και δοκίμασε ξανά.',
  other: 'Κάτι πήγε στραβά. Δεν στάλθηκε. Δοκίμασε ξανά.'
};
/** Σφάλμα → μήνυμα. Ποτέ το κείμενο του σφάλματος. */
export function jobError(e){
  const m = String(e?.message || '');
  if(JOB_MSG[m]) return JOB_MSG[m];
  if(m === 'job_not_yours' || m === 'job_own') return JOB_MSG.job_not_open;
  return e instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(m) ? JOB_MSG.timeout : JOB_MSG.other;
}
const RPC_TIMEOUT_MS = 15000, PHOTO_TIMEOUT_MS = 60000;

/**
 * getDb(): {client, userId} ή null χωρίς σήμα (src/account.js). Μία πηγή για όλες τις οθόνες· οι οθόνες ακούν με onRequest.
 * Κάθε απάντηση που άργησε και ανήκει σε προηγούμενο λογαριασμό, ή ξεκίνησε πριν από μια αλλαγή, πετιέται.
 * current(): ο λογαριασμός που είναι συνδεδεμένος τώρα στη συσκευή. Αν δεν είναι αυτός της οθόνης, τίποτα δεν φεύγει.
 * join(): μπαίνει στη δοκιμή ως πελάτης, αν μπορεί (src/app.js · joinTrial). true = συμμετέχει. Μόνο όταν η βάση πει ότι δεν συμμετέχει.
 * announce(id, kind, part): ειδοποίησε όποιον αφορά (src/push.js): νέο αίτημα, απάντηση, επιλογή, προσφορά, αποδοχή. Μόλις καταχωρηθεί,
 * και στο άνοιγμα για τα πρόσφατα, αν τότε κόπηκε η σύνδεση (news). Το «μία φορά» το κρατά η βάση.
 */
export function createLive({getDb, current = null, timeoutMs = RPC_TIMEOUT_MS, photos = false, safety = false, announce = null, join = null}){
  const shots = new Map();      // φωτογραφίες που ήρθαν: μόνο στη μνήμη, σβήνουν με τον λογαριασμό
  let uid = null, data = null, failed = '', turn = 0, flying = null;
  const stale = () => !!current && (current() || null) !== uid;
  async function rpc(fn, args, ms = timeoutMs){
    const me = uid, db = me ? await getDb() : null;
    if(!db || db.userId !== me || uid !== me || stale()) throw new Error('offline');
    let t;
    const late = new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); });
    try {
      const {data: out, error, status} = await Promise.race([db.client.rpc(fn, args), late]);
      if(uid !== me || stale()) throw new Error('offline');
      if(error && !JOB_MSG[error.message] && !(status >= 400 && status < 500)) throw new Error('timeout');      // 5xx ή καμία απάντηση: μπορεί και να γράφτηκε
      if(error) throw error;
      return out;
    } finally { clearTimeout(t); }
  }
  async function pull(){
    const my = ++turn, me = uid;
    let next = data, bad = '';
    try {
      let out = await rpc('job_sync');
      if(out?.member === false && join && await join()) out = await rpc('job_sync');
      next = {member: out?.member === true, tech: out?.tech !== false, mine: Array.isArray(out?.mine) ? out.mine : [], near: Array.isArray(out?.near) ? out.near : []};
    } catch(e) { bad = ['offline', 'timeout'].includes(e?.message) || jobError(e) === JOB_MSG.timeout ? 'offline' : 'other'; }
    if(my !== turn || me !== uid) return;
    // Ίδιο περιεχόμενο: καμία οθόνη δεν ξαναζωγραφίζεται κάτω από το δάχτυλο.
    const same = bad === failed && JSON.stringify(next) === JSON.stringify(data);
    data = next; failed = bad;
    if(!bad && announce) news(next);
    // Φωτογραφία που δεν επιτρέπεται πια (διαλέχτηκε άλλος, έκλεισε): φεύγει και από τη μνήμη.
    if(!bad){ const ok = new Set([...next.mine, ...next.near].flatMap(r => (r.photos || []).map(n => r.id + '/' + n))); for(const k of shots.keys()) if(!ok.has(k)) shots.delete(k); }
    if(!same) emit();
  }
  /** Ό,τι έκανε πρόσφατα ο ίδιος και αφορά άλλον (src/push.js): μήπως χάθηκε η απάντηση της βάσης, ή έκλεισε η σελίδα πριν το μάθει ο server.
   *  Στην προσφορά και στην αποδοχή δεν ξέρουμε πότε έγιναν, μόνο πότε τον διάλεξαν. */
  function news({mine, near}){
    const young = (at, h = 1) => Date.now() - Date.parse(at) < h * 3600e3;
    for(const r of mine){
      if(r.status === 'open' && !r.expired && young(r.at)) void announce(r.id);
      if(r.status === 'picked' && !r.quote && young(r.pickedAt)) void announce(r.id, 'pick');
      if(r.status === 'won' && young(r.pickedAt, 14 * 24)) void announce(r.id, 'won');
    }
    for(const a of near){
      if(a.status === 'open' && !a.expired && young(a.reply?.at)) void announce(a.reply.id, 'reply');
      if(a.rel === 'picked' && a.quote?.status === 'sent' && young(a.pickedAt, 72)) void announce(a.id, 'quote', a.quote.version);
    }
  }
  const refresh = () => uid ? flying ??= pull().finally(() => { flying = null; }) : Promise.resolve();
  // Αλλαγή: επιστρέφει μόνο αν το επιβεβαίωσε η βάση, αλλιώς ρίχνει σφάλμα. Μετά διαβάζει ξανά από την αρχή· αν εκείνο το διάβασμα
  // αποτύχει, η οθόνη δείχνει ήδη ό,τι επιβεβαιώθηκε (confirmed).
  async function act(fn, args, confirmed){
    const me = uid;
    const out = await rpc(fn, args).catch(async e => { if(e?.message !== 'job_not_member' || !join || !await join()) throw e; return rpc(fn, args); });
    turn++; flying = null;
    if(me === uid){
      data = structuredClone(data || {member: true, mine: [], near: []});
      confirmed(data, out);
      emit();
      await refresh();
    }
    return out;
  }
  return {
    user: () => uid,
    stale,
    /** Άλλος λογαριασμός ή αποσύνδεση: τίποτα από τον προηγούμενο. true αν άλλαξε. */
    setUser(next){
      if((next || null) === uid) return false;
      uid = next || null; data = null; failed = ''; turn++; flying = null; shots.clear();
      emit();
      return true;
    },
    refresh,
    photos,
    safety,
    watch: onRequest,
    photoSrc: (id, n) => shots.get(id + '/' + n)?.src || '',
    /** Μία φωτογραφία, μία φορά. null = δεν υπάρχει πια ή δεν επιτρέπεται. */
    photo(id, n){
      const k = id + '/' + n, had = shots.get(k);
      if(had) return had.src ? Promise.resolve(had.src) : had.wait;
      const entry = {src: '', wait: null};
      entry.wait = rpc('job_photo', {p_request: id, p_n: n}, PHOTO_TIMEOUT_MS).then(b => {
        if(!isB64(b)){ if(shots.get(k) === entry) shots.delete(k); return null; }
        return entry.src = src(b);
      }, e => { if(shots.get(k) === entry) shots.delete(k); throw e; });
      shots.set(k, entry);
      return entry.wait;
    },
    /** Ανεβαίνει στη θέση n· ξανά η ίδια θέση δεν κάνει δεύτερη. */
    addPhoto: (id, n, b64) => rpc('job_photo_add', {p_request: id, p_n: n, p_image: b64}, PHOTO_TIMEOUT_MS),
    loaded: () => !!data,
    failed: () => failed,
    /** Με join() δεν λέμε «δεν συμμετέχεις» πριν δοκιμάσει να στείλει: μπαίνει μόνος του, αλλιώς το λέει η αποστολή. */
    member: () => data?.member !== false || !!join,
    /** Εγκεκριμένος τεχνικός (20261229000000_job_trades): αλλιώς η βάση δεν του δίνει αιτήματα άλλων. Βάση χωρίς αυτήν: ναι. */
    tech: () => data?.tech !== false,
    mine: () => data?.mine || [],
    near: () => data?.near || [],
    report: (id, reply, reason, note) => rpc('job_report', {p_request: id, p_reply: reply || null, p_reason: reason, p_note: note}),
    block: (id, reply) => act('job_block', {p_request: id, p_reply: reply || null}, () => {}),
    blocked: async () => { const l = await rpc('job_blocked'); return Array.isArray(l) ? l.filter(x => typeof x?.id === 'string' && typeof x.label === 'string') : []; },
    unblock: id => act('job_unblock', {p_id: id}, () => {}),
    create: (id, d) => act('job_create', {p_id: id, p_request: publicPart(d), p_name: d.name.trim(), p_phone: d.phone.trim(), p_contact: d.contact},
      x => { void announce?.(id); if(!x.mine.some(r => r.id === id)) x.mine.unshift({...publicPart(d), id, status: 'open', expired: false, picked: null, at: new Date().toISOString(), replies: [], quote: null, contact: null}); }),
    reply: (id, r) => act('job_reply', {p_request: id, p_name: r.name, p_available: r.when, p_price: r.price, p_note: r.note},
      (x, y) => { void announce?.(y, 'reply'); for(const a of x.near) if(a.id === id) Object.assign(a, {rel: a.rel || 'replied', reply: {id: y, ...r}}); }),
    pick: (id, reply) => act('job_pick', {p_request: id, p_reply: reply}, x => { void announce?.(id, 'pick'); for(const r of x.mine) if(r.id === id) Object.assign(r, {status: 'picked', picked: reply}); }),
    accept: (id, version) => act('job_accept', {p_request: id, p_version: version}, x => { void announce?.(id, 'won'); for(const r of x.mine) if(r.id === id){ r.status = 'won'; if(r.quote) r.quote.status = 'won'; } }),
    close: id => act('job_close', {p_request: id}, x => { x.mine = x.mine.filter(r => r.id !== id || r.status === 'won'); }),
    quote: (id, q) => { const p = quotePart(q); return act('job_send_quote', {p_request: id, p_quote_id: p.id, p_total: p.total, p_labor: p.lab, p_lines: p.rows},
      (x, version) => { void announce?.(id, 'quote', version); for(const a of x.near) if(a.id === id) a.quote = {...p, version, status: 'sent'}; }); }
  };
}
/** Ό,τι φεύγει από την προσφορά του τεχνικού προς τον πελάτη: σύνολο, εργασία και οι γραμμές. Τίποτα άλλο. */
export const quotePart = q => ({id: q.id, total: Math.round(q.sum.total), lab: Math.max(0, Math.round(q.sum.lab || 0)),
  rows: q.rows.map(r => ({name: String(r.name || '').slice(0, 200), mat: Math.max(0, Math.round(r.mat || 0))}))});
/** Η προσφορά που έχει ο πελάτης είναι ακριβώς αυτή; */
export const sameQuote = (q, sent) => { const p = quotePart(q); return !!sent && sent.id === p.id && sent.total === p.total && sent.lab === p.lab
  && JSON.stringify(sent.rows.map(r => [r.name, r.mat])) === JSON.stringify(p.rows.map(r => [r.name, r.mat])); };

// ── Πρόχειρο αίτημα, από το «Στείλε το αίτημα» μέχρι να συνδεθεί ──
// Το παίρνει μόνο όποιος συνδεθεί ΑΜΕΣΩΣ μετά, από αυτή την οθόνη ή γυρνώντας από το Google. Αν αφήσει τη σύνδεση, σβήνει από
// την καρτέλα. Μετά ανήκει στον λογαριασμό του, έως μισή ώρα.
// sent/tried: τι είχε φύγει χωρίς απάντηση, ώστε μετά από ξαναφόρτωμα μια διόρθωση να μη χαθεί και να μη γίνει διπλό αίτημα.
const DRAFT = 'ergolav.play.draft', RETURN = 'ergolav.play.return', DRAFT_MS = 30 * 60e3;
export const saveDraft = (id, d, uid, store = tab, now = Date.now(), {sent = '', tried = [], photos = [], lost = false} = {}) => write(DRAFT, {id, d, uid: uid || '', at: now, sent, tried, photos, lost}, store);
/** Άφησε τη σύνδεση χωρίς να συνδεθεί. */
export function dropUnclaimed(store = tab){ if(!read(DRAFT, store)?.uid) dropDraft(store); }
export function dropDraft(store = tab){ try { store().removeItem(DRAFT); } catch { /* τίποτα */ } }
export function readDraft(uid, store = tab, now = Date.now()){
  const v = read(DRAFT, store);
  if(!v) return null;
  if(!v.d || typeof v.d.trade !== 'string' || typeof v.d.phone !== 'string' || !(now - v.at < DRAFT_MS) || (v.uid && v.uid !== (uid || ''))){ dropDraft(store); return null; }
  if(uid && !v.uid) write(DRAFT, {...v, uid}, store);
  return {id: v.id, d: v.d, sent: String(v.sent || ''), tried: Array.isArray(v.tried) ? v.tried : [], photos: Array.isArray(v.photos) ? v.photos.filter(isB64).slice(0, 4) : [], lost: v.lost === true};
}
/** Φεύγει για το Google: το πρόχειρο μένει, και η επιστροφή ξέρει ότι πρέπει να ξανανοίξει αυτή η έκδοση. */
export const leaveForGoogle = (store = tab, now = Date.now()) => write(RETURN, now, store);
export const leftForGoogle = (store = tab, now = Date.now(), ms = DRAFT_MS) => now - (read(RETURN, store) || 0) < ms;
