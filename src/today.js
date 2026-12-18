// «Σήμερα» (CLIENTS_ENABLED): οι σημερινές δουλειές από το ημερολόγιο, με διεύθυνση και πλοήγηση. Καθαρές συναρτήσεις.
// «Σήμερα» = η μέρα στην Ελλάδα (src/dates.js), όποια ζώνη ώρας κι αν έχει το κινητό. Πλοήγηση με απλούς συνδέσμους
// (Google Maps, Waze): κανένα API, κανένα κλειδί, τίποτα δεν στέλνεται από την εφαρμογή.
import { today as athensToday } from './dates.js';
import { byDay } from './calendar.js';

/** Οι δουλειές της μέρας: όσες έχουν σήμερα μέσα στις μέρες τους (και οι πολυήμερες), εκτός από τις «Χάθηκε».
 *  Σειρά: όπως στο ημερολόγιο (πρώτα με ώρα, μετά κατά αριθμό). */
export function todayJobs(quotes, now = Date.now()){
  const d = athensToday(now);
  return (byDay(quotes.filter(q => q.status !== 'lost'), d, d).get(d) || []);
}

/** Σύνδεσμοι πλοήγησης για μια διεύθυνση (null χωρίς διεύθυνση). */
export function navLinks(address){
  const a = String(address ?? '').replace(/\s+/g, ' ').trim();
  if(!a) return null;
  const q = encodeURIComponent(a);
  return {google: `https://www.google.com/maps/dir/?api=1&destination=${q}`, waze: `https://waze.com/ul?q=${q}&navigate=yes`};
}
