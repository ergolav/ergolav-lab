// Πελάτες του τεχνικού (CLIENTS_ENABLED, src/config.js): πρώτα στη συσκευή (localStorage), όπως οι προσφορές· ο
// λογαριασμός (πίνακας clients, src/clients-sync.js) τους παίρνει στο παρασκήνιο, μόνο με τον συγχρονισμό ανοιχτό.
//
// Κάθε πελάτης ανήκει σε έναν λογαριασμό (uid στην εγγραφή): στην ίδια συσκευή ο καθένας βλέπει ΜΟΝΟ τους δικούς του
// (ίδια αρχή με τις προσφορές, εύρημα H4). Όσοι δεν ανήκουν σε κανέναν (φτιάχτηκαν χωρίς σύνδεση) τους παίρνει ο πρώτος
// που συνδέεται. Ό,τι έρχεται από τον λογαριασμό είναι μη αξιόπιστο: περνά από το clean().
import { UUID, newId } from './history.js';
import { athensDate } from './dates.js';
import { splitClient } from './calendar.js';

export const STORE = 'ergolav.clients';
export const DELETED = 'ergolav.clients.deleted';   // [{id, at, uid}]: σβησμένοι που δεν έμαθε ακόμα ο λογαριασμός
export const MAX_CLIENTS = 2000;
export const LIMITS = {name: 120, phone: 30, address: 200, area: 120, notes: 1000};
export const MAX_SUGGEST = 5;

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const line = (v, max) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const text = (v, max) => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '';
// Τηλέφωνο: μόνο ψηφία, +, κενά, παύλες, παρενθέσεις (ό,τι άλλο φεύγει).
const phoneOf = v => line(typeof v === 'string' ? v.replace(/[^\d+\s()-]/g, '') : '', LIMITS.phone);
const ms = v => Number.isFinite(v) && v > 0 ? v : null;

/** Καθαρισμένη εγγραφή ή null (χωρίς όνομα ή id δεν υπάρχει πελάτης). Και για ό,τι έρχεται από τον λογαριασμό. */
export function clean(c){
  if(!c || typeof c !== 'object' || typeof c.id !== 'string' || !UUID.test(c.id)) return null;
  const name = line(c.name, LIMITS.name);
  if(!name) return null;
  return {id: c.id, name, phone: phoneOf(c.phone), address: line(c.address, LIMITS.address), area: line(c.area, LIMITS.area),
    notes: text(c.notes, LIMITS.notes), created: ms(c.created) ?? ms(c.updated) ?? 1, updated: ms(c.updated) ?? ms(c.created) ?? 1,
    last_job: ms(c.last_job), uid: typeof c.uid === 'string' && c.uid ? c.uid : null};
}

function stored(){
  try {
    const data = JSON.parse(storage()?.getItem(STORE) || '[]');
    if(!Array.isArray(data)) return [];
    const seen = new Set();
    return data.map(clean).filter(c => c && !seen.has(c.id) && seen.add(c.id));
  } catch { return []; }
}
function write(list){
  try { const s = storage(); if(!s) return false; s.setItem(STORE, JSON.stringify(list.slice(0, MAX_CLIENTS))); return true; }
  catch { return false; }
}

// ── Ποιος βλέπει: ίδια λογική με το setViewer του history.js ──
let viewerOf = null;
/** fn() → userId του συνδεδεμένου ή null. Χωρίς setViewer (χωρίς λογαριασμούς): όλοι οι πελάτες της συσκευής. */
export function setViewer(fn){ viewerOf = typeof fn === 'function' ? fn : null; }
function viewer(){
  if(!viewerOf) return undefined;
  try { const v = viewerOf(); return typeof v === 'string' && v ? v : null; } catch { return null; }
}
const mine = uid => c => uid === undefined || c.uid === uid;

/** Οι πελάτες που βλέπει ο συνδεδεμένος, αλφαβητικά. */
/** Σε ποιον λογαριασμό ανήκει κάθε πελάτης της συσκευής: Map id → uid. Μόνο κωδικοί, για την επιδιόρθωση στο locations.js. */
export const clientOwners = () => new Map(stored().map(c => [c.id, c.uid ?? null]));
export const listClients = () => stored().filter(mine(viewer())).sort((a, b) => a.name.localeCompare(b.name, 'el'));
export const getClient = id => typeof id === 'string' ? listClients().find(c => c.id === id) ?? null : null;

/** Όσοι πελάτες δεν ανήκουν σε κανέναν τους παίρνει ο uid (ο πρώτος που συνδέεται σε αυτή τη συσκευή). */
export function claimUnowned(uid){
  if(!uid) return;
  const list = stored();
  if(list.some(c => !c.uid)) write(list.map(c => c.uid ? c : {...c, uid}));
}

const after = (prev, now) => Number.isFinite(prev) && now <= prev ? prev + 1 : now;

/** Νέος ή ενημέρωση (ίδιο id). Επιστρέφει τον πελάτη ή null (χωρίς όνομα, ή η συσκευή δεν τον κράτησε). */
export function saveClient(input, now = Date.now()){
  const list = stored(), uid = viewer();
  const prev = input?.id ? list.find(c => c.id === input.id && mine(uid)(c)) : null;
  if(input?.id && !prev && list.some(c => c.id === input.id)) return null;      // ποτέ αλλαγή σε πελάτη άλλου λογαριασμού
  const c = clean({...prev, ...input, id: prev?.id ?? newId(), created: prev?.created ?? now,
    updated: after(prev?.updated, now), uid: prev?.uid ?? uid ?? null});
  if(!c) return null;
  return write([c, ...list.filter(x => x.id !== c.id)]) ? c : null;
}

/** Σβήνει από τη συσκευή· ο λογαριασμός το μαθαίνει στον επόμενο συγχρονισμό. Οι προσφορές του μένουν όπως είναι. */
export function deleteClient(id, now = Date.now()){
  const list = stored(), c = list.find(x => x.id === id && mine(viewer())(x));
  if(!c) return false;
  addDeleted([{id, at: after(c.updated, now), uid: c.uid}]);
  return write(list.filter(x => x !== c));
}

// ── Σβησμένοι, για τον συγχρονισμό ──
export function listDeleted(uid){
  try {
    const d = JSON.parse(storage()?.getItem(DELETED) || '[]');
    return Array.isArray(d) ? d.filter(x => x && UUID.test(x.id) && Number.isFinite(x.at) && (uid === undefined || x.uid === uid)) : [];
  } catch { return []; }
}
function writeDeleted(d){ try { const s = storage(); if(!d.length) s?.removeItem(DELETED); else s?.setItem(DELETED, JSON.stringify(d.slice(-2000))); } catch {} }
function addDeleted(items){
  const m = new Map(listDeleted().map(x => [x.id, x]));
  for(const x of items) if(!m.has(x.id) || m.get(x.id).at < x.at) m.set(x.id, x);
  writeDeleted([...m.values()]);
}
/** Ο λογαριασμός τα έμαθε: φεύγουν (μόνο αν δεν ξανασβήστηκαν στο μεταξύ). */
export function clearDeleted(items){
  const done = new Map(items.map(x => [x.id, x.at]));
  writeDeleted(listDeleted().filter(x => !(done.has(x.id) && done.get(x.id) >= x.at)));
}

/** Αλλαγές από τον λογαριασμό του uid: [{id, data, updated, deleted}]. Η νεότερη αλλαγή κερδίζει. */
export function applyRemote(rows, uid){
  const list = stored(), byId = new Map(list.map(c => [c.id, c])), del = new Map(listDeleted().map(x => [x.id, x.at]));
  let applied = 0;
  for(const r of rows){
    if(!r || typeof r.id !== 'string' || !UUID.test(r.id) || !Number.isFinite(r.updated)) continue;
    const local = byId.get(r.id);
    if(local && local.uid && local.uid !== uid) continue;            // ποτέ πάνω σε πελάτη άλλου λογαριασμού
    if(r.updated <= (local ? local.updated : del.get(r.id) ?? -1)) continue;
    if(r.deleted){ if(local){ byId.delete(r.id); applied++; } continue; }
    const c = clean({...(r.data && typeof r.data === 'object' ? r.data : {}), id: r.id, updated: r.updated, uid});
    if(!c) continue;
    byId.set(r.id, c); applied++;
  }
  if(!applied) return {applied, ok: true};
  return {applied, ok: write([...byId.values()])};
}

/** Αποσύνδεση με «σβήσε από τη συσκευή»: φεύγουν ΜΟΝΟ οι πελάτες του uid (χωρίς uid: όλοι). */
export function wipeClients(uid){
  if(!uid){ for(const k of [STORE, DELETED]) try { storage()?.removeItem(k); } catch {} return; }
  const left = stored().filter(c => c.uid !== uid);
  if(left.length) write(left); else try { storage()?.removeItem(STORE); } catch {}
  writeDeleted(listDeleted().filter(x => x.uid !== uid));
}

// ── Αναζήτηση ──
/** Για σύγκριση: μικρά, χωρίς τόνους/διαλυτικά, τελικό σ → σ, χωρίς τελείες. «Γ. Παπαδόπουλος» ~ «γ παπαδοπουλος». */
export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/ς/g, 'σ').replace(/[.,·;]/g, ' ').replace(/\s+/g, ' ').trim();
const digits = s => String(s ?? '').replace(/\D/g, '');

/** Ταιριάζει αν κάθε λέξη της αναζήτησης είναι αρχή κάποιας λέξης του ονόματος (ή, με 3+ ψηφία, μέρος του τηλεφώνου). */
export function matches(c, q){
  const words = norm(q).split(' ').filter(Boolean);
  if(!words.length) return false;
  const name = norm(c.name).split(' ');
  if(words.every(w => name.some(n => n.startsWith(w)))) return true;
  const d = digits(q);
  return d.length >= 3 && d.length === q.replace(/[\s+()-]/g, '').length && digits(c.phone).includes(d);
}

const dateOf = q => q.scheduled_date || athensDate(q.at);
const dmy = s => `${+s.slice(8, 10)}/${+s.slice(5, 7)}/${s.slice(0, 4)}`;
/** Οι προσφορές (και δουλειές) του πελάτη, η πιο πρόσφατη πρώτη: {id, no, date, title, total, status}. */
export function quotesOf(clientId, quotes){
  return quotes.filter(q => q.client_id === clientId)
    .map(q => ({id: q.id, no: q.no, date: dateOf(q), title: q.title, total: q.sum.total, status: q.status, at: q.at}))
    .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
}
/** Η τελευταία δουλειά: η πιο πρόσφατη ως σήμερα (αλλιώς η πιο κοντινή επόμενη). */
export function lastJob(clientId, quotes, today = athensDate()){
  const list = quotesOf(clientId, quotes).filter(q => q.status !== 'lost');
  return list.find(q => q.date <= today) ?? list.at(-1) ?? null;
}
/** Διεύθυνση για εμφάνιση και πλοήγηση: «Αγ. Παρασκευής 12, Χαλάνδρι». */
export const placeOf = c => [c.address, c.area].filter(Boolean).join(', ');

/** Μία γραμμή πρότασης: «Γ. Παπαδόπουλος · Αγ. Παρασκευής 12, Χαλάνδρι · τελευταία δουλειά: <τίτλος>, <ημ/νία>». */
export function suggestionText(c, job){
  return [c.name, placeOf(c), job && `τελευταία δουλειά: ${job.title || 'χωρίς τίτλο'}, ${dmy(job.date)}`].filter(Boolean).join(' · ');
}

/** Προτάσεις για ό,τι γράφει/λέει ο τεχνικός στο «Πελάτης»: ΜΟΝΟ από τους δικούς του πελάτες, έως MAX_SUGGEST. */
export function suggest(input, quotes = [], today = athensDate()){
  const q = splitClient(input).name;
  if(norm(q).length < 2) return [];
  return listClients().filter(c => matches(c, q))
    .map(c => ({client: c, job: lastJob(c.id, quotes, today)}))
    .sort((a, b) => (b.job?.date ?? '').localeCompare(a.job?.date ?? '') || a.client.name.localeCompare(b.client.name, 'el'))
    .slice(0, MAX_SUGGEST)
    .map(x => ({...x, text: suggestionText(x.client, x.job)}));
}

/** Ό,τι μπαίνει στο πεδίο «Πελάτης» όταν πατηθεί μια πρόταση: «Όνομα, περιοχή» (όπως το διαβάζει το ημερολόγιο). */
export const clientField = c => c.area ? `${c.name}, ${c.area}` : c.name;

/**
 * Ποιοι πελάτες έχουν το ίδιο όνομα και δεν ξέρουμε αν είναι ο ίδιος άνθρωπος: η εφαρμογή ρωτά, δεν μαντεύει. [] = δεν χρειάζεται ερώτηση
 * (τον διάλεξε, δεν υπάρχει άλλος, ή τον δείχνει το ίδιο τηλέφωνο ή η ίδια διεύθυνση).
 */
export function sameName({client = '', phone = '', address = '', picked = null, samePhone = false}){
  const n = norm(splitClient(client).name), p = digits(phoneOf(phone)), a = norm(address);
  if(!n || samePhone || (picked && norm(getClient(picked)?.name) === n)) return [];
  const all = listClients().filter(x => norm(x.name) === n && (!p || !x.phone || digits(x.phone) === p));
  return all.some(x => p && digits(x.phone) === p) || (all.length === 1 && a && norm(all[0].address) === a) ? [] : all;
}

/**
 * Η προσφορά αποθηκεύεται: ο πελάτης της. picked = ο πελάτης που διάλεξε από τις προτάσεις (id) ή null.
 * samePhone: ο πελάτης ήρθε από αίτημα· ίδιος με υπάρχοντα ΜΟΝΟ με ίδιο τηλέφωνο, ποτέ μόνο από το όνομα.
 * fresh: ο τεχνικός είπε «είναι άλλος» (sameName, src/clients-ui.js): πάντα νέος πελάτης, και με ίδιο όνομα.
 * Χωρίς επιλογή: ίδιο όνομα (και ίδιο τηλέφωνο, αν γράφτηκαν και τα δύο) με υπάρχοντα → αυτός· αλλιώς νέος πελάτης.
 * Τα νέα τηλέφωνο/διεύθυνση της φόρμας μπαίνουν στην καρτέλα (κενά δεν σβήνουν ό,τι υπάρχει). null = χωρίς όνομα.
 */
export function commitClient({client = '', phone = '', address = '', picked = null, samePhone = false, fresh = false}, now = Date.now()){
  const {name, area} = splitClient(client);
  if(!line(name, LIMITS.name)) return null;
  const p = phoneOf(phone), a = line(address, LIMITS.address);
  let c = picked ? getClient(picked) : null;
  if(c && norm(c.name) !== norm(name)) c = null;                  // άλλαξε το όνομα μετά την επιλογή: άλλος πελάτης
  if(!c && !fresh) c = listClients().find(x => norm(x.name) === norm(name) && (samePhone ? !!p && digits(x.phone) === digits(p) : !p || !x.phone || digits(x.phone) === digits(p))) ?? null;
  // Υπάρχων πελάτης: το όνομα μένει όπως είναι γραμμένο στην καρτέλα (π.χ. με τόνους), ό,τι κι αν γράφτηκε τώρα.
  const patch = {name: c ? c.name : name, ...(area && {area}), ...(p && {phone: p}), ...(a && {address: a}), last_job: now};
  return saveClient(c ? {...c, ...patch} : patch, now);
}

/** Η εγγραφή όπως ανεβαίνει στον πίνακα clients (χωρίς τα τοπικά πεδία). */
export const toRow = (c, userId) => ({id: c.id, user_id: userId, name: c.name, phone: c.phone || null, address: c.address || null,
  area: c.area || null, notes: c.notes || null, created_at: new Date(c.created).toISOString(),
  last_job_at: c.last_job ? new Date(c.last_job).toISOString() : null, updated_at: new Date(c.updated).toISOString(), deleted_at: null});
/** Γραμμή του πίνακα → ό,τι καταλαβαίνει το clean() (μη αξιόπιστο). */
export const fromRow = r => ({name: r?.name, phone: r?.phone ?? '', address: r?.address ?? '', area: r?.area ?? '', notes: r?.notes ?? '',
  created: Date.parse(r?.created_at) || null, last_job: Date.parse(r?.last_job_at) || null});
