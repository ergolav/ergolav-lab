// Διευθύνσεις πελατών (LOCATIONS_ENABLED, src/config.js): πρώτα στη συσκευή (localStorage), όπως οι πελάτες· ο λογαριασμός
// (πίνακας client_locations, src/locations-sync.js) τις παίρνει μόνο με τον συγχρονισμό ανοιχτό.
//
// Κανόνες (βλ. supabase/migrations/20261219000000_client_locations.sql):
// - Ένας πελάτης, πολλές τοποθεσίες («Σπίτι», «Μαγαζί»). Η προσφορά/δουλειά δείχνει σε location_id.
// - Το ΚΕΙΜΕΝΟ της διεύθυνσης και η ΘΕΣΗ (lat/lng) είναι χωριστά. Νέες θέσεις δεν μπαίνουν πια: τις έβαζε ο χάρτης, που αφαιρέθηκε
//   στις 30/12. Όσες υπάρχουν δεν σβήνονται, και τις χρησιμοποιεί η πλοήγηση.
// - geo_status: 'confirmed' (το έδειξε ο ίδιος ο τεχνικός), 'auto' (κατά προσέγγιση), 'needs_choice' και 'none' (χωρίς θέση).
// - Οι σημειώσεις πρόσβασης (όροφος, κουδούνι, κωδικός) δεν φεύγουν ΠΟΤΕ στην πλοήγηση.
// - Κάθε τοποθεσία ανήκει σε έναν λογαριασμό (uid): στην ίδια συσκευή ο καθένας βλέπει ΜΟΝΟ τις δικές του.
import { UUID, newId } from './history.js';
import { sha256 } from './sha256.js';
import { navUrlAt, navUrlText } from './nav.js';
import { mapText } from './places.js';
import { splitClient } from './calendar.js';

export const STORE = 'ergolav.locations';
export const DELETED = 'ergolav.locations.deleted';   // [{id, at, uid}]
export const MAX_LOCATIONS = 4000;
export const LIMITS = {label: 40, address_text: 200, area: 120, postal_code: 10, access_notes: 500};
export const STATUSES = ['auto', 'confirmed', 'needs_choice', 'none'];
export const LABELS = ['Σπίτι', 'Μαγαζί', 'Γραφείο', 'Εξοχικό'];
export const PIN = new Set(['auto', 'confirmed']);     // μόνο αυτές έχουν σημείο

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const line = (v, max) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const text = (v, max) => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '';
const ms = v => Number.isFinite(v) && v > 0 ? v : null;
const coord = (v, lim) => Number.isFinite(v) && Math.abs(v) <= lim ? Math.round(v * 1e6) / 1e6 : null;

/** Καθαρισμένη εγγραφή ή null. Πινέζα ΜΟΝΟ σε 'auto'/'confirmed' με έγκυρη θέση· αλλιώς χωρίς θέση. */
export function clean(l){
  if(!l || typeof l !== 'object' || typeof l.id !== 'string' || !UUID.test(l.id)) return null;
  if(typeof l.client_id !== 'string' || !UUID.test(l.client_id)) return null;
  let status = STATUSES.includes(l.geo_status) ? l.geo_status : 'none';
  let lat = coord(l.lat, 90), lng = coord(l.lng, 180);
  if(PIN.has(status) && (lat === null || lng === null)) status = 'none';
  if(!PIN.has(status)) lat = lng = null;
  return {id: l.id, client_id: l.client_id, label: line(l.label, LIMITS.label), address_text: line(l.address_text, LIMITS.address_text),
    area: line(l.area, LIMITS.area), postal_code: line(l.postal_code, LIMITS.postal_code).replace(/\s/g, ''), lat, lng, geo_status: status,
    access_notes: text(l.access_notes, LIMITS.access_notes), created: ms(l.created) ?? ms(l.updated) ?? 1,
    updated: ms(l.updated) ?? ms(l.created) ?? 1, uid: typeof l.uid === 'string' && l.uid ? l.uid : null};
}

function stored(){
  try {
    const data = JSON.parse(storage()?.getItem(STORE) || '[]');
    if(!Array.isArray(data)) return [];
    const seen = new Set();
    return data.map(clean).filter(l => l && !seen.has(l.id) && seen.add(l.id));
  } catch { return []; }
}
function write(list){
  try { const s = storage(); if(!s) return false; s.setItem(STORE, JSON.stringify(list.slice(0, MAX_LOCATIONS))); return true; }
  catch { return false; }
}

// ── Ποιος βλέπει: ίδια λογική με clients.js / history.js ──
let viewerOf = null;
export function setViewer(fn){ viewerOf = typeof fn === 'function' ? fn : null; }
function viewer(){
  if(!viewerOf) return undefined;
  try { const v = viewerOf(); return typeof v === 'string' && v ? v : null; } catch { return null; }
}
const mine = uid => l => uid === undefined || l.uid === uid;

/** Οι τοποθεσίες που βλέπει ο συνδεδεμένος (όλες ή του πελάτη), η πιο παλιά πρώτη (η «κύρια» είναι η πρώτη). */
export function listLocations(clientId){
  return stored().filter(mine(viewer())).filter(l => !clientId || l.client_id === clientId).sort((a, b) => a.created - b.created);
}
export const getLocation = id => typeof id === 'string' ? listLocations().find(l => l.id === id) ?? null : null;
export function claimUnowned(uid){
  if(!uid) return;
  const list = stored();
  if(list.some(l => !l.uid)) write(list.map(l => l.uid ? l : {...l, uid}));
}

const after = (prev, now) => Number.isFinite(prev) && now <= prev ? prev + 1 : now;

/** Νέα ή ενημέρωση (ίδιο id). Επιστρέφει την τοποθεσία ή null. Ποτέ αλλαγή σε τοποθεσία άλλου λογαριασμού. */
export function saveLocation(input, now = Date.now()){
  const list = stored(), uid = viewer();
  const prev = input?.id ? list.find(l => l.id === input.id && mine(uid)(l)) : null;
  if(input?.id && !prev && list.some(l => l.id === input.id)) return null;
  const l = clean({...prev, ...input, id: prev?.id ?? input?.id ?? newId(), client_id: prev?.client_id ?? input?.client_id,
    created: prev?.created ?? now, updated: after(prev?.updated, now), uid: prev?.uid ?? uid ?? null});
  if(!l) return null;
  return write([l, ...list.filter(x => x.id !== l.id)]) ? l : null;
}

/** Σβήνει από τη συσκευή (ο λογαριασμός το μαθαίνει στον επόμενο συγχρονισμό). */
export function deleteLocation(id, now = Date.now()){
  const list = stored(), l = list.find(x => x.id === id && mine(viewer())(x));
  if(!l) return false;
  addDeleted([{id, at: after(l.updated, now), uid: l.uid}]);
  return write(list.filter(x => x !== l));
}
/** Σβήστηκε ο πελάτης: και οι τοποθεσίες του. */
export function deleteLocationsOf(clientId, now = Date.now()){
  for(const l of listLocations(clientId)) deleteLocation(l.id, now);
}

// ── Αλλαγή διεύθυνσης ──
/** Άλλαξε το κείμενο ή η περιοχή που ήταν γραμμένα (όχι: συμπληρώθηκε περιοχή που έλειπε). */
const changed = (l, text, area) => line(text, LIMITS.address_text) !== l.address_text || (!!l.area && line(area, LIMITS.area) !== l.area);
/** Ο τεχνικός είχε δείξει ο ίδιος το σημείο: ΡΩΤΑΜΕ αν η πλοήγηση πάει στη νέα διεύθυνση, ποτέ αυτόματα. */
export const needsMoveQuestion = (l, text, area = l?.area) => !!l && l.geo_status === 'confirmed' && changed(l, text, area);
/** Σημείο κατά προσέγγιση, που ήταν της παλιάς διεύθυνσης: φεύγει μόλις αλλάξει. */
export const staleAuto = (l, text, area = l?.area) => !!l && l.geo_status === 'auto' && changed(l, text, area);

// ── Εμφάνιση και πλοήγηση ──
/** «οδός, περιοχή» (για κάρτες και λίστες). */
export const placeText = l => l ? [l.address_text, l.area].filter(Boolean).join(', ') : '';

const textGo = (street, area) => { const what = mapText(street, area); return what ? {url: navUrlText(what), what} : null; };
/**
 * Πού πάει η «Πλοήγηση» μιας διεύθυνσης: {url, what} ή null (ούτε οδός ούτε σημείο: κανένα κουμπί). Το σημείο που έδειξε ο ίδιος ο
 * τεχνικός· αλλιώς το κείμενο οδός, αριθμός, περιοχή· αλλιώς ό,τι σημείο υπάρχει. what: τι φεύγει, για την ερώτηση.
 * ΠΟΤΕ όνομα, τηλέφωνο, ετικέτα ή σημειώσεις στον σύνδεσμο.
 */
export function navAction(l){
  if(!l) return null;
  const point = PIN.has(l.geo_status) ? {url: navUrlAt(l.lat, l.lng), what: `το σημείο που είχες βάλει${placeText(l) ? ` (${placeText(l)})` : ''}`} : null;
  return l.geo_status === 'confirmed' ? point : textGo(l.address_text, l.area) ?? point;
}
/**
 * Πού πάει η πλοήγηση μιας προσφοράς: η διεύθυνσή της, αλλιώς ό,τι γράφτηκε πάνω της, αλλιώς η πρώτη του πελάτη. Χωρίς getLocation
 * (LOCATIONS_ENABLED κλειστό) μετράνε μόνο τα κείμενα.
 */
export function quoteGo(q, {getLocation = () => null, locationsOf = () => [], getClient = () => null}){
  const own = navAction(q.location_id ? getLocation(q.location_id) : null);
  if(own) return own;
  const c = q.client_id ? getClient(q.client_id) : null, area = c?.area || splitClient(q.client || '').area;
  return textGo(q.client_address, area) ?? (q.client_id ? locationsOf(q.client_id).map(navAction).find(Boolean) : null) ?? textGo(c?.address, area);
}

// ── Οι παλιές διευθύνσεις των πελατών → τοποθεσίες 'none' (ίδιο id με τη migration: legacy_location_id) ──
export function legacyLocationId(clientId){
  const h = sha256(`ergolav-location:${clientId}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
/** Τοποθεσία που γράφτηκε σε άλλον λογαριασμό από τον πελάτη της (παλιό λάθος, κοινή συσκευή): γυρίζει στον δικό του. */
export function repairOwners(owners){
  const list = stored(), wrong = l => owners.get(l.client_id) && owners.get(l.client_id) !== l.uid;
  if(list.some(wrong)) write(list.map(l => wrong(l) ? {...l, uid: owners.get(l.client_id)} : l));
}
/** Για κάθε πελάτη με διεύθυνση και καμία τοποθεσία: μία, χωρίς θέση. Ξανατρέξιμο. Επιστρέφει πόσες έφτιαξε. */
export function migrateLegacy(clients, now = Date.now()){
  const have = new Set(stored().map(l => l.client_id)), del = new Set(listDeleted().map(d => d.id));
  let n = 0;
  for(const c of clients){
    if(!c?.address || have.has(c.id)) continue;
    const id = legacyLocationId(c.id);
    if(del.has(id)) continue;                                   // τη έσβησε ο τεχνικός: δεν ξαναβγαίνει
    if(saveLocation({id, client_id: c.id, address_text: c.address, area: c.area, geo_status: 'none', created: c.created ?? now}, now)) n++;
  }
  return n;
}

// ── Σβησμένες, για τον συγχρονισμό ──
export function listDeleted(uid){
  try {
    const d = JSON.parse(storage()?.getItem(DELETED) || '[]');
    return Array.isArray(d) ? d.filter(x => x && UUID.test(x.id) && Number.isFinite(x.at) && (uid === undefined || x.uid === uid)) : [];
  } catch { return []; }
}
function writeDeleted(d){ try { const s = storage(); if(!d.length) s?.removeItem(DELETED); else s?.setItem(DELETED, JSON.stringify(d.slice(-4000))); } catch {} }
function addDeleted(items){
  const m = new Map(listDeleted().map(x => [x.id, x]));
  for(const x of items) if(!m.has(x.id) || m.get(x.id).at < x.at) m.set(x.id, x);
  writeDeleted([...m.values()]);
}
export function clearDeleted(items){
  const done = new Map(items.map(x => [x.id, x.at]));
  writeDeleted(listDeleted().filter(x => !(done.has(x.id) && done.get(x.id) >= x.at)));
}
/** Αλλαγές από τον λογαριασμό του uid: [{id, data, updated, deleted}]. Η νεότερη κερδίζει. */
export function applyRemote(rows, uid){
  const list = stored(), byId = new Map(list.map(l => [l.id, l])), del = new Map(listDeleted().map(x => [x.id, x.at]));
  let applied = 0;
  for(const r of rows){
    if(!r || typeof r.id !== 'string' || !UUID.test(r.id) || !Number.isFinite(r.updated)) continue;
    const local = byId.get(r.id);
    if(local && local.uid && local.uid !== uid) continue;
    if(r.updated <= (local ? local.updated : del.get(r.id) ?? -1)) continue;
    if(r.deleted){ if(local){ byId.delete(r.id); applied++; } continue; }
    const l = clean({...(r.data && typeof r.data === 'object' ? r.data : {}), id: r.id, updated: r.updated, uid});
    if(!l) continue;
    byId.set(r.id, l); applied++;
  }
  if(!applied) return {applied, ok: true};
  return {applied, ok: write([...byId.values()])};
}
export function wipeLocations(uid){
  if(!uid){ for(const k of [STORE, DELETED]) try { storage()?.removeItem(k); } catch {} return; }
  const left = stored().filter(l => l.uid !== uid);
  if(left.length) write(left); else try { storage()?.removeItem(STORE); } catch {}
  writeDeleted(listDeleted().filter(x => x.uid !== uid));
}
export const toRow = (l, userId) => ({id: l.id, client_id: l.client_id, user_id: userId, label: l.label || null, address_text: l.address_text || null,
  area: l.area || null, postal_code: l.postal_code || null, lat: l.lat, lng: l.lng, geo_status: l.geo_status, access_notes: l.access_notes || null,
  created_at: new Date(l.created).toISOString(), updated_at: new Date(l.updated).toISOString(), deleted_at: null});
export const fromRow = r => ({client_id: r?.client_id, label: r?.label ?? '', address_text: r?.address_text ?? '', area: r?.area ?? '',
  postal_code: r?.postal_code ?? '', lat: r?.lat ?? null, lng: r?.lng ?? null, geo_status: r?.geo_status, access_notes: r?.access_notes ?? '',
  created: Date.parse(r?.created_at) || null});
