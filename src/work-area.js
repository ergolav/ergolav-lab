// Πόλη και βάση του τεχνικού: τις ζητούσε ο χάρτης, που αφαιρέθηκε στις 30/12. Δεν τις διαβάζει πια τίποτα. Όσες είχαν αποθηκευτεί μένουν
// στη συσκευή, και σβήνονται μαζί με τα υπόλοιπα στοιχεία του λογαριασμού (src/device-data.js).
const KEY = 'ergolav.workArea';                 // {[uid ή '']: {city, shop}}
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function all(){ try { const v = JSON.parse(storage()?.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function write(m){ try { const s = storage(); if(Object.keys(m).length) s?.setItem(KEY, JSON.stringify(m)); else s?.removeItem(KEY); } catch {} }
export function wipeWorkArea(uid){ const m = all(); delete m[uid || '']; write(m); }
