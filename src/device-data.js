// Ό,τι κρατά η συσκευή για έναν λογαριασμό όσο ο συγχρονισμός είναι κλειστός (QUOTES_SYNC_ENABLED): υπάρχει ΜΟΝΟ εδώ. Στην αποσύνδεση ο
// τεχνικός διαλέγει αν θα μείνει ή θα σβηστεί (src/account-ui.js). Ποτέ δεν σβήνεται μόνο του, και ποτέ κάτι άλλου λογαριασμού.
// Δεν κοιτά διακόπτες: το /app/ και το /max/ έχουν κοινή μνήμη, άρα «όλα τα δικά μου» σημαίνει και από τα δύο.
import { owners, listBackups } from './history.js';
import { wipeLocalQuotes } from './sync.js';
import { wipeSettings, DEVICE_OWNER, KEPT, NOBODY, STATE as SETTINGS_STATE, oversized } from './settings-sync.js';
import { wipeClients } from './clients.js';
import { wipeLocations } from './locations.js';
import { wipeWorkArea } from './work-area.js';
import { wipeStamp } from './stamp.js';
import { wipeTerms } from './terms.js';
import { forgetClientSync } from './clients-sync.js';
import { forgetLocationSync } from './locations-sync.js';
import { wipeExpenses } from './expenses.js';
import { PROFILE, LOGOS, PROFILE_BACKUP } from './profile.js';
import { QUOTE_ANALYSES } from './allaxe-store.js';

const COUNTER = 'ergolav.quoteNo', LINKS = 'ergolav.play.links', OWNERS = 'ergolav.sync.owners', BY_UID = ['ergolav.expenses', 'ergolav.stamp', 'ergolav.terms', 'ergolav.workArea', LINKS, 'ergolav.sync.quotes', 'ergolav.sync.clients', 'ergolav.sync.locations'];
const OF_PROFILE = [PROFILE, 'ergolav.account.profileSynced', 'ergolav.account.pendingUpload'], SECRET = ['ergolav.apiKey', 'ergolav.anthropicKey'], QUEUE = 'ergolav.missingQueue';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const raw = k => { try { return storage()?.getItem(k) ?? null; } catch { return null; } };
const del = k => { try { storage()?.removeItem(k); } catch { /* τίποτα */ } };
const put = (k, v) => { try { storage()?.setItem(k, v); } catch { /* το βλέπει ο έλεγχος στο τέλος */ } };
const keys = () => { const s = storage(), out = []; for(let i = 0; s && i < s.length; i++) out.push(s.key(i)); return out; };
const json = k => { try { return JSON.parse(raw(k)); } catch { return null; } };
const list = k => { const v = json(k); return Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []; };
const map = k => { const v = json(k); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };

/** Οι άλλοι λογαριασμοί που έχουν κάτι εδώ: όχι μόνο προσφορές, αλλά και πελάτες, τοποθεσίες, έξοδα, σφραγίδα, έδρα ή σημειώσεις. */
export function sharedWith(uid){
  const all = [...Object.values(owners()), ...['ergolav.clients', 'ergolav.locations'].flatMap(k => list(k).map(x => x.uid)), ...BY_UID.flatMap(k => Object.keys(map(k))),
    ...keys().filter(k => k?.startsWith('ergolav.')).map(k => k.match(UUID)?.[0]), raw(DEVICE_OWNER)];
  return [...new Set(all.filter(x => x && UUID.test(x) && x !== uid))];
}

/** Μένουν κάποια κοινά (τιμές, υλικά, ρυθμίσεις) μετά το σβήσιμο; Όχι όταν ξέρουμε ότι είναι του uid. */
export const staysShared = uid => sharedWith(uid).length > 0 && raw(DEVICE_OWNER) !== uid;

/** Τι έχει ο uid σε αυτή τη συσκευή, με λόγια: «12 προσφορές, 5 πελάτες, έξοδα». '' αν δεν έχει τίποτα δικό του. Με το uid και όχι με το ποιος
 *  «βλέπει» τώρα: το /app/ δεν δείχνει πελάτες, άρα εκεί κανείς δεν τους έχει ξεχωρίσει. */
export function localData(uid){
  if(!uid) return '';
  const o = owners(), n = (k, one, many) => k ? `${k} ${k === 1 ? one : many}` : '';
  return [n(list('ergolav.quotes').filter(q => o[q.id] === uid).length, 'προσφορά', 'προσφορές'), n(list('ergolav.clients').filter(c => c.uid === uid).length, 'πελάτης', 'πελάτες'),
    map('ergolav.expenses')[uid]?.length && 'έξοδα', map('ergolav.stamp')[uid] && 'σφραγίδα', map('ergolav.terms')[uid] && 'όροι προσφοράς', map('ergolav.workArea')[uid]?.shop && 'διεύθυνση βάσης',
    keys().some(k => k?.startsWith('ergolav.max.') && k.includes(uid)) && 'σημειώσεις εργασιών', !staysShared(uid) && Object.keys(map('ergolav.prices')).length && 'δικές σου τιμές'].filter(Boolean).join(', ');
}

/** Με ανοιχτό συγχρονισμό: ό,τι ΔΕΝ ανεβαίνει στον λογαριασμό, με λόγια. '' = όλα είναι και εκεί. */
export function deviceOnly(uid){
  if(!uid) return '';
  // Τοποθεσία που ξαναφτιάχνεται μόνη της από τη διεύθυνση του πελάτη δεν χάνεται. Χάνονται η θέση, οι σημειώσεις και οι έξτρα διευθύνσεις.
  const at = new Map(list('ergolav.clients').map(c => [c.id, c.address || ''])), place = l => l.uid === uid && (l.lat != null || l.access_notes || (l.address_text || '') !== (at.get(l.client_id) ?? ''));
  return [list('ergolav.locations').some(place) && 'οι διευθύνσεις με τις σημειώσεις πρόσβασης', map('ergolav.expenses')[uid]?.length && 'τα έξοδα', map('ergolav.stamp')[uid] && 'η σφραγίδα', map('ergolav.terms')[uid] && 'οι όροι σου', map('ergolav.workArea')[uid]?.shop && 'η διεύθυνση της βάσης σου',
    keys().some(k => k?.startsWith('ergolav.max.') && k.includes(uid)) && 'οι σημειώσεις εργασιών', keys().includes('ergolav.work.' + uid) && 'η προσφορά που έχεις στη μέση', oversized(uid) && 'μια πολύ μεγάλη ανάλυση'].filter(Boolean).join(', ');
}

/** Σβήνει από τη συσκευή τα δεδομένα του uid και ελέγχει ότι έφυγαν. false = κάτι έμεινε, και πρέπει να το πούμε.
 *  Ο αριθμός της επόμενης προσφοράς μένει: αλλιώς η επόμενη θα έπαιρνε αριθμό που έχει ήδη σταλεί σε πελάτη. */
export function eraseLocal(uid){
  if(!uid || !storage()) return false;
  // Χαλασμένος κατάλογος «ποια προσφορά είναι ποιανού»: δεν μαντεύουμε, και δεν λέμε ότι σβήστηκαν.
  const torn = raw(OWNERS) !== null && !json(OWNERS), shared = sharedWith(uid).length > 0, no = raw(COUNTER), o = owners(), quotes = list('ergolav.quotes'), mine = quotes.filter(q => o[q.id] === uid), rest = quotes.filter(q => !mine.includes(q)), me = map(PROFILE);
  wipeLocalQuotes(uid); wipeClients(uid); wipeLocations(uid); wipeWorkArea(uid); wipeStamp(uid); wipeTerms(uid); wipeExpenses(uid); forgetClientSync(uid); forgetLocationSync(uid);
  const links = map(LINKS); delete links[uid]; Object.keys(links).length ? put(LINKS, JSON.stringify(links)) : del(LINKS);
  // Εργασίες, αποστολές και σημειώσεις του Max έχουν τον λογαριασμό μέσα στο κλειδί· οι ειδοποιήσεις, μέσα στην τιμή.
  for(const k of keys()) if(k?.startsWith('ergolav.') && k.includes(uid)) del(k);
  if(raw('ergolav.push')?.includes(uid)) del('ergolav.push');
  // Τα αντίγραφα της μετάπτωσης έχουν τις προσφορές όλων, μαζί με τους πελάτες τους.
  for(const k of listBackups()) del(k);
  SECRET.forEach(del);
  const state = map(SETTINGS_STATE); if(state[uid]){ delete state[uid]; Object.keys(state).length ? put(SETTINGS_STATE, JSON.stringify(state)) : del(SETTINGS_STATE); }
  let kept = true;
  // Δικές του με όνομα (DEVICE_OWNER): φεύγουν και σε κοινή συσκευή. Του άλλου είναι στην άκρη, με το δικό του όνομα.
  if(raw(DEVICE_OWNER) === uid){ wipeSettings(); del(DEVICE_OWNER); }
  if(!shared){ wipeSettings(); del(DEVICE_OWNER); del(QUEUE); for(const k of keys()) if(k?.startsWith(KEPT) && !k.startsWith(KEPT + NOBODY + '.')) del(k); }      // όσα δεν ξέρουμε ποιανού είναι μένουν
  else {
    // Δουλεύει εδώ και άλλος: τιμές, δικά τους υλικά, ρυθμίσεις και παλιά λογότυπα δεν γράφουν ποιανού είναι, άρα μένουν και το λέμε (erasedShared). Φεύγουν τα στοιχεία επιχείρησης (είναι του τελευταίου που
    // συνδέθηκε), τα αντίγραφά τους, και τα λογότυπα και οι αναλύσεις που δεν χρειάζεται καμία προσφορά άλλου.
    const used = new Set(rest.map(q => q.profile?.logo)), logos = map(LOGOS), docs = map(QUOTE_ANALYSES), nos = new Set(rest.map(q => q.no));
    for(const id of [me.logo, ...mine.map(q => q.profile?.logo)]) if(id && !used.has(id)) delete logos[id];
    for(const q of mine) if(!nos.has(q.no)) delete docs[q.no];
    if(raw(LOGOS) !== null) Object.keys(logos).length ? put(LOGOS, JSON.stringify(logos)) : del(LOGOS);
    if(raw(QUOTE_ANALYSES) !== null) Object.keys(docs).length ? put(QUOTE_ANALYSES, JSON.stringify(docs)) : del(QUOTE_ANALYSES);
    for(const k of keys()) if(k?.startsWith(PROFILE_BACKUP)){
      let p = null; try { p = JSON.parse(map(k).profile); } catch { /* χαλασμένο: φεύγει */ }
      if(!p || (me.name && p.name === me.name) || (me.phone && p.phone === me.phone)) del(k);
      else {      // αντίγραφο άλλου: κρατά μόνο το δικό του λογότυπο
        const b = map(k); let all = {}; try { all = JSON.parse(b.logos) || {}; } catch { /* κανένα */ }
        put(k, JSON.stringify({...b, logos: JSON.stringify(all[p.logo] ? {[p.logo]: all[p.logo]} : {})}));
        if(me.logo && me.logo !== p.logo && raw(k).includes(me.logo)) kept = false;
      }
    }
    // Γράφτηκαν στ' αλήθεια;
    if((me.logo && !used.has(me.logo) && map(LOGOS)[me.logo]) || mine.some(q => (q.profile?.logo && !used.has(q.profile.logo) && map(LOGOS)[q.profile.logo]) || (!nos.has(q.no) && map(QUOTE_ANALYSES)[q.no]))) kept = false;
    OF_PROFILE.forEach(del);
    if(raw(DEVICE_OWNER) === uid) del(DEVICE_OWNER);
  }
  if(no !== null) put(COUNTER, no);
  const ids = new Set(mine.map(q => q.id));
  return kept && !torn && !list('ergolav.quotes').some(q => ids.has(q.id)) && !keys().some(k => k?.startsWith('ergolav.') && (k + raw(k)).includes(uid));
}
