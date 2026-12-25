// Χριστουγεννιάτικο λογότυπο μέσα στην εφαρμογή, ως και τις 6/1/2027 (HOLIDAY_LOGO_UNTIL στο src/config.js). Μετά γυρίζει μόνο του το κανονικό.
// Αλλάζουν μόνο: το τετραγωνάκι της κεφαλίδας, το μεγάλο λογότυπο (.lg-logo) και το εικονίδιο της καρτέλας. Τα PDF των πελατών, όχι.
// Τα εικονίδια της αρχικής οθόνης (apple-touch-icon, manifest) μένουν τα κανονικά: το iPhone κρατά όποιο είχε η εφαρμογή όταν προστέθηκε, άρα
// όποιος την έβαζε στις γιορτές θα έμενε με το σκουφί και μετά.
import { HOLIDAY_LOGO_UNTIL } from './config.js';

const MARK = 'icons/holiday-mark.png', TAB = 'icons/icon-192.png';

/** Είναι ακόμα γιορτές; Κενή ή λάθος ημερομηνία: όχι. */
export const isHoliday = (now = Date.now(), until = HOLIDAY_LOGO_UNTIL) => now < Date.parse(until);

/** Ντύνει (ή ξεντύνει) τη σελίδα. Επιστρέφει την εικόνα για το τετραγωνάκι της κεφαλίδας, ή '' όταν πέρασαν οι γιορτές. */
export function dressUp(doc = document, now = Date.now()){
  const on = isHoliday(now), tab = doc.querySelector('link[rel=icon]'), icon = on ? MARK : TAB;
  doc.documentElement.classList.toggle('holiday', on);
  if(tab && tab.getAttribute('href') !== icon) tab.setAttribute('href', icon);
  return on ? MARK : '';
}
