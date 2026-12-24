// Τοποθεσίες πελατών (MAP_ENABLED, src/config.js): πρώτα στη συσκευή (localStorage), όπως οι πελάτες· ο λογαριασμός
// (πίνακας client_locations, src/locations-sync.js) τις παίρνει μόνο με τον συγχρονισμό ανοιχτό.
//
// Κανόνες (βλ. supabase/migrations/20261219000000_client_locations.sql):
// - Ένας πελάτης, πολλές τοποθεσίες («Σπίτι», «Μαγαζί»). Η προσφορά/δουλειά δείχνει σε location_id.
// - Το ΚΕΙΜΕΝΟ της διεύθυνσης και η ΘΕΣΗ (lat/lng) είναι χωριστά: η αλλαγή θέσης δεν αλλάζει ΠΟΤΕ το κείμενο.
// - geo_status: 'confirmed' (διάλεξε αποτέλεσμα ή «Αποθήκευση εδώ»), 'auto' (ένα αποτέλεσμα στην αυτόματη αναζήτηση),
//   'needs_choice' (2+ αποτελέσματα: ΧΩΡΙΣ πινέζα), 'none' (χωρίς θέση).
// - Οι σημειώσεις πρόσβασης (όροφος, κουδούνι, κωδικός) δεν μπαίνουν ΠΟΤΕ στην αναζήτηση (βλ. src/geocode.js).
// - Κάθε τοποθεσία ανήκει σε έναν λογαριασμό (uid): στην ίδια συσκευή ο καθένας βλέπει ΜΟΝΟ τις δικές του.
import { UUID, newId } from './history.js';
import { sha256 } from './sha256.js';
import { navUrlAt, navUrlText } from './nav.js';
import { mapText, areaOf } from './places.js';

export const STORE = 'ergolav.locations';
export const DELETED = 'ergolav.locations.deleted';   // [{id, at, uid}]
export const MAX_LOCATIONS = 4000;
export const LIMITS = {label: 40, address_text: 200, area: 120, postal_code: 10, access_notes: 500};
export const STATUSES = ['auto', 'confirmed', 'needs_choice', 'none'];
export const LABELS = ['Σπίτι', 'Μαγαζί', 'Γραφείο', 'Εξοχικό'];
export const PIN = new Set(['auto', 'confirmed']);     // μόνο αυτές έχουν πινέζα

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

// ── Θέση και κείμενο: ΧΩΡΙΣΤΑ ──
/** «Αποθήκευση εδώ» / διόρθωση στον χάρτη: αλλάζει ΜΟΝΟ τη θέση (και το geo_status). Το κείμενο μένει ίδιο. */
export function setPosition(id, {lat, lng}, now = Date.now(), status = 'confirmed'){
  const l = getLocation(id);
  if(!l || coord(lat, 90) === null || coord(lng, 180) === null) return null;
  return saveLocation({id, lat, lng, geo_status: status}, now);
}
/** Επιλογή αποτελέσματος από την αναζήτηση: θέση, περιοχή, ΤΚ, 'confirmed'. withText: και το «οδός αριθμός» στο κείμενο
 *  (όταν το διάλεξε πάνω στο πεδίο της διεύθυνσης· από τον χάρτη, όχι). */
export function choose(id, r, now = Date.now(), {withText = false} = {}){
  if(!r || coord(r.lat, 90) === null || coord(r.lng, 180) === null) return null;
  const street = [r.street, r.housenumber].filter(Boolean).join(' ');
  return saveLocation({id, lat: r.lat, lng: r.lng, geo_status: 'confirmed', ...(areaOf(r) && {area: areaOf(r)}),
    ...(r.postal_code && {postal_code: r.postal_code}), ...(withText && street && {address_text: street})}, now);
}
/** Αποτέλεσμα της αυτόματης αναζήτησης (αποθήκευση χωρίς επιλογή): 1 → 'auto' · 2+ → 'needs_choice' (χωρίς πινέζα) ·
 *  κανένα → 'none'. Δεν αλλάζει το κείμενο, ούτε τοποθεσία που ο τεχνικός έχει ήδη επιβεβαιώσει. */
export function statusFor(results){
  const list = Array.isArray(results) ? results.filter(r => coord(r?.lat, 90) !== null && coord(r?.lng, 180) !== null) : [];
  return list.length === 1 ? {geo_status: 'auto', lat: list[0].lat, lng: list[0].lng} : {geo_status: list.length ? 'needs_choice' : 'none', lat: null, lng: null};
}
export function applyAuto(id, results, {approx = false} = {}, now = Date.now()){
  const l = getLocation(id);
  if(!l || l.geo_status === 'confirmed') return l;
  const s = (approx || !results?.[0]?.street) && results?.length === 1 ? {geo_status: 'needs_choice', lat: null, lng: null} : statusFor(results);   // μόνο περιοχή: όχι πινέζα στα τυφλά
  const one = s.geo_status === 'auto' ? results.find(r => r.lat === s.lat && r.lng === s.lng) : null;
  return saveLocation({id, ...s, ...(one && !l.area && areaOf(one) && {area: areaOf(one)}), ...(one && !l.postal_code && one.postal_code && {postal_code: one.postal_code})}, now);
}
/** Άλλαξε το κείμενο: αν η πινέζα είναι επιβεβαιωμένη, ΡΩΤΑΜΕ («Να μετακινηθεί και η πινέζα;»)· ποτέ αυτόματα. */
export function needsMoveQuestion(l, newText){
  return !!l && l.geo_status === 'confirmed' && line(newText, LIMITS.address_text) !== l.address_text;
}

// ── Εμφάνιση, προτίμηση αναζήτησης, πλοήγηση ──
/** «οδός, περιοχή» (για κάρτες και λίστες). */
export const placeText = l => l ? [l.address_text, l.area].filter(Boolean).join(', ') : '';
/** Το κείμενο που στέλνεται στην αναζήτηση: ΜΟΝΟ διεύθυνση, περιοχή, ΤΚ. Ποτέ ετικέτα, σημειώσεις πρόσβασης ή όνομα. */
export const searchText = l => l ? [l.address_text, l.area, l.postal_code].filter(Boolean).join(', ') : '';

/** Κέντρο προτίμησης για την αναζήτηση: ο μέσος όρος των θέσεων των προηγούμενων πελατών, στρογγυλεμένος (~1 χλμ.).
 *  Στέλνεται ΜΟΝΟ αυτό, όχι οι διευθύνσεις τους. null χωρίς θέσεις. */
export function biasOf(list = listLocations()){
  const pts = list.filter(l => PIN.has(l.geo_status));
  if(!pts.length) return null;
  const lat = pts.reduce((s, l) => s + l.lat, 0) / pts.length, lng = pts.reduce((s, l) => s + l.lng, 0) / pts.length;
  return {lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100};
}

/**
 * Τι κάνει το κουμπί «Πλοήγηση»: 'go' (επιβεβαιωμένη θέση), 'approx' (κατά προσέγγιση: το λέμε), 'text' (χωρίς θέση: το κείμενο
 * οδός, αριθμός, περιοχή), 'fix' (ούτε θέση ούτε οδός). ΠΟΤΕ όνομα, τηλέφωνο, ετικέτα ή σημειώσεις στον σύνδεσμο.
 */
export function navAction(l){
  if(!l) return {kind: 'fix', url: null};
  if(!PIN.has(l.geo_status)) { const text = mapText(l.address_text, l.area); return text ? {kind: 'text', url: navUrlText(text), text} : {kind: 'fix', url: null}; }
  return {kind: l.geo_status === 'confirmed' ? 'go' : 'approx', url: navUrlAt(l.lat, l.lng)};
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
