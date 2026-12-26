// Έξοδα του τεχνικού (βενζίνη, εργαλεία, εισφορές), για την εκτίμηση «Κέρδη» μέσα στις Προσφορές (νέα έκδοση, src/play-calendar.js).
// Μένουν ΜΟΝΟ σε αυτή τη συσκευή, ανά λογαριασμό, και δεν μπαίνουν ΠΟΤΕ σε στατιστικά. Ποσά σε λεπτά.
// {id, what, sum, month: 'YYYY-MM', every?, until?}: μία φορά στον month, ή κάθε μήνα από τον month μέχρι ΠΡΙΝ από τον until.
export const KEY = 'ergolav.expenses';                 // {[uid ή '']: [...]}
export const MAX = 500, MAX_SUM = 100_000_000;
const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
let viewerOf = () => '';
export function setViewer(fn){ viewerOf = typeof fn === 'function' ? fn : () => ''; }
const owner = () => { try { return viewerOf() || ''; } catch { return ''; } };
function all(){ try { const v = JSON.parse(storage()?.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function write(m){ try { const s = storage(); if(!s) return false; if(Object.keys(m).length) s.setItem(KEY, JSON.stringify(m)); else s.removeItem(KEY); return true; } catch { return false; } }

function clean(x){
  if(!x || typeof x !== 'object' || !Number.isSafeInteger(x.id) || !Number.isSafeInteger(x.sum) || x.sum <= 0 || x.sum > MAX_SUM || !MONTH.test(x.month)) return null;
  const what = typeof x.what === 'string' ? x.what.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return {id: x.id, what: what || 'Έξοδο', sum: x.sum, month: x.month, ...(x.every === true && {every: true}), ...(x.every === true && MONTH.test(x.until) && {until: x.until})};
}
/** Όλα τα έξοδα του συνδεδεμένου. */
export function listExpenses(){ const v = all()[owner()]; return Array.isArray(v) ? v.map(clean).filter(Boolean) : []; }
/** Γράφει όλη τη λίστα (και για την «Αναίρεση»). false αν δεν αποθηκεύτηκε. */
export function setExpenses(list){
  const m = all(), out = list.map(clean).filter(Boolean);
  if(out.length > MAX) return false;
  if(out.length) m[owner()] = out; else delete m[owner()];
  return write(m);
}
/** Όσα μετράνε σε έναν μήνα. */
export const expensesOf = (list, month) => list.filter(x => x.every ? x.month <= month && !(x.until <= month) : x.month === month);

const add = (list, x) => [...list, {...x, id: list.reduce((n, y) => Math.max(n, y.id), 0) + 1}];
/** Νέα λίστα χωρίς το έξοδο. Αν πληρώνεται κάθε μήνα, σταματά από αυτόν τον μήνα: οι προηγούμενοι μένουν όπως ήταν. */
export function without(list, id, month){
  return list.flatMap(x => x.id !== id ? [x] : x.every && x.month < month ? [{...x, until: month}] : []);
}
/** Νέα λίστα με το έξοδο αλλαγμένο (id) ή καινούργιο. Αλλαγή σε μηνιαίο ισχύει από αυτόν τον μήνα και μετά. */
export function withExpense(list, {id = null, what, sum, every}, month){
  const old = list.find(x => x.id === id), next = {what, sum, month, ...(every && {every: true}), ...(every && old?.until && {until: old.until})};
  if(!old) return add(list, next);
  return old.every && old.month < month ? add(without(list, id, month), next) : list.map(x => x === old ? {...next, id} : x);
}
export function wipeExpenses(uid){ const m = all(); delete m[uid || '']; write(m); }
