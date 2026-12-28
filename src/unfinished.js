// Η προσφορά που γράφεται τώρα: κρατιέται στη συσκευή μέχρι να βγει το PDF, ώστε να μη χαθεί αν κλείσει η εφαρμογή (το κινητό την κλείνει και
// μόνο του στο παρασκήνιο) ή μπει νέα έκδοση. Μία ανά λογαριασμό, με τον λογαριασμό μέσα στο κλειδί: το σβήσιμο στην αποσύνδεση
// (src/device-data.js) παίρνει κάθε κλειδί που τον γράφει. Δεν φεύγει ποτέ από τη συσκευή.
export const WORK = 'ergolav.work.', KEEP_MS = 7 * 864e5, MAX_CHARS = 400_000;
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const key = uid => WORK + (uid || 'local');
const text = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
// Ό,τι ξαναφτιάχνεται από το κείμενο (τύποι του καταλόγου) δεν γράφεται.
const BUILT = new Set(['options', 'pick', 'choose']);

/** Μία γραμμή όπως είναι τώρα στην οθόνη, χωρίς όσα ξαναφτιάχνονται. */
export const packLine = l => Object.fromEntries(Object.entries(l).filter(([k, v]) => !BUILT.has(k) && typeof v !== 'function' && v !== undefined));
/** Η γραμμή του κειμένου (base) με ό,τι είχε αλλάξει ο τεχνικός (saved). */
export function unpackLine(base, saved){
  for(const k of Object.keys(base)) if(!BUILT.has(k) && !(k in saved)) delete base[k];
  return Object.assign(base, saved);
}

/** true αν γράφτηκε. Κενό κείμενο: τίποτα δεν αλλάζει. */
export function saveWork(uid, w, now = Date.now()){
  if(!w || !text(w.text, 20000).trim()) return false;
  try { const v = JSON.stringify({...w, at: now}); if(v.length > MAX_CHARS) return false; storage().setItem(key(uid), v); return true; } catch { return false; }
}
/** Η μισή προσφορά του uid ή null. Παλιότερη από 7 ημέρες ή χαλασμένη: σβήνεται. */
export function readWork(uid, now = Date.now()){
  let raw = null; try { raw = storage()?.getItem(key(uid)) ?? null; } catch { return null; }
  if(raw === null) return null;
  let v = null; try { v = JSON.parse(raw); } catch { /* χαλασμένη */ }
  if(!v || typeof v !== 'object' || !text(v.text, 20000).trim() || !(now - v.at < KEEP_MS)){ dropWork(uid); return null; }
  const lines = Array.isArray(v.lines) && v.lines.every(l => l && typeof l === 'object' && typeof l.id === 'string' && Number.isInteger(l.n0)) && Array.isArray(v.ids) ? v.lines : null;
  return {at: v.at, text: text(v.text, 20000), client: text(v.client, 200), phone: text(v.phone, 30), address: text(v.address, 200), screen: v.screen === 's-lines' ? 's-lines' : 's-listen',
    lines, ids: lines ? v.ids.map(String) : [], labor: v.labor && typeof v.labor === 'object' ? v.labor : null};
}
export function dropWork(uid){ try { storage()?.removeItem(key(uid)); } catch { /* τίποτα */ } }
