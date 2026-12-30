// Υπογραφή πελάτη (SIGNATURE_ENABLED, μόνο Pro/Max): ο πελάτης υπογράφει με το δάχτυλο στο κινητό του τεχνικού και η
// υπογραφή μπαίνει στην προσφορά και στο PDF («Αποδοχή»). Μαζί κρατάμε το αποτύπωμα (SHA-256) του περιεχομένου της
// προσφοράς τη στιγμή της υπογραφής: αν αλλάξει οτιδήποτε μετά (γραμμές, ποσά, ΦΠΑ, τίτλος, πελάτης), η υπογραφή
// σημειώνεται «άκυρη – η προσφορά άλλαξε» και ΔΕΝ μπαίνει στο PDF μέχρι να ξαναϋπογράψει.
// Καθαρές συναρτήσεις (χωρίς DOM)· το πεδίο υπογραφής είναι στο src/signature-ui.js.
import { sha256 } from './sha256.js';
import { esc } from './html.js';
import { cleanTerms } from './terms.js';

export const MAX_PNG = 40000;            // χαρακτήρες του data URL (~30 KB εικόνα)· και στη βάση (check)
export const MAX_NAME = 120;
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const HEX64 = /^[0-9a-f]{64}$/;

/** Το περιεχόμενο που «υπογράφεται»: ό,τι βλέπει ο πελάτης στην προσφορά (όχι η ώρα του PDF, η κατάσταση ή η ημερομηνία
 *  της δουλειάς). Σταθερή σειρά πεδίων, ώστε ίδιο περιεχόμενο = ίδιο αποτύπωμα σε κάθε κινητό.
 *  Οι όροι του τεχνικού μπαίνουν μόνο αν υπάρχουν: όσες υπογράφηκαν πριν από αυτούς μένουν έγκυρες. */
export function contentOf(q){
  const t = cleanTerms(q.terms);
  return JSON.stringify([q.no, q.title ?? '', q.client ?? '', q.vatRate,
    (q.rows || []).map(r => [r.name, r.qty, r.unit, r.mat]),
    [q.sum?.mat, q.sum?.lab, q.sum?.net, q.sum?.vat, q.sum?.total], ...(t ? [[t.days, t.dep, t.note]] : [])]);
}
export const hashQuote = q => sha256(contentOf(q));

/** Καθαρισμένη υπογραφή ή null (ποτέ μισή). Και για ό,τι έρχεται από τον λογαριασμό. */
export function cleanSignature(s){
  if(!s || typeof s !== 'object') return null;
  const name = typeof s.name === 'string' ? s.name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '';
  if(!name || typeof s.png !== 'string' || s.png.length > MAX_PNG || !PNG.test(s.png)) return null;
  if(!Number.isFinite(s.at) || s.at <= 0 || typeof s.hash !== 'string' || !HEX64.test(s.hash)) return null;
  return {png: s.png, name, at: s.at, hash: s.hash};
}

/** Αρκεί για υπογραφή; strokes: [[{x, y}…]…] σε px οθόνης. Τελείες, πατήματα και μια μικρή γραμμή δεν είναι υπογραφή· μια μονογραφή είναι. */
export function looksSigned(strokes){
  const pts = (strokes || []).flat();
  if(pts.length < 2) return false;
  const ink = strokes.reduce((sum, s) => sum + s.reduce((n, p, i) => n + (i ? Math.hypot(p.x - s[i - 1].x, p.y - s[i - 1].y) : 0), 0), 0);
  const span = k => { const v = pts.map(p => p[k]); return Math.max(...v) - Math.min(...v); };
  return ink >= 80 && span('x') >= 20 && span('y') >= 8;
}

/** Νέα υπογραφή για αυτή την προσφορά, ή {error}. */
export function makeSignature(q, {png, name}, now = Date.now()){
  const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if(!n) return {error: 'Γράψε το ονοματεπώνυμο του πελάτη.'};
  if(typeof png !== 'string' || !PNG.test(png)) return {error: 'Ο πελάτης δεν έχει υπογράψει ακόμα.'};
  if(png.length > MAX_PNG) return {error: 'Η υπογραφή βγήκε πολύ μεγάλη. Πάτα «Καθαρισμός» και υπόγραψε ξανά.'};
  return {signature: {png, name: n.slice(0, MAX_NAME), at: now, hash: hashQuote(q)}};
}

/** null (χωρίς υπογραφή), 'valid', ή 'changed' (η προσφορά άλλαξε μετά την υπογραφή). */
export function signatureState(q){
  const s = cleanSignature(q?.signature);
  if(!s) return null;
  return s.hash === hashQuote(q) ? 'valid' : 'changed';
}

const when = ms => new Date(ms).toLocaleString('el-GR', {timeZone: 'Europe/Athens', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
/** «18/12/2026, 14:05» (ώρα Ελλάδας). */
export const signedWhen = ms => when(ms);

/** Η ενότητα «Αποδοχή» του PDF: μόνο με έγκυρη υπογραφή (αλλιώς ''). */
export function acceptanceHtml(q, eur){
  if(signatureState(q) !== 'valid') return '';
  const s = q.signature;
  return `<div class="accept">
      <h3>Αποδοχή</h3>
      <p>Αποδέχομαι την προσφορά #${q.no}, σύνολο ${esc(eur(q.sum.total))}.</p>
      <img class="sig" src="${esc(s.png)}" alt="Υπογραφή πελάτη">
      <div class="sig-who"><b>${esc(s.name)}</b><span>${esc(when(s.at))}</span></div>
    </div>`;
}

/** Η πρόταση πάνω από το πεδίο υπογραφής. */
export const acceptText = (q, eur) => `Αποδέχομαι την προσφορά #${q.no}, σύνολο ${eur(q.sum.total)}`;
