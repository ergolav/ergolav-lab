// «Δουλειές κοντά σου» στην προεπισκόπηση: πώς βλέπει ο τεχνικός τα αιτήματα από το «Ψάχνω τεχνικό».
// Παραδείγματα, συν το αίτημα που φτιάχτηκε στην ίδια καρτέλα (src/play-request.js).
// Με live (REQUESTS_ENABLED): αληθινά αιτήματα από τη βάση, χωρίς παραδείγματα.
import { esc } from './html.js';
import { TRADES, icon, repaint, quoteLines } from './play-find.js';
import { photoStrip, loadPhotos, tapPhoto } from './play-photos.js';
import { readRequest, setReply, contactIfPicked, onRequest, jobError, JOB_MSG, ago, priceText } from './play-request.js';
import { telOf } from './places.js';
import { safetyLink } from './play-safety.js';
export { ago } from './play-request.js';

const S = (trade, jobs, text, area, place, when, hours, want, budget, ago, photos = 0) => ({trade, jobs, text, area, place, when, hours, want, budget, ago, photos, sample: true});
export const SAMPLES = [
  S('Υδραυλικός', ['Διαρροή'], 'Στάζει κάτω από τον νεροχύτη, έχω κλείσει τον διακόπτη.', 'Παγκράτι', 'Σπίτι', 'Επείγον, σήμερα', ['Απόγευμα'], ['Απόδειξη ή τιμολόγιο'], 'Έως 100 €', 'πριν 12 λεπτά', 2),
  S('Υδραυλικός', ['Νέο μπάνιο'], 'Θέλω αλλαγή μπάνιου 5 τ.μ., με καινούργιες σωληνώσεις.', 'Νέα Σμύρνη', 'Σπίτι', 'Μέσα στον μήνα', ['Πρωί', 'Απόγευμα'], ['Να δει τον χώρο πρώτα', 'Εγγύηση στη δουλειά'], 'Πάνω από 1.000 €', 'πριν 2 ώρες', 4),
  S('Ηλεκτρολόγος', ['Πέφτει το ρελέ'], 'Πέφτει κάθε φορά που ανάβει ο φούρνος.', 'Κυψέλη', 'Πολυκατοικία', 'Τις επόμενες μέρες', ['Απόγευμα'], ['Άδεια ή πιστοποίηση'], 'Δεν ξέρω', 'πριν 40 λεπτά'),
  S('Κλιματισμός', ['Συντήρηση'], 'Τρία κλιματιστικά πριν έρθουν οι επόμενοι επισκέπτες.', 'Κουκάκι', 'Airbnb', 'Τις επόμενες μέρες', ['Πρωί'], ['Απόδειξη ή τιμολόγιο'], '100–300 €', 'πριν 3 ώρες')
];

const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ς/g, 'σ');
// Πώς αλλιώς γράφει ένας τεχνικός την ειδικότητά του. Αρχές λέξεων, χωρίς τόνους.
const ALSO = {'Κλιματισμός': ['ψυκτικ'], 'Βαψίματα': ['βαφε', 'βαφη', 'ελαιοχρωμ', 'μπογι'], 'Πλακάς': ['πλακακ', 'πλακαδ', 'πλακατζ', 'πλακιδ'], 'Ξυλουργός': ['μαραγκ', 'επιπλοπ'],
  'Κουφώματα': ['αλουμιν', 'τζαμ'], 'Μονώσεις': ['μονωσ', 'μονωτ', 'στεγανοπ'], 'Κλειδαράς': ['κλειθρ']};
/** Η ειδικότητα του προφίλ είναι ελεύθερο κείμενο, και συχνά περισσότερες από μία: «Υδραυλικός - Ηλεκτρολόγος», «Ψυκτικός». */
export function tradesOf(text){
  const all = plain(text), words = all.split(/[^\p{L}]+/u);
  // Το κύριο όνομα και μέσα στη λέξη («Θερμοϋδραυλικός»), τα άλλα μόνο στην αρχή της.
  return TRADES.map(([n]) => n).filter(n => n !== 'Άλλο' && (all.includes(plain(n).slice(0, 6)) || (ALSO[n] || []).some(x => words.some(w => w.startsWith(x)))));
}
export const tradeOf = text => tradesOf(text)[0] || '';

/** Ένα πάτημα για να μιλήσει με όποιον τον διάλεξε: κλήση, και Viber ή WhatsApp αν το ζήτησε ο πελάτης. */
function reach(c){
  const tel = telOf(c.phone), full = /^(\+|00)/.test(tel) ? tel.replace(/^00/, '+') : '+30' + tel;
  if(!tel) return '';
  const chat = c.contact === 'Viber' ? `<a class="ghost wide" href="viber://chat?number=${encodeURIComponent(full)}">Γράψε στο Viber</a>` :
    c.contact === 'WhatsApp' ? `<a class="ghost wide" href="https://wa.me/${full.slice(1)}" target="_blank" rel="noopener noreferrer">Γράψε στο WhatsApp</a>` : '';
  return `<div class="pj-reach"><a class="ghost wide" href="tel:${esc(tel)}">Κάλεσε</a>${chat}</div>`;
}
const WHEN = ['Σήμερα', 'Αύριο το πρωί', 'Αύριο το απόγευμα', 'Μέσα στην εβδομάδα'];

export function mountJobsNear(root, {trade, name, quote, eur, seeClient, live = null, saved = () => false, written = () => new Map(), openQuote = () => {}, told = () => true, tell = () => {}, hid = () => false, hide = () => {}, bell = () => ''}){
  // Από ειδοποίηση. want: το αίτημα που περιμένει να φορτωθεί. missed: δεν υπάρχει πια. direct: άνοιξε έτσι, όχι από τη λίστα. typed: ό,τι έγραφε τότε σε άλλο.
  let want = '', missed = false, direct = false, typed = new Map();
  let filter = 'mine', open = null, busy = false, gone = null, place = 0, last = new Set();      // place: πού ήταν στη λίστα. last: αποδοχές που του είπε η αρχική και ήρθε να δει, μία τελευταία φορά
  const samples = new Map(), samplePicked = new Set(), skip = new Set();      // skip: «Δεν με ενδιαφέρει» σε αυτή τη σελίδα, κι αν γέμισε η μνήμη του κινητού
  let dropped = '';      // το τελευταίο που έκρυψε: στη θέση του μένει η «Αναίρεση» μέχρι να κάνει κάτι άλλο
  let drafts = new Map();      // αίτημα → προσφορά που γράφτηκε και ο πελάτης δεν την έχει ακόμα
  // Το αληθινό αίτημα της καρτέλας κρατά μόνο του την απάντηση και την επιλογή· τα παραδείγματα εδώ, στη μνήμη.
  const one = id => live?.near().find(a => a.id === id);
  const reply = id => live ? one(id)?.reply : id === 'own' ? readRequest()?.reply : samples.get(id);
  const picked = id => live ? one(id)?.rel === 'picked' : id === 'own' ? readRequest()?.picked === 'me' : samplePicked.has(id);
  const lost = id => live ? !!one(id) && !picked(id) && (one(id).status !== 'open' || one(id).expired) : id === 'own' && !!readRequest()?.picked && !picked(id);
  // Δεν είναι πια δουλειά που περιμένει κάποιον: ο πελάτης αποδέχτηκε την προσφορά του, διάλεξε άλλον ή την έκλεισε. Μένει μόνο στο «Απάντησα».
  const won = id => !!live && picked(id) && one(id).quote?.status === 'won', closed = id => won(id) || lost(id);
  // Δεν τον ενδιαφέρει: δεν ξαναβγαίνει πουθενά. Αν στο μεταξύ απάντησε (άλλο κινητό, ειδοποίηση), τον αφορά πάλι.
  const hidden = a => !!live && !a.rel && !a.self && (skip.has(a.id) || hid(a.id)), offered = a => !live || !(closed(a.id) || hidden(a));
  // self: το έστειλε ο ίδιος λογαριασμός από το «Ψάχνω τεχνικό». Χωρίς αυτό, όποιος είναι και πελάτης και τεχνικός νομίζει ότι χάθηκε. Δεν απαντιέται (job_own).
  const self = () => live.mine().filter(a => a.status === 'open' && !a.expired).map(a => ({...a, self: true, contact: null}));
  const all = () => live ? [...live.near(), ...self()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map(a => ({...a, ago: ago(a.at), shots: a.photos, photos: live.photos ? a.photos?.length || 0 : 0, live: true})) : [readRequest() && {...readRequest(), ago: 'μόλις τώρα', own: true, photos: 0}, ...SAMPLES].filter(Boolean).map((a, i, l) => ({...a, id: a.own ? 'own' : 's' + (i - (l.length - SAMPLES.length))}));
  const mine = a => { const t = tradesOf(trade()); return !t.length || t.includes(a.trade) || a.own || a.self || !!(live && a.rel); };
  const quoteOf = id => live ? one(id)?.quote : id === 'own' ? readRequest()?.quote : null;
  // Πρώτα ό,τι περιμένει τον τεχνικό (τον διάλεξαν, ή μόλις αποδέχτηκαν), τελευταίες όσες αποδέχτηκαν. Οι υπόλοιπες με τη σειρά τους.
  const rank = a => !live || !picked(a.id) ? 1 : !a.quote || last.has(a.id) ? 0 : won(a.id) ? 2 : 1;
  const due = () => live.near().filter(a => picked(a.id) && !a.quote);
  const accepted = () => live ? live.near().filter(a => a.rel === 'picked' && a.quote?.status === 'won' && !told(a.id) && Date.now() - Date.parse(a.pickedAt || a.at) < 14 * 864e5) : [];
  const list = () => all().filter(a => filter === 'sent' || offered(a) || a.id === dropped || (filter === 'mine' && won(a.id) && last.has(a.id))).filter(a => filter === 'sent' ? !!reply(a.id) : filter === 'urgent' ? /Επείγον/.test(a.when) : filter === 'all' || mine(a)).sort((a, b) => rank(a) - rank(b));
  const tag = a => a.self ? '<small class="fd-tag">Δικό σου αίτημα</small>' : live && closed(a.id) ? '<small class="fd-tag shut">Κλειστή</small>' : (a.live && (a.rel || a.status !== 'open' || a.expired)) || (a.own && (reply(a.id) || lost(a.id))) ? '' : `<small class="fd-tag">${a.own || a.live ? 'Νέο αίτημα' : 'Παράδειγμα'}</small>`;
  const head = a => `<div class="fd-who"><span aria-hidden="true">${icon(TRADES.find(t => t[0] === a.trade)?.[1] || '')}</span><div><b>${esc(a.jobs[0] || a.trade)}</b><p>${esc(a.area)} · <span${a.live ? ` data-ago="${esc(a.at)}"` : ''}>${esc(a.ago)}</span></p></div></div>`;
  const chip = (k, t) => `<button type="button" class="fd-chip" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`;
  const replies = n => n === 1 ? '1 απάντηση' : n + ' απαντήσεις';
  const status = a => a.self ? `<strong class="pj-wait">${a.replies.length ? 'Έχεις ' + replies(a.replies.length) : 'Το βλέπουν οι άλλοι τεχνικοί'}</strong>` : picked(a.id) ? quoteOf(a.id)?.status === 'won' ? '<strong class="pj-ok">Αποδέχτηκε την προσφορά</strong>' : quoteOf(a.id) ? '<strong class="pj-wait">Έστειλες προσφορά · περιμένεις</strong>' : `<strong class="pj-ok">${a.sample ? 'Σε διάλεξε' : drafts.has(a.id) ? 'Έγραψες προσφορά · στείλε τη' : 'Σε διάλεξε · γράψε του προσφορά'}</strong>` : lost(a.id) ? `<strong class="pj-wait">${live && one(a.id).status !== 'picked' && one(a.id).status !== 'won' ? 'Το αίτημα έκλεισε' : 'Διάλεξε άλλον τεχνικό'}</strong>` : reply(a.id) ? '<strong class="pj-wait">Απάντησες · περιμένεις</strong>' : '';

  const retry = '<button type="button" class="ghost wide" data-retry>Δοκίμασε ξανά</button>';
  const state = () => !live.loaded() ? live.failed() ? `<div class="card"><b>Δεν φορτώθηκαν οι δουλειές</b><p>Έλεγξε τη σύνδεση στο internet.</p>${retry}</div>` : '<p class="lede" role="status">Φόρτωση…</p>' :
    !live.member() ? `<div class="card"><b>Σύντομα κοντά σου</b><p>${jobError({message: 'job_not_member'})}</p></div>` :
    !approved() ? '<div class="card"><b>Δεν έχεις εγκριθεί ακόμα ως τεχνικός</b><p>Τα αιτήματα τα βλέπουν μόνο τεχνικοί που έχουμε εγκρίνει, στην ειδικότητά τους. Γράψε μας στο myergolav@gmail.com ποια δουλειά κάνεις.</p></div>' :
    live.failed() ? `<p class="fd-hint" role="status">Χωρίς σύνδεση. Βλέπεις ό,τι είχε φορτωθεί.</p>${retry}` : '';
  // Χωρίς έγκριση, αλλά με δικό του αίτημα ή παλιά απάντηση: αυτά φαίνονται κανονικά.
  const approved = () => !live || live.tech?.() !== false || all().length > 0;
  // Εκτός δοκιμής, ή χωρίς τίποτα φορτωμένο: μόνο το μήνυμα, όχι φίλτρα και «Καμία δουλειά».
  const usable = () => !live || (live.member() && approved() && (live.loaded() || !live.failed()));
  /** more: από πάνω φαίνεται ήδη το δικό του αίτημα. */
  function empty(more){
    if(live && !live.loaded()) return '';
    const other = filter === 'mine' ? all().filter(a => !a.self && offered(a)).length : 0, none = more ? 'Καμία άλλη δουλειά' : 'Καμία δουλειά';
    const [title, text] = filter === 'sent' ? ['Δεν έχεις απαντήσει ακόμα', 'Οι δουλειές όπου δήλωσες διαθέσιμος θα είναι εδώ.'] : filter === 'urgent' ? [more ? 'Τίποτα άλλο επείγον τώρα' : 'Τίποτα επείγον τώρα', 'Μόλις ζητήσει κάποιος τεχνικό για σήμερα, θα το δεις εδώ.'] :
      other ? [none + ' στην ειδικότητά σου τώρα', other === 1 ? 'Υπάρχει 1 σε άλλη ειδικότητα.' : `Υπάρχουν ${other} σε άλλες ειδικότητες.`] : [none + ' εδώ τώρα', 'Μόλις ζητήσει κάποιος τεχνικό, θα το δεις εδώ.'];
    return `<div class="card"><b>${title}</b><p>${text}</p>${other ? '<button type="button" class="ghost wide" data-f="all">Δες όλες</button>' : ''}</div>`;
  }
  const card = a => a.id === dropped ? `<div class="card pj-dropped"><p role="status">Δεν θα το ξαναδείς.</p><button type="button" class="ghost" data-undo>Αναίρεση</button></div>` : `<article class="fd-card">${tag(a)}${head(a)}${a.text ? `<p class="pj-text">${esc(a.text)}</p>` : ''}
      <p class="pj-meta">${[a.when, a.budget !== 'Δεν ξέρω' && a.budget, a.photos && (a.photos === 1 ? '1 φωτογραφία' : a.photos + ' φωτογραφίες')].filter(Boolean).map(x => `<span${/Επείγον/.test(x) ? ' class="hot"' : ''}>${esc(x)}</span>`).join('')}</p>
      ${status(a)}<button type="button" class="ghost wide" data-open="${esc(a.id)}" aria-label="Δες το αίτημα: ${esc([a.jobs[0] || a.trade, a.area].join(', '))}">Δες το αίτημα</button>${live && !a.rel && !a.self ? `<button type="button" class="pj-skip" data-skip="${esc(a.id)}" aria-label="Δεν με ενδιαφέρει: ${esc([a.jobs[0] || a.trade, a.area].join(', '))}">Δεν με ενδιαφέρει</button>` : ''}</article>`;
  const cards = l => l.map(card).join('') + (l.some(a => !a.self && a.id !== dropped) ? '' : empty(l.length > 0));
  const listView = () => `<h1 tabindex="-1">Δουλειές κοντά σου</h1>
    <p class="lede">Άνθρωποι που ψάχνουν τεχνικό τώρα. Απαντάς μόνο όπου σε συμφέρει.</p>${live ? state() : ''}
    ${missed ? '<p class="notice" role="alert">Αυτό το αίτημα δεν είναι πια διαθέσιμο.</p>' : ''}
    ${!usable() ? '' : `${bell()}<div class="fd-chips pj-filter" role="group" aria-label="Φίλτρα">${chip('mine', tradesOf(trade()).length > 1 ? 'Οι ειδικότητές μου' : tradeOf(trade()) ? 'Η ειδικότητά μου' : 'Για μένα')}${chip('urgent', 'Επείγοντα')}${chip('all', `Όλες (${all().filter(offered).length})`)}${chip('sent', `Απάντησα (${all().filter(a => reply(a.id)).length})`)}</div>
    ${cards(list())}`}`;

  const row = (t, v) => v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '';
  const oneView = a => {
    const s = reply(a.id), own = a.id === 'own', c = live ? a.contact : own ? contactIfPicked() : null, q = live ? a.quote : own ? readRequest().quote : null;
    const won = q?.status === 'won', w = won ? null : drafts.get(a.id);      // w: γραμμένη στο κινητό, ο πελάτης δεν την έχει
    return `<h1 tabindex="-1">${esc(a.jobs.join(', ') || a.trade)}</h1>${tag(a)}${lost(a.id) || a.self ? '' : status(a)}
    <dl class="fd-sum pj-one">${row('Περιγραφή', a.text)}${row('Πού', [a.area, a.place, a.floor && 'Όροφος ' + a.floor].filter(Boolean).join(' · '))}${row('Πότε', [a.when, ...a.hours].join(' · '))}${row('Τι ζητά', a.want.join(' · '))}${row('Προϋπολογισμός', a.budget)}</dl>${live ? photoStrip(live, {...a, photos: a.shots}) : ''}
    ${a.self ? `<div class="card"><b>Είναι δικό σου αίτημα</b><p>Έτσι το βλέπουν οι άλλοι τεχνικοί, χωρίς το όνομα και το τηλέφωνό σου. Στο δικό σου αίτημα απαντά μόνο άλλος λογαριασμός.</p><button type="button" class="primary" data-client>${a.replies.length ? 'Δες τις απαντήσεις' : 'Άνοιξέ το στο «Ψάχνω τεχνικό»'}</button></div>` :
    picked(a.id) ? `<div class="card pj-won"><b>Σε διάλεξε ο πελάτης</b>${c ? `<dl class="fd-offer"><div><dt>Όνομα</dt><dd>${esc(c.name)}</dd></div><div><dt>${esc(c.contact || 'Τηλέφωνο')}</dt><dd>${esc(c.phone)}</dd></div></dl>${reach(c)}` : '<p>Τώρα βλέπεις όνομα και τηλέφωνο.</p>'}
        ${q ? `<p>${won ? `<strong class="pj-ok">Αποδέχτηκε την προσφορά.${live && !saved(q.id) ? ' Βρίσκεται στο κινητό όπου την έγραψες.' : ' Είναι στις Προσφορές, ως «Κλείστηκε».'}</strong>` : (live ? 'Έστειλες' : 'Έγραψες') + ' προσφορά ' + eur(q.total) + '. Περιμένεις τον πελάτη.'}</p>` : w ? '' : '<button type="button" class="primary" data-quote>Φτιάξε προσφορά</button>'}
        ${w ? `<p>${!q ? `Έγραψες προσφορά ${eur(w.sum.total)}. Ο πελάτης δεν τη βλέπει ακόμα στο ergolav.` : q.id === w.id ? `Μετά την άλλαξες: ${eur(w.sum.total)}. Ο πελάτης δεν βλέπει ακόμα την αλλαγή στο ergolav.` : `Έγραψες και άλλη, ${eur(w.sum.total)}. Ο πελάτης δεν τη βλέπει ακόμα στο ergolav.`}</p><button type="button" class="primary" data-show="${esc(w.id)}">Δες τη και στείλε τη</button>` : ''}
        ${live && q && q.id !== w?.id && saved(q.id) ? `<button type="button" class="ghost wide" data-show="${esc(q.id)}">Δες την προσφορά</button>` : ''}
        ${live && (q || w) && !won ? '<button type="button" class="ghost wide" data-quote>Γράψε νέα προσφορά στη θέση της</button>' : ''}
        ${own && !won ? '<button type="button" class="ghost wide" data-client>Δες το όπως ο πελάτης</button>' : ''}</div>${live && q && !won ? bell('tech') : ''}
      ${live && q ? `<h2 class="play-h2">${won ? 'Η προσφορά που αποδέχτηκε' : 'Τι βλέπει ο πελάτης'}</h2><article class="fd-card">${quoteLines(q, eur)}</article>` : ''}` :
    lost(a.id) ? `<div class="card"><b>${live && !['picked', 'won'].includes(a.status) ? 'Το αίτημα έκλεισε' : 'Διάλεξε άλλον τεχνικό'}</b><p>Η δουλειά δεν είναι πια διαθέσιμη.</p></div>` :
    s ? `<div class="card"><b>Απάντησες</b><p>${esc([s.when, priceText(s.price), s.note].filter(Boolean).join(' · '))}</p><p>Μόλις σε διαλέξει, βλέπεις όνομα και τηλέφωνο.</p>${live ? '' : `<button type="button" class="${own ? 'primary' : 'ghost wide'}" ${own ? 'data-client' : 'data-pick'}>${own ? 'Δες το όπως ο πελάτης' : 'Δες πώς είναι όταν σε διαλέξει'}</button>`}</div>${live ? bell('tech') : ''}` :
    `<p class="fd-hint">Όνομα, τηλέφωνο και ακριβή διεύθυνση τα βλέπεις μόνο αν σε διαλέξει.</p>
    <form class="pj-form" novalidate><h2 class="play-h2">Η απάντησή σου</h2>
      <div class="field"><label for="pjWhen">Πότε μπορείς;</label><input id="pjWhen" autocomplete="off" maxlength="60" placeholder="π.χ. σήμερα μετά τις 5"></div>
      <div class="fd-chips pj-when" role="group" aria-label="Έτοιμες απαντήσεις">${WHEN.map(w => `<button type="button" class="fd-chip" data-when="${w}">${w}</button>`).join('')}</div>
      <div class="field"><label for="pjPrice">Τιμή περίπου, € <small>(προαιρετικό)</small></label><input id="pjPrice" autocomplete="off" maxlength="12" placeholder="π.χ. 60–80"></div>
      <div class="field"><label for="pjNote">Μήνυμα <small>(προαιρετικό)</small></label><input id="pjNote" autocomplete="off" maxlength="200" placeholder="π.χ. Έχω το ανταλλακτικό μαζί μου"></div>
      <div class="fd-next"><p role="alert"></p><button class="primary" type="submit">Είμαι διαθέσιμος</button></div></form>`}${live && !a.self ? safetyLink(live, a.id, '', [a.jobs[0] || a.trade, a.area].join(', '), !won && !lost(a.id) && !!s) : ''}`;
  };
  const cur = () => all().find(a => a.id === open);
  function render(focus = true){
    if(live) drafts = written();
    const a = cur();
    gone = null;
    if(live && open && root.classList.contains('on') && accepted().some(x => x.id === open)) tell(open);      // το είδε μέσα στο αίτημα: η αρχική δεν το ξαναλέει
    repaint(root, (a ? oneView(a) : listView()) + (live ? '' : '<p class="play-free">Προεπισκόπηση: τίποτα δεν στέλνεται. Το δικό σου αίτημα συνδέεται μόνο μέσα σε αυτή την καρτέλα. Η προσφορά και ο πελάτης που γράφεις μένουν στη συσκευή σου.</p>'));
    const kept = typed.get(open), form = kept && root.querySelector('form');
    if(form){ typed.delete(open); for(const i of form.querySelectorAll('input')) i.value = kept[i.id]; }
    if(focus){ window.scrollTo({top: 0}); root.querySelector('h1').focus({preventScroll: true}); }
    if(live?.photos) loadPhotos(live, root);
  }
  /** Το αίτημα της ειδοποίησης, μόλις το έχουμε. sure: μόλις ρωτήσαμε τη βάση, άρα αν λείπει, δεν υπάρχει πια. */
  function arrive(sure = false){
    if(!want || !live.loaded() || !live.member() || !(one(want) || (sure && !live.failed()))) return false;
    if(one(want)){ open = want; direct = true; } else missed = true;
    want = ''; render();
    return true;
  }
  root.addEventListener('click', e => {
    const s = e.target.closest('button')?.dataset;
    if(!s || busy || (live && tapPhoto(live, e.target.closest('button')))) return;
    if('retry' in s) return void live.refresh();
    want = ''; missed = false;      // διάλεξε κάτι άλλο: η λίστα δεν του αλλάζει πια κάτω από το δάχτυλο
    if(s.skip){
      dropped = s.skip; skip.add(dropped); hide(dropped); render(false);
      return root.querySelector('[data-undo]')?.focus({preventScroll: true});
    }
    const was = dropped; dropped = '';
    if('undo' in s){ skip.delete(was); hide(was, false); render(false); return root.querySelector(`[data-open="${CSS.escape(was)}"]`)?.focus({preventScroll: true}); }
    if(s.f){ filter = s.f; render(false); }      // η εστίαση μένει στο φίλτρο
    else if(s.when){ root.querySelector('#pjWhen').value = s.when; root.querySelector('form [role=alert]').textContent = ''; }
    else if(s.open){ place = scrollY; open = s.open; direct = false; render(); }
    else if('pick' in s){ samplePicked.add(open); render(); }
    else if('client' in s) seeClient(open);
    else if(s.show) openQuote(s.show, open);
    else if('quote' in s) quote(cur(), live ? cur().contact : open === 'own' ? contactIfPicked() : null);
  });
  root.addEventListener('submit', e => {
    e.preventDefault();
    const v = id => root.querySelector(id).value.trim();
    if(!v('#pjWhen')){ root.querySelector('[role=alert]').textContent = 'Γράψε πότε μπορείς.'; return root.querySelector('#pjWhen').focus(); }
    const r = {name: name() || 'Τεχνικός', when: v('#pjWhen'), price: v('#pjPrice'), note: v('#pjNote')};
    if(live) return void send(r);
    if(open !== 'own') samples.set(open, r);
    else if(!setReply(r)){ root.querySelector('[role=alert]').textContent = 'Η δουλειά δεν είναι πια διαθέσιμη.'; return; }
    render();
  });
  // «Απάντησες» φαίνεται μόνο όταν το πει η βάση. Σε αποτυχία, ό,τι έγραψε μένει στη φόρμα.
  async function send(r){
    if(busy || gone) return;
    const id = open, me = live.user(), btn = root.querySelector('form .primary'), alert = root.querySelector('form [role=alert]');
    busy = true; btn.disabled = true; btn.textContent = 'Στέλνεται…'; alert.textContent = '';
    let bad = '';
    try { await live.reply(id, r); } catch(e) { bad = jobError(e); }
    busy = false;
    if(me !== live.user()) return;
    if(!bad){ if(open === id && root.classList.contains('on')) render(); return; }
    btn.disabled = false; btn.textContent = 'Δοκίμασε ξανά'; alert.textContent = bad;
    if(![JOB_MSG.offline, JOB_MSG.timeout].includes(bad)) void live.refresh();      // κάτι άλλαξε στο μεταξύ: να το δείξει, όχι να ξαναδοκιμάζει στα τυφλά
  }
  let owner = live?.user();
  onRequest(() => {
    if(live && owner !== live.user()){ owner = live.user(); open = null; filter = 'mine'; busy = missed = false; last = new Set(); want = dropped = ''; typed.clear(); skip.clear(); root.innerHTML = ''; if(root.classList.contains('on')) render(false); return; }
    if(live && busy) return;
    if(!root.classList.contains('on') || (want && arrive())) return;
    if(open === 'own' && !readRequest()) open = null;
    // Με τη βάση: η δουλειά έφυγε ενώ γράφει. Το λέμε, χωρίς να σβήσουμε το κείμενο.
    else if(live && open && root.querySelector('form') && (!cur() || lost(open)) && [...root.querySelectorAll('form input')].some(i => i.value)){
      gone = open; root.querySelector('form [role=alert]').textContent = jobError({message: 'job_not_open'}); root.querySelector('form .primary').disabled = true; return;
    }
    else if(live && open && !cur()) open = null;
    // Γράφει απάντηση τώρα: δεν του σβήνουμε ό,τι έγραψε, εκτός αν η δουλειά έφυγε.
    // Απάντησε ήδη από άλλο κινητό: δείχνουμε εκείνη την απάντηση, η φόρμα δεν έχει πια νόημα.
    else if([...root.querySelectorAll('form input')].some(i => i.value) && !lost(open) && !(live && reply(open))) return;
    render(false);
  });
  return {
    /** Τι να γράφει το κουμπί της αρχικής. */
    news(){
      if(live){
        const wait = due();
        drafts = written();
        if(wait.some(a => drafts.has(a.id))) return 'Έγραψες προσφορά: στείλε τη από το ergolav';      // ίσως την έστειλε ήδη ως PDF, από αλλού
        if(wait.length) return 'Σε διάλεξε πελάτης: γράψε του προσφορά';
        if(accepted().length) return 'Ο πελάτης αποδέχτηκε την προσφορά σου';
        const fresh = live.near().find(a => !a.rel && mine(a) && !hidden(a));
        return fresh ? 'Νέο αίτημα: ' + [fresh.jobs[0] || fresh.trade, fresh.area].join(', ') : '';
      }
      const r = readRequest(), q = r?.quote;
      if(!r || (r.picked && r.picked !== 'me')) return '';
      if(!r.picked) return r.reply ? '' : 'Νέο αίτημα: ' + [r.jobs[0] || r.trade, r.area].join(', ');
      return q?.status === 'won' ? 'Ο πελάτης αποδέχτηκε την προσφορά σου' : q ? '' : 'Σε διάλεξε πελάτης: γράψε του προσφορά';
    },
    /** Μισογραμμένη απάντηση που άφησε για μια ειδοποίηση, σε αίτημα που ακόμα περιμένει: με ξαναφόρτωμα θα χανόταν. */
    half: () => [...typed.keys()].some(id => one(id) && !closed(id) && !reply(id)),
    open(){
      open = null; want = dropped = ''; missed = false; filter = 'mine';
      // Η αρχική έγραφε ότι ο πελάτης αποδέχτηκε: τη βλέπει τώρα στη λίστα, και η αρχική δείχνει ξανά τα νέα αιτήματα. Αν έγραφε άλλο, περιμένει.
      last = new Set(live && !due().length ? accepted().map(a => a.id) : []);
      for(const id of last) tell(id);
      render(); live?.refresh();
    },
    /** Γύρισε σε αυτό το αίτημα από την προσφορά του, ή από την πλευρά του πελάτη. */
    again(id){ open = id; if(!cur()) open = null; render(); void live.refresh(); },
    /** Από ειδοποίηση: κατευθείαν αυτό το αίτημα. */
    async openOne(id){
      const form = root.querySelector('form');
      if(form && open !== id && [...form.elements].some(i => i.value)) typed.set(open, Object.fromEntries([...form.querySelectorAll('input')].map(i => [i.id, i.value])));
      want = id; open = null; dropped = ''; missed = false; filter = 'mine'; place = 0; last = new Set();
      if(!arrive()) render();
      await live.refresh();
      arrive(true);
    },
    /** Από το αίτημα πίσω στο ίδιο σημείο της λίστας, όχι στην αρχή της. leave: αν ήρθε από ειδοποίηση, κατευθείαν εκεί που ήταν πριν. */
    back(leave = false){
      if(busy) return true;
      if(!open || (leave && direct)) return false;
      const was = open;
      open = null; missed = false; render(false);
      window.scrollTo({top: place});
      (root.querySelector(`[data-open="${CSS.escape(was)}"]`) || root.querySelector('h1')).focus({preventScroll: true});
      return true;
    }
  };
}
