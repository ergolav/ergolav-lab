// Χάρτης ημέρας (MAP_ENABLED): καθαρές συναρτήσεις, χωρίς DOM και χωρίς τη βιβλιοθήκη του χάρτη (src/map-ui.js).
// - Οι δουλειές της μέρας με τη σειρά του ημερολογίου (ώρα, μετά αριθμός) → αριθμημένες 1, 2, 3.
// - Η τοποθεσία κάθε δουλειάς: η location_id της προσφοράς· αλλιώς η πρώτη τοποθεσία του πελάτη της.
// - Πινέζα μόνο σε 'confirmed' (γεμάτη) και 'auto' (αχνή). 'needs_choice' και 'none' πάνε στις λίστες κάτω από τον χάρτη.
// - Ομαδοποίηση: πινέζες που πέφτουν πιο κοντά από radius pixels γίνονται μία ομάδα (χωρίς νέα εξάρτηση).
import { splitClient } from './calendar.js';
import { PIN, placeText } from './locations.js';
import { MIN_ZOOM } from './cities.js';

/** Η τοποθεσία μιας προσφοράς. getLocation(id), locationsOf(clientId) από το src/locations.js. */
export function locationOf(q, {getLocation, locationsOf}){
  return (q.location_id && getLocation(q.location_id)) || (q.client_id && locationsOf(q.client_id)[0]) || null;
}

/**
 * Οι δουλειές μιας μέρας (ήδη ταξινομημένες, π.χ. byDay(...).get(day)) → {pins, needsChoice, noPlace}.
 * Κάθε στοιχείο: {n, q, loc, time, name, place, faint}. Ο αριθμός n είναι η σειρά ΟΛΩΝ των δουλειών της μέρας,
 * ώστε το «3» στον χάρτη να είναι το 3ο στη λίστα, ακόμα κι αν κάποια πριν δεν έχει θέση.
 */
export function dayPlan(jobs, day, deps){
  const pins = [], needsChoice = [], noPlace = [];
  jobs.forEach((q, i) => {
    const loc = locationOf(q, deps), {name} = splitClient(q.client || '');
    const item = {n: i + 1, q, loc, name: name || 'Χωρίς όνομα πελάτη', place: placeText(loc) || '',
      time: q.scheduled_time && q.scheduled_date === day ? q.scheduled_time : '', faint: loc?.geo_status === 'auto'};
    if(loc && PIN.has(loc.geo_status)) pins.push(item);
    else if(loc?.geo_status === 'needs_choice') needsChoice.push(item);
    else noPlace.push(item);
  });
  return {pins, needsChoice, noPlace};
}

/**
 * Ομάδες πινεζών που πέφτουν η μία πάνω στην άλλη. points: [{x, y, ...}] σε pixels της οθόνης (από τον χάρτη).
 * Άπληστα, με τη σειρά: κάθε σημείο μπαίνει στην πρώτη ομάδα που το κέντρο της απέχει < radius, αλλιώς νέα ομάδα.
 * Επιστρέφει [{x, y, items: [...]}] — x, y το μέσο της ομάδας.
 */
export function clusterPoints(points, radius = 36){
  const groups = [];
  for(const p of points){
    const g = groups.find(g => Math.hypot(g.x - p.x, g.y - p.y) < radius);
    if(g){ g.items.push(p); g.x = g.items.reduce((s, i) => s + i.x, 0) / g.items.length; g.y = g.items.reduce((s, i) => s + i.y, 0) / g.items.length; }
    else groups.push({x: p.x, y: p.y, items: [p]});
  }
  return groups;
}

/** Ετικέτα ομάδας: «1, 3» (ή «1, 3, 4 +2» για πολλές). */
export const groupLabel = items => {
  const ns = items.map(i => i.n).sort((a, b) => a - b);
  return ns.length <= 3 ? ns.join(', ') : `${ns.slice(0, 3).join(', ')} +${ns.length - 3}`;
};

/** Πάνω από τόσα μέτρα ακρίβεια: προτείνουμε διόρθωση με το σταυρόνημα. */
export const GPS_OK_METERS = 30;

// ── Αφετηρία και zoom χαρτών (καθαρές συναρτήσεις· το Leaflet μόνο τις εφαρμόζει) ──
export const PIN_ZOOM = 17;                           // μία θέση πελάτη: επίπεδο δρόμου

/**
 * Πού ανοίγει ένας χάρτης με πινέζες. city: η πόλη του τεχνικού ({lat, lng, zoom}). points: [{lat, lng}].
 * fitZoom(points): το zoom που τις χωράει όλες (από τον χάρτη). Πλησιάζει όσο χρειάζεται, αλλά ΠΟΤΕ πιο μακριά από το
 * zoom της πόλης (και ποτέ κάτω από MIN_ZOOM): αν οι πινέζες δεν χωράνε, μένει στην πόλη.
 */
export function viewFor(city, points, fitZoom){
  const home = {lat: city.lat, lng: city.lng, zoom: Math.max(MIN_ZOOM, city.zoom)};
  if(!points.length) return home;
  const z = Math.min(PIN_ZOOM, points.length === 1 ? PIN_ZOOM - 2 : fitZoom(points));
  if(!(z >= home.zoom)) return home;
  const lats = points.map(p => p.lat), lngs = points.map(p => p.lng);
  return {lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2, zoom: z};
}

/**
 * «Διόρθωση θέσης»: α) η τρέχουσα θέση του πελάτη, zoom 17 · β) αλλιώς το πρώτο αποτέλεσμα της αναζήτησης της διεύθυνσής
 * του (ήδη με σειρά απόστασης από την πόλη), zoom 17 · γ) αλλιώς η πόλη του τεχνικού, στο zoom της πόλης.
 */
export function fixStart({loc = null, first = null, city}){
  if(loc && PIN.has(loc.geo_status) && Number.isFinite(loc.lat)) return {lat: loc.lat, lng: loc.lng, zoom: PIN_ZOOM, from: 'a'};
  if(first && Number.isFinite(first.lat) && Number.isFinite(first.lng)) return {lat: first.lat, lng: first.lng, zoom: PIN_ZOOM, from: 'b'};
  return {lat: city.lat, lng: city.lng, zoom: Math.max(MIN_ZOOM, city.zoom), from: 'c'};
}

/** «Είμαι εδώ τώρα» ΜΟΝΟ σε κινητό: οθόνη αφής (δάχτυλο, όχι ποντίκι) και τοποθεσία στη συσκευή. */
export function canLocateHere(env = globalThis){
  const nav = env.navigator || {};
  const touch = (nav.maxTouchPoints || 0) > 0;
  const coarse = !!env.matchMedia?.('(pointer: coarse)').matches && !env.matchMedia?.('(any-pointer: fine)').matches;
  return touch && coarse && !!nav.geolocation;
}
