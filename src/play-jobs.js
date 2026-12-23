// «Δουλειές κοντά σου» στην προεπισκόπηση: πώς βλέπει ο τεχνικός τα αιτήματα από το «Ψάχνω τεχνικό».
// Παραδείγματα, συν το αίτημα που φτιάχτηκε στην ίδια καρτέλα (sessionStorage, ΧΩΡΙΣ όνομα, τηλέφωνο και φωτογραφίες).
import { esc } from './html.js';
import { TRADES, icon } from './play-find.js';

const KEY = 'ergolav.play.request';
const PUBLIC = ['trade', 'jobs', 'text', 'area', 'place', 'floor', 'when', 'hours', 'want', 'budget', 'offers'];
/** Ό,τι επιτρέπεται να δει τεχνικός πριν τον διαλέξουν. Όνομα, τηλέφωνο και τρόπος επικοινωνίας δεν περνούν ποτέ. */
export const publicPart = d => Object.fromEntries(PUBLIC.map(k => [k, d[k]]));
export function keepRequest(d, store = () => sessionStorage){ try { store().setItem(KEY, JSON.stringify(publicPart(d))); } catch { /* μένουν τα παραδείγματα */ } }
export function readRequest(store = () => sessionStorage){
  try { const d = JSON.parse(store().getItem(KEY)); return d && TRADES.some(t => t[0] === d.trade) && Array.isArray(d.jobs) ? d : null; } catch { return null; }
}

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

export function mountJobsNear(root, {trade, quote}){
  let filter = 'mine', open = null, sent = new Map(), picked = new Set();
  const all = () => [readRequest() && {...readRequest(), ago: 'μόλις τώρα', own: true, photos: 0}, ...SAMPLES].filter(Boolean).map((a, i, l) => ({...a, id: a.own ? 'own' : 's' + (i - (l.length - SAMPLES.length))}));
  const mine = a => !tradeOf(trade()) || a.trade === tradeOf(trade()) || a.own;
  const list = () => all().filter(a => filter === 'sent' ? sent.has(a.id) : filter === 'urgent' ? /Επείγον/.test(a.when) : filter === 'all' || mine(a));
  const tag = a => `<small class="fd-tag">${a.own ? 'Το δικό σου αίτημα, από αυτή την καρτέλα' : 'Παράδειγμα'}</small>`;
  const head = a => `<div class="fd-who"><span aria-hidden="true">${icon(TRADES.find(t => t[0] === a.trade)[1])}</span><div><b>${esc(a.jobs[0] || a.trade)}</b><p>${esc(a.area)} · ${esc(a.ago)}</p></div></div>`;
  const chip = (k, t) => `<button type="button" class="fd-chip" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`;
  const status = a => picked.has(a.id) ? '<strong class="pj-ok">Σε διάλεξε</strong>' : sent.has(a.id) ? '<strong class="pj-wait">Απάντησες · περιμένεις</strong>' : '';

  const listView = () => `<h1 tabindex="-1">Δουλειές κοντά σου</h1>
    <p class="lede">Άνθρωποι που ψάχνουν τεχνικό τώρα. Απαντάς μόνο όπου σε συμφέρει.</p>
    <div class="fd-chips pj-filter" role="group" aria-label="Φίλτρα">${chip('mine', tradeOf(trade()) ? 'Η ειδικότητά μου' : 'Για μένα')}${chip('urgent', 'Επείγοντα')}${chip('all', 'Όλες')}${chip('sent', `Απάντησα (${sent.size})`)}</div>
    ${list().map(a => `<article class="fd-card">${tag(a)}${head(a)}${a.text ? `<p class="pj-text">${esc(a.text)}</p>` : ''}
      <p class="pj-meta">${[a.when, a.budget !== 'Δεν ξέρω' && a.budget, a.photos && a.photos + ' φωτογραφίες'].filter(Boolean).map(x => `<span${/Επείγον/.test(x) ? ' class="hot"' : ''}>${esc(x)}</span>`).join('')}</p>
      ${status(a)}<button type="button" class="ghost wide" data-open="${a.id}">Δες το αίτημα</button></article>`).join('') ||
      `<div class="card"><b>${filter === 'sent' ? 'Δεν έχεις απαντήσει ακόμα' : 'Καμία δουλειά εδώ τώρα'}</b><p>${filter === 'sent' ? 'Οι δουλειές όπου δήλωσες διαθέσιμος θα είναι εδώ.' : 'Δες «Όλες» για άλλες ειδικότητες.'}</p></div>`}`;

  const row = (t, v) => v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '';
  const oneView = a => {
    const s = sent.get(a.id);
    return `<h1 tabindex="-1">${esc(a.jobs.join(', ') || a.trade)}</h1>${tag(a)}
    <dl class="fd-sum pj-one">${row('Περιγραφή', a.text)}${row('Πού', [a.area, a.place, a.floor && 'Όροφος ' + a.floor].filter(Boolean).join(' · '))}${row('Πότε', [a.when, ...a.hours].join(' · '))}${row('Τι ζητά', a.want.join(' · '))}${row('Προϋπολογισμός', a.budget)}</dl>
    ${picked.has(a.id) ? `<div class="card"><b>Σε διάλεξε ο πελάτης</b><p>Τώρα βλέπεις όνομα, τηλέφωνο και διεύθυνση, και του γράφεις την προσφορά.</p><button type="button" class="primary" data-quote>Φτιάξε προσφορά</button></div>` :
    s ? `<div class="card"><b>Απάντησες</b><p>${esc([s.when, s.price && s.price + ' €', s.note].filter(Boolean).join(' · '))}</p><p>Μόλις σε διαλέξει, βλέπεις όνομα και τηλέφωνο.</p><button type="button" class="ghost wide" data-pick>Δες πώς είναι όταν σε διαλέξει</button></div>` :
    `<p class="fd-hint">Όνομα, τηλέφωνο και ακριβή διεύθυνση τα βλέπεις μόνο αν σε διαλέξει.</p>
    <form class="pj-form" novalidate><h2 class="play-h2">Η απάντησή σου</h2>
      <div class="field"><label for="pjWhen">Πότε μπορείς;</label><input id="pjWhen" autocomplete="off" maxlength="60" placeholder="π.χ. σήμερα μετά τις 5"></div>
      <div class="field"><label for="pjPrice">Τιμή περίπου, € <small>(προαιρετικό)</small></label><input id="pjPrice" inputmode="numeric" autocomplete="off" maxlength="12" placeholder="π.χ. 60–80"></div>
      <div class="field"><label for="pjNote">Μήνυμα <small>(προαιρετικό)</small></label><input id="pjNote" autocomplete="off" maxlength="200" placeholder="π.χ. Έχω το ανταλλακτικό μαζί μου"></div>
      <div class="fd-next"><p role="alert"></p><button class="primary" type="submit">Είμαι διαθέσιμος</button></div></form>`}`;
  };
  const cur = () => all().find(a => a.id === open);
  function render(){
    const a = cur();
    root.innerHTML = (a ? oneView(a) : listView()) + '<p class="play-free">Προεπισκόπηση: οι δουλειές είναι παραδείγματα και η απάντηση δεν στέλνεται.</p>';
    window.scrollTo({top: 0});
    root.querySelector('h1').focus({preventScroll: true});
  }
  root.addEventListener('click', e => {
    const s = e.target.closest('button')?.dataset;
    if(!s) return;
    if(s.f){ filter = s.f; render(); }
    else if(s.open){ open = s.open; render(); }
    else if('pick' in s){ picked.add(open); render(); }
    else if('quote' in s) quote(cur());
  });
  root.addEventListener('submit', e => {
    e.preventDefault();
    const v = id => root.querySelector(id).value.trim();
    if(!v('#pjWhen')){ root.querySelector('[role=alert]').textContent = 'Γράψε πότε μπορείς.'; return root.querySelector('#pjWhen').focus(); }
    sent.set(open, {when: v('#pjWhen'), price: v('#pjPrice'), note: v('#pjNote')});
    render();
  });
  return {
    open(){ open = null; filter = 'mine'; render(); },
    back(){ if(!open) return false; open = null; render(); return true; }
  };
}
