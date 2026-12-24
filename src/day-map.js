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

// ── Αφετηρία και zoom χαρτών (καθαρές συναρτήσεις· το src/map-ui.js μόνο τις εφαρμόζει) ──
export const PIN_ZOOM = 17;                           // μία θέση πελάτη: επίπεδο δρόμου

/** Ο χάρτης της μέρας ανοίγει ΑΠΟ ΨΗΛΑ: ποτέ πιο κοντά από μια γειτονιά, ποτέ πιο μακριά από έναν νομό. */
export const OPEN_MAX = 15, OPEN_ONE = 14, OPEN_MIN = 8.5;
/**
 * Το zoom που ανοίγει ο χάρτης με count σημεία. fitZoom: αυτό που τα χωράει ΟΛΑ. null: δεν υπάρχουν σημεία, ή είναι τόσο
 * σκόρπια που θα έπρεπε να φανεί η μισή Ελλάδα.
 */
export function openZoom(count, fitZoom){
  const z = count ? Math.min(count === 1 ? OPEN_ONE : OPEN_MAX, fitZoom) : 0;
  return z >= OPEN_MIN ? z : null;
}
/** Η βάση χωράει στην αρχική εικόνα μαζί με τις δουλειές, εκτός αν είναι τόσο μακριά που πέφτουμε κάτω από το ελάχιστο. */
export const keepBase = bothZoom => bothZoom >= OPEN_MIN;
/** Δεν χωράνε όλες: το κέντρο που δείχνει τις περισσότερες. inside(a, b): το b φαίνεται με κέντρο το a. Ισοπαλία: η πρώτη. */
export function bestCenter(points, inside){
  let best = points[0] ?? null, n = -1;
  for(const p of points){ const k = points.filter(x => inside(p, x)).length; if(k > n){ n = k; best = p; } }
  return best;
}
/**
 * Σημάδι στην άκρη που πέφτει πάνω σε ετικέτα ή κουμπί: γλιστρά κατά μήκος της άκρης, στην πιο κοντινή ελεύθερη θέση.
 * p: {x, y}, boxes: [{left, top, right, bottom}], r: μισό μέγεθος (μαζί με το βελάκι), pad: όρια.
 */
export function slide(p, boxes, w, h, pad, r = 24){
  const hits = q => boxes.some(b => q.x + r > b.left && q.x - r < b.right && q.y + r > b.top && q.y - r < b.bottom);
  if(!hits(p)) return p;
  const side = p.x <= pad.left || p.x >= w - pad.right, tries = [];
  for(const b of boxes){
    for(const y of [b.top - r, b.bottom + r]) tries.push(side ? {x: p.x, y} : {x: p.x < w / 2 ? pad.left : w - pad.right, y});
    if(!side) for(const x of [b.left - r, b.right + r]) tries.push({x, y: p.y});
  }
  const ok = tries.filter(q => q.x >= pad.left && q.x <= w - pad.right && q.y >= pad.top && q.y <= h - pad.bottom && !hits(q));
  return ok.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0] ?? p;
}
/** Σημείο έξω από την εικόνα → πού ακουμπά η ευθεία από το κέντρο στην άκρη (με περιθώριο). null: φαίνεται ήδη. */
export function edgePoint({x, y}, w, h, pad){
  if(x >= pad.left && x <= w - pad.right && y >= pad.top && y <= h - pad.bottom) return null;
  const cx = w / 2, cy = h / 2, dx = x - cx, dy = y - cy;
  const t = Math.min(dx > 0 ? (w - pad.right - cx) / dx : dx < 0 ? (pad.left - cx) / dx : Infinity, dy > 0 ? (h - pad.bottom - cy) / dy : dy < 0 ? (pad.top - cy) / dy : Infinity);
  return {x: Math.round(cx + dx * t), y: Math.round(cy + dy * t)};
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
