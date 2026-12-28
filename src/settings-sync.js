// Συγχρονισμός των ρυθμίσεων και της μνήμης του τεχνίτη με τον λογαριασμό (Supabase, πίνακας user_settings).
// Βλ. docs/sync.md («Πέρα από τις προσφορές») και docs/sync-audit.md. Μόνο με QUOTES_SYNC_ENABLED.
//
// Ίδιες αρχές με τις προσφορές (src/sync.js):
// - Πρώτα τοπικά: οι οθόνες διαβάζουν ΠΑΝΤΑ το localStorage· εδώ μόνο το παρασκήνιο. Χωρίς σήμα: καμία κλήση.
// - Ένα κλειδί ανά πράγμα (vat, price:<είδος>, version:<εργασία>, styleRules, qa:<id προσφοράς>), το καθένα με την ώρα
//   της τελευταίας αλλαγής του. Σύγκρουση: κερδίζει η νεότερη αλλαγή ανά κλειδί, και εδώ και στον server (trigger).
//   Ίδια ώρα: μένει ό,τι υπάρχει.
// - pull με τον δείκτη synced_at του server (το ρολόι του κινητού μπορεί να είναι λάθος), μετά push ό,τι άλλαξε εδώ.
// - Ό,τι έρχεται από τον server είναι μη αξιόπιστο: περνά από τους ίδιους ελέγχους με τα τοπικά (put* των stores).
//
// Ιδιοκτήτης συσκευής (DEVICE_OWNER): τα δεδομένα αυτά είναι ένα σετ ανά συσκευή (όχι ανά χρήστη, όπως οι προσφορές).
// Αν τα τοπικά ανήκουν σε άλλον λογαριασμό (κοινή συσκευή, αποσύνδεση χωρίς σβήσιμο), σβήνονται πριν συνδεθεί ο νέος
// και κατεβαίνουν τα δικά του: ΠΟΤΕ δεν ανεβαίνουν σε λάθος λογαριασμό. Όσα υπήρχαν πριν από τον συγχρονισμό
// (χωρίς ιδιοκτήτη) τα παίρνει ο πρώτος που συγχρονίζει, όπως και οι προσφορές.
import { loadAll as priceMemory, setHistory, STORE as PRICES } from './prices.js';
import { allVersions, putVersion, listRules, rulesAt, putRules, VERSIONS, RULES, RULES_AT } from './analysis-store.js';
import { allQuoteAnalyses, putQuoteAnalysis, QUOTE_ANALYSES, CASE_RULES, EDIT_RULES, SPEECH_RULE, SPEECH_RULE_AT, LIBRARY, DELETED as ALLAXE_DELETED } from './allaxe-store.js';
import { listQuotes, UUID, BACKUP as QUOTES_BACKUP } from './history.js';
import { PROFILE, LOGOS, COUNTER, PROFILE_BACKUP } from './profile.js';
import { CUSTOM, REFS } from './price-watch.js';
import { STORE as TECH_PRICES } from './tech-prices.js';
import { wipeLocalQuotes } from './sync.js';

export const STATE = 'ergolav.sync.settings';      // {[userId]: {cursor, pushed: {key: updated}}}
export const DEVICE_OWNER = 'ergolav.sync.device'; // ο λογαριασμός στον οποίο ανήκουν τα δεδομένα της συσκευής
export const VAT = 'ergolav.vat', VAT_AT = 'ergolav.vatAt';
export const VAT_VALUES = [24, 17, 13, 9, 6, 4, 0];
export const PAGE = 500, CHUNK = 200, SYNC_TIMEOUT_MS = 30000;
export const EPOCH = '1970-01-01T00:00:00+00:00';
// Όριο ανά τιμή, κάτω από το 60 KB της βάσης (check user_settings_value_size). Ό,τι είναι μεγαλύτερο (π.χ. πολύ μεγάλο
// στιγμιότυπο ανάλυσης) μένει στη συσκευή: αλλιώς ο server θα απέρριπτε όλο το πακέτο σε κάθε γύρο.
export const MAX_VALUE_CHARS = 50000;

// Δεδομένα του λογαριασμού που ζουν στη συσκευή (docs/sync-audit.md §1): σβήνονται στην αποσύνδεση ή όταν η συσκευή
// περάσει σε άλλον λογαριασμό. ΟΧΙ: σύνδεση (sb-…), ρυθμίσεις συσκευής, ανώνυμες ουρές (§2).
export const ACCOUNT_KEYS = [PROFILE, LOGOS, COUNTER, VAT, VAT_AT, PRICES, VERSIONS, RULES, RULES_AT, CASE_RULES, EDIT_RULES,
  SPEECH_RULE, SPEECH_RULE_AT, LIBRARY, QUOTE_ANALYSES, ALLAXE_DELETED, CUSTOM, REFS, TECH_PRICES,
  'ergolav.account.pendingUpload', 'ergolav.account.profileSynced', 'ergolav.account.deleting', STATE];
export const ACCOUNT_PREFIXES = [PROFILE_BACKUP, QUOTES_BACKUP];
// Όσα ανεβαίνουν στο user_settings: αλλαγή σε κάποιο από αυτά → γύρος συγχρονισμού σε λίγο (app.js, guardStorage).
export const SYNCED_KEYS = [VAT, VAT_AT, PRICES, VERSIONS, RULES, RULES_AT, QUOTE_ANALYSES];

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const get = k => { try { return storage()?.getItem(k) ?? null; } catch { return null; } };
const set = (k, v) => { try { storage()?.setItem(k, v); return true; } catch { return false; } };
const del = k => { try { storage()?.removeItem(k); } catch {} };
function readJson(key){ try { const v = JSON.parse(get(key) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }

function userState(uid){
  const s = readJson(STATE)[uid] || {};
  return {cursor: typeof s.cursor === 'string' ? s.cursor : EPOCH, pushed: s.pushed && typeof s.pushed === 'object' ? s.pushed : {}};
}
function saveUserState(uid, s){ const all = readJson(STATE); all[uid] = s; set(STATE, JSON.stringify(all)); }

// ── ΦΠΑ: η τιμή και πότε άλλαξε ──
export const isVat = v => VAT_VALUES.includes(v);
/** Ο ΦΠΑ της συσκευής (24 αν δεν έχει διαλέξει ή είναι άκυρος). */
export function loadVat(){ const raw = get(VAT), v = Number(raw); return raw !== null && isVat(v) ? v : 24; }
/** Αλλαγή από τον τεχνίτη: κρατά και την ώρα (για «νεότερο κερδίζει»). */
export function saveVat(v, now = Date.now()){ if(!isVat(v)) return false; return set(VAT, String(v)) && set(VAT_AT, String(now)); }

// ── Ιδιοκτήτης συσκευής ──
export const deviceOwner = () => get(DEVICE_OWNER);
/**
 * Ο uid συγχρονίζει σε αυτή τη συσκευή. 'same' | 'claimed' (δεν ανήκαν σε κανέναν· τώρα του uid) |
 * 'reset' (ανήκαν σε άλλον: φεύγουν από τη μέση, κατεβαίνουν του uid). Η οθόνη ξαναδιαβάζει μετά το 'reset'.
 * Του προηγούμενου μπαίνουν στην άκρη με το δικό του κλειδί (KEPT) και γυρίζουν όταν ξανασυνδεθεί: μπορεί να μην είχαν προλάβει να ανέβουν.
 * Κανένας άλλος δεν τα διαβάζει, και το σβήσιμο στην αποσύνδεση (src/device-data.js) παίρνει κάθε κλειδί που γράφει τον λογαριασμό.
 */
export const KEPT = 'ergolav.kept.';
function putAside(uid){
  const v = {}; for(const k of ACCOUNT_KEYS){ const x = get(k); if(x !== null) v[k] = x; }
  if(Object.keys(v).length) set(KEPT + uid, JSON.stringify(v));
}
function bringBack(uid){
  const v = readJson(KEPT + uid); for(const k of ACCOUNT_KEYS) if(typeof v[k] === 'string' && get(k) === null) set(k, v[k]);
  del(KEPT + uid);
}
export function claimDevice(uid){
  if(!uid) return 'none';
  const o = deviceOwner();
  if(o === uid) return 'same';
  if(o){ putAside(o); wipeSettings(); }
  set(DEVICE_OWNER, uid);
  bringBack(uid);
  return o ? 'reset' : 'claimed';
}

/** Σβήνει από τη συσκευή τα δεδομένα λογαριασμού που δεν είναι ανά προσφορά (προφίλ, λογότυπα, τιμές, κανόνες…). */
export function wipeSettings(){
  const s = storage(); if(!s) return;
  for(const k of ACCOUNT_KEYS) del(k);
  const keys = [];
  for(let i = 0; i < s.length; i++){ const k = s.key(i); if(k && ACCOUNT_PREFIXES.some(p => k.startsWith(p))) keys.push(k); }
  keys.forEach(del);
}

/** Αποσύνδεση με σβήσιμο: ΟΛΑ τα δεδομένα του λογαριασμού uid από τη συσκευή. Οι προσφορές άλλου λογαριασμού μένουν (H4). */
export function wipeAccountData(uid){
  wipeLocalQuotes(uid);
  if(!deviceOwner() || deviceOwner() === uid){ wipeSettings(); del(DEVICE_OWNER); }
}

// ── Τα τοπικά, σε μορφή {κλειδί: {value, updated}} (value null = σβήστηκε) ──
const maxAt = list => Math.max(0, ...list.map(e => e.at));
/** Η ανάλυση μιας προσφοράς χωρίς την ώρα της (η ώρα είναι το updated). */
const qaValue = ({at, ...e}) => e;
export function localEntries(){
  const out = {};
  // ΦΠΑ από παλιότερη έκδοση, χωρίς ώρα (legacy): ανεβαίνει αν ο λογαριασμός δεν έχει, αλλιώς κερδίζει του λογαριασμού.
  if(get(VAT) !== null && isVat(Number(get(VAT)))) out.vat = Number(get(VAT_AT)) > 0
    ? {value: Number(get(VAT)), updated: Number(get(VAT_AT))} : {value: Number(get(VAT)), updated: 1, legacy: true};
  for(const [k, list] of Object.entries(priceMemory())) out[`price:${k}`] = {value: list, updated: maxAt(list)};
  for(const [id, e] of Object.entries(allVersions())) out[`version:${id}`] = {value: e.analysis, updated: e.updated};
  const rules = listRules(), at = rulesAt();
  if(rules.length || at) out.styleRules = {value: rules, updated: at || Math.max(1, ...rules.map(r => r.created))};
  // Ανάλυση ανά προσφορά: με κλειδί το id της προσφοράς (ο αριθμός μπορεί να επαναληφθεί σε δύο κινητά).
  const idOf = new Map();
  for(const q of listQuotes()) if(q.id && !idOf.has(q.no)) idOf.set(q.no, q.id);
  for(const [no, e] of Object.entries(allQuoteAnalyses())){ const id = idOf.get(Number(no)); if(id) out[`qa:${id}`] = {value: qaValue(e), updated: e.at}; }
  return out;
}

/** Γράφει στη συσκευή μια αλλαγή που ήρθε από τον λογαριασμό. false = άκυρη, αγνοήθηκε. */
export function applyLocal(key, {value, updated}){
  if(typeof key !== 'string' || !Number.isFinite(updated)) return false;
  if(key === 'vat'){
    if(value === null){ del(VAT); return set(VAT_AT, String(updated)); }
    return isVat(value) && set(VAT, String(value)) && set(VAT_AT, String(updated));
  }
  if(key.startsWith('price:')) return setHistory(key.slice(6), value ?? []);
  if(key.startsWith('version:')) return putVersion(key.slice(8), value ?? null, updated);
  if(key === 'styleRules') return putRules(value ?? [], updated);
  if(key.startsWith('qa:')){
    const id = key.slice(3), q = UUID.test(id) && listQuotes().find(x => x.id === id);
    return !!q && putQuoteAnalysis(q.no, value ?? null, updated);
  }
  return false;
}

const tooBig = v => { try { return JSON.stringify(v ?? null).length > MAX_VALUE_CHARS; } catch { return true; } };

/** Τι περιμένει να ανέβει για αυτόν τον χρήστη: [[κλειδί, {value, updated}]]. Τίποτα αν η συσκευή ανήκει σε άλλον. */
export function pending(uid){
  if(!uid || deviceOwner() !== uid) return [];
  const {pushed} = userState(uid);
  return Object.entries(localEntries()).filter(([k, e]) => !(pushed[k] >= e.updated) && !tooBig(e.value));
}
export const pendingCount = uid => pending(uid).length;

const iso = ms => new Date(ms).toISOString();

/**
 * Ένας γύρος: πρώτα pull, μετά push. db: {client, userId}. {pulled, pushed, skipped}· ρίχνει μόνο σφάλματα
 * δικτύου/βάσης (ο καλών τα αγνοεί και ξαναδοκιμάζει). Η συσκευή πρέπει να ανήκει στον userId (claimDevice).
 */
export async function syncSettings({client, userId}){
  const out = {pulled: 0, pushed: 0, skipped: false};
  if(!userId || deviceOwner() !== userId){ out.skipped = true; return out; }
  const st = userState(userId);
  for(let guard = 0; guard < 100; guard++){
    const {data, error} = await client.from('user_settings').select('key,value,updated_at,synced_at')
      .eq('user_id', userId).gte('synced_at', st.cursor).order('synced_at', {ascending: true}).limit(PAGE);
    if(error) throw error;
    const rows = Array.isArray(data) ? data : [];
    const local = localEntries();
    for(const r of rows){
      const key = r?.key, updated = Date.parse(r?.updated_at);
      if(typeof key !== 'string' || !Number.isFinite(updated)) continue;
      const l = local[key];
      if((!l || l.legacy || updated > l.updated) && applyLocal(key, {value: r.value ?? null, updated})) out.pulled++;
      st.pushed[key] = Math.max(st.pushed[key] || 0, updated);     // ο λογαριασμός το έχει ήδη: δεν ξαναπάει
    }
    const last = rows.at(-1)?.synced_at, moved = typeof last === 'string' && last !== st.cursor;
    if(moved) st.cursor = last;
    saveUserState(userId, st);
    if(rows.length < PAGE || !moved) break;
  }
  const rows = pending(userId);
  for(let i = 0; i < rows.length; i += CHUNK){
    const part = rows.slice(i, i + CHUNK);
    const {error} = await client.from('user_settings').upsert(part.map(([key, e]) =>
      ({user_id: userId, key, value: e.value ?? null, updated_at: iso(e.updated)})), {onConflict: 'user_id,key'});
    if(error) throw error;
    const s = userState(userId);
    for(const [key, e] of part) s.pushed[key] = Math.max(s.pushed[key] || 0, e.updated);
    saveUserState(userId, s);
    out.pushed += part.length;
  }
  return out;
}

const withTimeout = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); })]).finally(() => clearTimeout(t)); };

/**
 * Συγχρονισμός στο παρασκήνιο. getDb(): {client, userId} ή null (χωρίς λογαριασμό ή σήμα). onPulled(r): ήρθαν αλλαγές.
 * run() → το αποτέλεσμα ή null (χωρίς σήμα, σφάλμα: ξαναδοκιμάζει στον επόμενο γύρο). changed(): αλλαγή στη συσκευή.
 * onError(e): ο γύρος απέτυχε ΜΕ σύνδεση (για το monitoring).
 */
export function createSettingsSync({getDb, onPulled = () => {}, onError = () => {}, delayMs = 1500, timeoutMs = SYNC_TIMEOUT_MS} = {}){
  let running = null, again = false, timer = 0;
  async function run(){
    if(running){ again = true; return running; }
    running = (async () => {
      let db = null;
      try { db = await getDb?.(); } catch {}
      if(!db) return null;
      try {
        const r = await withTimeout(syncSettings(db), timeoutMs);
        if(r.pulled) try { onPulled(r); } catch {}
        return r;
      } catch(e) { try { onError(e); } catch {} return null; }
    })();
    try { return await running; }
    finally { running = null; if(again){ again = false; run(); } }
  }
  return {run, changed(){ clearTimeout(timer); timer = setTimeout(run, delayMs); }};
}
