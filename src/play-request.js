// Το αίτημα της προεπισκόπησης, κοινό για τις δύο πλευρές. Στην εφαρμογή μένει ΜΟΝΟ στην καρτέλα (sessionStorage), καμία
// κλήση στο δίκτυο. Τα στοιχεία επικοινωνίας είναι σε χωριστό κλειδί: ο τεχνικός τα διαβάζει μόνο με το contactIfPicked.
const REQ = 'ergolav.play.request', CON = 'ergolav.play.contact', OWNER = 'ergolav.play.owner';
const PUBLIC = ['trade', 'jobs', 'text', 'area', 'place', 'floor', 'when', 'hours', 'want', 'budget', 'offers'];
const tab = () => sessionStorage;
const read = (k, store) => { try { return JSON.parse(store().getItem(k)); } catch { return null; } };
const write = (k, v, store) => { try { store().setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

const subs = new Set();
/** f() σε κάθε αλλαγή του αιτήματος, από όποια πλευρά. */
export const onRequest = f => { subs.add(f); return () => subs.delete(f); };
const emit = () => { for(const f of subs) f(); };
// Σύνδεση με άλλη συσκευή, αν υπάρξει: {create(req, contact), patch(αλλαγές), clear()}. Στην εφαρμογή δεν υπάρχει καμία.
let remote = null;
export const link = r => { remote = r; };
/** Ήρθε από την άλλη συσκευή. null = το αίτημα έσβησε. */
export function receive(req, contact = null, store = tab){
  const same = JSON.stringify(readRequest(store)) === JSON.stringify(req) && (!contact || !!read(CON, store));
  if(same) return;
  if(req) write(REQ, req, store); else wipe(store);
  if(contact) write(CON, contact, store);
  emit();
}
/** Το αίτημα ανήκει στον λογαριασμό που το είδε. Αποσύνδεση ή άλλος λογαριασμός στην ίδια καρτέλα: σβήνει, μαζί με τα στοιχεία
 *  του πελάτη. Ό,τι γράφτηκε ΠΡΙΝ από τη σύνδεση το παίρνει ο πρώτος που συνδέεται. Καλείται πριν διαβάσει οποιαδήποτε οθόνη. */
export function ownTab(uid, store = tab){
  let had = '';
  try { had = store().getItem(OWNER) || ''; } catch { return; }
  if(had && had !== (uid || '')){ wipe(store); try { store().removeItem(OWNER); } catch { /* τίποτα */ } emit(); }
  if(uid) try { store().setItem(OWNER, uid); } catch { /* τίποτα */ }
}
/** Φεύγει από τη σελίδα χωρίς να έχει συνδεθεί: αίτημα χωρίς λογαριασμό δεν περιμένει στην καρτέλα τον επόμενο που θα συνδεθεί.
 *  Στη σύνδεση το ownTab έχει ήδη γράψει τον λογαριασμό πριν από το ξαναφόρτωμα, άρα τότε δεν χάνεται. */
export function dropUnowned(store = tab){ try { if(!store().getItem(OWNER)) wipe(store); } catch { /* τίποτα */ } }
function wipe(store){ try { store().removeItem(REQ); store().removeItem(CON); } catch { /* τίποτα */ } }
function patch(change, store){
  if(!write(REQ, {...readRequest(store), ...change}, store)) return false;
  remote?.patch(change);
  emit();
  return true;
}

/** Ό,τι επιτρέπεται να δει τεχνικός πριν τον διαλέξουν. */
export const publicPart = d => Object.fromEntries(PUBLIC.map(k => [k, d[k]]));
export function keepRequest(d, store = tab){
  const contact = {name: d.name.trim(), phone: d.phone.trim(), contact: d.contact};
  const req = {...publicPart(d), reply: null, picked: '', quote: null, at: Date.now()};
  if(!write(CON, contact, store) || !write(REQ, req, store)) return false;
  remote?.create(req, contact);
  emit();
  return true;
}
export function readRequest(store = tab){
  const d = read(REQ, store), q = d?.quote;
  // Μισό ή χαλασμένο αίτημα δεν ανοίγει καθόλου: καλύτερα άδεια οθόνη παρά κολλημένη εφαρμογή.
  return d && typeof d.trade === 'string' && Array.isArray(d.jobs) && Array.isArray(d.hours) && Array.isArray(d.want)
    && (d.picked !== 'me' || (d.reply && typeof d.reply === 'object')) && (!q || (Array.isArray(q.rows) && q.rows.every(x => x && typeof x === 'object') && Number.isFinite(q.total) && d.picked === 'me')) ? d : null;
}
/** Η απάντηση του τεχνικού. Μετά την επιλογή δεν αλλάζει. */
export function setReply(reply, store = tab){ const d = readRequest(store); return !!d && !d.picked && patch({reply}, store); }
/** Ο πελάτης διαλέγει: 'me' ο τεχνικός που απάντησε, αλλιώς παράδειγμα. */
export function setPicked(who, store = tab){ const d = readRequest(store); return !!d && (who !== 'me' || !!d.reply) && patch({picked: who, pickedAt: Date.now()}, store); }
export const contactIfPicked = (store = tab) => readRequest(store)?.picked === 'me' ? read(CON, store) : null;
export function clearRequest(store = tab){ wipe(store); remote?.clear(); emit(); }

/** Πλευρά του τεχνικού: η προσφορά που έγραψε για αυτόν τον πελάτη, αφού τον διάλεξε, μπαίνει στο αίτημα. */
export function syncQuote(quotes, store = tab){
  const d = readRequest(store), c = contactIfPicked(store);
  if(!c?.name || !d.pickedAt || d.quote?.status === 'won') return;
  const q = quotes.find(q => q.client === c.name && q.at >= d.pickedAt);
  if(!q || (d.quote?.id === q.id && d.quote.total === q.sum.total)) return;
  patch({quote: {id: q.id, total: q.sum.total, lab: q.sum.lab, rows: q.rows.map(r => ({name: r.name, mat: r.mat})), status: 'sent'}}, store);
}
/** Πλευρά του πελάτη. */
export function acceptQuote(store = tab){ const d = readRequest(store); return !!d?.quote && patch({quote: {...d.quote, status: 'won'}}, store); }
