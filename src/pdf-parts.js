// Κομμάτια του PDF της προσφοράς, ως καθαρές συναρτήσεις (για τα τεστ): «Προς», στοιχεία του τεχνικού, υπογραφές.
// Το τηλέφωνο του ΤΕΧΝΙΚΟΥ μπαίνει ΜΟΝΟ στην κεφαλίδα· του ΠΕΛΑΤΗ ΜΟΝΟ στο «Προς» (test/pdf-parts.test.js).
import { esc } from './html.js';
import { splitClient } from './calendar.js';

/** Πρώτο γράμμα κεφαλαίο σε κάθε λέξη («γιώργος παπαδόπουλος» → «Γιώργος Παπαδόπουλος»). Τα υπόλοιπα όπως γράφτηκαν. */
export const titleCase = s => String(s ?? '').replace(/\s+/g, ' ').trim()
  .split(' ').map(w => w ? w[0].toLocaleUpperCase('el-GR') + w.slice(1) : w).join(' ');

/**
 * «Προς»: όνομα, διεύθυνση και περιοχή (και τηλέφωνο πελάτη, αν γράφτηκε). client: ο πελάτης της προσφοράς (ή null),
 * location: η τοποθεσία της (LOCATIONS_ENABLED, ή null). Χωρίς κανένα στοιχείο: «—».
 */
export function recipient(q, {client = null, location = null} = {}){
  const {name, area} = splitClient(q.client || '');
  const who = name || client?.name || '';
  const street = location?.address_text || q.client_address || client?.address || '';
  const place = location?.area || area || client?.area || '';
  const addr = [street, place, location?.postal_code].filter(Boolean).join(', ');
  const phone = q.client_phone || '';
  return {name: who, address: addr, phone};
}
export function recipientHtml(q, ctx){
  const r = recipient(q, ctx);
  if(!r.name && !r.address) return 'Προς: —';
  return `Προς: <b>${esc(r.name || 'Πελάτης')}</b>${r.address ? `<span class="to-addr">${esc(r.address)}</span>` : ''}` +
    `${r.phone ? `<span class="to-phone">Τηλ. πελάτη ${esc(r.phone)}</span>` : ''}`;
}

/** Στοιχεία επικοινωνίας του τεχνικού στην κεφαλίδα (ΜΟΝΟ από το προφίλ του). */
export const techContact = profile => profile?.phone ? `Τηλ. ${profile.phone}` : '';

/**
 * Κάτω μέρος: αριστερά η υπογραφή/σφραγίδα του τεχνικού (από το προφίλ, σε κάθε PDF), δεξιά η υπογραφή του πελάτη
 * (προαιρετική: acceptance = το acceptanceHtml, '' αν δεν υπάρχει/είναι άκυρη). Τίποτα αν δεν υπάρχει κανένα.
 */
export function signsHtml({stamp = '', techName = '', acceptance = ''}){
  if(!stamp && !acceptance) return '';
  return `<div class="pdf-signs"><div class="pdf-sign-tech">${stamp ? `<img class="stamp" src="${esc(stamp)}" alt="Υπογραφή τεχνικού">
    <div class="sig-who"><b>${esc(techName)}</b><span>Ο τεχνικός</span></div>` : ''}</div><div class="pdf-sign-client">${acceptance}</div></div>`;
}
