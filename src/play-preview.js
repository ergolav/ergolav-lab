// Προεπισκόπηση της δημόσιας έκδοσης (/max/?preview=play), μόνο για την ομάδα. Στηρίζεται στην προβολή του pilot και
// αλλάζει μόνο κείμενα, σειρά και εμφάνιση. Καμία νέα αποθήκευση, εκτός από το «το είδα» του καλωσορίσματος στην καρτέλα
// (sessionStorage). Από το δίκτυο μόνο οι δικές μας σελίδες Όρων και Απορρήτου, όταν πατηθούν.
import { mountFind } from './play-find.js';
import { mountJobsNear } from './play-jobs.js';
import { mountPush } from './play-push.js';
import { readRequest, onRequest, syncQuote, dropUnowned, createLive, jobError, sameQuote, leaveForGoogle, leftForGoogle, dropUnclaimed, readDraft, ago } from './play-request.js';
export { ownTab, dropUnowned, dropUnclaimed, createLive, readDraft as claimDraft } from './play-request.js';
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
export function mountIntro({show, cta, begin, eur, live = null, login = () => {}}){
  document.documentElement.classList.add('play');
  addEventListener('pagehide', () => dropUnowned());
  addEventListener('pageshow', e => { 
    // «Πίσω» του browser: όχι παλιά οθόνη από τη μνήμη. Εκτός αν μόλις γύρισε από το Google χωρίς να συνδεθεί κανείς: κρατά ό,τι έγραψε.
    if(!e.persisted || (live && !live.user() && !live.stale() && leftForGoogle(undefined, undefined, 2 * 60e3))) return;
    document.body.hidden = true; location.reload();
  });
  $('demoBar').textContent = 'Προεπισκόπηση';

  // Πρώτη οθόνη: ποιος είσαι. Ίδιες κάρτες με το εσωτερικό Max, χωρίς το ζωντανό Network.
  const roles = screen('s-roles', `
    <h1 tabindex="-1">Τι θες να κάνεις;</h1>
    <p class="lede">Αλλάζεις επιλογή όποτε θέλεις.</p>
    ${option('playTech', 'Είμαι τεχνικός', 'Φτιάξε προσφορές και οργάνωσε τους πελάτες σου.', helmet)}
    ${option('playFind', 'Ψάχνω τεχνικό', 'Βρες τεχνικό για το σπίτι, την πολυκατοικία ή το έργο σου.', house)}`);
  // Όποιος αφήσει τη σύνδεση και διαλέξει ξανά ρόλο: το αίτημά του μένει στη φόρμα, όχι στην καρτέλα για τον επόμενο.
  const choose = () => { if(live) dropUnclaimed(); show('s-roles', 'Επιλογή'); cta(null); roles.querySelector('h1').focus({preventScroll: true}); void live?.refresh(); };
  roles.querySelector('#playTech').onclick = () => {
    if(live) dropUnclaimed();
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

  // Όροι και Απόρρητο ανοίγουν πάνω από τη σύνδεση: όποιος έφευγε από τη σελίδα για να τα διαβάσει έχανε το αίτημά του.
  $('s-login').addEventListener('click', e => {
    const a = e.target.closest('a[href^="legal/"]');
    if(a){ e.preventDefault(); void readLegal(a); }
  });

  const wait = screen('s-wait', '');
  // Μετά τη σύνδεση με Google γυρίζει εδώ, με το αίτημα συμπληρωμένο.
  if(live) $('lgGoogle').addEventListener('click', () => leaveForGoogle(), true);
  const find = mountFind(wait, {eur, live, login, seeTech: () => roles.querySelector('#playTech').click()});
  if(live){
    // Απάντηση ή προσφορά που περιμένει τον πελάτη φαίνεται ήδη στην επιλογή ρόλου.
    const card = roles.querySelector('#playFind'), text = card.querySelector('.role-copy span'), usual = text.textContent;
    const news = () => { const n = find.news(); card.classList.toggle('hot', !!n); text.textContent = n || usual; };
    onRequest(news); news();
    // «πριν 5 λεπτά»: μετράει όσο η σελίδα μένει ανοιχτή, χωρίς να ξαναζωγραφίζεται τίποτα άλλο.
    setInterval(() => { if(!document.hidden) for(const e of document.querySelectorAll('.screen.on [data-ago]')) if(e.textContent !== ago(e.dataset.ago)) e.textContent = ago(e.dataset.ago); }, 20000);
  }

  return {
    pending: () => !seen(),
    choose,
    /** Αίτημα που περίμενε τη σύνδεση: ανοίγει συμπληρωμένο. */
    resume(){ if(!live?.user() || !readDraft(live.user())) return false; show('s-wait', 'Ψάχνω τεχνικό'); cta(null); return find.resume(); },
    polling: () => find.polling(),
    /** «Πίσω» στις οθόνες της προεπισκόπησης. */
    back(id){ if(id !== 's-wait' || !find.back()) choose(); }
  };
}

/** Το κείμενο της σελίδας (legal/) σε παράθυρο. Αν δεν φορτώσει, ανοίγει η ίδια η σελίδα. */
async function readLegal(from){
  const box = document.createElement('dialog');
  box.className = 'pj-view play-legal';
  box.innerHTML = '<div tabindex="-1"></div><button type="button" class="primary">Κλείσιμο</button>';
  const text = box.firstChild;
  const load = async href => {
    try {
      const r = await fetch(href), main = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('main');
      if(!r.ok) throw 0;
      main.querySelector('.back')?.remove();
      box.setAttribute('aria-label', main.querySelector('h1').textContent);
      text.replaceChildren(...main.childNodes); text.scrollTop = 0;
      return true;
    } catch { location.href = href; }
  };
  box.onclick = e => {
    const a = e.target.closest('a[href$=".html"]');
    if(a){ e.preventDefault(); void load('legal/' + a.getAttribute('href')); }
    else if(e.target === box || e.target.closest('button')) box.close();
  };
  box.onclose = () => { box.remove(); from.focus({preventScroll: true}); };
  if(!await load(from.getAttribute('href')) || document.querySelector('.play-legal')) return;
  $('app').append(box);
  box.showModal(); text.focus({preventScroll: true});
}

/** Η αρχική του τεχνικού. push: ειδοποιήσεις (src/push.js). busy(): μιλάει στο μικρόφωνο. mayLeave(): δεν χάνεται μισή προσφορά. */
export function mountPlay({type, choose, show, cta, home, profile, quotes, accept, eur, newClient = () => {}, live = null, markSent = () => {}, push = null, busy, mayLeave = () => true}){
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
  // Η ανάγνωση φωτογραφίας ζητά προσωπικό κλειδί AI: δεν ταιριάζει σε νέο χρήστη.
  $('photo').parentElement.hidden = true;
  const find = document.createElement('button');
  find.type = 'button'; find.id = 'roleChange'; find.className = 'linkbtn';
  find.textContent = 'Αλλαγή: τεχνικός ή ψάχνω τεχνικό';
  find.onclick = choose;
  start.append(find);

  // Τα αιτήματα από το «Ψάχνω τεχνικό», στην αρχική του τεχνικού.
  // Με τη βάση: ποια προσφορά γράφεται για ποιο αίτημα. Μόνο κωδικοί, ανά λογαριασμό, στη συσκευή.
  const links = live && quoteLinks(live);
  const alerts = live && push && mountPush({push, live, busy, trade: () => profile() ? profile().trade || '' : null});
  const jobs = mountJobsNear(screen('s-ads', ''), {eur, live, bell: () => alerts?.bell() || '', saved: id => quotes().some(q => q.id === id), told: id => links.told(id), tell: id => links.tell(id), trade: () => profile()?.trade || '', name: () => profile()?.name || '',
    seeClient: () => document.getElementById('playFind').click(),
    quote: (a, c) => {
      if(!mayLeave()) return;
      home();
      // Ο πελάτης μπαίνει μόνος του στην προσφορά: ο τεχνικός λέει μόνο τη δουλειά.
      // Η περιοχή δεν είναι διεύθυνση και το ίδιο μικρό όνομα δεν είναι ο ίδιος άνθρωπος: δεν πειράζουμε πελάτη που υπάρχει ήδη.
      if(newClient() === false) return show('s-ads', 'Δουλειές');
      links?.next(a.id, c);
      for(const [id, v] of [['client', c?.name || a.area], ['clientPhone', c?.phone || ''], ['clientAddress', '']]){ $(id).value = v; $(id).dispatchEvent(new Event('input', {bubbles: true})); }
      $('mic').focus({preventScroll: true});
    }});
  const near = document.createElement('button');
  near.type = 'button'; near.id = 'adsOpen';
  near.innerHTML = '<span><b>Δουλειές κοντά σου</b><small>Δες ποιοι ψάχνουν τεχνικό τώρα</small></span><i aria-hidden="true">›</i>';
  const openJob = id => { show('s-ads', 'Δουλειές'); cta(null); void push?.clear(); return id ? jobs.openOne(id) : jobs.open(); };
  near.onclick = () => openJob('');
  start.querySelector('.lede').after(near);
  const refresh = () => { const n = jobs.news(); near.classList.toggle('hot', !!n); near.querySelector('small').textContent = n || 'Δες ποιοι ψάχνουν τεχνικό τώρα'; };
  refresh();
  if(live){
    const send = quoteSender({live, links, quotes, markSent, eur});
    let built = null;      // γράφτηκε χωρίς σήμα: δένεται με το αίτημα μόλις φορτωθεί
    onRequest(() => { if(built) links.bind(built); links.won(quotes, accept); send.paint(); refresh(); });
    links.won(quotes, accept);
    return {quoted: q => { built = q; links.bind(q); send.show(q); }, shown: q => send.show(q), refresh(){ refresh(); void live.refresh(); },
      /** Αποδεκτή προσφορά: δεν ξαναγράφεται από πάνω. Η επόμενη παίρνει δικό της αριθμό. */
      closed: id => !!id && links.isWon(id),
      /** Από ειδοποίηση κατευθείαν στο αίτημα. '' = η λίστα. */
      openJob,
      /** Κάθε φορά που ανοίγει οθόνη. */
      at: id => alerts?.shown(id),
      /** was: πού ήταν όταν πάτησε την ειδοποίηση. */
      adsBack(was){ if(!jobs.back(!!was)) (was || home)(); }};
  }
  onRequest(() => {
    // Ο πελάτης αποδέχτηκε: η προσφορά γίνεται «Κλείστηκε».
    const q = readRequest()?.quote;
    if(q?.status === 'won' && quotes().some(x => x.id === q.id && x.status !== 'won')) accept(q.id);
    refresh();
  });
  return {quoted: () => syncQuote(quotes()), refresh, adsBack(){ if(!jobs.back()) home(); }};
}

const plain = t => String(t || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim(), digits = t => String(t || '').replace(/\D/g, '').slice(-10);
/** Η προσφορά απευθύνεται στον πελάτη του αιτήματος; Αποφασίζει το τηλέφωνο. Χωρίς τηλέφωνο στην προσφορά, το ίδιο όνομα. */
export const fitsClient = (q, c) => !!c && (digits(q.client_phone) ? digits(q.client_phone) === digits(c.phone) : !!plain(c.name) && plain(q.client) === plain(c.name));

/**
 * Προσφορά ↔ αίτημα (REQUESTS_ENABLED). Στη συσκευή μένουν κωδικοί και το περιεχόμενο που στάλθηκε (γραμμές και ποσά, χωρίς
 * στοιχεία πελάτη), χωριστά για κάθε λογαριασμό.
 */
export function quoteLinks(live, store = () => localStorage){
  const KEY = 'ergolav.play.links';
  const all = () => { try { return JSON.parse(store().getItem(KEY)) || {}; } catch { return {}; } };
  const mine = () => ({q: {}, won: [], sent: {}, next: null, ...all()[live.user()]});
  const save = v => { try { store().setItem(KEY, JSON.stringify({...all(), [live.user()]: v})); return true; } catch { return false; } };
  const near = id => live.near().find(a => a.id === id);
  return {
    /** Η επόμενη προσφορά για αυτόν τον πελάτη είναι για αυτό το αίτημα. Μένει και μετά από ξαναφόρτωμα, για δύο ώρες. */
    next(request){ if(live.user()) save({...mine(), next: {id: request, at: Date.now()}}); },
    bind(q){
      const v = mine();
      if(!live.user() || !v.next || !(Date.now() - v.next.at < 2 * 3600e3) || v.q[q.id] || !fitsClient(q, near(v.next.id)?.contact)) return;
      v.q[q.id] = v.next.id; v.next = null; save(v);
    },
    request: quote => mine().q[quote],
    /** Τι ακριβώς στάλθηκε: αν ο τεχνικός την αλλάξει μετά και ο πελάτης αποδεχτεί την παλιά, ισχύει η παλιά. */
    sent(q){ const v = mine(); v.sent[q.id] = [{title: q.title, vatRate: q.vatRate, sum: q.sum, rows: q.rows}, ...(v.sent[q.id] || [])].slice(0, 5); save(v); },
    isWon: id => mine().won.includes(id),
    /** Αποδοχές που είδε ήδη στις «Δουλειές κοντά σου»: μόνο οι κωδικοί των αιτημάτων. */
    told: id => (mine().told || []).includes(id),
    tell(id){ const v = mine(); if(live.user() && !v.told?.includes(id)) save({...v, told: [id, ...(v.told || [])].slice(0, 50)}); },
    /** Αποδοχή πελάτη → won, ΜΙΑ φορά: αν ο τεχνικός αλλάξει μετά την κατάσταση, μένει όπως την έβαλε. */
    won(quotes, accept){
      if(!live.user()) return;
      const v = mine();
      for(const a of live.near()){
        const id = a.quote?.status === 'won' && a.rel === 'picked' && a.quote.id;
        if(!id || v.won.includes(id)) continue;
        const q = quotes().find(x => x.id === id);
        if(!q) continue;
        const back = sameQuote(q, a.quote) ? null : (v.sent[id] || []).find(x => sameQuote({id, ...x}, a.quote));
        if((q.status !== 'won' || back) && accept(id, back) === false) continue;
        v.won.push(id); delete v.sent[id]; save(v);
      }
    }
  };
}

/** «Στείλε την προσφορά στον πελάτη», πάνω από το PDF: μόνο σε προσφορά που γράφτηκε για αίτημα, και μόνο προς τον πελάτη του. */
function quoteSender({live, links, quotes, markSent, eur}){
  const box = document.createElement('div');
  box.className = 'card'; box.id = 'playSend'; box.hidden = true;
  document.querySelector('#s-pdf .lede').after(box);
  let q = null, busy = false, bad = '';
  function paint(){
    if(busy) return;
    const a = q && live.near().find(x => x.id === links.request(q.id));
    box.hidden = !a || a.rel !== 'picked' || !!q.unsaved;
    if(box.hidden) return;
    if(a.quote?.status !== 'won' && !fitsClient(q, a.contact)){
      box.innerHTML = '<b>Άλλαξες τον πελάτη</b><p>Τα στοιχεία δεν είναι αυτού που σε διάλεξε, οπότε δεν στέλνεται μέσα από το ergolav.</p>';
      return;
    }
    const same = sameQuote(q, a.quote), won = a.quote?.status === 'won';
    box.innerHTML = '<b></b><p></p><p role="alert"></p><button type="button" class="primary"></button>';
    box.querySelector('b').textContent = won ? same ? 'Ο πελάτης αποδέχτηκε την προσφορά' : 'Ο πελάτης αποδέχτηκε άλλη προσφορά σου' : same ? 'Στάλθηκε στον πελάτη' : 'Στείλ’ τη στον πελάτη';
    box.querySelector('p').textContent = won ? same ? 'Δεν αλλάζει πια.' : 'Αποδέχτηκε αυτήν των ' + eur(a.quote.total) + '. Αυτή εδώ δεν ισχύει.' : same ? 'Μόλις την αποδεχτεί, θα γράψει «Κλείστηκε» στις Προσφορές.' :
      (a.contact?.name || 'Ο πελάτης') + ' θα τη δει στο ergolav και θα απαντήσει από εκεί.' + (a.quote ? ' Τώρα βλέπει την προηγούμενη, των ' + eur(a.quote.total) + '.' : '');
    box.querySelector('[role=alert]').textContent = bad;
    const btn = box.querySelector('button');
    btn.hidden = won || same;
    btn.textContent = bad ? 'Δοκίμασε ξανά' : 'Στείλε μέσα από το ergolav';
    btn.onclick = async () => {
      if(busy) return;
      const mine = q, me = live.user();
      busy = true; bad = ''; btn.disabled = true; btn.textContent = 'Στέλνεται…';
      let err = '';
      links.sent(mine);      // πριν φύγει: αν χαθεί η απάντηση, ξέρουμε τι μπορεί να έχει ο πελάτης
      try { await live.quote(a.id, mine); } catch(e) { err = jobError(e); }
      busy = false;
      if(me !== live.user()) return paint();
      if(!err) markSent(mine.id);
      if(q === mine) bad = err;
      paint();
      if(err) live.refresh();      // μπορεί στο μεταξύ να την αποδέχτηκε
    };
  }
  return {paint, show(next){ q = next; bad = ''; paint(); if(!live.loaded()) live.refresh(); }};
}
