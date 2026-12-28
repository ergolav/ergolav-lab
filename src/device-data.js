// Ό,τι κρατά η συσκευή για έναν λογαριασμό όσο ο συγχρονισμός είναι κλειστός (QUOTES_SYNC_ENABLED): υπάρχει ΜΟΝΟ εδώ. Στην αποσύνδεση ο
// τεχνικός διαλέγει αν θα μείνει ή θα σβηστεί (src/account-ui.js). Ποτέ δεν σβήνεται μόνο του, και ποτέ κάτι άλλου λογαριασμού.
// Δεν κοιτά διακόπτες: το /app/ και το /max/ έχουν κοινή μνήμη, άρα «όλα τα δικά μου» σημαίνει και από τα δύο.
import { listQuotes, owners, listBackups } from './history.js';
import { wipeLocalQuotes } from './sync.js';
import { wipeSettings, deviceOwner, DEVICE_OWNER } from './settings-sync.js';
import { listClients, wipeClients } from './clients.js';
import { wipeLocations } from './locations.js';
import { wipeWorkArea } from './work-area.js';
import { wipeStamp } from './stamp.js';
import { forgetClientSync } from './clients-sync.js';
import { forgetLocationSync } from './locations-sync.js';
import { listExpenses, wipeExpenses } from './expenses.js';

const COUNTER = 'ergolav.quoteNo', LINKS = 'ergolav.play.links', PROFILE = ['ergolav.profile', 'ergolav.account.profileSynced', 'ergolav.account.pendingUpload'];
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const del = k => { try { storage()?.removeItem(k); } catch { /* τίποτα */ } };
const keys = () => { const s = storage(), out = []; for(let i = 0; s && i < s.length; i++) out.push(s.key(i)); return out; };

/** Τι έχει ο συνδεδεμένος σε αυτή τη συσκευή, με λόγια: «12 προσφορές, 5 πελάτες, έξοδα». '' αν δεν έχει τίποτα δικό του. */
export function localData(){
  const n = (k, one, many) => k ? `${k} ${k === 1 ? one : many}` : '';
  return [n(listQuotes().length, 'προσφορά', 'προσφορές'), n(listClients().length, 'πελάτης', 'πελάτες'), listExpenses().length && 'έξοδα'].filter(Boolean).join(', ');
}

/** Σβήνει από τη συσκευή όλα τα δεδομένα του uid. Ο αριθμός της επόμενης προσφοράς μένει: αλλιώς η επόμενη θα έπαιρνε αριθμό που έχει ήδη σταλεί σε πελάτη. */
export function eraseLocal(uid){
  if(!uid) return false;
  const others = Object.values(owners()).some(o => o && o !== uid), no = (() => { try { return storage()?.getItem(COUNTER) ?? null; } catch { return null; } })();
  wipeLocalQuotes(uid); wipeClients(uid); wipeLocations(uid); wipeWorkArea(uid); wipeStamp(uid); wipeExpenses(uid); forgetClientSync(uid); forgetLocationSync(uid);
  try { const all = JSON.parse(storage()?.getItem(LINKS)) || {}; delete all[uid]; Object.keys(all).length ? storage().setItem(LINKS, JSON.stringify(all)) : del(LINKS); } catch { del(LINKS); }
  // Εργασίες, αποστολές και σημειώσεις του Max έχουν τον λογαριασμό μέσα στο κλειδί.
  for(const k of keys()) if(k?.startsWith('ergolav.') && k.includes(uid)) del(k);
  // Τα αντίγραφα της μετάπτωσης έχουν τις προσφορές όλων, μαζί με τους πελάτες τους.
  for(const k of listBackups()) del(k);
  // Τιμές, κανόνες και λογότυπα είναι κοινά στη συσκευή: αν δουλεύει εδώ και άλλος, μένουν. Τα στοιχεία επιχείρησης είναι του τελευταίου που συνδέθηκε.
  if(others) PROFILE.forEach(del);
  else { wipeSettings(); if(!deviceOwner() || deviceOwner() === uid) del(DEVICE_OWNER); }
  if(no !== null) try { storage().setItem(COUNTER, no); } catch { /* τίποτα */ }
  return true;
}
