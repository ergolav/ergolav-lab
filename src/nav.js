// Πλοήγηση: ΕΝΑΣ σύνδεσμος Google Maps (όχι Google Maps API, κανένα κλειδί, τίποτα δεν στέλνεται από την εφαρμογή).
// Στο κινητό ανοίγει την εφαρμογή χαρτών αν υπάρχει. Με θέση (lat/lng, MAP_ENABLED): ο προορισμός είναι οι
// συντεταγμένες· χωρίς θέση (MAP_ENABLED κλειστό): το κείμενο της διεύθυνσης, όπως πριν.
const BASE = 'https://www.google.com/maps/dir/?api=1&destination=';
const ok = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** Σύνδεσμος για συντεταγμένες (null χωρίς έγκυρη θέση). 6 δεκαδικά ≈ 10 εκ. */
export function navUrlAt(lat, lng){
  return ok(lat, lng) ? `${BASE}${lat.toFixed(6)},${lng.toFixed(6)}` : null;
}
/**
 * Πολλές στάσεις με τη σειρά, από εκεί που είναι ο τεχνικός. Όρια της Google (Maps URLs, 24/12/2026): έως 3 ενδιάμεσες σε κινητό και
 * 9 αλλού, 2.048 χαρακτήρες. stops: κείμενα («lat,lng» ή «οδός αριθμός, περιοχή»). → {url, n}: n = πόσες χώρεσαν (null: κάτω από 2).
 */
export const STOPS_MOBILE = 4, STOPS_OTHER = 10, MAX_URL = 2048;
export function navUrlStops(stops, max = STOPS_MOBILE){
  const make = list => BASE + encodeURIComponent(list.at(-1)) + '&waypoints=' + list.slice(0, -1).map(encodeURIComponent).join('%7C') + '&travelmode=driving';
  for(let n = Math.min(stops.length, max); n >= 2; n--){ const url = make(stops.slice(0, n)); if(url.length <= MAX_URL) return {url, n}; }
  return null;
}
/** Σύνδεσμος για κείμενο διεύθυνσης (null χωρίς διεύθυνση). */
export function navUrlText(address){
  const a = String(address ?? '').replace(/\s+/g, ' ').trim();
  return a ? BASE + encodeURIComponent(a) : null;
}
