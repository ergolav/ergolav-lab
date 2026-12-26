// Οι οθόνες των ειδοποιήσεων (REQUEST_PUSH_ENABLED, docs/push.md): η ερώτηση, μία φορά σε κάθε συσκευή, και οι διακόπτες. Τι κάνει η
// συσκευή και πότε λέμε «ανοιχτή»: src/push.js. Δύο επιλογές εκεί, τρεις πλευρές (side) εδώ, γιατί αλλιώς το λέμε στον καθένα:
//   ''      jobs   νέες δουλειές: ερώτηση στην αρχική του τεχνικού, διακόπτης στις «Δουλειές κοντά σου» και στον λογαριασμό
//   client  mine   απαντήσεις και προσφορά: ερώτηση μόλις ο πελάτης έχει αίτημα, διακόπτης στο αίτημά του (και στον λογαριασμό, αν δεν είναι τεχνικός)
//   tech    mine   τον διάλεξε πελάτης, δέχτηκε την προσφορά του: μαζί με την ερώτηση για τις δουλειές, διακόπτης εκεί όπου περιμένει τον
//                  πελάτη (απάντησε, έστειλε προσφορά) και στον λογαριασμό
// Οι δύο τελευταίες μόνο με REQUEST_UPDATES_ENABLED (push.updates).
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
const SAY = {
  '': {name: 'Ειδοποιήσεις για νέες δουλειές', ask: 'Θέλεις ειδοποιήσεις για νέες δουλειές;', off: 'Κλειστές. Άνοιξέ τες, και θα το μαθαίνεις μόλις μπει αίτημα στην ειδικότητά σου.'},
  client: {name: 'Ειδοποιήσεις για το αίτημά σου', ask: 'Θέλεις ειδοποίηση μόλις απαντήσει τεχνικός;', off: 'Κλειστές. Άνοιξέ τες, και θα το μαθαίνεις μόλις απαντήσει τεχνικός ή έρθει η προσφορά.',
    on: 'Ανοιχτές σε αυτή τη συσκευή. Για κάθε απάντηση, και για την προσφορά.', why: 'Σου έρχεται για κάθε απάντηση, και μόλις ο τεχνικός που θα διαλέξεις σου στείλει την προσφορά. Και με κλειστή την εφαρμογή.',
    done: 'Θα σου έρχεται ειδοποίηση για κάθε απάντηση, και για την προσφορά.', hello: 'Έτσι θα το μαθαίνεις μόλις απαντήσει τεχνικός ή έρθει η προσφορά.'},
  tech: {name: 'Ειδοποιήσεις για δουλειές που απάντησες', ask: 'Θέλεις ειδοποιήσεις για δουλειές που απάντησες;', off: 'Κλειστές. Άνοιξέ τες, και θα το μαθαίνεις μόλις σε διαλέξει πελάτης ή δεχτεί την προσφορά σου.',
    on: 'Ανοιχτές σε αυτή τη συσκευή. Όταν σε διαλέξει πελάτης, και όταν δεχτεί την προσφορά σου. Μαζί έρχονται οι απαντήσεις και οι προσφορές για δικά σου αιτήματα.',
    why: 'Σου έρχεται μόλις σε διαλέξει πελάτης, και μόλις δεχτεί την προσφορά σου. Και με κλειστή την εφαρμογή.',
    done: 'Θα σου έρχεται ειδοποίηση μόλις σε διαλέξει πελάτης ή δεχτεί την προσφορά σου.', hello: 'Έτσι θα το μαθαίνεις μόλις σε διαλέξει πελάτης ή δεχτεί την προσφορά σου.'}
};
const kindOf = side => side ? 'mine' : 'jobs';

/** trade(): η ειδικότητα του προφίλ, ή null χωρίς προφίλ. busy(): μιλάει τώρα στο μικρόφωνο. */
export function mountPush({push, live, trade, busy = () => false}){
  let note = '', about = '', asking = null, picking = false, soon;      // note: μήνυμα για την επιλογή about. picking: διαλέγει τώρα ειδικότητες, δεν φεύγουν κάτω από το δάχτυλό του
  const known = () => tradesOf(trade()), trades = () => known().length ? known() : push.picks();
  // Τις προσωπικές τις θέλει και ο πελάτης, που δεν έχει στοιχεία επιχείρησης.
  const usable = (side = '') => (side ? push.updates : trade() !== null) && live.loaded() && live.member(), any = () => usable() || usable('client');
  const why = () => WHY[push.why()] || 'Δεν ολοκληρώθηκε ακόμα.';

  // ── Οι διακόπτες ──
  const picker = () => known().length ? '' : `<p>Για ποιες δουλειές;</p><div class="fd-chips" role="group" aria-label="Ειδικότητες">${TRADES.filter(([n]) => n !== 'Άλλο').map(([n]) =>
    `<button type="button" class="fd-chip" data-for="${n}" aria-pressed="${push.picks().includes(n)}">${n}</button>`).join('')}</div>`;
  const on = side => ['on', 'busy', 'late'].includes(push.state(kindOf(side))), can = side => on(side) || push.state(kindOf(side)) === 'off';
  /** list: μέσα στις δουλειές ή στο αίτημα, όπου χωρά μόνο ο διακόπτης. Οδηγίες και ειδικότητες, αν δεν χρειάζονται τώρα, είναι στον λογαριασμό. */
  function view(side = '', list = false){
    const kind = kindOf(side), s = push.state(kind), say = SAY[side], shut = push.closing(kind), of = side && ` data-side="${side}"`;
    const pick = !side && can() && (!list || picking || (s === 'late' && push.why() === 'no_trade'));
    if(side && list && s === 'install') return `<button type="button" class="ghost wide" data-push="how"${of}>Ειδοποιήσεις στο iPhone: δες πώς</button>`;
    const text = {
      none: 'Αυτός ο browser δεν δέχεται ειδοποιήσεις. Άνοιξε το ergolav στο Chrome.', old: 'Θέλει iOS 16.4 ή νεότερο. Κάνε ενημέρωση από τις Ρυθμίσεις του iPhone.',
      install: 'Στο iPhone έρχονται μόνο αν ανοίγεις το ergolav από την αρχική οθόνη:', blocked: 'Οι ειδοποιήσεις του ergolav είναι κλειστές στη συσκευή. ' + unblock(),
      off: shut === 'now' ? 'Κλείνουν…' : shut ? why() + ' Θα ξαναδοκιμάσει μόνο του. Ως τότε μπορεί να έρθει ακόμα κάποια.' : say.off,
      busy: 'Ενεργοποιούνται…', late: why() + (push.why() === 'no_trade' ? '' : ' Θα ξαναδοκιμάσει μόνο του.'),
      on: list ? '' : say.on || `Ανοιχτές σε αυτή τη συσκευή. Για: ${esc(trades().join(', '))}${known().length ? ', όπως στα στοιχεία σου' : ''}.`
    }[s];
    return `${can(side) ? `<button type="button" role="switch" class="play-switch" data-push="switch"${of} aria-checked="${on(side)}"><span>${say.name}</span><i aria-hidden="true"></i></button>` : `<b>${say.name}</b>`}
      <p role="status">${(about === kind && note) || text}</p>${s === 'install' ? IPHONE : ''}${pick ? picker() : ''}${s === 'late' && push.why() !== 'no_trade' ? `<button type="button" class="ghost wide" data-push="again"${of}>Δοκίμασε ξανά</button>` : ''}`;
  }
  /** Στον λογαριασμό: ό,τι αφορά τον καθένα. Αν η συσκευή δεν μπορεί, το λέμε μία φορά. */
  const account = () => !push.updates ? view() : trade() === null ? view('client') : view() + (can() ? view('tech') : '');
  /** Μέσα σε οθόνη: μόνο όπου κάτι μπορεί να κάνει. Στο iPhone χωρίς το εικονίδιο, οι προσωπικές έχουν κουμπί για τα βήματα. */
  const fits = side => can(side) || (!!side && push.state(kindOf(side)) === 'install');
  const last = new WeakMap();      // ίδιο κείμενο: δεν ξαναζωγραφίζεται κάτω από το δάχτυλο
  const put = (el, html) => { if(last.get(el) !== html){ last.set(el, html); repaint(el, html); } };
  const box = document.createElement('div');
  box.id = 'pushBox'; box.className = 'card acct-box play-push';
  $('mktBox').after(box);
  function paint(){
    box.hidden = !any();
    for(const el of document.querySelectorAll('.play-push')){ const side = el.dataset.side || ''; put(el, el === box ? account() : view(side, true)); if(el !== box) el.hidden = !fits(side); }
    if(asking) ask();
  }

  // ── Η ερώτηση. Το ίδιο παράθυρο λέει και πώς πήγε ──
  function ask(){
    const {side} = asking, say = SAY[side], s = push.state(kindOf(side)), list = trades(), both = !side && push.updates, ends = '<button type="button" class="primary" data-no>Εντάξει</button>';
    const said = {
      on: ['Έτοιμο', `<p>${say.done || `Θα σου έρχεται ειδοποίηση για κάθε νέο αίτημα: ${esc(list.join(', '))}.${both ? ' Και μόλις σε διαλέξει πελάτης ή δεχτεί την προσφορά σου.' : ''}`}</p>${ends}`],
      busy: ['Ενεργοποιούνται…', `<p>Μπορείς να συνεχίσεις. Τελειώνει μόνο του.</p>${ends}`],
      late: ['Δεν ολοκληρώθηκε ακόμα', `<p>${why()} Θα ξαναδοκιμάσει μόνο του.</p>${ends}`],
      blocked: ['Δεν δόθηκε άδεια', `<p>${unblock()}</p>${ends}`],
      install: [say.ask, `<p>Στο iPhone γίνεται μόνο αν ανοίγεις το ergolav από την αρχική οθόνη:</p>${IPHONE}${ends}`]
    }[s] || [say.ask, `<p>${say.why || `Σου έρχεται ειδοποίηση μόλις μπει αίτημα στην ειδικότητά σου${known().length ? ` (<b>${esc(list.join(', '))}</b>)` : ''}${both ? ', σε διαλέξει πελάτης ή δεχτεί την προσφορά σου' : ''}. Και με κλειστή την εφαρμογή.`}</p>
      ${side ? '' : picker()}<p role="alert">${note}</p><button type="button" class="primary" data-push="yes">Ναι, ειδοποίησέ με</button><button type="button" class="ghost wide" data-no>Όχι τώρα</button>
      <small>Το αλλάζεις όποτε θέλεις, από το «Ο&nbsp;λογαριασμός&nbsp;μου».</small>`];
    put(asking.firstChild, `<h2 id="askTitle" tabindex="-1">${said[0]}</h2>${said[1]}`);
    if(asking.open && !asking.firstChild.contains(document.activeElement)) asking.querySelector('h2').focus({preventScroll: true});
  }
  function open(side = ''){
    const at = Date.now(), from = document.activeElement;
    note = '';
    asking = document.createElement('dialog');
    asking.side = side;
    asking.className = 'pj-view play-ask';
    asking.setAttribute('aria-labelledby', 'askTitle');
    asking.innerHTML = '<div></div>';
    let done = false;
    asking.addEventListener('click', e => {
      if(Date.now() - at < TAP_MS) return void e.stopImmediatePropagation();
      if(e.target.closest('[data-no]') || ((side || trades().length) && e.target.closest('[data-push=yes]'))) done = true;      // «ναι» χωρίς ειδικότητα: δεν απάντησε ακόμα
      if(e.target.closest('[data-no]')) asking.close();
    }, true);
    asking.onclose = () => { push.asked(done, kindOf(side)); asking.remove(); asking = null; note = ''; from?.focus?.({preventScroll: true}); };
    ask();
    $('app').append(asking);
    asking.showModal();
    asking.querySelector('h2').focus({preventScroll: true});
  }
  /** Στην αρχική του τεχνικού, ή όπου ο πελάτης βλέπει ένα αίτημα που περιμένει ακόμα κάτι. Αφού ξέρουμε ότι συμμετέχει, και ποτέ πάνω από κάτι που κάνει. */
  function maybe(){
    clearTimeout(soon);
    soon = setTimeout(() => {
      if(asking || document.hidden || document.body.hidden || busy() || document.querySelector('dialog[open],.sheet.on') || document.activeElement?.closest('input,textarea,select,[contenteditable=true]')) return;
      if(usable() && push.mayAsk() && $('s-start').classList.contains('on')) open();
      // Όχι όσο ανεβαίνουν φωτογραφίες («μην κλείσεις τη σελίδα»), όταν έχει ήδη μπροστά του την προσφορά, ή όταν τον ρωτάμε αν θα κλείσει το αίτημα.
      else if(usable('client') && push.mayAsk('mine') && document.querySelector('#s-wait.on .play-push') && !document.querySelector('#s-wait :is([data-uploading],[data-yes],[data-end])')) open('client');
    }, SETTLE_MS);
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('.play-push button,.play-ask button'), s = b?.dataset;
    if(!s) return;
    const side = asking ? asking.side : s.side || '', kind = kindOf(side);
    note = ''; about = kind;
    if(s.for){
      picking = true;
      const had = push.picks(), list = had.includes(s.for) ? had.filter(x => x !== s.for) : [...had, s.for];
      if(!list.length && push.state() === 'on') note = 'Κράτα τουλάχιστον μία, ή κλείσε τις ειδοποιήσεις.';
      else return void push.pick(list);
      return paint();
    }
    if(s.push === 'again') return void push.check(true);
    if(s.push === 'how') return open(side);
    if(s.push === 'switch' && push.state(kind) !== 'off') return void push.turnOff(kind);
    if(!['switch', 'yes'].includes(s.push)) return;
    if(!side && !trades().length){ note = 'Διάλεξε πρώτα για ποιες δουλειές.'; picking = true; return paint(); }
    b.disabled = true;
    // Εδώ ρωτά το ίδιο το κινητό. Η ερώτηση για τις δουλειές λέει και τις προσωπικές, άρα το «ναι» είναι και για τα δύο.
    const ok = await push.turnOn(!side && s.push === 'yes' && push.updates ? 'both' : kind, {body: SAY[side].hello, client: side === 'client'});
    b.disabled = false;
    if(!ok && push.state(kind) === 'off'){ note = 'Δεν δόθηκε άδεια. Πάτα ξανά, και πες «ναι» και στο κινητό.'; about = kind; paint(); }
  });
  push.start({trades, changed: paint});
  onRequest(() => { if(any()){ void push.check(); maybe(); } paint(); });
  return {
    /** Άνοιξε οθόνη. */
    shown(id){ picking = false; if(id === 's-start' || id === 's-wait') maybe(); if(id === 's-account') paint(); if(any()) void push.check(); },
    /** Ο διακόπτης μέσα σε οθόνη: '' στη λίστα των δουλειών, 'tech' εκεί όπου περιμένει τον πελάτη, 'client' στο αίτημά του. */
    bell: (side = '') => usable(side) ? `<div class="play-push"${side && ` data-side="${side}"`}${fits(side) ? '' : ' hidden'}>${view(side, true)}</div>` : ''
  };
}
