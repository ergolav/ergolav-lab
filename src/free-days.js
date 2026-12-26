// «Βρες μου κενό»: οι επόμενες μέρες χωρίς δουλειά. Καθαρές συναρτήσεις, ημερομηνίες «YYYY-MM-DD» (βλ. dates.js).
import { addDays, weekday } from './dates.js';
import { byDay } from './calendar.js';

const pad = n => String(n).padStart(2, '0');
/** Κυριακή του Πάσχα (Ορθόδοξο), 1900–2099: Ιουλιανό ημερολόγιο + 13 μέρες. */
export function easter(y){
  const d = (19 * (y % 19) + 15) % 30, e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7, k = d + e + 114;
  return addDays(`${y}-${pad(Math.floor(k / 31))}-${pad(k % 31 + 1)}`, 13);
}
const years = new Map();
/** Οι αργίες ενός έτους: ημερομηνία → όνομα. */
export function holidays(y){
  if(!years.has(y)){
    const p = easter(y);
    years.set(y, new Map([[`${y}-01-01`, 'Πρωτοχρονιά'], [`${y}-01-06`, 'Θεοφάνεια'], [addDays(p, -48), 'Καθαρά Δευτέρα'], [`${y}-03-25`, '25η Μαρτίου'], [addDays(p, -2), 'Μεγάλη Παρασκευή'], [p, 'Πάσχα'],
      [addDays(p, 1), 'Δευτέρα του Πάσχα'], [`${y}-05-01`, 'Πρωτομαγιά'], [addDays(p, 50), 'Αγίου Πνεύματος'], [`${y}-08-15`, 'Δεκαπενταύγουστος'], [`${y}-10-28`, '28η Οκτωβρίου'], [`${y}-12-25`, 'Χριστούγεννα'], [`${y}-12-26`, 'Σύναξη της Θεοτόκου']]));
  }
  return years.get(y);
}
export const isOff = d => weekday(d) === 6 || holidays(+d.slice(0, 4)).has(d);

const AHEAD = 120;
/** Οι n επόμενες μέρες χωρίς καμία δουλειά, από αύριο. Πολυήμερη δουλειά πιάνει όλες τις μέρες της, χαμένη καμία. off: και Κυριακές και αργίες. */
export function freeDays(quotes, today, n, {off = false} = {}){
  const from = addDays(today, 1), taken = byDay(quotes.filter(q => q.status !== 'lost'), from, addDays(today, AHEAD)), out = [];
  for(let i = 0, d = from; i < AHEAD && out.length < n; i++, d = addDays(d, 1)) if(!taken.has(d) && (off || !isOff(d))) out.push(d);
  return out;
}
