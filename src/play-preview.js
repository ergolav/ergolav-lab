// Προεπισκόπηση της δημόσιας έκδοσης (/max/?preview=play), μόνο για την ομάδα. Στηρίζεται στην προβολή του pilot και
// αλλάζει μόνο κείμενα, σειρά και εμφάνιση. Καμία κλήση στο δίκτυο και καμία νέα αποθήκευση, εκτός από το «το είδα»
// του καλωσορίσματος στην καρτέλα (sessionStorage).
import { option, helmet, house } from './max-roles.js';
const SEEN = 'ergolav.play.seen';
const seen = () => { try { return sessionStorage.getItem(SEEN) === '1'; } catch { return false; } };
const remember = () => { try { sessionStorage.setItem(SEEN, '1'); } catch { /* ιδιωτική περιήγηση: ξαναφαίνεται */ } };

const steps = [
  ['Πες τη δουλειά', 'Με τη φωνή σου ή γράφοντας, όπως θα την έλεγες στον πελάτη.'],
  ['Έλεγξε τις τιμές', 'Βλέπεις κάθε γραμμή και αλλάζεις ό,τι θέλεις. Εσύ αποφασίζεις.'],
  ['Στείλε το PDF', 'Με το όνομα και το λογότυπό σου. Ο πελάτης υπογράφει στο κινητό σου.']
];

const $ = id => document.getElementById(id);

/** Οι οθόνες πριν από οτιδήποτε άλλο: δουλεύουν και χωρίς λογαριασμό. */
export function mountIntro({show, cta, begin}){
  const screen = (id, html) => {
    const el = document.createElement('section');
    el.id = id; el.className = 'screen'; el.innerHTML = html;
    document.querySelector('main').append(el);
    return el;
  };
  document.documentElement.classList.add('play');
  $('demoBar').textContent = 'Προεπισκόπηση';

  // Πρώτη οθόνη: ποιος είσαι. Ίδιες κάρτες με το εσωτερικό Max, χωρίς το ζωντανό Network.
  const roles = screen('s-roles', `
    <h1 tabindex="-1">Τι θες να κάνεις;</h1>
    <p class="lede">Αλλάζεις επιλογή όποτε θέλεις.</p>
    ${option('playTech', 'Είμαι τεχνικός', 'Φτιάξε προσφορές και οργάνωσε πελάτες και εργασίες.', helmet)}
    ${option('playFind', 'Ψάχνω τεχνικό', 'Βρες τεχνικό για το σπίτι, την πολυκατοικία ή το έργο σου.', house)}`);
  const choose = () => { show('s-roles', 'Επιλογή'); cta(null); roles.querySelector('h1').focus({preventScroll: true}); };
  roles.querySelector('#playTech').onclick = () => {
    if(seen()) return begin();
    show('s-welcome', 'Καλωσόρισες'); cta(null); welcome.querySelector('h1').focus();
  };
  roles.querySelector('#playFind').onclick = () => { status.textContent = ''; show('s-wait', 'Ψάχνω τεχνικό'); cta(null); wait.querySelector('h1').focus(); };

  const welcome = screen('s-welcome', `
    <div class="play-mark" aria-hidden="true"><svg viewBox="0 0 64 56" fill="none"><path d="M32 26 60 40 32 54 4 40z" fill="currentColor" opacity=".3"/><path d="M32 14 60 28 32 42 4 28z" fill="currentColor" opacity=".6"/><path d="M32 2 60 16 32 30 4 16z" fill="currentColor"/></svg></div>
    <h1 tabindex="-1">Πες τη δουλειά.<br>Πάρε την προσφορά.</h1>
    <p class="lede">Το ergolav γράφει την προσφορά σου όσο είσαι ακόμα στον πελάτη.</p>
    <ol class="play-steps">${steps.map(([t, d]) => `<li><div><b>${t}</b><span>${d}</span></div></li>`).join('')}</ol>
    <button class="primary" id="playBegin" type="button">Ξεκίνα</button>
    <p class="play-free">Δωρεάν όσο είμαστε σε δοκιμή. Αργότερα θα έχει συνδρομή.</p>`);
  welcome.querySelector('#playBegin').onclick = () => { remember(); begin(); };

  // Λίστα αναμονής: μόνο η εμφάνιση. Τίποτα δεν αποθηκεύεται ή στέλνεται, και το λέει η ίδια η οθόνη.
  const wait = screen('s-wait', `
    <h1 tabindex="-1">Ψάχνεις τεχνικό;</h1>
    <p class="lede">Δεν έχει ανοίξει ακόμα. Άφησε περιοχή και τηλέφωνο, και σε ειδοποιούμε μόλις ξεκινήσουμε κοντά σου.</p>
    <form novalidate>
      <div class="field"><label for="waitArea">Περιοχή</label><input id="waitArea" autocomplete="off" maxlength="80" placeholder="π.χ. Παγκράτι"></div>
      <div class="field"><label for="waitPhone">Τηλέφωνο</label><input id="waitPhone" type="tel" inputmode="tel" autocomplete="off" maxlength="30"></div>
      <label class="play-check"><input type="checkbox" id="waitOk"><span>Θέλω να με ειδοποιήσετε όταν ανοίξει στην περιοχή μου. Δεν θα χρησιμοποιηθεί για κάτι άλλο.</span></label>
      <button class="primary" type="submit">Ειδοποιήστε με</button>
      <p role="status" class="play-status"></p>
    </form>
    <p class="play-free">Προεπισκόπηση: η φόρμα δεν αποθηκεύει και δεν στέλνει τίποτα.</p>`);
  const form = wait.querySelector('form'), status = wait.querySelector('[role=status]');
  form.oninput = () => { status.textContent = ''; };
  form.onsubmit = e => {
    e.preventDefault();
    const digits = $('waitPhone').value.replace(/\D/g, '');
    if(!$('waitArea').value.trim()){ status.textContent = 'Γράψε την περιοχή σου.'; return $('waitArea').focus(); }
    if(digits.length < 10){ status.textContent = 'Γράψε ένα τηλέφωνο με τουλάχιστον 10 ψηφία.'; return $('waitPhone').focus(); }
    if(!$('waitOk').checked){ status.textContent = 'Χρειαζόμαστε τη συγκατάθεσή σου για να σε ειδοποιήσουμε.'; return $('waitOk').focus(); }
    form.reset();
    status.textContent = 'Εδώ θα εμφανιζόταν η επιβεβαίωση. Δεν κρατήσαμε τα στοιχεία.';
  };

  return {
    pending: () => !seen(),
    choose
  };
}

/** Η αρχική του τεχνικού. */
export function mountPlay({type, choose}){
  // Αρχική: πρώτα η νέα προσφορά με μεγάλο μικρόφωνο, μετά τα υπόλοιπα.
  const start = $('s-start');
  start.querySelector('h1').textContent = 'Τι δουλειά έχεις;';
  start.querySelector('.lede').textContent = 'Πες την όπως θα την έλεγες στον πελάτη.';
  $('micNote').textContent = 'π.χ. «Μία μπαταρία νιπτήρα, εργασία 80 ευρώ»';
  const note = document.createElement('p');
  note.className = 'play-voice';
  note.textContent = 'Η φωνή γίνεται κείμενο από την υπηρεσία του browser. Μην υπαγορεύεις στοιχεία πελάτη.';
  const more = document.createElement('details');
  more.id = 'playClient';
  more.innerHTML = '<summary>Τηλέφωνο, διεύθυνση και μέρα</summary>';
  const micRow = start.querySelector('.mic-wrap');
  micRow.before(more);
  more.append($('clientMore'), $('when'));
  type.textContent = '⌨️ Γράψ’ την αντί να μιλήσεις';
  micRow.after(type, note);
  const nav = document.createElement('h2');
  nav.className = 'play-h2';
  nav.textContent = 'Η δουλειά μου';
  note.after(nav, $('startGrid'));
  $('jobsOpen').textContent = '🧰 Εργασίες και εισπράξεις';
  // Η ανάγνωση φωτογραφίας ζητά προσωπικό κλειδί AI: δεν ταιριάζει σε νέο χρήστη.
  $('photo').parentElement.hidden = true;
  const find = document.createElement('button');
  find.type = 'button'; find.id = 'roleChange'; find.className = 'linkbtn';
  find.textContent = 'Αλλαγή: τεχνικός ή ψάχνω τεχνικό';
  find.onclick = choose;
  start.append(find);
}
