// «Οι όροι μου»: πόσο ισχύει η προσφορά, προκαταβολή και μια σημείωση. Ο τεχνικός τους γράφει μία φορά και μπαίνουν σε κάθε νέα προσφορά.
// Μένουν σε αυτή τη συσκευή, ανά λογαριασμό. Μέσα στην προσφορά μπαίνουν ως στιγμιότυπο (q.terms): όποια στάλθηκε δεν αλλάζει από πίσω.
// Χωρίς δικούς του όρους η προσφορά δεν έχει πεδίο terms, και το PDF και η υπογραφή της είναι ακριβώς όπως πριν.
import { esc } from './html.js';

export const KEY = 'ergolav.terms';                // {[uid ή '']: {days, dep, note}}
export const DAYS = [7, 15, 30], DEPOSITS = [0, 30, 50], MAX_NOTE = 200;
export const DEFAULT = {days: 15, dep: 0, note: ''};

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
let viewerOf = () => '';
export function setViewer(fn){ viewerOf = typeof fn === 'function' ? fn : () => ''; }
const owner = () => { try { return viewerOf() || ''; } catch { return ''; } };
function all(){ try { const v = JSON.parse(storage()?.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function write(m){ try { const s = storage(); if(!s) return false; if(Object.keys(m).length) s.setItem(KEY, JSON.stringify(m)); else s.removeItem(KEY); return true; } catch { return false; } }

/** Καθαροί όροι, ή null όταν είναι οι συνηθισμένοι (15 ημέρες, τίποτα άλλο). Και για ό,τι έρχεται από τον λογαριασμό. */
export function cleanTerms(t){
  if(!t || typeof t !== 'object') return null;
  const c = {days: DAYS.includes(t.days) ? t.days : DEFAULT.days, dep: DEPOSITS.includes(t.dep) ? t.dep : DEFAULT.dep,
    note: typeof t.note === 'string' ? t.note.replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE).trim() : ''};
  return Object.keys(DEFAULT).every(k => c[k] === DEFAULT[k]) ? null : c;
}
export const getTerms = () => cleanTerms(all()[owner()]);
/** true αν αποθηκεύτηκαν. */
export function setTerms(t){
  const m = all(), c = cleanTerms(t);
  if(c) m[owner()] = c; else delete m[owner()];
  return write(m);
}
/** Αποσύνδεση με «σβήσε από τη συσκευή»: μόνο του uid. */
export function wipeTerms(uid){ const m = all(); delete m[uid || '']; write(m); }

/** Προκαταβολή σε λεπτά, πάνω στο σύνολο με ΦΠΑ. */
export const depositOf = (terms, total) => Math.round(total * (cleanTerms(terms)?.dep ?? 0) / 100);
/** Η γραμμή κάτω από το «Σύνολο» του PDF ('' χωρίς προκαταβολή). */
export function depositHtml(terms, total, eur){
  const dep = cleanTerms(terms)?.dep;
  return dep ? `<div class="dep"><span>Προκαταβολή ${dep}%</span><span>${eur(depositOf(terms, total))}</span></div>` : '';
}
/** Το κείμενο κάτω κάτω στο PDF. */
export function footHtml(terms){
  const {days, note} = cleanTerms(terms) ?? DEFAULT;
  return `Η προσφορά ισχύει για ${days} ημέρες. Περιλαμβάνει υλικά και εργασία τοποθέτησης.${note ? `<br>${esc(note)}` : ''}`;
}
