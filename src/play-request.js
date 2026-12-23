// Το αίτημα της προεπισκόπησης, κοινό για τις δύο πλευρές. Μένει ΜΟΝΟ στην καρτέλα (sessionStorage), καμία κλήση στο δίκτυο.
// Τα στοιχεία επικοινωνίας είναι σε χωριστό κλειδί: η πλευρά του τεχνικού τα διαβάζει μόνο με το contactIfPicked.
const REQ = 'ergolav.play.request', CON = 'ergolav.play.contact';
const PUBLIC = ['trade', 'jobs', 'text', 'area', 'place', 'floor', 'when', 'hours', 'want', 'budget', 'offers'];
const tab = () => sessionStorage;
const read = (k, store) => { try { return JSON.parse(store().getItem(k)); } catch { return null; } };
const write = (k, v, store) => { try { store().setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

/** Ό,τι επιτρέπεται να δει τεχνικός πριν τον διαλέξουν. */
export const publicPart = d => Object.fromEntries(PUBLIC.map(k => [k, d[k]]));
export function keepRequest(d, store = tab){
  write(CON, {name: d.name.trim(), phone: d.phone.trim(), contact: d.contact}, store);
  return write(REQ, {...publicPart(d), reply: null, picked: '', at: Date.now()}, store);
}
export function readRequest(store = tab){
  const d = read(REQ, store);
  return d && typeof d.trade === 'string' && Array.isArray(d.jobs) && Array.isArray(d.hours) && Array.isArray(d.want) ? d : null;
}
/** Η απάντηση του τεχνικού αυτής της καρτέλας. Μετά την επιλογή δεν αλλάζει. */
export function setReply(reply, store = tab){ const d = readRequest(store); return !!d && !d.picked && write(REQ, {...d, reply}, store); }
/** Ο πελάτης διαλέγει: 'me' ο τεχνικός αυτής της καρτέλας, αλλιώς παράδειγμα. */
export function setPicked(who, store = tab){ const d = readRequest(store); return !!d && (who !== 'me' || !!d.reply) && write(REQ, {...d, picked: who, pickedAt: Date.now()}, store); }
export const contactIfPicked = (store = tab) => readRequest(store)?.picked === 'me' ? read(CON, store) : null;
/** Μόνο για την πλευρά του πελάτη. */
export const ownContact = (store = tab) => read(CON, store);
export function clearRequest(store = tab){ try { store().removeItem(REQ); store().removeItem(CON); } catch { /* τίποτα */ } }
/** Η προσφορά που έγραψε ο τεχνικός για αυτόν τον πελάτη, αφού τον διάλεξε. */
export function quoteFor(quotes, store = tab){
  const d = readRequest(store), c = contactIfPicked(store);
  return c?.name && d.pickedAt ? quotes.find(q => q.client === c.name && q.at >= d.pickedAt) || null : null;
}
