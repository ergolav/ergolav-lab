// Οι οθόνες των ειδοποιήσεων (REQUEST_PUSH_ENABLED, docs/push.md): η ερώτηση στην αρχή, μία φορά σε κάθε συσκευή, και ο διακόπτης στο
// «Ο λογαριασμός μου» και στις «Δουλειές κοντά σου». Τι κάνει η συσκευή και πότε λέμε «ανοιχτή»: src/push.js.
import { esc } from './html.js';
import { TRADES, repaint } from './play-find.js';
import { tradesOf } from './play-jobs.js';
import { onRequest } from './play-request.js';
import { isIos, standalone } from './offline-ui.js';

const $ = id => document.getElementById(id);
const SETTLE_MS = 700, TAP_MS = 400;      // η ερώτηση δεν πετάγεται κάτω από δάχτυλο που πάει αλλού
const IPHONE = `<ol class="play-steps"><li><div><b>Πάτα «Κοινοποίηση»</b><span>Το τετράγωνο με το βέλος. Αν δεν φαίνεται, πάτα πρώτα τις τρεις τελείες.</span></div></li>
  <li><div><b>Διάλεξε «Προσθήκη στην οθόνη Αφετηρίας»</b></div></li><li><div><b>Άνοιξε το ergolav από το νέο εικονίδιο</b><span>Συνδέσου εκεί, και θα σε ρωτήσει ξανά.</span></div></li></ol>`;
const unblock = () => isIos() ? 'Άνοιξέ τες από τις Ρυθμίσεις του iPhone: Γνωστοποιήσεις, ergolav.' :
  standalone() ? 'Άνοιξέ τες από τις Ρυθμίσεις του κινητού: Εφαρμογές, ergolav, Ειδοποιήσεις.' : 'Άνοιξέ τες από το εικονίδιο αριστερά από τη διεύθυνση, στις Άδειες.';
const WHY = {
  offline: 'Χωρίς σύνδεση στο internet.', timeout: 'Η σύνδεση αργεί.', late: 'Η εφαρμογή κατεβαίνει ακόμα στη συσκευή.', no_trade: 'Διάλεξε τουλάχιστον μία ειδικότητα.',
  refused: 'Ο browser δεν τις δέχτηκε. Αν δεν γίνει ούτε τώρα, άνοιξε το ergolav σε άλλον browser.', job_not_member: 'Ο λογαριασμός σου δεν συμμετέχει ακόμα στη δοκιμή.'
};
WHY.job_invalid = WHY.refused;

/** trade(): η ειδικότητα του προφίλ, ή null χωρίς προφίλ. busy(): μιλάει τώρα στο μικρόφωνο. */
export function mountPush({push, live, trade, busy = () => false}){
  let note = '', asking = null, picking = false, soon;      // picking: διαλέγει τώρα ειδικότητες, δεν φεύγουν κάτω από το δάχτυλό του
  const known = () => tradesOf(trade()), trades = () => known().length ? known() : push.picks();
  const usable = () => trade() !== null && live.loaded() && live.member();
  const why = () => WHY[push.why()] || 'Δεν ολοκληρώθηκε ακόμα.';

  // ── Ο διακόπτης ──
  const picker = () => known().length ? '' : `<p>Για ποιες δουλειές;</p><div class="fd-chips" role="group" aria-label="Ειδικότητες">${TRADES.filter(([n]) => n !== 'Άλλο').map(([n]) =>
    `<button type="button" class="fd-chip" data-for="${n}" aria-pressed="${push.picks().includes(n)}">${n}</button>`).join('')}</div>`;
  const on = () => ['on', 'busy', 'late'].includes(push.state()), can = () => on() || push.state() === 'off';
  /** list: μέσα στις δουλειές, όπου χωρά μόνο ο διακόπτης. Οδηγίες και ειδικότητες, αν δεν χρειάζονται τώρα, είναι στον λογαριασμό. */
  function view(list = false){
    const s = push.state(), pick = can() && (!list || picking || (s === 'late' && push.why() === 'no_trade'));
    const text = {
      none: 'Αυτός ο browser δεν δέχεται ειδοποιήσεις. Άνοιξε το ergolav στο Chrome.', old: 'Θέλει iOS 16.4 ή νεότερο. Κάνε ενημέρωση από τις Ρυθμίσεις του iPhone.',
      install: 'Στο iPhone έρχονται μόνο αν ανοίγεις το ergolav από την αρχική οθόνη:', blocked: 'Οι ειδοποιήσεις του ergolav είναι κλειστές στη συσκευή. ' + unblock(),
      off: 'Κλειστές. Άνοιξέ τες, και θα το μαθαίνεις μόλις μπει αίτημα στην ειδικότητά σου.', busy: 'Ενεργοποιούνται…', late: why() + (push.why() === 'no_trade' ? '' : ' Θα ξαναδοκιμάσει μόνο του.'),
      on: list ? '' : `Ανοιχτές σε αυτή τη συσκευή. Για: ${esc(trades().join(', '))}${known().length ? ', όπως στα στοιχεία σου' : ''}.`
    }[s];
    return `${can() ? `<button type="button" role="switch" class="play-switch" data-push="switch" aria-checked="${on()}"><span>Ειδοποιήσεις για νέες δουλειές</span><i aria-hidden="true"></i></button>` : '<b>Ειδοποιήσεις για νέες δουλειές</b>'}
      <p role="status">${note || text}</p>${s === 'install' ? IPHONE : ''}${pick ? picker() : ''}${s === 'late' && push.why() !== 'no_trade' ? '<button type="button" class="ghost wide" data-push="again">Δοκίμασε ξανά</button>' : ''}`;
  }
  const last = new WeakMap();      // ίδιο κείμενο: δεν ξαναζωγραφίζεται κάτω από το δάχτυλο
  const put = (el, html) => { if(last.get(el) !== html){ last.set(el, html); repaint(el, html); } };
  const box = document.createElement('div');
  box.id = 'pushBox'; box.className = 'card acct-box play-push';
  $('mktBox').after(box);
  function paint(){
    box.hidden = !usable();
    for(const el of document.querySelectorAll('.play-push')){ put(el, view(el !== box)); if(el !== box) el.hidden = !can(); }
    if(asking) ask();
  }

  // ── Η ερώτηση στην αρχή. Το ίδιο παράθυρο λέει και πώς πήγε ──
  function ask(){
    const s = push.state(), list = trades(), ends = '<button type="button" class="primary" data-no>Εντάξει</button>';
    const said = {
      on: ['Έτοιμο', `<p>Θα σου έρχεται ειδοποίηση για κάθε νέο αίτημα: ${esc(list.join(', '))}.</p>${ends}`],
      busy: ['Ενεργοποιούνται…', `<p>Μπορείς να συνεχίσεις. Τελειώνει μόνο του.</p>${ends}`],
      late: ['Δεν ολοκληρώθηκε ακόμα', `<p>${why()} Θα ξαναδοκιμάσει μόνο του.</p>${ends}`],
      blocked: ['Δεν δόθηκε άδεια', `<p>${unblock()}</p>${ends}`],
      install: ['Θέλεις ειδοποιήσεις για νέες δουλειές;', `<p>Στο iPhone γίνεται μόνο αν ανοίγεις το ergolav από την αρχική οθόνη:</p>${IPHONE}${ends}`]
    }[s] || ['Θέλεις ειδοποιήσεις για νέες δουλειές;', `<p>Μόλις μπει αίτημα στην ειδικότητά σου${known().length ? ` (<b>${esc(list.join(', '))}</b>)` : ''}, σου έρχεται ειδοποίηση. Και με κλειστή την εφαρμογή.</p>
      ${picker()}<p role="alert">${note}</p><button type="button" class="primary" data-push="yes">Ναι, ειδοποίησέ με</button><button type="button" class="ghost wide" data-no>Όχι τώρα</button>
      <small>Το αλλάζεις όποτε θέλεις, από το «Ο&nbsp;λογαριασμός&nbsp;μου».</small>`];
    put(asking.firstChild, `<h2 id="askTitle" tabindex="-1">${said[0]}</h2>${said[1]}`);
    if(asking.open && !asking.firstChild.contains(document.activeElement)) asking.querySelector('h2').focus({preventScroll: true});
  }
  function open(){
    const at = Date.now(), from = document.activeElement;
    note = '';
    asking = document.createElement('dialog');
    asking.className = 'pj-view play-ask';
    asking.setAttribute('aria-labelledby', 'askTitle');
    asking.innerHTML = '<div></div>';
    let done = false;
    asking.addEventListener('click', e => {
      if(Date.now() - at < TAP_MS) return void e.stopImmediatePropagation();
      if(e.target.closest('[data-no]') || (trades().length && e.target.closest('[data-push=yes]'))) done = true;      // «ναι» χωρίς ειδικότητα: δεν απάντησε ακόμα
      if(e.target.closest('[data-no]')) asking.close();
    }, true);
    asking.onclose = () => { push.asked(done); asking.remove(); asking = null; note = ''; from?.focus?.({preventScroll: true}); };
    ask();
    $('app').append(asking);
    asking.showModal();
    asking.querySelector('h2').focus({preventScroll: true});
  }
  /** Μόνο στην αρχική του τεχνικού, αφού ξέρουμε ότι συμμετέχει, και ποτέ πάνω από κάτι που κάνει. */
  function maybe(){
    clearTimeout(soon);
    soon = setTimeout(() => {
      if(!asking && usable() && push.mayAsk() && $('s-start').classList.contains('on') && !document.hidden && !document.body.hidden && !busy()
        && !document.querySelector('dialog[open],.sheet.on') && !document.activeElement?.closest('input,textarea,select,[contenteditable=true]')) open();
    }, SETTLE_MS);
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('.play-push button,.play-ask button'), s = b?.dataset;
    if(!s) return;
    note = '';
    if(s.for){
      picking = true;
      const had = push.picks(), list = had.includes(s.for) ? had.filter(x => x !== s.for) : [...had, s.for];
      if(!list.length && push.state() === 'on') note = 'Κράτα τουλάχιστον μία, ή κλείσε τις ειδοποιήσεις.';
      else return void push.pick(list);
      return paint();
    }
    if(s.push === 'again') return void push.check(true);
    if(s.push === 'switch' && push.state() !== 'off') return void push.turnOff();
    if(!['switch', 'yes'].includes(s.push)) return;
    if(!trades().length){ note = 'Διάλεξε πρώτα για ποιες δουλειές.'; picking = true; return paint(); }
    b.disabled = true;
    const ok = await push.turnOn();      // εδώ ρωτά το ίδιο το κινητό
    b.disabled = false;
    if(!ok && push.state() === 'off'){ note = 'Δεν δόθηκε άδεια. Πάτα ξανά, και πες «ναι» και στο κινητό.'; paint(); }
  });
  push.start({trades, changed: paint});
  onRequest(() => { if(usable()){ void push.check(); maybe(); } paint(); });
  return {
    /** Άνοιξε οθόνη. */
    shown(id){ picking = false; if(id === 's-start') maybe(); if(id === 's-account') paint(); if(usable()) void push.check(); },
    /** Ο διακόπτης μέσα στη λίστα των δουλειών. */
    bell: () => usable() ? `<div class="play-push"${can() ? '' : ' hidden'}>${view(true)}</div>` : ''
  };
}
