// Προεπισκόπηση της δημόσιας έκδοσης (/max/?preview=play), μόνο για την ομάδα. Στηρίζεται στην προβολή του pilot και
// αλλάζει μόνο κείμενα, σειρά και εμφάνιση. Καμία κλήση στο δίκτυο και καμία νέα αποθήκευση, εκτός από το «το είδα»
// του καλωσορίσματος στην καρτέλα (sessionStorage).
import { mountFind } from './play-find.js';
import { mountJobsNear } from './play-jobs.js';
import { readRequest, onRequest, syncQuote, dropUnowned } from './play-request.js';
export { ownTab, dropUnowned } from './play-request.js';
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
function screen(id, html){
  const el = document.createElement('section');
  el.id = id; el.className = 'screen'; el.innerHTML = html;
  document.querySelector('main').append(el);
  return el;
}

/** Οι οθόνες πριν από οτιδήποτε άλλο: δουλεύουν και χωρίς λογαριασμό. */
export function mountIntro({show, cta, begin, eur}){
  document.documentElement.classList.add('play');
  addEventListener('pagehide', () => dropUnowned());
  addEventListener('pageshow', e => { if(e.persisted){ document.body.hidden = true; location.reload(); } });      // «πίσω» του browser: όχι παλιά οθόνη από τη μνήμη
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
  roles.querySelector('#playFind').onclick = () => { show('s-wait', 'Ψάχνω τεχνικό'); cta(null); find.open(); };

  const welcome = screen('s-welcome', `
    <div class="lg-logo" role="img" aria-label="ergolav"></div>
    <h1 tabindex="-1">Πες τη δουλειά.<br>Πάρε την προσφορά.</h1>
    <p class="lede">Το ergolav γράφει την προσφορά σου όσο είσαι ακόμα στον πελάτη.</p>
    <ol class="play-steps">${steps.map(([t, d]) => `<li><div><b>${t}</b><span>${d}</span></div></li>`).join('')}</ol>
    <button class="primary" id="playBegin" type="button">Ξεκίνα</button>
    <p class="play-free">Δωρεάν όσο είμαστε σε δοκιμή. Αργότερα θα έχει συνδρομή.</p>`);
  welcome.querySelector('#playBegin').onclick = () => { remember(); begin(); };

  const wait = screen('s-wait', '');
  const find = mountFind(wait, {eur, seeTech: () => roles.querySelector('#playTech').click()});

  return {
    pending: () => !seen(),
    choose,
    /** «Πίσω» στις οθόνες της προεπισκόπησης. */
    back(id){ if(id !== 's-wait' || !find.back()) choose(); }
  };
}

/** Η αρχική του τεχνικού. */
export function mountPlay({type, choose, show, cta, home, profile, quotes, accept, eur, newClient = () => {}}){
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
  more.append($('clientMore'), $('when'));
  type.textContent = '⌨️ Γράψ’ την αντί να μιλήσεις';
  // Κάτω από το μικρόφωνο: όταν ανοιγοκλείνει, τίποτα από πάνω δεν μετακινείται κάτω από το δάχτυλο.
  micRow.after(type, note, more);
  const nav = document.createElement('h2');
  nav.className = 'play-h2';
  nav.textContent = 'Η δουλειά μου';
  more.after(nav, $('startGrid'));
  $('jobsOpen').textContent = '🧰 Εργασίες και εισπράξεις';
  // Η ανάγνωση φωτογραφίας ζητά προσωπικό κλειδί AI: δεν ταιριάζει σε νέο χρήστη.
  $('photo').parentElement.hidden = true;
  const find = document.createElement('button');
  find.type = 'button'; find.id = 'roleChange'; find.className = 'linkbtn';
  find.textContent = 'Αλλαγή: τεχνικός ή ψάχνω τεχνικό';
  find.onclick = choose;
  start.append(find);

  // Τα αιτήματα από το «Ψάχνω τεχνικό», στην αρχική του τεχνικού.
  const jobs = mountJobsNear(screen('s-ads', ''), {eur, trade: () => profile()?.trade || '', name: () => profile()?.name || '',
    seeClient: () => document.getElementById('playFind').click(),
    quote: (a, c) => {
      home();
      // Ο πελάτης μπαίνει μόνος του στην προσφορά: ο τεχνικός λέει μόνο τη δουλειά.
      // Η περιοχή δεν είναι διεύθυνση και το ίδιο μικρό όνομα δεν είναι ο ίδιος άνθρωπος: δεν πειράζουμε πελάτη που υπάρχει ήδη.
      newClient();
      for(const [id, v] of [['client', c?.name || a.area], ['clientPhone', c?.phone || ''], ['clientAddress', '']]){ $(id).value = v; $(id).dispatchEvent(new Event('input', {bubbles: true})); }
      $('mic').focus({preventScroll: true});
    }});
  const near = document.createElement('button');
  near.type = 'button'; near.id = 'adsOpen';
  near.innerHTML = '<span><b>Δουλειές κοντά σου</b><small>Δες ποιοι ψάχνουν τεχνικό τώρα</small></span><i aria-hidden="true">›</i>';
  near.onclick = () => { show('s-ads', 'Δουλειές'); cta(null); jobs.open(); };
  start.querySelector('.lede').after(near);
  const refresh = () => { const n = jobs.news(); near.classList.toggle('hot', !!n); near.querySelector('small').textContent = n || 'Δες ποιοι ψάχνουν τεχνικό τώρα'; };
  refresh();
  onRequest(() => {
    // Ο πελάτης αποδέχτηκε: η προσφορά κλείνει και μπαίνει στις εργασίες.
    const q = readRequest()?.quote;
    if(q?.status === 'won' && quotes().some(x => x.id === q.id && x.status !== 'won')) accept(q.id);
    refresh();
  });
  return {quoted: () => syncQuote(quotes()), refresh, adsBack(){ if(!jobs.back()) home(); }};
}
