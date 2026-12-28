// Συγχρονισμός των πελατών (πίνακας clients, migration 20261218000000_clients) — ΜΟΝΟ με CLIENTS_ENABLED και
// QUOTES_SYNC_ENABLED. Ίδιοι κανόνες με τις προσφορές (src/sync.js): πρώτα pull (ό,τι άλλαξε μετά το synced_at του
// τελευταίου γύρου), μετά push· η νεότερη αλλαγή κερδίζει (και στον server, με trigger)· σβήσιμο = deleted_at.
// Τρέχει ΠΡΙΝ από τις προσφορές, ώστε ο πελάτης να υπάρχει στον λογαριασμό όταν φτάσει η προσφορά του.
import { listClients, listDeleted, clearDeleted, applyRemote, toRow, fromRow } from './clients.js';
import { UUID } from './history.js';
import { pushRows } from './sync.js';

export const STATE = 'ergolav.sync.clients';     // {[userId]: {cursor, pushed: {id: updated}}}
const PAGE = 500, CHUNK = 200, EPOCH = '1970-01-01T00:00:00+00:00';

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function readAll(){ try { const v = JSON.parse(storage()?.getItem(STATE) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function load(uid){ const s = readAll()[uid] || {}; return {cursor: typeof s.cursor === 'string' ? s.cursor : EPOCH, pushed: s.pushed && typeof s.pushed === 'object' ? s.pushed : {}}; }
function save(uid, s){ const all = readAll(); all[uid] = s; try { storage()?.setItem(STATE, JSON.stringify(all)); } catch {} }

/** Τι περιμένει να ανέβει: μόνο οι πελάτες ΑΥΤΟΥ του λογαριασμού (listClients δείχνει μόνο του συνδεδεμένου). */
export function pending(uid){
  const {pushed} = load(uid);
  return {clients: listClients().filter(c => c.uid === uid && !(pushed[c.id] >= c.updated)),
    deleted: listDeleted(uid).filter(d => !(pushed[d.id] >= d.at))};
}
export const pendingCount = uid => { const p = pending(uid); return p.clients.length + p.deleted.length; };

/** Ένας γύρος. db: {client, userId}. Ρίχνει μόνο σφάλματα δικτύου/βάσης. */
export async function syncClients({client, userId}){
  const out = {pulled: 0, pushed: 0, deleted: 0};
  const st = load(userId);
  for(let guard = 0; guard < 100; guard++){
    const {data, error} = await client.from('clients')
      .select('id,name,phone,address,area,notes,created_at,last_job_at,updated_at,deleted_at,synced_at')
      .eq('user_id', userId).gte('synced_at', st.cursor).order('synced_at', {ascending: true}).limit(PAGE);
    if(error) throw error;
    const rows = Array.isArray(data) ? data : [];
    const remote = rows.map(r => ({id: r?.id, data: fromRow(r), updated: Date.parse(r?.updated_at),
      deleted: r?.deleted_at ? Date.parse(r.deleted_at) || 1 : null}));
    const r = applyRemote(remote, userId);
    if(!r.ok) throw new Error('local write failed');
    out.pulled += r.applied;
    for(const x of remote) if(typeof x.id === 'string' && UUID.test(x.id) && Number.isFinite(x.updated)) st.pushed[x.id] = Math.max(st.pushed[x.id] || 0, x.updated);
    const last = rows.at(-1)?.synced_at, moved = typeof last === 'string' && last !== st.cursor;
    if(moved) st.cursor = last;
    save(userId, st);
    if(rows.length < PAGE || !moved) break;
  }
  const {clients, deleted} = pending(userId);
  const rows = [
    ...clients.map(c => ({...toRow(c, userId), _at: c.updated})),
    ...deleted.map(d => ({id: d.id, user_id: userId, name: null, phone: null, address: null, area: null, notes: null,
      last_job_at: null, updated_at: new Date(d.at).toISOString(), deleted_at: new Date(d.at).toISOString(), _at: d.at, _del: true})),
  ];
  for(let i = 0; i < rows.length; i += CHUNK){
    // Χωρίς created_at στους σβησμένους: μένει αυτό του server.
    const {good: part, refused} = await pushRows(rows.slice(i, i + CHUNK), list => client.from('clients').upsert(list.map(({_at, _del, ...r}) => r), {onConflict: 'id'}));
    out.refused ||= refused;      // μένει να περιμένει μόνο αυτός· οι προσφορές των άλλων συνεχίζουν
    const s = load(userId);
    for(const r of part) s.pushed[r.id] = Math.max(s.pushed[r.id] || 0, r._at);
    save(userId, s);
    const tombs = part.filter(r => r._del).map(r => ({id: r.id, at: r._at}));
    if(tombs.length) clearDeleted(tombs);
    out.pushed += part.length - tombs.length;
    out.deleted += tombs.length;
  }
  return out;
}

/** Αποσύνδεση με «σβήσε από τη συσκευή»: και η κατάσταση του συγχρονισμού αυτού του λογαριασμού. */
export function forgetClientSync(uid){
  const all = readAll();
  delete all[uid];
  try { if(Object.keys(all).length) storage()?.setItem(STATE, JSON.stringify(all)); else storage()?.removeItem(STATE); } catch {}
}
