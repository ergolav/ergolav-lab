// Υπογραφή/σφραγίδα του τεχνικού (SIGNATURE_ENABLED): ανεβαίνει ΜΙΑ φορά στα «Τα στοιχεία σου» και μπαίνει αυτόματα σε
// κάθε PDF, κάτω αριστερά. Μένει σε αυτή τη συσκευή (localStorage), ανά λογαριασμό: σε κοινό κινητό ο καθένας τη δική του.
export const KEY = 'ergolav.stamp';                // {[uid ή '']: data URL}
export const MAX_CHARS = 120000;                   // ~90 KB εικόνα
const URL_OK = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
let viewerOf = () => '';
export function setViewer(fn){ viewerOf = typeof fn === 'function' ? fn : () => ''; }
const owner = () => { try { return viewerOf() || ''; } catch { return ''; } };
function all(){ try { const v = JSON.parse(storage()?.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }

export const valid = url => typeof url === 'string' && url.length <= MAX_CHARS && URL_OK.test(url);
export function getStamp(){ const v = all()[owner()]; return valid(v) ? v : ''; }
/** '' = αφαίρεση. Επιστρέφει true αν αποθηκεύτηκε. */
export function setStamp(url){
  if(url && !valid(url)) return false;
  const m = all();
  if(url) m[owner()] = url; else delete m[owner()];
  try { const s = storage(); if(!s) return false; if(Object.keys(m).length) s.setItem(KEY, JSON.stringify(m)); else s.removeItem(KEY); return true; }
  catch { return false; }
}
/** Αποσύνδεση με «σβήσε από τη συσκευή»: μόνο του uid. */
export function wipeStamp(uid){
  const m = all();
  delete m[uid || ''];
  try { if(Object.keys(m).length) storage()?.setItem(KEY, JSON.stringify(m)); else storage()?.removeItem(KEY); } catch {}
}
