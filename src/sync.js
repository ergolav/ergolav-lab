// Συγχρονισμός των προσφορών με τον λογαριασμό (Supabase, πίνακας quotes). Βλ. docs/sync.md.
//
// Πρώτα τοπικά: η οθόνη διαβάζει ΠΑΝΤΑ το localStorage (src/history.js). Εδώ, στο παρασκήνιο:
// - pull: ό,τι άλλαξε στον λογαριασμό μετά τον τελευταίο γύρο (με βάση το synced_at του server), και
// - push: ό,τι άλλαξε στη συσκευή (updated) ή σβήστηκε (deleted_at — ποτέ πραγματική διαγραφή).
// Σύγκρουση: κερδίζει το νεότερο updated_at (και στη συσκευή, applyRemote, και στον server, με trigger).
// Χωρίς σήμα: τίποτα (καμία κλήση, κανένα μήνυμα σφάλματος)· ξαναδοκιμάζει στο άνοιγμα, όταν γυρίσει το σήμα και όταν
// ο τεχνίτης ξαναγυρίσει στην εφαρμογή. Ό,τι έρχεται από τον server είναι μη αξιόπιστο: περνά από το clean().
//
// Κάθε προσφορά ανήκει σε έναν λογαριασμό (OWNERS): προσφορές άλλου χρήστη της ίδιας συσκευής δεν ανεβαίνουν ποτέ
// σε λάθος λογαριασμό. Όσες δεν ανήκουν σε κανέναν (φτιάχτηκαν πριν από τον συγχρονισμό) τις παίρνει ο πρώτος που
// συγχρονίζει σε αυτή τη συσκευή: «πρώτη σύνδεση με τοπικές προσφορές → ανεβαίνουν», χωρίς διπλότυπα (ίδιο id).
import { listQuotes, listDeleted, clearDeleted, applyRemote, UUID, STORE, DELETED, OWNERS, owners, removeOwned } from './history.js';
import { lastQuoteNo, COUNTER } from './profile.js';

export const STATE = 'ergolav.sync.quotes';     // {[userId]: {cursor, pushed: {id: updated}}}
export const PAGE = 500;
export const CHUNK = 200;
export const SYNC_TIMEOUT_MS = 30000;
export const EPOCH = '1970-01-01T00:00:00+00:00';

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function readJson(key){ try { const v = JSON.parse(storage()?.getItem(key) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function writeJson(key, v){ try { storage()?.setItem(key, JSON.stringify(v)); return true; } catch { return false; } }

function userState(uid){
  const all = readJson(STATE), s = all[uid] || {};
  return {cursor: typeof s.cursor === 'string' ? s.cursor : EPOCH, pushed: s.pushed && typeof s.pushed === 'object' ? s.pushed : {}};
}
function saveUserState(uid, s){ const all = readJson(STATE); all[uid] = s; writeJson(STATE, all); }
export { OWNERS, owners };
function setOwners(ids, uid){
  if(!ids.length) return true;
  const o = owners();
  for(const id of ids) o[id] = uid;
  return writeJson(OWNERS, o);
}

/** Η προσφορά (με αυτό το id) ανήκει πλέον σε αυτόν τον λογαριασμό, αν δεν ανήκε σε κανέναν. */
export function claim(id, uid){
  if(!uid || typeof id !== 'string' || !UUID.test(id)) return;
  const o = owners();
  if(!o[id]){ o[id] = uid; writeJson(OWNERS, o); }
}

const iso = ms => new Date(ms).toISOString();
const stamp = q => q.updated || q.at;
// Ό,τι μπαίνει στο data: η προσφορά χωρίς τα πεδία της γραμμής (id, updated).
const payload = ({id, updated, ...q}) => q;

/** Τι περιμένει να ανέβει για αυτόν τον χρήστη: {quotes, deleted}. */
export function pending(uid){
  const {pushed} = userState(uid), o = owners();
  const mine = id => !o[id] || o[id] === uid;
  return {
    quotes: listQuotes().filter(q => q.id && mine(q.id) && !(pushed[q.id] >= stamp(q))),
    deleted: listDeleted().filter(d => o[d.id] === uid && !(pushed[d.id] >= d.at)),
  };
}
export const pendingCount = uid => { const p = pending(uid); return p.quotes.length + p.deleted.length; };

const REFUSED = e => /^(2[23]...|42501)$/.test(String(e?.code || ''));
/** Στέλνει ένα πακέτο. Μία γραμμή που δεν δέχεται η βάση (π.χ. πάνω από 60 KB) δεν κρατά πίσω τις άλλες: τότε μία μία. {good: όσες μπήκαν,
 *  refused: το σφάλμα όσων δεν μπήκαν ή null}. Κάθε άλλο σφάλμα (δίκτυο, σύνδεση), ή άρνηση σε όλες, ρίχνεται. */
export async function pushRows(rows, send){
  const {error} = await send(rows);
  if(!error) return {good: rows, refused: null};
  if(!REFUSED(error)) throw error;
  const good = []; let refused = error, n = rows.length === 1 ? 1 : 0;
  if(!n) for(const r of rows){
    const {error: e} = await send([r]);
    if(!e) good.push(r); else if(REFUSED(e)){ refused = e; if(++n >= 20 && !good.length) throw e; } else throw e;
  }
  return {good, refused};
}

/**
 * Ένας γύρος: πρώτα pull, μετά push. db: {client, userId}. Επιστρέφει {pulled, pushed, deleted};
 * ρίχνει μόνο σφάλματα δικτύου/βάσης (ο καλών τα αγνοεί και ξαναδοκιμάζει αργότερα).
 */
// signatureColumns (SIGNATURE_ENABLED, migration 20261218000001_quote_signatures): η υπογραφή ανεβαίνει στις στήλες
// signature_png, signed_name, signed_at, signed_hash (όχι μέσα στο data) και κατεβαίνει από εκεί. Χωρίς αυτό: όπως πριν.
// clientColumn (CLIENTS_ENABLED, migration 20261218000000_clients): ο πελάτης της προσφοράς ανεβαίνει στη στήλη client_id
// (όχι μέσα στο data) και κατεβαίνει από εκεί. Χωρίς αυτό: ακριβώς όπως πριν (ούτε η στήλη δεν ζητιέται).
// locationColumn (LOCATIONS_ENABLED, migration 20261219000000_client_locations): το ίδιο για τη στήλη location_id.
const SIG_COLS = 'signature_png,signed_name,signed_at,signed_hash';
const sigOf = r => r?.signature_png ? {png: r.signature_png, name: r.signed_name, at: Date.parse(r.signed_at), hash: r.signed_hash} : undefined;
const sigRow = s => ({signature_png: s?.png ?? null, signed_name: s?.name ?? null, signed_at: s ? iso(s.at) : null, signed_hash: s?.hash ?? null});
export async function syncQuotes({client, userId}, {signatureColumns = false, clientColumn = false, locationColumn = false} = {}){
  const out = {pulled: 0, pushed: 0, deleted: 0};
  const cols = 'id,data,updated_at,deleted_at,synced_at' + (clientColumn ? ',client_id' : '') + (locationColumn ? ',location_id' : '') + (signatureColumns ? ',' + SIG_COLS : '');
  // ── pull ──
  const st = userState(userId);
  for(let guard = 0; guard < 100; guard++){
    const {data, error} = await client.from('quotes').select(cols)
      .eq('user_id', userId).gte('synced_at', st.cursor).order('synced_at', {ascending: true}).limit(PAGE);
    if(error) throw error;
    const rows = Array.isArray(data) ? data : [];
    const remote = rows.map(r => ({id: r?.id, updated: Date.parse(r?.updated_at),
      data: r?.data && typeof r.data === 'object' && (clientColumn || signatureColumns || locationColumn)
        ? {...r.data, ...(clientColumn && {client_id: r.client_id ?? undefined}), ...(locationColumn && {location_id: r.location_id ?? r.data.location_id}),
          ...(signatureColumns && {signature: sigOf(r)})} : r?.data,
      deleted: r?.deleted_at ? Date.parse(r.deleted_at) || 1 : null}));
    // Ό,τι ήρθε από τον λογαριασμό δεν ξαναπάει πίσω, και ανήκει σε αυτόν. Πρώτα το ποιανού είναι: προσφορά χωρίς ιδιοκτήτη θα την έβλεπε ο επόμενος.
    const good = remote.filter(x => typeof x.id === 'string' && UUID.test(x.id) && Number.isFinite(x.updated));
    if(!setOwners(good.map(x => x.id), userId)) throw new Error('local write failed');
    const r = applyRemote(remote);
    if(!r.ok) throw new Error('local write failed');
    out.pulled += r.applied;
    for(const x of good) st.pushed[x.id] = Math.max(st.pushed[x.id] || 0, x.updated);
    // Ο αριθμός προσφοράς της συσκευής προχωρά πάνω από ό,τι ήρθε: όχι δεύτερη «Αρ. 5» στα νέα PDF.
    const maxNo = Math.max(0, ...listQuotes().filter(q => r.ids.includes(q.id)).map(q => q.no));
    if(maxNo > lastQuoteNo()) try { storage()?.setItem(COUNTER, String(maxNo)); } catch {}
    const last = rows.at(-1)?.synced_at;
    const moved = typeof last === 'string' && last !== st.cursor;
    if(moved) st.cursor = last;
    saveUserState(userId, st);
    if(rows.length < PAGE || !moved) break;
  }
  // ── push ──
  const {quotes, deleted} = pending(userId);
  const rows = [
    ...quotes.map(q => { const {client_id, location_id, signature, ...rest} = payload(q);
      const data = {...rest, ...(!clientColumn && client_id !== undefined && {client_id}), ...(!locationColumn && location_id !== undefined && {location_id}),
        ...(!signatureColumns && signature !== undefined && {signature})};
      return {id: q.id, user_id: userId, data, updated_at: iso(stamp(q)), deleted_at: null,
        ...(clientColumn && {client_id: client_id ?? null}), ...(locationColumn && {location_id: location_id ?? null}),
        ...(signatureColumns && sigRow(signature)), _at: stamp(q)}; }),
    ...deleted.map(d => ({id: d.id, user_id: userId, data: null, updated_at: iso(d.at), deleted_at: iso(d.at),
      ...(clientColumn && {client_id: null}), ...(locationColumn && {location_id: null}), ...(signatureColumns && sigRow(null)), _at: d.at, _del: true})),
  ];
  let refused = null;
  for(let i = 0; i < rows.length; i += CHUNK){
    const {good: part, refused: no} = await pushRows(rows.slice(i, i + CHUNK), list => client.from('quotes').upsert(list.map(({_at, _del, ...r}) => r), {onConflict: 'id'}));
    refused ||= no;
    const s = userState(userId);
    for(const r of part) s.pushed[r.id] = Math.max(s.pushed[r.id] || 0, r._at);
    saveUserState(userId, s);
    setOwners(part.map(r => r.id), userId);
    const tombs = part.filter(r => r._del).map(r => ({id: r.id, at: r._at}));
    if(tombs.length) clearDeleted(tombs);
    out.pushed += part.filter(r => !r._del).length;
    out.deleted += tombs.length;
  }
  // Σβησμένες που δεν ανήκουν σε κανέναν (δεν ανέβηκαν ποτέ από αυτή τη συσκευή): τίποτα να πει στον server.
  const o = owners(), orphans = listDeleted().filter(d => !o[d.id]);
  if(orphans.length) clearDeleted(orphans);
  if(refused) throw refused;      // το μαθαίνει το monitoring, και η ένδειξη μένει «θα συγχρονιστεί»
  return out;
}

/** Σβήνει από τη συσκευή τις προσφορές (και ό,τι κρατά ο συγχρονισμός)· για «αποσύνδεση και σβήσε από τη συσκευή».
 *  Με uid: ΜΟΝΟ του λογαριασμού που αποσυνδέεται· οι προσφορές άλλου λογαριασμού στην ίδια συσκευή μένουν (H4).
 *  Χωρίς uid: όλα, όπως πριν. */
export function wipeLocalQuotes(uid){
  if(!uid){ for(const k of [STORE, DELETED, STATE, OWNERS]) try { storage()?.removeItem(k); } catch {} return; }
  const left = removeOwned(uid);
  const all = readJson(STATE);
  delete all[uid];
  if(Object.keys(all).length) writeJson(STATE, all); else try { storage()?.removeItem(STATE); } catch {}
  if(!left) for(const k of [STORE, DELETED, OWNERS]) try { storage()?.removeItem(k); } catch {}
}

const withTimeout = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); })]).finally(() => clearTimeout(t)); };

/**
 * Συγχρονισμός στο παρασκήνιο. getDb(): {client, userId} ή null (χωρίς λογαριασμό ή χωρίς σήμα).
 * userId(): ο συνδεδεμένος χρήστης, και χωρίς σήμα (για την ένδειξη). onState('ok' | 'waiting' | 'off').
 * onPulled(): ήρθαν αλλαγές (η οθόνη ξαναζωγραφίζει).
 */
// onError(e): ο γύρος απέτυχε ΜΕ σύνδεση (σφάλμα βάσης/δικτύου, όχι «χωρίς σήμα»)· για το monitoring.
// before(db): ό,τι πρέπει να ανέβει πριν από τις προσφορές (οι πελάτες τους, CLIENTS_ENABLED)· clientColumn, signatureColumns: βλ. syncQuotes.
export function createQuoteSync({getDb, userId = () => null, onState = () => {}, onPulled = () => {}, onError = () => {}, delayMs = 1500, timeoutMs = SYNC_TIMEOUT_MS, before = null, clientColumn = false, signatureColumns = false, locationColumn = false} = {}){
  let running = null, again = false, timer = 0, state = '';
  const set = s => { if(s !== state){ state = s; try { onState(s); } catch {} } };
  const settle = () => { const uid = userId(); set(!uid ? 'off' : pendingCount(uid) ? 'waiting' : 'ok'); };

  async function run(){
    if(running){ again = true; return running; }
    running = (async () => {
      let db = null;
      try { db = await getDb?.(); } catch {}
      if(!db){ settle(); return null; }
      try {
        const r = await withTimeout((async () => { if(before) await before(db); return syncQuotes(db, {clientColumn, signatureColumns, locationColumn}); })(), timeoutMs);
        if(r.pulled) try { onPulled(r); } catch {}
        return r;
      } catch(e) { try { onError(e); } catch {} return null; }
      finally { settle(); }
    })();
    try { return await running; }
    finally { running = null; if(again){ again = false; run(); } }
  }
  return {
    run,
    /** Άλλαξε κάτι στη συσκευή (νέο PDF, ημερολόγιο, σβήσιμο): ανήκει στον συνδεδεμένο χρήστη και ανεβαίνει σε λίγο. */
    changed(id){
      const uid = userId();
      if(id) claim(id, uid);
      settle();
      clearTimeout(timer);
      timer = setTimeout(run, delayMs);
    },
    pending: () => { const uid = userId(); return uid ? pendingCount(uid) : 0; },
    get state(){ return state; },
    settle,
  };
}
