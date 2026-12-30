// Συγχρονισμός των τοποθεσιών (πίνακας client_locations, migration 20261219000000_client_locations) — ΜΟΝΟ με
// LOCATIONS_ENABLED, CLIENTS_ENABLED και QUOTES_SYNC_ENABLED. Ίδιοι κανόνες με τους πελάτες (src/clients-sync.js): πρώτα pull,
// μετά push· η νεότερη αλλαγή κερδίζει· σβήσιμο = deleted_at χωρίς στοιχεία. Τρέχει ΜΕΤΑ τους πελάτες (η τοποθεσία
// θέλει τον πελάτη της στον λογαριασμό) και ΠΡΙΝ από τις προσφορές.
import { listLocations, listDeleted, clearDeleted, applyRemote, toRow, fromRow } from './locations.js';
import { UUID } from './history.js';

export const STATE = 'ergolav.sync.locations';
const PAGE = 500, CHUNK = 200, EPOCH = '1970-01-01T00:00:00+00:00';
const COLS = 'id,client_id,label,address_text,area,postal_code,lat,lng,geo_status,access_notes,created_at,updated_at,deleted_at,synced_at';

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function readAll(){ try { const v = JSON.parse(storage()?.getItem(STATE) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function load(uid){ const s = readAll()[uid] || {}; return {cursor: typeof s.cursor === 'string' ? s.cursor : EPOCH, pushed: s.pushed && typeof s.pushed === 'object' ? s.pushed : {}}; }
function save(uid, s){ const all = readAll(); all[uid] = s; try { storage()?.setItem(STATE, JSON.stringify(all)); } catch {} }

export function pending(uid){
  const {pushed} = load(uid);
  return {locations: listLocations().filter(l => l.uid === uid && !(pushed[l.id] >= l.updated)),
    deleted: listDeleted(uid).filter(d => !(pushed[d.id] >= d.at))};
}
export const pendingCount = uid => { const p = pending(uid); return p.locations.length + p.deleted.length; };

export async function syncLocations({client, userId}){
  const out = {pulled: 0, pushed: 0, deleted: 0};
  const st = load(userId);
  for(let guard = 0; guard < 100; guard++){
    const {data, error} = await client.from('client_locations').select(COLS)
      .eq('user_id', userId).gte('synced_at', st.cursor).order('synced_at', {ascending: true}).limit(PAGE);
    if(error) throw error;
    const rows = Array.isArray(data) ? data : [];
    const remote = rows.map(r => ({id: r?.id, data: fromRow(r), updated: Date.parse(r?.updated_at), deleted: r?.deleted_at ? Date.parse(r.deleted_at) || 1 : null}));
    const r = applyRemote(remote, userId);
    if(!r.ok) throw new Error('local write failed');
    out.pulled += r.applied;
    for(const x of remote) if(typeof x.id === 'string' && UUID.test(x.id) && Number.isFinite(x.updated)) st.pushed[x.id] = Math.max(st.pushed[x.id] || 0, x.updated);
    const last = rows.at(-1)?.synced_at, moved = typeof last === 'string' && last !== st.cursor;
    if(moved) st.cursor = last;
    save(userId, st);
    if(rows.length < PAGE || !moved) break;
  }
  const {locations, deleted} = pending(userId);
  const rows = [
    ...locations.map(l => ({...toRow(l, userId), _at: l.updated})),
    // Σβησμένη: χωρίς client_id (ο server κρατά τον δικό του· δεν αλλάζει ποτέ) — μόνο upsert με τα κλειδιά.
    ...deleted.map(d => ({id: d.id, user_id: userId, label: null, address_text: null, area: null, postal_code: null, lat: null, lng: null,
      geo_status: 'none', access_notes: null, updated_at: new Date(d.at).toISOString(), deleted_at: new Date(d.at).toISOString(), _at: d.at, _del: true})),
  ];
  for(let i = 0; i < rows.length; i += CHUNK){
    const part = rows.slice(i, i + CHUNK);
    const live = part.filter(r => !r._del), dead = part.filter(r => r._del);
    if(live.length){
      const {error} = await client.from('client_locations').upsert(live.map(({_at, _del, ...r}) => r), {onConflict: 'id'});
      if(error) throw error;
    }
    // Οι σβησμένες: update (όχι upsert: μια τοποθεσία που δεν ανέβηκε ποτέ δεν χρειάζεται γραμμή στον server).
    for(const d of dead){
      const {_at, _del, id, user_id, ...patch} = d;
      const {error} = await client.from('client_locations').update(patch).eq('id', id).eq('user_id', userId);
      if(error) throw error;
    }
    const s = load(userId);
    for(const r of part) s.pushed[r.id] = Math.max(s.pushed[r.id] || 0, r._at);
    save(userId, s);
    if(dead.length) clearDeleted(dead.map(r => ({id: r.id, at: r._at})));
    out.pushed += live.length;
    out.deleted += dead.length;
  }
  return out;
}

export function forgetLocationSync(uid){
  const all = readAll();
  delete all[uid];
  try { if(Object.keys(all).length) storage()?.setItem(STATE, JSON.stringify(all)); else storage()?.removeItem(STATE); } catch {}
}
