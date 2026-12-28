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
// Αν τα τοπικά ανήκουν σε άλλον λογαριασμό (κοινή συσκευή, αποσύνδεση χωρίς σβήσιμο), μπαίνουν στην άκρη (KEPT) πριν συνδεθεί ο νέος
// και κατεβαίνουν τα δικά του: ΠΟΤΕ δεν ανεβαίνουν σε λάθος λογαριασμό. Όσα υπήρχαν πριν από τον συγχρονισμό
// (χωρίς ιδιοκτήτη) τα παίρνει ο πρώτος που συγχρονίζει, όπως και οι προσφορές.
import { loadAll as priceMemory, setHistory, STORE as PRICES } from './prices.js';
import { allVersions, putVersion, listRules, rulesAt, putRules, VERSIONS, RULES, RULES_AT } from './analysis-store.js';
import { allQuoteAnalyses, putQuoteAnalysis, QUOTE_ANALYSES, CASE_RULES, EDIT_RULES, SPEECH_RULE, SPEECH_RULE_AT, LIBRARY, DELETED as ALLAXE_DELETED } from './allaxe-store.js';
import { listQuotes, UUID, BACKUP as QUOTES_BACKUP } from './history.js';
import { PROFILE, LOGOS, COUNTER, PROFILE_BACKUP } from './profile.js';
import { CUSTOM, REFS } from './price-watch.js';
import { STORE as TECH_PRICES } from './tech-prices.js';
import { wipeLocalQuotes, pushRows } from './sync.js';

export const STATE = 'ergolav.sync.settings';      // {[userId]: {cursor, pushed: {key: updated}}}
export const DEVICE_OWNER = 'ergolav.sync.device'; // ο λογαριασμός στον οποίο ανήκουν τα δεδομένα της συσκευής
export const VAT = 'ergolav.vat', VAT_AT = 'ergolav.vatAt';
export const VAT_VALUES = [24, 17, 13, 9, 6, 4, 0];
export const PAGE = 500, CHUNK = 200, SYNC_TIMEOUT_MS = 30000;
export const EPOCH = '1970-01-01T00:00:00+00:00';
// Όριο ανά τιμή, κάτω από το 60 KB της βάσης (check user_settings_value_size). Ό,τι είναι μεγαλύτερο (π.χ. πολύ μεγάλο
// στιγμιότυπο ανάλυσης) μένει στη συσκευή: αλλιώς ο server θα απέρριπτε όλο το πακέτο σε κάθε γύρο.
export const MAX_VALUE_CHARS = 50000, MAX_VALUE_BYTES = 45000;      // τα ελληνικά πιάνουν δύο byte, και η jsonb θέλει κάτι παραπάνω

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
// Ό,τι δεν είναι του συνδεδεμένου μπαίνει στην άκρη, κλειδί κλειδί (KEPT + ποιανού + '.' + κλειδί), και γυρίζει στον δικό του: μπορεί να μην είχε
// προλάβει να ανέβει. Μετακίνηση και όχι αντίγραφο, για να χωρά και σε γεμάτη συσκευή. Κανένας άλλος λογαριασμός δεν τα διαβάζει.
export const KEPT = 'ergolav.kept.', NOBODY = 'nobody', ASKED = 'ergolav.kept-asked.';
const allKeys = () => { const s = storage(), out = []; for(let i = 0; s && i < s.length; i++) out.push(s.key(i)); return out.filter(Boolean); };
/** Μετακινεί from → to. false = δεν χώρεσε, και όλα έμειναν όπως ήταν. */
function move(from, to, v = get(from)){
  if(v === null) return true;
  const old = get(from); del(from);
  if(set(to, v)) return true;
  if(old !== null) set(from, old);
  return false;
}
function putAside(who){
  del(REFS);      // μνήμη που ξανακατεβαίνει: κάνει χώρο
  allKeys().filter(k => ACCOUNT_PREFIXES.some(p => k.startsWith(p))).forEach(del);      // παλιά αντίγραφα: έφευγαν και πριν
  const done = [];
  for(const k of ACCOUNT_KEYS){
    if(k === COUNTER && who === NOBODY) continue;      // ο αριθμός μένει: αλλιώς η επόμενη προσφορά παίρνει αριθμό που έχει ήδη σταλεί
    let v = get(k);
    if(v !== null && k === STATE){ const mine = readJson(STATE)[who]; if(!mine){ del(k); continue; } v = JSON.stringify({[who]: mine}); }      // μόνο η δική του κατάσταση
    if(v === null) continue;
    if(!move(k, `${KEPT}${who}.${k}`, v)){ for(const d of done) move(`${KEPT}${who}.${d}`, d); return false; }
    done.push(k);
  }
  return true;
}
const when = v => Number(v?.updated ?? v?.at ?? v?.created) || 0;
/** Και τα δύο υπάρχουν: ανά εγγραφή κερδίζει ΟΛΟΚΛΗΡΗ η νεότερη (ποτέ μισή από τη μία και μισή από την άλλη). Οι λίστες (ιστορικό τιμής,
 *  κανόνες) κρατούν και τις δύο. Χωρίς ώρα: μένει η τωρινή. */
function merge(now, kept){
  if(Array.isArray(now) && Array.isArray(kept)){ const id = x => x?.id ?? JSON.stringify(x), m = new Map(kept.map(x => [id(x), x])); for(const x of now) if(!m.has(id(x)) || when(x) >= when(m.get(id(x)))) m.set(id(x), x); return [...m.values()].sort((a, b) => when(b) - when(a)); }
  const o = {...kept}; for(const [k, v] of Object.entries(now)) o[k] = !(k in kept) ? v : Array.isArray(v) && Array.isArray(kept[k]) ? merge(v, kept[k]) : when(kept[k]) > when(v) ? kept[k] : v;
  return o;
}
const MERGED = [LOGOS, PRICES, VERSIONS, RULES, CASE_RULES, EDIT_RULES, LIBRARY, QUOTE_ANALYSES, CUSTOM];
function bringBack(who){
  const from = k => `${KEPT}${who}.${k}`;
  let joined = false;
  // Ο ΦΠΑ πάει μαζί με την ώρα του, και κερδίζει ο νεότερος.
  if(get(from(VAT)) !== null && (get(VAT) === null || Number(get(from(VAT_AT))) > Number(get(VAT_AT)))){ del(VAT); del(VAT_AT); }
  else if(get(VAT) !== null){ del(from(VAT)); del(from(VAT_AT)); }
  for(const k of ACCOUNT_KEYS){
    const kept = get(from(k)), now = get(k);
    if(kept === null) continue;
    if(now === null){ move(from(k), k); continue; }
    if(k === COUNTER){ if(set(k, String(Math.max(Number(now) || 0, Number(kept) || 0)))) del(from(k)); continue; }
    // Κρατήθηκε τωρινό πάνω από παλιό: ο επόμενος γύρος τα ξαναζητά όλα από τον λογαριασμό.
    if(k === STATE){ del(from(k)); del(k); continue; }
    if(!MERGED.includes(k)){ del(from(k)); continue; }
    let v = null; try { v = JSON.stringify(merge(JSON.parse(now), JSON.parse(kept))); } catch { /* χαλασμένο: μένει στην άκρη */ }
    if(v !== null && set(k, v)){ del(from(k)); if(k === RULES) joined = true; }
  }
  if(joined) set(RULES_AT, String(Date.now()));      // η ένωση είναι νέα αλλαγή: ανεβαίνει
}
const kept = who => allKeys().some(k => k.startsWith(`${KEPT}${who}.`));
/**
 * Ο uid δουλεύει σε αυτή τη συσκευή. 'same' | 'claimed' (δεν ανήκαν σε κανέναν· τώρα του uid) | 'reset' (ανήκαν σε άλλον, ή δεν ξέρουμε ποιανού:
 * μπήκαν στην άκρη, κατεβαίνουν του uid· η οθόνη ξαναδιαβάζει) | 'full' (δεν χώρεσε, και είναι άλλου: τίποτα δεν άλλαξε, και ο λογαριασμός δεν μπαίνει, src/app.js) |
 * 'hold' (δεν χώρεσε, και δεν ξέρουμε ποιανού είναι: μπαίνει, για να σβήσει παλιές προσφορές, αλλά τίποτα δεν ανεβαίνει) |
 * 'unset' (ένας λογαριασμός σε γεμάτη συσκευή: δουλεύει όπως πριν, και οι ρυθμίσεις περιμένουν).
 * shared: δουλεύει εδώ και άλλος λογαριασμός, άρα στοιχεία χωρίς ιδιοκτήτη μπορεί να είναι δικά του. Δεν μαντεύουμε: ρωτά το unsure().
 */
export function claimDevice(uid, {shared = false} = {}){
  if(!uid) return 'none';
  const o = deviceOwner(), last = get('ergolav.account.profileSynced'), other = !!o || !!(last && last !== uid);      // last: τα στοιχεία επιχείρησης γράφουν ποιανού είναι
  if(o === uid) return 'same';
  const aside = o || (shared || (last && last !== uid) ? NOBODY : null), had = !!aside && ACCOUNT_KEYS.some(k => k !== COUNTER && get(k) !== null);
  if(had && !putAside(aside)) return other ? 'full' : 'hold';
  if(!set(DEVICE_OWNER, uid)){
    if(had) bringBack(aside);
    return other ? 'full' : had ? 'hold' : 'unset';
  }
  if(o) wipeSettings();
  bringBack(uid);
  return had || o ? 'reset' : 'claimed';
}
/** Τιμές και ρυθμίσεις που δεν ξέρουμε ποιανού είναι: ρωτάμε κάθε λογαριασμό μία φορά. */
export const unsure = uid => !!uid && deviceOwner() === uid && get(ASKED + uid) === null &&
  [VAT, PRICES, VERSIONS, RULES, CASE_RULES, EDIT_RULES, LIBRARY, CUSTOM].some(k => { const v = get(`${KEPT}${NOBODY}.${k}`); return v !== null && v !== '{}' && v !== '[]'; });
export function answer(uid, mine){
  if(!uid || deviceOwner() !== uid) return;
  if(mine){ bringBack(NOBODY); if(!kept(NOBODY)) return; }
  set(ASKED + uid, '1');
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

const tooBig = v => { try { return new TextEncoder().encode(JSON.stringify(v ?? null)).length > MAX_VALUE_BYTES; } catch { return true; } };
/** Έχει κάτι που δεν χωρά στον λογαριασμό; Η αποσύνδεση το λέει πριν σβηστεί. */
export const oversized = uid => !!uid && deviceOwner() === uid && Object.values(localEntries()).some(e => tooBig(e.value));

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
    if(deviceOwner() !== userId){ out.skipped = true; return out; }      // άλλαξε λογαριασμός όσο περιμέναμε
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
  let refused = null;
  for(let i = 0; i < rows.length; i += CHUNK){
    const {good: part, refused: no} = await pushRows(rows.slice(i, i + CHUNK), list => client.from('user_settings').upsert(list.map(([key, e]) =>
      ({user_id: userId, key, value: e.value ?? null, updated_at: iso(e.updated)})), {onConflict: 'user_id,key'}));
    refused ||= no;
    if(deviceOwner() !== userId){ out.skipped = true; return out; }
    const s = userState(userId);
    for(const [key, e] of part) s.pushed[key] = Math.max(s.pushed[key] || 0, e.updated);
    saveUserState(userId, s);
    out.pushed += part.length;
  }
  if(refused) throw refused;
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
