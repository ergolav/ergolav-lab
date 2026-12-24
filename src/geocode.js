// Αναζήτηση διεύθυνσης από την εφαρμογή (MAP_ENABLED): ΜΟΝΟ μέσω της Edge Function «geocode» του Supabase
// (supabase/functions/geocode). Κανένας πάροχος και κανένα κλειδί εδώ. Το SUPABASE_URL είναι ήδη στο connect-src.
// Στη function φεύγει ΜΟΝΟ: το κείμενο της διεύθυνσης (οδός, αριθμός, περιοχή, ΤΚ) και, προαιρετικά, ένα στρογγυλεμένο
// κέντρο προτίμησης. ΠΟΤΕ όνομα, τηλέφωνο, σημειώσεις πρόσβασης ή ετικέτα. Κανένα log με αναζήτηση ή θέση.
import { searchable } from './places.js';

export const DEBOUNCE_MS = 400;
export const MIN_CHARS = 3;
export const MAX_CHARS = 200;
// Απόδοση που ζητούν οι όροι του παρόχου (Geoapify, δωρεάν πλάνο) και του OpenStreetMap, κάτω από τα αποτελέσματα.
export const CREDIT_HTML = '<small class="geo-credit">Δεδομένα © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a></small>';

/** Το σώμα του αιτήματος: {q} ή {q, bias:{lat, lng}}. Τίποτα άλλο, ό,τι κι αν δοθεί. */
export function payload(text, bias = null){
  const q = searchable(String(text ?? '').replace(/\s+/g, ' ').trim()).slice(0, MAX_CHARS);
  const ok = bias && Number.isFinite(bias.lat) && Number.isFinite(bias.lng);
  return ok ? {q, bias: {lat: Math.round(bias.lat * 100) / 100, lng: Math.round(bias.lng * 100) / 100}} : {q};
}

// Το μήνυμα για κάθε σφάλμα: η ΠΡΑΓΜΑΤΙΚΗ αιτία. Παλιότερα κάθε αποτυχία του fetch (π.χ. function που δεν υπάρχει
// → 404 χωρίς CORS) έβγαινε «θέλει σήμα», ενώ το κινητό είχε σύνδεση.
export const MESSAGES = {
  not_found: 'Δεν βρέθηκε η διεύθυνση.',
  unavailable: 'Η υπηρεσία δεν απαντά, δοκίμασε ξανά.',
  offline: 'Χωρίς σύνδεση.',
  too_many: 'Πολλές αναζητήσεις σε λίγο χρόνο· δοκίμασε σε ένα λεπτό.',
  signed_out: 'Η αναζήτηση θέλει σύνδεση στον λογαριασμό σου.',
};
export const messageFor = code => MESSAGES[code] || MESSAGES.unavailable;

/** Απόσταση σε χλμ. (κατά προσέγγιση, αρκεί για ταξινόμηση). */
export function km(a, b){
  const rad = d => d * Math.PI / 180, x = rad(b.lng - a.lng) * Math.cos(rad((a.lat + b.lat) / 2)), y = rad(b.lat - a.lat);
  return Math.hypot(x, y) * 6371;
}
/** Τα αποτελέσματα με σειρά απόστασης από την πόλη του τεχνικού (ίδια απόσταση: όπως ήρθαν). */
export function byDistance(results, center){
  if(!center || !Number.isFinite(center.lat)) return results;
  return results.map((r, i) => ({r, i, d: km(center, r)})).sort((a, b) => a.d - b.d || a.i - b.i).map(x => x.r);
}

/**
 * session(): {url, anonKey, token} του συνδεδεμένου ή null. Επιστρέφει search(text, {bias, signal}) → {results, approx}.
 * Σφάλματα (μόνο κωδικοί, βλ. MESSAGES): 'signed_out', 'offline' (το κινητό δεν έχει σύνδεση), 'unavailable' (η υπηρεσία
 * δεν απαντά: δίκτυο/CORS με σύνδεση, 404 χωρίς deploy, 5xx, χωρίς κλειδί παρόχου), 'too_many', και AbortError.
 * online(): έχει σύνδεση το κινητό (navigator.onLine).
 */
export function createGeocoder({session, fetchImpl = (...a) => globalThis.fetch(...a), online = () => globalThis.navigator?.onLine !== false}){
  return {
    async search(text, {bias = null, signal} = {}){
      const body = payload(text, bias);
      if(body.q.length < MIN_CHARS) return {results: [], approx: false};
      const s = await session();
      if(!s?.token) throw new Error('signed_out');
      let res;
      try {
        res = await fetchImpl(`${s.url}/functions/v1/geocode`, {method: 'POST', signal,
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${s.token}`, apikey: s.anonKey}, body: JSON.stringify(body)});
      } catch(e){
        if(e?.name === 'AbortError') throw e;
        // Το fetch απέτυχε: χωρίς σύνδεση ΜΟΝΟ αν το κινητό είναι εκτός δικτύου· αλλιώς η υπηρεσία δεν απάντησε (ή την
        // έκοψε ο browser, π.χ. CORS σε function που δεν υπάρχει).
        throw new Error(online() ? 'unavailable' : 'offline');
      }
      if(res.status === 429) throw new Error('too_many');
      if(res.status === 401) throw new Error('signed_out');
      if(!res.ok) throw new Error('unavailable');
      const data = await res.json().catch(() => null);
      const results = byDistance((Array.isArray(data?.results) ? data.results : []).filter(r => r && typeof r.label === 'string'
        && Number.isFinite(r.lat) && Number.isFinite(r.lng)), bias).slice(0, 5);
      return {results, approx: data?.approx === true};
    },
  };
}

/**
 * Αναζήτηση την ώρα που γράφει: 400 ms μετά το τελευταίο πλήκτρο, από 3 χαρακτήρες, και το προηγούμενο αίτημα
 * ακυρώνεται. onResults(list, {approx, text}) / onError(code). Επιστρέφει {input(text), cancel()}.
 */
export function typeahead({geocoder, bias = () => null, onResults, onError = () => {}, delay = DEBOUNCE_MS,
  timers = {set: (f, ms) => setTimeout(f, ms), clear: id => clearTimeout(id)}}){
  let timer = null, ctrl = null;
  const cancel = () => { if(timer !== null) timers.clear(timer); timer = null; ctrl?.abort(); ctrl = null; };
  return {
    input(text){
      cancel();
      const q = String(text ?? '').trim();
      if(q.length < MIN_CHARS){ onResults([], {approx: false, text: q}); return; }
      timer = timers.set(async () => {
        timer = null;
        const mine = ctrl = new AbortController();
        try {
          const r = await geocoder.search(q, {bias: bias(), signal: mine.signal});
          if(ctrl === mine) r.results.length ? onResults(r.results, {approx: r.approx, text: q}) : (onResults([], {approx: false, text: q}), onError('not_found'));
        } catch(e){
          if(e?.name !== 'AbortError' && ctrl === mine) onError(e?.message || 'failed');
        }
      }, delay);
    },
    cancel,
  };
}
