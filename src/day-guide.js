// Ο βοηθός του Χάρτη (MAP_ENABLED): λέει τη μέρα με έτοιμες προτάσεις, μία δουλειά τη φορά. Καθαρές συναρτήσεις: καμία
// κλήση σε AI, κανένα αίτημα. Οι δουλειές έρχονται έτοιμες, με σειρά και αρίθμηση, από το src/map-section.js.
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const jobs = n => n === 1 ? '1 δουλειά' : `${n} δουλειές`;
export const whereOf = i => i.loc?.area || i.place || '';
/** Πρόταση με μία τελεία στο τέλος· τίποτα, αν δεν έχει ούτε γράμμα ούτε αριθμό. */
const dot = s => { const t = String(s ?? '').trim(); return /[\p{L}\p{N}]/u.test(t) ? t + (/[.!?;…]$/.test(t) ? '' : '.') : ''; };
const at = i => [`στις ${i.time}`, whereOf(i)].filter(Boolean).join(', ');

export function greeting(now = Date.now()){
  const h = +new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Athens', hour: '2-digit', hourCycle: 'h23'}).format(now);
  return h >= 4 && h < 13 ? 'Καλημέρα!' : 'Καλησπέρα!';
}

/** Το μεγαλύτερο κενό ανάμεσα σε ώρες έναρξης, με τουλάχιστον τρεις δουλειές της ίδιας μέρας (αλλιώς null). */
export function biggestGap(items){
  const t = items.filter(i => i.time);
  if(t.length < 3 || new Set(t.map(i => i.day)).size > 1) return null;
  const g = t.slice(1).map((b, i) => ({from: t[i].time, to: b.time, m: mins(b.time) - mins(t[i].time)})).reduce((a, b) => b.m > a.m ? b : a);
  return g.m > 0 ? g : null;
}

/**
 * items: [{n, time, day, name, place, loc, q, pinned}] με τη σειρά. when: «Σήμερα», «Αύριο», … dayName(day): η μέρα με λόγια,
 * για διάστημα με πολλές μέρες. Επιστρέφει βήματα {head, text, next, item?}: εισαγωγή, μία ανά δουλειά, κλείσιμο.
 */
export function daySteps(items, {when = 'Σήμερα', today = true, days = 1, dayName = d => d, now = Date.now()} = {}){
  const head = today ? greeting(now) : when, lead = today ? `${when} ` : '';
  const cap = s => s && s[0].toUpperCase() + s.slice(1);
  if(!items.length) return [{head, text: cap(`${lead}δεν έχεις δουλειές. Βάλε μέρα σε μια προσφορά και θα τη δεις εδώ.`), next: null}];
  const timed = items.filter(i => i.time), off = items.filter(i => !i.pinned).length;
  let text = `${lead}έχεις ${jobs(items.length)}`;
  if(days > 1 && items.length === 1) text += `, ${[dayName(items[0].day), items[0].time && at(items[0])].filter(Boolean).join(' ')}.`;
  else if(days > 1) text += '. Σου τις λέω με τη σειρά.';
  else if(items.length === 1) text += timed.length ? `, ${at(items[0])}.` : ', χωρίς ώρα ακόμα.';
  else if(!timed.length) text += ', χωρίς ώρα ακόμα.';
  else text += timed.length === 1 ? `. Ώρα έχει μόνο η μία, ${at(timed[0])}.` : `. Ξεκινάς ${at(timed[0])}, και η τελευταία${timed.length < items.length ? ' με ώρα' : ''} είναι στις ${timed.at(-1).time}.`;
  if(off) text += items.length === 1 ? ' Δεν έχει θέση στον χάρτη ακόμα.' : off === items.length ? ' Καμία δεν έχει θέση στον χάρτη ακόμα.' : off === 1 ? ' Μία δεν έχει θέση στον χάρτη.' : ` Οι ${off} δεν έχουν θέση στον χάρτη.`;
  const gap = days > 1 ? null : biggestGap(items);
  return [
    {head, text: cap(text), next: items.length === 1 ? 'Δες τη δουλειά' : 'Πάμε στην πρώτη'},
    ...items.map((i, k) => {
      const b = items[k + 1], day = days > 1 ? dayName(i.day) : '';
      const then = !b ? (items.length > 1 ? ' Είναι η τελευταία σου.' : '') : days > 1 && b.day !== i.day ? ` Η επόμενη είναι ${dayName(b.day)}.` : b.time ? ` Η επόμενη είναι ${at(b)}.` : '';
      return {item: i, head: [day, i.time, whereOf(i)].filter(Boolean).join(' · ') || i.name, next: b ? 'Επόμενη' : 'Τέλος',
        text: [dot(i.name), dot(i.q?.title), i.pinned ? '' : 'Δεν έχει θέση στον χάρτη.'].filter(Boolean).join(' ') + then};
    }),
    {head: today ? 'Αυτά για σήμερα!' : 'Αυτά!', text: gap ? `Το μεγαλύτερο κενό σου είναι ανάμεσα στις ${gap.from} και τις ${gap.to}.` : 'Καλή δουλειά!', next: 'Από την αρχή'},
  ];
}
