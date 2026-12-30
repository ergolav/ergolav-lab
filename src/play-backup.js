// «Αντίγραφο σε PDF» της νέας έκδοσης: όλες οι προσφορές σε ένα αρχείο, που κατεβαίνει στο κινητό ή στον υπολογιστή. Τίποτα δεν φεύγει από τη
// συσκευή και δεν υπάρχει επαναφορά: είναι για να τις έχει ο τεχνικός, όχι για να τις ξαναδιαβάσει η εφαρμογή (απόφαση nikos, 30/12).
import { makeBook, download } from './share.js';
import { esc } from './html.js';

export const FILE = 'ergolav-prosfores.pdf', SHOWN = 3;
const KEY = 'ergolav.backup.';      // + uid: πότε κατέβηκε τελευταία φορά. Με τον λογαριασμό στο κλειδί, το σβήσιμο στην αποσύνδεση το παίρνει.
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;

/** Πόσες προσφορές και πόσοι πελάτες. Χωρίς καρτέλα μετρά το όνομα· χωρίς όνομα δεν μετρά. */
export const counts = quotes => [n(quotes.length, 'προσφορά', 'προσφορές'), n(new Set(quotes.map(q => q.client_id || q.client.trim().toLowerCase()).filter(Boolean)).size, 'πελάτης', 'πελάτες')];
/** Με τη σειρά του αριθμού, η πρώτη πρώτη. */
export const inOrder = quotes => [...quotes].sort((a, b) => a.no - b.no || a.at - b.at);

/** quotes(): του συνδεδεμένου. paper(q): το PDF της ως HTML. uid(): λογαριασμός ή null. home(): αρχική. */
export function mountBackup({show, cta, quotes, paper, uid, home}){
  const S = document.createElement('section');
  S.id = 's-backup'; S.className = 'screen';
  document.querySelector('main').append(S);
  let run = 0, url = '';
  const here = () => S.classList.contains('on');
  const last = () => { try { return +localStorage.getItem(KEY + (uid() || 'local')) || 0; } catch { return 0; } };
  const status = html => { S.querySelector('.bk-say').innerHTML = html; };
  const label = 'Κράτα αντίγραφο';

  function open(){
    run++;
    const all = inOrder(quotes()), [a, b] = counts(all), at = last();
    S.innerHTML = `<h1>Αντίγραφο σε PDF</h1><p class="lede">Όλες οι προσφορές σου σε ένα αρχείο, στο κινητό ή στον υπολογιστή σου.</p>
      <div class="card"><div class="bk-row"><span>Θα μπουν στο PDF</span><b>${a}<br>${b}</b></div><div class="bk-row"><span>Τελευταίο αντίγραφο</span><b class="bk-last">${at ? new Date(at).toLocaleDateString('el-GR') : 'Κανένα ακόμα'}</b></div></div>
      <div class="bk-say" role="status"></div>
      <div class="notice">Το αρχείο έχει στοιχεία πελατών. Κράτα το κάπου που μπαίνεις μόνο εσύ.</div>
      ${all.length ? `<h2 class="qe-h2">Τι έχει μέσα</h2>${all.slice(0, SHOWN).map(q => `<div class="pdf">${paper(q)}</div>`).join('')}${all.length > SHOWN ? `<p class="bk-more">Και άλλες ${all.length - SHOWN}.</p>` : ''}` : ''}`;
    show('s-backup', 'Αντίγραφο');
    ready(all.length);
  }
  const ready = some => cta(label, save, !some, some ? '' : 'Δεν έχεις ακόμα προσφορές.');

  async function save(){
    const mine = ++run, who = uid(), all = inOrder(quotes()), alive = () => mine === run && here() && uid() === who;
    status('');
    try {
      const file = await makeBook(all.length, i => { const el = document.createElement('div'); el.className = 'pdf'; el.innerHTML = paper(all[i]); return el; }, FILE,
        i => { if(!alive()) return false; cta(`Ετοιμάζω το PDF… ${i + 1} από ${all.length}`, null, true); return true; });
      if(!file || !alive()) return;
      download(file);
      try { localStorage.setItem(KEY + (who || 'local'), String(Date.now())); } catch { /* μόνο η ημερομηνία χάνεται */ }
      URL.revokeObjectURL(url); url = URL.createObjectURL(file);
      S.querySelector('.bk-last').textContent = 'Μόλις τώρα';
      status(`<p>Κατέβηκε το ${esc(FILE)}. Θα το βρεις στις «Λήψεις».</p><a href="${url}" download="${esc(FILE)}">Δεν κατέβηκε; Πάτα εδώ</a>`);
      ready(true);
    } catch(e) {
      if(!alive()) return;
      status(`<p class="bad">${esc(e.message || 'Δεν έγινε το PDF.')}</p>`);
      cta('Δοκίμασε ξανά', save);
    }
  }
  return {open, back(){ if(!here()) return false; run++; URL.revokeObjectURL(url); url = ''; home(); return true; }};
}
