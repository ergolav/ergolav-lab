// Διόρθωση και αντιγραφή αποθηκευμένης προσφοράς. Η αποθηκευμένη κρατά μόνο ό,τι γράφει το PDF (όνομα, ποσότητα, ΣΥΝΟΛΟ γραμμής), όχι το
// είδος του καταλόγου ή την τιμή μονάδας: δουλεύουμε πάνω στις ίδιες τις γραμμές της. Καθαρές συναρτήσεις· η οθόνη είναι στο play-quotes.js.
export const MAX_QTY = 100000;
const round3 = n => Math.round(n * 1000) / 1000;

/** Πρόχειρο αντίγραφο για την οθόνη. qty0/mat0: όπως ήταν, ώστε το «+» και μετά «−» να γυρίζει ακριβώς στο ίδιο ποσό. */
export const draftOf = q => ({vatRate: q.vatRate, lab: q.sum.lab, rows: q.rows.map(r => ({name: r.name, unit: r.unit, qty: r.qty, qty0: r.qty, mat0: r.mat}))});
export const matOf = r => r.qty === r.qty0 ? r.mat0 : Math.round(r.mat0 * r.qty / r.qty0);
/** Ένα πάνω ή ένα κάτω. Στο 1 και κάτω δεν κατεβαίνει άλλο: εκεί η οθόνη δείχνει «Αφαίρεση». */
export const stepQty = (qty, by) => { const n = round3(qty + by); return n > 0 && n <= MAX_QTY ? n : qty; };
export const rowsOf = d => d.rows.map(r => ({name: r.name, qty: r.qty, unit: r.unit, mat: matOf(r)}));
export function sumsOf(d){
  const mat = d.rows.reduce((s, r) => s + matOf(r), 0), net = mat + d.lab, vat = Math.round(net * d.vatRate / 100);
  return {mat, lab: d.lab, net, vat, total: net + vat};
}
const content = q => JSON.stringify([q.rows.map(r => [r.name, r.qty, r.unit, r.mat]), q.sum.lab, q.vatRate]);
/** Ίδιες γραμμές, ίδια εργασία, ίδιος ΦΠΑ; */
export const sameContent = (a, b) => content(a) === content(b);
export const changed = (q, d) => content(q) !== content({rows: rowsOf(d), sum: {lab: d.lab}, vatRate: d.vatRate});

/** Η ίδια προσφορά, διορθωμένη: ίδιο id, αριθμός, πελάτης, μέρα και όροι. Ξαναγίνεται «Πρόχειρη» μέχρι να ξανασταλεί, εκτός αν έχει κλειστεί.
 *  Η υπογραφή μένει μαζί: το αποτύπωμά της δεν ταιριάζει πια, άρα φαίνεται «άκυρη» και δεν μπαίνει στο PDF (src/signature.js). */
export const edited = (q, d, {at, profile}) => ({...q, at, profile, rows: rowsOf(d), sum: sumsOf(d), status: q.status === 'won' ? 'won' : 'draft'});

/** Νέα προσφορά για άλλον πελάτη: μόνο η δουλειά και οι τιμές. Τίποτα από τον παλιό πελάτη, τη μέρα του ή την υπογραφή του. */
export const copied = (q, d, {id, no, at, client, profile, terms = null}) => ({id, no, at, title: q.title, client, rows: rowsOf(d), sum: sumsOf(d), vatRate: d.vatRate, profile,
  ...(terms && {terms}), scheduled_date: null, scheduled_time: null, duration_days: q.duration_days ?? 1, status: 'draft'});
