// Οι δουλειές μιας μέρας για τον Χάρτη (MAP_ENABLED): καθαρές συναρτήσεις, σε ώρα Ελλάδας. Τα τεστ: test/day-jobs.test.js.
import { today as athensToday, addDays, weekday, isDate, TZ } from './dates.js';
import { byDay, splitClient } from './calendar.js';
import { PIN } from './locations.js';
import { locationOf } from './day-map.js';
import { mapText } from './places.js';

const SHORT = ['Δευ', 'Τρί', 'Τετ', 'Πέμ', 'Παρ', 'Σάβ', 'Κυρ'];
const GRACE = 60;      // λεπτά μετά την ώρα της που μια δουλειά μετράει ακόμα ως «επόμενη»
const real = quotes => quotes.filter(q => q.status !== 'lost');
export const jobsText = n => n === 1 ? '1 δουλειά' : `${n} δουλειές`;

/** «Σήμερα», «Αύριο», «Σάβ 26». */
export function dayName(day, now = Date.now()){
  const t = athensToday(now);
  return day === t ? 'Σήμερα' : day === addDays(t, 1) ? 'Αύριο' : `${SHORT[weekday(day)]} ${+day.slice(8)}`;
}
/** Επτά μέρες από σήμερα, με πόσες δουλειές έχει η καθεμία. */
export function dayTabs(quotes, now = Date.now()){
  const from = athensToday(now), map = byDay(real(quotes), from, addDays(from, 6));
  return Array.from({length: 7}, (_, i) => { const day = addDays(from, i); return {day, name: dayName(day, now), n: map.get(day)?.length ?? 0}; });
}
/** Η πρώτη μέρα ΜΕΤΑ από αυτήν που έχει δουλειά (έως έναν χρόνο), ή null. */
export function nextBusyDay(quotes, day){
  return [...byDay(real(quotes), addDays(day, 1), addDays(day, 366)).keys()].sort()[0] ?? null;
}

/**
 * Οι δουλειές της μέρας, όλες μαζί και με τη σειρά της ώρας: κι όσες δεν έχουν θέση ή διεύθυνση.
 * address: ό,τι μπορεί να φύγει στην πλοήγηση (src/places.js), ή ''. area: μόνο για την οθόνη, όπως γράφτηκε.
 */
export function dayItems(quotes, day, {getLocation, locationsOf, getClient = () => null}){
  return (byDay(real(quotes), day, day).get(day) ?? []).map((q, i) => {
    const loc = locationOf(q, {getLocation, locationsOf}), {name, area} = splitClient(q.client || ''), c = q.client_id ? getClient(q.client_id) : null;
    const street = loc ? loc.address_text : (q.client_address || c?.address || ''), where = loc?.area || c?.area || area;
    return {n: i + 1, q, day, loc, client_id: q.client_id ?? loc?.client_id ?? null, name: name || 'Χωρίς όνομα πελάτη', title: String(q.title || '').trim(),
      time: q.scheduled_time && q.scheduled_date === day ? q.scheduled_time : '', area: where, address: mapText(street, where),
      pinned: !!loc && PIN.has(loc.geo_status), faint: loc?.geo_status === 'auto', phone: String(q.client_phone || c?.phone || '').trim(), notes: loc?.access_notes || ''};
  });
}

const minutes = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
/** Η ώρα στην Ελλάδα, σε λεπτά από τα μεσάνυχτα. */
export function clock(now = Date.now()){
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(now).map(x => [x.type, x.value]));
  return +p.hour * 60 + +p.minute;
}
/**
 * Ποια είναι η επόμενη: σήμερα, η πρώτη που η ώρα της δεν έχει περάσει πάνω από μία ώρα (όσες δεν έχουν ώρα δεν περνάνε ποτέ)·
 * άλλη μέρα, η πρώτη της. Έχουν περάσει όλες: η τελευταία, με past.
 */
export function nextJob(items, day, now = Date.now()){
  if(!items.length) return {item: null, past: false};
  if(day !== athensToday(now)) return {item: items[0], past: false};
  const t = clock(now), item = items.find(i => !i.time || minutes(i.time) + GRACE >= t);
  return item ? {item, past: false} : {item: items.at(-1), past: true};
}

/**
 * «Όλη η μέρα στο Google Maps»: οι στάσεις με τη σειρά, από την επόμενη δουλειά και μετά (όσες πέρασαν δεν ξαναστέλνονται). Ίδια
 * στάση δύο φορές στη σειρά μετράει μία. → {stops: [{to, show}], missing: χωρίς διεύθυνση, rest: έχουν περάσει κάποιες}
 */
export function dayRoute(items, day, now = Date.now()){
  const {item, past} = nextJob(items, day, now);
  if(!item || past) return {stops: [], missing: 0, rest: false};
  const from = items.indexOf(item), left = items.slice(from), stops = [];
  for(const i of left){
    const to = i.pinned ? `${i.loc.lat.toFixed(6)},${i.loc.lng.toFixed(6)}` : i.address;
    if(to && stops.at(-1)?.to !== to) stops.push({to, show: i.address || 'σημείο στον χάρτη', about: i.faint});
  }
  return {stops, missing: left.filter(i => !i.pinned && !i.address).length, rest: from > 0};
}
/** Κλεισμένες δουλειές που δεν έχουν μέρα ακόμα, η παλιότερη πρώτη. */
export const withoutDay = quotes => quotes.filter(q => q.status === 'won' && !q.scheduled_date).sort((a, b) => a.no - b.no);

/** Πάνω στον χάρτη: «3 δουλειές σήμερα · 1 χωρίς θέση». */
export function mapLabel(items, day, now = Date.now()){
  const name = dayName(day, now), off = items.filter(i => !i.pinned).length;
  return `${jobsText(items.length)}${name === 'Σήμερα' || name === 'Αύριο' ? ' ' + name.toLowerCase() : ' · ' + name}${off ? ` · ${off} χωρίς θέση` : ''}`;
}
export { isDate };
