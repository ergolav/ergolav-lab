// «Δουλειές κοντά σου» στην προεπισκόπηση: πώς βλέπει ο τεχνικός τα αιτήματα από το «Ψάχνω τεχνικό».
// Παραδείγματα, συν το αίτημα που φτιάχτηκε στην ίδια καρτέλα (src/play-request.js).
import { esc } from './html.js';
import { TRADES, icon } from './play-find.js';
import { readRequest, setReply, contactIfPicked, onRequest } from './play-request.js';

const S = (trade, jobs, text, area, place, when, hours, want, budget, ago, photos = 0) => ({trade, jobs, text, area, place, when, hours, want, budget, ago, photos, sample: true});
export const SAMPLES = [
  S('Υδραυλικός', ['Διαρροή'], 'Στάζει κάτω από τον νεροχύτη, έχω κλείσει τον διακόπτη.', 'Παγκράτι', 'Σπίτι', 'Επείγον, σήμερα', ['Απόγευμα'], ['Απόδειξη ή τιμολόγιο'], 'Έως 100 €', 'πριν 12 λεπτά', 2),
  S('Υδραυλικός', ['Νέο μπάνιο'], 'Θέλω αλλαγή μπάνιου 5 τ.μ., με καινούργιες σωληνώσεις.', 'Νέα Σμύρνη', 'Σπίτι', 'Μέσα στον μήνα', ['Πρωί', 'Απόγευμα'], ['Να δει τον χώρο πρώτα', 'Εγγύηση στη δουλειά'], 'Πάνω από 1.000 €', 'πριν 2 ώρες', 4),
  S('Ηλεκτρολόγος', ['Πέφτει το ρελέ'], 'Πέφτει κάθε φορά που ανάβει ο φούρνος.', 'Κυψέλη', 'Πολυκατοικία', 'Τις επόμενες μέρες', ['Απόγευμα'], ['Άδεια ή πιστοποίηση'], 'Δεν ξέρω', 'πριν 40 λεπτά'),
  S('Κλιματισμός', ['Συντήρηση'], 'Τρία κλιματιστικά πριν έρθουν οι επόμενοι επισκέπτες.', 'Κουκάκι', 'Airbnb', 'Τις επόμενες μέρες', ['Πρωί'], ['Απόδειξη ή τιμολόγιο'], '100–300 €', 'πριν 3 ώρες')
];

const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ς/g, 'σ');
/** Η ειδικότητα του προφίλ είναι ελεύθερο κείμενο: ταιριάζει με την αρχή της λέξης («Υδραυλικές εργασίες» → Υδραυλικός). */
export const tradeOf = text => TRADES.find(([n]) => n !== 'Άλλο' && plain(text).includes(plain(n).slice(0, 6)))?.[0] || '';

export function mountJobsNear(root, {trade, name, quote, eur, seeClient}){
  let filter = 'mine', open = null;
  const samples = new Map(), samplePicked = new Set();
  // Το αληθινό αίτημα της καρτέλας κρατά μόνο του την απάντηση και την επιλογή· τα παραδείγματα εδώ, στη μνήμη.
  const reply = id => id === 'own' ? readRequest()?.reply : samples.get(id);
  const picked = id => id === 'own' ? readRequest()?.picked === 'me' : samplePicked.has(id);
  const lost = id => id === 'own' && !!readRequest()?.picked && !picked(id);
  const all = () => [readRequest() && {...readRequest(), ago: 'μόλις τώρα', own: true, photos: 0}, ...SAMPLES].filter(Boolean).map((a, i, l) => ({...a, id: a.own ? 'own' : 's' + (i - (l.length - SAMPLES.length))}));
  const mine = a => !tradeOf(trade()) || a.trade === tradeOf(trade()) || a.own;
  const list = () => all().filter(a => filter === 'sent' ? !!reply(a.id) : filter === 'urgent' ? /Επείγον/.test(a.when) : filter === 'all' || mine(a));
  const tag = a => `<small class="fd-tag">${a.own ? 'Νέο αίτημα' : 'Παράδειγμα'}</small>`;
  const head = a => `<div class="fd-who"><span aria-hidden="true">${icon(TRADES.find(t => t[0] === a.trade)?.[1] || '')}</span><div><b>${esc(a.jobs[0] || a.trade)}</b><p>${esc(a.area)} · ${esc(a.ago)}</p></div></div>`;
  const chip = (k, t) => `<button type="button" class="fd-chip" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`;
  const status = a => picked(a.id) ? '<strong class="pj-ok">Σε διάλεξε</strong>' : lost(a.id) ? '<strong class="pj-wait">Διάλεξε άλλον τεχνικό</strong>' : reply(a.id) ? '<strong class="pj-wait">Απάντησες · περιμένεις</strong>' : '';

  const listView = () => `<h1 tabindex="-1">Δουλειές κοντά σου</h1>
    <p class="lede">Άνθρωποι που ψάχνουν τεχνικό τώρα. Απαντάς μόνο όπου σε συμφέρει.</p>
    <div class="fd-chips pj-filter" role="group" aria-label="Φίλτρα">${chip('mine', tradeOf(trade()) ? 'Η ειδικότητά μου' : 'Για μένα')}${chip('urgent', 'Επείγοντα')}${chip('all', 'Όλες')}${chip('sent', `Απάντησα (${all().filter(a => reply(a.id)).length})`)}</div>
    ${list().map(a => `<article class="fd-card">${tag(a)}${head(a)}${a.text ? `<p class="pj-text">${esc(a.text)}</p>` : ''}
      <p class="pj-meta">${[a.when, a.budget !== 'Δεν ξέρω' && a.budget, a.photos && a.photos + ' φωτογραφίες'].filter(Boolean).map(x => `<span${/Επείγον/.test(x) ? ' class="hot"' : ''}>${esc(x)}</span>`).join('')}</p>
      ${status(a)}<button type="button" class="ghost wide" data-open="${a.id}">Δες το αίτημα</button></article>`).join('') ||
      `<div class="card"><b>${filter === 'sent' ? 'Δεν έχεις απαντήσει ακόμα' : 'Καμία δουλειά εδώ τώρα'}</b><p>${filter === 'sent' ? 'Οι δουλειές όπου δήλωσες διαθέσιμος θα είναι εδώ.' : 'Δες «Όλες» για άλλες ειδικότητες.'}</p></div>`}`;

  const row = (t, v) => v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '';
  const oneView = a => {
    const s = reply(a.id), own = a.id === 'own', c = own ? contactIfPicked() : null, q = own ? readRequest().quote : null;
    return `<h1 tabindex="-1">${esc(a.jobs.join(', ') || a.trade)}</h1>${tag(a)}
    <dl class="fd-sum pj-one">${row('Περιγραφή', a.text)}${row('Πού', [a.area, a.place, a.floor && 'Όροφος ' + a.floor].filter(Boolean).join(' · '))}${row('Πότε', [a.when, ...a.hours].join(' · '))}${row('Τι ζητά', a.want.join(' · '))}${row('Προϋπολογισμός', a.budget)}</dl>
    ${picked(a.id) ? `<div class="card pj-won"><b>Σε διάλεξε ο πελάτης</b>${c ? `<dl class="fd-offer"><div><dt>Όνομα</dt><dd>${esc(c.name)}</dd></div><div><dt>${esc(c.contact || 'Τηλέφωνο')}</dt><dd>${esc(c.phone)}</dd></div></dl>` : '<p>Τώρα βλέπεις όνομα και τηλέφωνο.</p>'}
        ${q ? `<p>${q.status === 'won' ? '<strong class="pj-ok">Αποδέχτηκε την προσφορά. Είναι στις Εργασίες και εισπράξεις.</strong>' : 'Έγραψες προσφορά ' + eur(q.total) + '. Περιμένεις τον πελάτη.'}</p>` : '<button type="button" class="primary" data-quote>Φτιάξε προσφορά</button>'}
        ${own && q?.status !== 'won' ? '<button type="button" class="ghost wide" data-client>Δες το όπως ο πελάτης</button>' : ''}</div>` :
    lost(a.id) ? '<div class="card"><b>Διάλεξε άλλον τεχνικό</b><p>Η δουλειά δεν είναι πια διαθέσιμη.</p></div>' :
    s ? `<div class="card"><b>Απάντησες</b><p>${esc([s.when, s.price && s.price + ' €', s.note].filter(Boolean).join(' · '))}</p><p>Μόλις σε διαλέξει, βλέπεις όνομα και τηλέφωνο.</p><button type="button" class="${own ? 'primary' : 'ghost wide'}" ${own ? 'data-client' : 'data-pick'}>${own ? 'Δες το όπως ο πελάτης' : 'Δες πώς είναι όταν σε διαλέξει'}</button></div>` :
    `<p class="fd-hint">Όνομα, τηλέφωνο και ακριβή διεύθυνση τα βλέπεις μόνο αν σε διαλέξει.</p>
    <form class="pj-form" novalidate><h2 class="play-h2">Η απάντησή σου</h2>
      <div class="field"><label for="pjWhen">Πότε μπορείς;</label><input id="pjWhen" autocomplete="off" maxlength="60" placeholder="π.χ. σήμερα μετά τις 5"></div>
      <div class="field"><label for="pjPrice">Τιμή περίπου, € <small>(προαιρετικό)</small></label><input id="pjPrice" inputmode="numeric" autocomplete="off" maxlength="12" placeholder="π.χ. 60–80"></div>
      <div class="field"><label for="pjNote">Μήνυμα <small>(προαιρετικό)</small></label><input id="pjNote" autocomplete="off" maxlength="200" placeholder="π.χ. Έχω το ανταλλακτικό μαζί μου"></div>
      <div class="fd-next"><p role="alert"></p><button class="primary" type="submit">Είμαι διαθέσιμος</button></div></form>`}`;
  };
  const cur = () => all().find(a => a.id === open);
  function render(focus = true){
    const a = cur();
    root.innerHTML = (a ? oneView(a) : listView()) + '<p class="play-free">Προεπισκόπηση: τίποτα δεν στέλνεται. Το δικό σου αίτημα συνδέεται μόνο μέσα σε αυτή την καρτέλα. Η προσφορά και ο πελάτης που γράφεις μένουν στη συσκευή σου.</p>';
    if(focus){ window.scrollTo({top: 0}); root.querySelector('h1').focus({preventScroll: true}); }
  }
  root.addEventListener('click', e => {
    const s = e.target.closest('button')?.dataset;
    if(!s) return;
    if(s.f){ filter = s.f; render(); }
    else if(s.open){ open = s.open; render(); }
    else if('pick' in s){ samplePicked.add(open); render(); }
    else if('client' in s) seeClient();
    else if('quote' in s) quote(cur(), open === 'own' ? contactIfPicked() : null);
  });
  root.addEventListener('submit', e => {
    e.preventDefault();
    const v = id => root.querySelector(id).value.trim();
    if(!v('#pjWhen')){ root.querySelector('[role=alert]').textContent = 'Γράψε πότε μπορείς.'; return root.querySelector('#pjWhen').focus(); }
    const r = {name: name() || 'Τεχνικός', when: v('#pjWhen'), price: v('#pjPrice'), note: v('#pjNote')};
    if(open !== 'own') samples.set(open, r);
    else if(!setReply(r)){ root.querySelector('[role=alert]').textContent = 'Η δουλειά δεν είναι πια διαθέσιμη.'; return; }
    render();
  });
  onRequest(() => {
    if(!root.classList.contains('on')) return;
    if(open === 'own' && !readRequest()) open = null;
    // Γράφει απάντηση τώρα: δεν του σβήνουμε ό,τι έγραψε, εκτός αν η δουλειά έφυγε.
    else if([...root.querySelectorAll('form input')].some(i => i.value) && !lost(open)) return;
    render(false);
  });
  return {
    /** Τι να γράφει το κουμπί της αρχικής. */
    news(){
      const r = readRequest(), q = r?.quote;
      if(!r || (r.picked && r.picked !== 'me')) return '';
      if(!r.picked) return r.reply ? '' : 'Νέο αίτημα: ' + [r.jobs[0] || r.trade, r.area].join(', ');
      return q?.status === 'won' ? 'Ο πελάτης αποδέχτηκε την προσφορά σου' : q ? '' : 'Σε διάλεξε πελάτης: γράψε του προσφορά';
    },
    open(){ open = null; filter = 'mine'; render(); },
    back(){ if(!open) return false; open = null; render(); return true; }
  };
}
