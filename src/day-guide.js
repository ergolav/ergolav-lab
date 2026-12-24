// Ο βοηθός του Χάρτη (MAP_ENABLED): μία πρόταση για τη μέρα, και όλη η μέρα δυνατά με ένα πάτημα. Καθαρές συναρτήσεις:
// καμία κλήση σε AI, κανένα αίτημα. Οι δουλειές έρχονται έτοιμες, με σειρά, από το src/day-jobs.js.
const jobs = n => n === 1 ? '1 δουλειά' : `${n} δουλειές`;
/** «09:00» → «στις 9», «13:15» → «στις 13:15», «01:00» → «στη 1». */
export const atTime = t => { const h = +t.slice(0, 2), m = t.slice(3, 5); return `${h === 1 ? 'στη' : 'στις'} ${h}${m === '00' ? '' : ':' + m}`; };
/** Πρόταση με μία τελεία στο τέλος· τίποτα, αν δεν έχει ούτε γράμμα ούτε αριθμό. */
const dot = s => { const t = String(s ?? '').trim(); return /[\p{L}\p{N}]/u.test(t) ? t + (/[.!?;…]$/.test(t) ? '' : '.') : ''; };

/** Μία πρόταση: «Σήμερα έχεις 3 δουλειές. Ξεκινάς στις 9 από Μελίσσια.» when: «Σήμερα», «Αύριο», «Σάββατο 26 Δεκεμβρίου». */
export function daySentence(items, when = 'Σήμερα'){
  if(!items.length) return `${when} δεν έχεις δουλειές.`;
  const first = items.find(i => i.time), n = items.length;
  if(!first) return `${when} έχεις ${jobs(n)}, χωρίς ώρα ακόμα.`;
  return n === 1 ? `${when} έχεις 1 δουλειά, ${atTime(first.time)}${first.area ? `, ${first.area}` : ''}.`
    : `${when} έχεις ${jobs(n)}. Ξεκινάς ${atTime(first.time)}${first.area ? ` από ${first.area}` : ''}.`;
}
/** Όλη η μέρα, για το ηχείο. */
export function dayAloud(items, when = 'Σήμερα'){
  if(items.length < 2) return [daySentence(items, when), ...items.flatMap(i => [dot(i.name), dot(i.title)])].filter(Boolean).join(' ');
  return [`${when} έχεις ${jobs(items.length)}.`, ...items.map((i, k) => [`${k ? k === items.length - 1 ? 'Τελευταία' : 'Μετά' : 'Πρώτη'}${i.time ? `, ${atTime(i.time)}` : ''}${i.area ? `, ${i.area}` : ''}.`, dot(i.name), dot(i.title)].filter(Boolean).join(' '))].join(' ');
}
