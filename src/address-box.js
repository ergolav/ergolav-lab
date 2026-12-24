// Πεδίο διεύθυνσης με προτάσεις όσο γράφει ο τεχνικός (MAP_ENABLED): στην προσφορά, στο φύλλο «Πού είναι η δουλειά;» και στην
// καρτέλα πελάτη. Οι προτάσεις βοηθούν, δεν μπλοκάρουν ποτέ: χωρίς υπηρεσία, χωρίς σήμα ή χωρίς αποτελέσματα απλώς δεν φαίνονται,
// και το κείμενο μένει όπως γράφτηκε. Στην αναζήτηση φεύγει ΜΟΝΟ το κείμενο της διεύθυνσης (src/geocode.js).
import { typeahead, CREDIT_HTML } from './geocode.js';
import { houseNumber, knownArea } from './places.js';
import { esc } from './html.js';

const PAUSE = 10 * 60e3;
let downUntil = 0;
/** Η υπηρεσία δεν απάντησε πριν λίγο: δεν ξαναρωτάμε σε κάθε γράμμα, και δεν δείχνουμε κουτί αναζήτησης που δεν δουλεύει. */
export const searchDown = (now = Date.now()) => now < downUntil;
export function markSearch(code, now = Date.now()){ if(code === 'unavailable' || code === 'signed_out') downUntil = now + PAUSE; else if(!code) downUntil = 0; }

/** Οδός και αριθμός μιας πρότασης. Έγραψε αριθμό και η πρόταση δεν έχει: μένει ο δικός του. */
export function streetOf(r, typed = ''){
  const n = r.housenumber || houseNumber(typed);
  return r.street ? [r.street, n].filter(Boolean).join(' ') : '';
}
/**
 * Πόσο σίγουρο είναι το σημείο μιας πρότασης: 'confirmed' όταν βρέθηκε ο ίδιος ο αριθμός· 'auto' (κατά προσέγγιση) όταν βρέθηκε μόνο η
 * οδός· 'none' όταν βρέθηκε μόνο η περιοχή: το κέντρο ενός δήμου δεν είναι η πόρτα του πελάτη.
 */
export function pickStatus(r, typed = ''){
  const n = houseNumber(typed), same = (a, b) => a.replace(/\s/g, '').toLowerCase() === b.replace(/\s/g, '').toLowerCase();
  if(!r.street) return 'none';
  return !r.approx && r.housenumber && (!n || same(n, r.housenumber)) ? 'confirmed' : 'auto';
}
/** «Κέντρο» υπάρχει σε κάθε πόλη: τότε κρατάμε την πόλη. */
export const areaOf = r => r.city && r.city !== r.area && (/^κ[εέ]ντρο$/i.test(r.area || '') || !knownArea(r.area) && knownArea(r.city)) ? r.city : r.area || '';
/** Μια πρόταση → ό,τι αποθηκεύεται για τη διεύθυνση. */
export function fromPick(r, typed = ''){
  const geo_status = pickStatus(r, typed), text = splitAddress(typed).address_text, low = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Έγραφε την ίδια την περιοχή («Χαλάν»): δεν είναι οδός.
  const own = r.area && low(r.area).startsWith(low(text)) ? '' : text;
  return {address_text: streetOf(r, typed) || own, area: areaOf(r), postal_code: r.postal_code || '',
    ...(geo_status === 'none' ? {geo_status, lat: null, lng: null} : {geo_status, lat: r.lat, lng: r.lng})};
}
/** Κείμενο που έγραψε, χωρίς πρόταση: «Ολύμπου 15, Κυψέλη» → οδός και περιοχή χωριστά, αν η περιοχή είναι γνωστή. */
export function splitAddress(text){
  const t = String(text ?? '').replace(/\s+/g, ' ').trim(), i = t.lastIndexOf(','), tail = i < 0 ? '' : t.slice(i + 1).trim();
  if(!tail || !knownArea(tail, true)) return {address_text: t, area: '', postal_code: ''};
  const tk = tail.match(/(?:^| )(\d{3} ?\d{2})$/) ?? tail.match(/^(\d{3} ?\d{2}) /);
  return {address_text: t.slice(0, i).trim(), area: tk ? tail.replace(tk[1], '').trim() : tail, postal_code: tk ? tk[1].replace(' ', '') : ''};
}

/**
 * input: το πεδίο. box: η λίστα από κάτω. query(): τι ψάχνουμε (αν δεν είναι μόνο το πεδίο). onPick(πεδία, r): διάλεξε. Το πεδίο
 * γράφει «οδός αριθμός, περιοχή». picked(): τα πεδία της πρότασης, όσο το κείμενο δεν άλλαξε από τότε, αλλιώς null.
 */
export function mountAddressBox({input, box, geocoder, bias, query = () => input.value, show = f => [f.address_text, f.area].filter(Boolean).join(', '), onPick = () => {}, online = () => true}){
  let got = null, text = '';
  const hide = () => { box.hidden = true; box.innerHTML = ''; };
  const ta = geocoder ? typeahead({geocoder, bias,
    onResults(list, {approx} = {}){
      if(list.length) markSearch(null);
      if(document.activeElement !== input && !box.contains(document.activeElement)) return hide();
      const typed = input.value;
      box.innerHTML = list.map((r, i) => `<button type="button" class="sug" role="option" data-r="${i}"><b>${esc(streetOf(r, typed) || r.area || r.label)}</b><small>${esc([r.street ? r.area : '', r.city && r.city !== r.area ? r.city : '', r.postal_code].filter(Boolean).join(', '))}${pickStatus({...r, approx}, typed) === 'confirmed' ? '' : ' · περίπου'}</small></button>`).join('') + (list.length ? CREDIT_HTML : '');
      box.hidden = !list.length;
      box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
        const r = {...list[+b.dataset.r], approx};
        ta.cancel(); got = fromPick(r, input.value); input.value = text = show(got); hide(); onPick(got, r);
      });
    },
    onError(code){ markSearch(code); hide(); },
  }) : null;
  input.addEventListener('input', () => {
    if(input.value !== text) got = null;
    hide();      // οι προτάσεις ήταν για το προηγούμενο κείμενο
    if(!ta || searchDown() || !online()){ ta?.cancel(); return hide(); }
    if(!input.value.trim()){ ta.cancel(); return hide(); }
    ta.input(query());
  });
  box.addEventListener('pointerdown', e => e.preventDefault());      // το πάτημα «πιάνει» πριν κρυφτεί η λίστα
  input.addEventListener('blur', () => setTimeout(() => { if(!box.contains(document.activeElement)) hide(); }, 150));
  return {picked: () => got && input.value === text ? got : null, clear(){ ta?.cancel(); got = null; text = ''; hide(); }};
}
