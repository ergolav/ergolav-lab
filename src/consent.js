// Αποδοχή των όρων της δοκιμής: ποιος, πότε και ποια έκδοση των κειμένων (πίνακας legal_acceptances, 20261230000000_legal_acceptances).
// Το κουτάκι τσεκάρεται πριν υπάρξει λογαριασμός: περιμένει στη συσκευή, δένεται με τον λογαριασμό που συνδέεται και στέλνεται μία φορά.
// Ό,τι δεν στάλθηκε (χωρίς σήμα, ή δεν έχει τρέξει η migration) ξαναδοκιμάζεται στο επόμενο άνοιγμα. Την ώρα τη γράφει η βάση.

/** Αλλάζει μαζί με το «Τελευταία αλλαγή» του legal/trial.html (test/consent.test.js). Από τις 2026-12-31 λένε για τα αιτήματα: τη ζητά και η βάση (job_join): τότε το κουτάκι ξαναφαίνεται σε όλους. */
export const VERSION = '2026-12-31';
export const KEY = 'ergolav.trial.accepted';      // {v: έκδοση, uid: '' ώσπου να συνδεθεί, sent}

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
let memory = null;      // χωρίς μνήμη συσκευής: ισχύει ως το κλείσιμο της σελίδας
function read(){
  try { const x = JSON.parse(storage()?.getItem(KEY) || 'null'); if(x && typeof x === 'object') return x; } catch { /* χαλασμένο: σαν να μην υπάρχει */ }
  return memory;
}
function write(x){ memory = x; try { storage()?.setItem(KEY, JSON.stringify(x)); } catch { /* μένει στη μνήμη */ } }

/** Έχει δεχτεί αυτή την έκδοση; uid '' = δεν έχει συνδεθεί ακόμα. Άλλος λογαριασμός στην ίδια συσκευή δέχεται χωριστά. */
export function accepted(uid = ''){ const x = read(); return x?.v === VERSION && (!x.uid || x.uid === uid); }
export function accept(uid = ''){ write({v: VERSION, uid, sent: false}); }

/** Γράφει την αποδοχή στον λογαριασμό. true = γράφτηκε, τώρα ή παλιότερα. Ποτέ σφάλμα. */
export async function record(getDb, uid){
  if(!uid || !accepted(uid)) return false;
  const x = {...read(), uid};
  if(x.sent) return true;
  write(x);
  try {
    const db = await getDb();
    if(db?.userId !== uid) return false;
    const {error} = await db.client.from('legal_acceptances').insert({document: 'trial', version: VERSION});
    if(error && error.code !== '23505') return false;      // 23505: το έχει ήδη, από άλλο κινητό
    if(read()?.uid === uid) write({...x, sent: true});
    return true;
  } catch { return false; }
}
