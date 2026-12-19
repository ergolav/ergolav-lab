// Πλοήγηση: ΕΝΑΣ σύνδεσμος Google Maps (όχι Google Maps API, κανένα κλειδί, τίποτα δεν στέλνεται από την εφαρμογή).
// Στο κινητό ανοίγει την εφαρμογή χαρτών αν υπάρχει. Με θέση (lat/lng, MAP_ENABLED): ο προορισμός είναι οι
// συντεταγμένες· χωρίς θέση (MAP_ENABLED κλειστό): το κείμενο της διεύθυνσης, όπως πριν.
const BASE = 'https://www.google.com/maps/dir/?api=1&destination=';
const ok = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** Σύνδεσμος για συντεταγμένες (null χωρίς έγκυρη θέση). 6 δεκαδικά ≈ 10 εκ. */
export function navUrlAt(lat, lng){
  return ok(lat, lng) ? `${BASE}${lat.toFixed(6)},${lng.toFixed(6)}` : null;
}
/** Σύνδεσμος για κείμενο διεύθυνσης (null χωρίς διεύθυνση). */
export function navUrlText(address){
  const a = String(address ?? '').replace(/\s+/g, ' ').trim();
  return a ? BASE + encodeURIComponent(a) : null;
}
