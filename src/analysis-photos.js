// Φωτογραφίες του έργου μέσα στην ανάλυση εργασιών («Πρόσθεσε φωτογραφία», δίπλα στο «Άλλαξέ το»). Μένουν ΜΟΝΟ στη μνήμη της
// σελίδας και στο PDF: δεν γράφονται στη συσκευή, δεν συγχρονίζονται και δεν μπαίνουν στο στιγμιότυπο (legal/privacy.html).
import { fitImage } from './image.js';
import { esc } from './html.js';

export const MAX_PHOTOS = 12;      // σε όλη την ανάλυση, ώστε να φτιάχνεται το PDF και σε παλιό κινητό

/** Πού ανήκει: ολόκληρη εργασία (section null), ενότητα (item null) ή ένα σημείο της. */
const same = (a, b) => a.task === b.task && (a.section ?? null) === (b.section ?? null) && (a.item ?? null) === (b.item ?? null);

export function createPhotos(fit = fitImage){
  let owner = null, list = [], next = 1, note = null;
  return {
    /** Άλλη προσφορά: οι φωτογραφίες της προηγούμενης φεύγουν από τη μνήμη. */
    use(id){ if(id !== owner){ owner = id; list = []; note = null; } },
    count: () => list.length,
    remove(id){ list = list.filter(p => p.id !== id); note = null; },
    /** Βάζει αρχεία σε ένα σημείο· ό,τι δεν μπήκε το λέει το σημείωμα κάτω από το ίδιο σημείο. */
    async add(files, at){
      const mine = owner, room = MAX_PHOTOS - list.length, take = files.slice(0, Math.max(0, room));
      const ready = [];
      let bad = 0;
      for(const f of take){
        try { const {url, width, height} = await fit(f, {max: 1000, quality: 0.8}); ready.push({url, tall: height > width}); }
        catch { bad++; }
      }
      if(mine !== owner) return false;      // στο μεταξύ άνοιξε άλλη προσφορά
      for(const p of ready) list.push({...p, ...at, id: next++});
      const out = files.length - take.length;
      note = {...at, text: [
        out && `Έως ${MAX_PHOTOS} φωτογραφίες σε κάθε ανάλυση. ${out === 1 ? 'Μία δεν μπήκε' : `${out} δεν μπήκαν`}.`,
        bad && (bad === 1 ? 'Ένα αρχείο δεν άνοιξε ως εικόνα.' : `${bad} αρχεία δεν άνοιξαν ως εικόνες.`),
        ready.length && 'Μένουν μόνο στο PDF. Αν κλείσεις την εφαρμογή πριν το στείλεις, βάλ’ τες ξανά.'].filter(Boolean).join(' ')};
      return true;
    },
    /** Οι φωτογραφίες μιας εργασίας ανά σημείο. Σημείο που άλλαξε ή βγήκε («Άλλαξέ το»): πάνε στην ενότητά του, αλλιώς στην εργασία. */
    place(task, sections){
      const settle = p => {
        const s = sections.find(x => x.key === p.section);
        return {task, section: s ? s.key : null, item: s?.items.some(i => i.id === p.item) ? p.item : null};
      };
      const mine = list.filter(p => p.task === task).map(p => ({p, at: settle(p)}));
      const said = note?.task === task ? settle(note) : null;
      return (section = null, item = null, locked = false) => {
        const at = {task, section, item};
        return strip(mine.filter(x => same(x.at, at)).map(x => x.p), said && same(said, at) ? note.text : '', locked);
      };
    },
  };
}

// Το × και το σημείωμα είναι μόνο για τον τεχνίτη: το data-html2canvas-ignore τα κρατά έξω από το PDF.
function strip(photos, text, locked){
  if(!photos.length && !text) return '';
  return `<div class="an-photos">${photos.map((p, i) => `<figure${p.tall ? ' class="tall"' : ''}><img src="${esc(p.url)}" alt="Φωτογραφία ${i + 1} από το έργο">${
    locked ? '' : `<button type="button" data-photo-del="${p.id}" aria-label="Αφαίρεσε τη φωτογραφία ${i + 1}" data-html2canvas-ignore><span aria-hidden="true">×</span></button>`}</figure>`).join('')}${
    text && !locked ? `<p class="an-photo-note" role="status" data-html2canvas-ignore>${esc(text)}</p>` : ''}</div>`;
}
