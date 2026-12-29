// «Ψάχνω τεχνικό» στην προεπισκόπηση της δημόσιας έκδοσης: αίτημα σε βήματα. Τα βήματα μένουν στη μνήμη της
// σελίδας και το έτοιμο αίτημα στην καρτέλα (src/play-request.js). Τίποτα δεν στέλνεται, και το λέει η οθόνη.
// Με live (REQUESTS_ENABLED): το αίτημα φεύγει στη βάση, και οι απαντήσεις έρχονται από άλλες συσκευές.
import { safetyLink } from './play-safety.js';
import { esc } from './html.js';
import { shrink, src, photoStrip, loadPhotos, tapPhoto, saveUpload, readUpload, dropUpload } from './play-photos.js';
import { keepRequest, readRequest, setPicked, acceptQuote, clearRequest, onRequest, jobError, JOB_MSG, saveDraft, readDraft, dropDraft, ago, priceText, publicPart } from './play-request.js';

export const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// [όνομα, εικονίδιο, συχνές δουλειές]
export const TRADES = [
  ['Υδραυλικός', '<path d="M4 9h9a4 4 0 0 1 4 4v1M4 5v8M10 9V5M7 5h6M14 14h6v2h-6zM17 19v2"/>', ['Διαρροή', 'Βουλωμένη αποχέτευση', 'Αλλαγή μπαταρίας', 'Λεκάνη ή καζανάκι', 'Θερμοσίφωνας', 'Νέο μπάνιο']],
  ['Ηλεκτρολόγος', '<path d="M13 2 5 13h6l-1 9 8-12h-6z"/>', ['Πέφτει το ρελέ', 'Πρίζα ή διακόπτης', 'Φωτιστικά', 'Πίνακας', 'Νέα εγκατάσταση', 'Πιστοποιητικό ΥΔΕ']],
  ['Κλιματισμός', '<path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10M9 3.5l3 3 3-3M9 20.5l3-3 3 3"/>', ['Συντήρηση', 'Τοποθέτηση νέου', 'Δεν ψύχει ή δεν ζεσταίνει', 'Στάζει νερά', 'Μετακίνηση']],
  ['Βαψίματα', '<path d="M4 4h13v5H4zM17 6h3v6h-9v3M9.500 15h3v6h-3z"/>', ['Βάψιμο δωματίου', 'Βάψιμο σπιτιού', 'Εξωτερικά', 'Υγρασία ή μούχλα', 'Κάγκελα ή πόρτες']],
  ['Πλακάς', '<path d="M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z"/>', ['Μπάνιο', 'Κουζίνα', 'Δάπεδο', 'Σπασμένα πλακάκια', 'Αρμοί']],
  ['Ξυλουργός', '<path d="M3 17 15 5l4 4L7 21H3zM13 7l4 4M6 14l2 2M9 11l2 2"/>', ['Πόρτα', 'Ντουλάπα', 'Κουζίνα', 'Πάτωμα', 'Επισκευή επίπλου']],
  ['Κουφώματα', '<path d="M4 3h16v18H4zM12 3v18M4 12h16M9.500 7.500v1"/>', ['Νέα κουφώματα', 'Δεν κλείνει καλά', 'Τζάμι', 'Σίτες', 'Ρολά ή παντζούρια']],
  ['Μονώσεις', '<path d="M2 12 12 4l10 8M5 10v10h14V10M8 15q2-2 4 0t4 0"/>', ['Ταράτσα', 'Υγρασία', 'Θερμοπρόσοψη', 'Κεραμίδια', 'Υπόγειο']],
  ['Κλειδαράς', '<path d="M14.500 9.500a4.500 4.500 0 1 0-3 3L20 21h2v-3l-7.500-7.500M7 8h.01"/>', ['Κλειδώθηκα έξω', 'Αλλαγή κλειδαριάς', 'Πόρτα ασφαλείας', 'Αντίγραφο']],
  ['Συσκευές', '<path d="M5 2h14v20H5zM5 7h14M8 4.500h2"/><circle cx="12" cy="14" r="4"/>', ['Πλυντήριο', 'Ψυγείο', 'Κουζίνα', 'Πλυντήριο πιάτων', 'Στεγνωτήριο']],
  ['Ανακαίνιση', '<path d="M3 21V10l9-7 9 7v11zM9 21v-6h6v6"/>', ['Όλο το σπίτι', 'Μπάνιο', 'Κουζίνα', 'Κατάστημα', 'Airbnb']],
  ['Άλλο', '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>', []]
];
const PLACE = ['Σπίτι', 'Πολυκατοικία', 'Κατάστημα ή γραφείο', 'Airbnb'];
const WHEN = ['Επείγον, σήμερα', 'Τις επόμενες μέρες', 'Μέσα στον μήνα', 'Μόνο για τιμή'];
const HOURS = ['Πρωί', 'Μεσημέρι', 'Απόγευμα', 'Σαββατοκύριακο'];
const WANT = ['Άδεια ή πιστοποίηση', 'Εγγύηση στη δουλειά', 'Απόδειξη ή τιμολόγιο', 'Καλές αξιολογήσεις', 'Εμπειρία σε ίδια δουλειά', 'Να φέρει τα υλικά', 'Να δει τον χώρο πρώτα', 'Κοντά στην περιοχή μου', 'Να μιλά αγγλικά'];
const BUDGET = ['Δεν ξέρω', 'Έως 100 €', '100–300 €', '300–1.000 €', 'Πάνω από 1.000 €'];
const OFFERS = ['Έως 3 προσφορές', 'Έως 5 προσφορές', 'Τον πρώτο διαθέσιμο'];
const CONTACT = ['Τηλέφωνο', 'Viber', 'WhatsApp'];
const TITLES = ['Τι τεχνικό ψάχνεις;', 'Τι πρέπει να γίνει;', 'Πού και πότε;', 'Πώς τον θέλεις;', 'Πώς σε βρίσκει;', 'Έλεγξε το αίτημα'];
const MAX_PHOTOS = 4, MAX_OPEN = 3;      // MAX_OPEN: το ίδιο όριο έχει η βάση (job_limit_open)

export const blank = () => ({trade: '', jobs: [], text: '', area: '', place: '', floor: '', when: '', hours: [], want: [], budget: '', offers: '', name: '', phone: '', contact: 'Τηλέφωνο', ok: false});

/** Τι λείπει για να προχωρήσει το βήμα· '' αν είναι εντάξει. */
export function missing(step, d){
  if(step === 0) return d.trade ? '' : 'Διάλεξε ειδικότητα.';
  if(step === 1) return d.jobs.length || d.text.trim().length >= 5 ? '' : 'Διάλεξε μία δουλειά ή γράψε δυο λόγια.';
  if(step === 2) return !d.area.trim() ? 'Γράψε την περιοχή.' : !d.place ? 'Διάλεξε τι χώρος είναι.' : !d.when ? 'Διάλεξε πότε τον χρειάζεσαι.' : '';
  if(step === 4) return !d.name.trim() ? 'Γράψε το όνομά σου.' : d.phone.replace(/\D/g, '').length < 10 ? 'Γράψε ένα τηλέφωνο με τουλάχιστον 10 ψηφία.' :
    !d.ok ? 'Χρειαζόμαστε τη συγκατάθεσή σου για να δείξουμε το αίτημα σε τεχνικούς.' : '';
  return '';
}

/** Τηλέφωνο μέσα στο κείμενο που βλέπουν όλοι οι τεχνικοί: 10 ψηφία, και με κενά ή παύλες ανάμεσα. */
export const hasPhone = (...texts) => texts.some(t => /(?:\d[\s.\-/()]*){10}/.test(String(t || '')));
export const NO_PHONE = 'Μη γράφεις τηλέφωνο εδώ. Το βάζεις στο τέλος και το βλέπει μόνο όποιος διαλέξεις.';

/** Ποιο πεδίο εννοεί το missing: εκεί πάει η εστίαση. */
const spot = (step, d) => step === 2 ? !d.area.trim() ? '#fd-area' : !d.place ? '[data-key=place]' : '[data-key=when]' :
  step === 4 ? !d.name.trim() ? '#fd-name' : d.phone.replace(/\D/g, '').length < 10 ? '#fd-phone' : '[data-ok]' : '';

/** Ξαναζωγραφίζει χωρίς να χάνεται η θέση όποιου δουλεύει με πληκτρολόγιο ή αναγνώστη οθόνης: το ίδιο κουμπί ξαναπαίρνει την
 *  εστίαση. Αν δεν υπάρχει πια, την παίρνει ο τίτλος. */
export function repaint(root, html){
  const a = document.activeElement, had = a && a !== root && root.contains(a);
  const key = !had ? '' : a.id ? '#' + CSS.escape(a.id) : a.getAttributeNames().filter(n => n.startsWith('data-')).map(n => `[${n}="${CSS.escape(a.getAttribute(n))}"]`).join('');
  root.innerHTML = html;
  if(!had) return;
  const same = key && root.querySelector(key);
  if(same) same.focus({preventScroll: true});
  if(!same || document.activeElement !== same) root.querySelector('h1')?.focus({preventScroll: true});      // έφυγε ή κλείδωσε όσο στέλνεται
}

/** Σύνολο και γραμμές μιας προσφοράς, ίδια για τον πελάτη και για τον τεχνικό που την έστειλε. */
export const quoteLines = (q, eur) => `<div class="fd-total"><span>Σύνολο με ΦΠΑ</span><b>${eur(q.total)}</b></div>
        <dl class="fd-offer">${q.rows.map(x => `<div><dt>${esc(x.name)}</dt><dd>${x.mat > 0 ? eur(x.mat) : 'στην εργασία'}</dd></div>`).join('')}<div><dt>Εργασία</dt><dd>${eur(q.lab ?? 0)}</dd></div></dl>`;

/** Οι γραμμές της σύνοψης: [βήμα, τίτλος, κείμενο]. */
export function summary(d, photos = 0, unsent = false){
  const j = (...x) => x.flat().filter(Boolean).join(' · ');
  return [
    [0, 'Ειδικότητα', d.trade],
    [1, 'Δουλειά', j(d.jobs, d.text.trim(), photos ? (photos === 1 ? '1 φωτογραφία' : photos + ' φωτογραφίες') + (unsent ? (photos === 1 ? ' (δεν στέλνεται)' : ' (δεν στέλνονται)') : '') : '')],
    [2, 'Πού και πότε', j(d.area.trim(), d.place, d.floor.trim() && 'Όροφος ' + d.floor.trim(), d.when, d.hours)],
    [3, 'Ο τεχνικός', j(d.want, d.budget && (d.budget === 'Δεν ξέρω' ? 'Χωρίς προϋπολογισμό' : d.budget), d.offers) || 'Χωρίς προτιμήσεις'],
    [4, 'Επικοινωνία', j(d.name.trim(), d.phone.trim(), d.contact)]
  ];
}

/** bell(): ο διακόπτης των ειδοποιήσεων (src/play-push.js), '' αν δεν υπάρχει. seen(id): ο πελάτης βλέπει τώρα αυτό το αίτημα. */
export function mountFind(root, {seeTech = () => {}, eur = String, live = null, login = () => {}, newId = () => crypto.randomUUID(), bell = () => '', seen = () => {}} = {}){
  let d = blank(), step = 0, photos = [], done = !live && !!readRequest();
  // live: ποιο αίτημα δείχνει, τι στέλνεται τώρα, μήνυμα, «σίγουρα;», το id της τωρινής φόρμας και όσα δοκιμάστηκαν χωρίς απάντηση.
  let sel = null, busy = '', note = '', sure = '', id = null, sentAs = '', tried = [];
  // edit: πάτησε «Άλλαξε» στη σύνοψη, άρα γυρίζει εκεί. again: η αποστολή απέτυχε, άρα «Δοκίμασε ξανά». resent: ποιο αίτημα που έληξε ξαναστέλνει.
  let edit = false, again = false, resent = '', taps = 0;
  // Από ειδοποίηση. want: το αίτημα που περιμένει να φορτωθεί. missed: δεν το είχε η τελευταία λίστα.
  let want = '', missed = '';
  // Με REQUEST_PHOTOS_ENABLED οι φωτογραφίες φεύγουν: photos = έτοιμες εικόνες (base64), up = όσες ανεβαίνουν τώρα.
  const ph = !!live?.photos;
  const refused = new Set();      // αιτήματα με φωτογραφία που δεν δέχτηκε η βάση
  let ups = [], going = false, fixing = 0, form = 0;
  const restore = () => { const v = live && readDraft(live.user()); if(!v) return false; d = {...blank(), ...v.d}; id = v.id; sentAs = v.sent; tried = v.tried; if(ph) photos = v.photos; if(v.lost) note = 'Οι φωτογραφίες δεν κρατήθηκαν. Πρόσθεσέ τες ξανά, αν θέλεις.'; step = 5; done = false; return true; };
  const drop = () => { if(!ph) photos.forEach(p => URL.revokeObjectURL(p)); photos = []; form++; };
  const pic = p => ph ? src(p) : p;
  const chips = (key, list, many = false) => `<div class="fd-chips" role="group">${list.map(v =>
    `<button type="button" class="fd-chip" data-key="${key}" data-many="${many ? 1 : ''}" data-v="${esc(v)}" aria-pressed="${many ? d[key].includes(v) : d[key] === v}">${esc(v)}</button>`).join('')}</div>`;
  const q = (label, body, opt = false) => `<fieldset class="fd-q"><legend>${label}${opt ? ' <small>(προαιρετικό)</small>' : ''}</legend>${body}</fieldset>`;
  const input = (key, label, extra = '', fill = 'off') => `<div class="field"><label for="fd-${key}">${label}</label><input id="fd-${key}" data-in="${key}" value="${esc(d[key])}" autocomplete="${fill}" enterkeyhint="${key === 'name' ? 'next' : 'done'}" ${extra}></div>`;
  const trade = () => TRADES.find(t => t[0] === d.trade);

  const box = () => `${photos.map((p, i) => `<div><img src="${pic(p)}" alt="Φωτογραφία ${i + 1}"><button type="button" data-del="${i}" aria-label="Αφαίρεση φωτογραφίας ${i + 1}">×</button></div>`).join('')}
        ${fixing ? '<div class="fd-add" role="status"><span>Ετοιμάζεται…</span></div>' : photos.length < MAX_PHOTOS ? `<label class="fd-add">${icon('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>')}<span>Πρόσθεσε</span><input type="file" accept="image/*" multiple data-photo></label>` : ''}`;
  const views = [
    () => `<div class="fd-trades">${TRADES.map(([n, i]) => `<button type="button" class="fd-trade" data-trade="${n}" aria-pressed="${d.trade === n}">${icon(i)}<span>${n}</span></button>`).join('')}</div>`,
    () => (trade()?.[2].length ? q('Συχνές δουλειές', chips('jobs', trade()[2], true)) : '') +
      `<div class="field"><label for="fd-text">Περίγραψέ το</label><textarea id="fd-text" data-in="text" rows="4" maxlength="600" placeholder="π.χ. Στάζει ο σωλήνας κάτω από τον νεροχύτη από χθες">${esc(d.text)}</textarea></div>` +
      q('Φωτογραφίες', `<div class="fd-photos" data-box>${box()}</div>
        <p class="fd-hint">${ph ? `Έως ${MAX_PHOTOS}. Όσο είναι ανοιχτό το αίτημα τις βλέπουν οι τεχνικοί, και μετά μόνο όποιος διαλέξεις. Δείξε τη δουλειά, όχι πρόσωπα, χαρτιά ή κάτι που δείχνει ποιος είσαι.` : live ? 'Οι φωτογραφίες δεν στέλνονται ακόμα. Μένουν μόνο σε αυτή την οθόνη, για να τις δείξεις στον τεχνικό.' : `Έως ${MAX_PHOTOS}. Ο τεχνικός καταλαβαίνει πιο γρήγορα και δίνει πιο σωστή τιμή.`}</p>`, true),
    () => input('area', 'Περιοχή', 'maxlength="80" placeholder="π.χ. Παγκράτι, Αθήνα"') + q('Τι χώρος είναι;', chips('place', PLACE)) +
      input('floor', 'Όροφος <small>(προαιρετικό)</small>', 'maxlength="20" placeholder="π.χ. 3ος, χωρίς ασανσέρ"') +
      q('Πότε τον χρειάζεσαι;', chips('when', WHEN)) + q('Ποιες ώρες μπορείς;', chips('hours', HOURS, true), true),
    () => q('Τι μετράει για σένα;', chips('want', WANT, true), true) + q('Τι θέλεις να ξοδέψεις περίπου;', chips('budget', BUDGET), true) +
      q('Πόσες απαντήσεις θέλεις;', chips('offers', OFFERS), true),
    () => input('name', 'Όνομα', 'maxlength="80"', 'name') + input('phone', 'Τηλέφωνο', 'type="tel" inputmode="tel" maxlength="30"', 'tel') +
      q('Πώς προτιμάς να σε βρει;', chips('contact', CONTACT)) +
      `<label class="play-check"><input type="checkbox" data-ok ${d.ok ? 'checked' : ''}><span>Συμφωνώ να δουν το αίτημά μου${ph && photos.length ? ' και τις φωτογραφίες μου' : ''} ${d.trade === 'Άλλο' ? 'όλοι οι τεχνικοί του ergolav' : 'οι τεχνικοί του ergolav αυτής της ειδικότητας'}, από κάθε περιοχή. Το όνομα και το τηλέφωνό μου τα βλέπει μόνο όποιος διαλέξω.</span></label>`,
    () => `<dl class="fd-sum">${summary(d, photos.length, !!live && !ph).map(([s, t, v]) => `<div><dt>${t}</dt><dd>${esc(v)}</dd><dd class="fd-edit"><button type="button" class="linkbtn" data-go="${s}" aria-label="Άλλαξε: ${t}">Άλλαξε</button></dd></div>`).join('')}</dl>
      ${photos.length ? `<div class="fd-photos">${photos.map((p, i) => `<div><img src="${pic(p)}" alt="Φωτογραφία ${i + 1}"></div>`).join('')}</div>` : ''}`
  ];
  // Παραδείγματα απαντήσεων, για να φαίνεται η σύγκριση.
  const EXAMPLES = [['ex1', 'Τεχνικός Α', 'Αύριο το πρωί', '70–90', 'Έρχομαι πρώτα να το δω, χωρίς χρέωση.'], ['ex2', 'Τεχνικός Β', 'Σήμερα το βράδυ', '110', 'Έχω τα υλικά μαζί μου.']];
  const person = (r, name, when, price, note, extra = '', tag = '', at = '') => `<article class="fd-card">${tag ? `<small class="fd-tag">${tag}</small>` : ''}
    <div class="fd-who"><span aria-hidden="true">${icon(TRADES.find(t => t[0] === r.trade)?.[1] || '')}</span><div><b>${esc(name)}</b><p>${esc(r.trade)}${at ? ` · <span data-ago="${esc(at)}">${ago(at)}</span>` : ''}</p></div></div>
    <dl class="fd-offer"><div><dt>Μπορεί</dt><dd>${esc(when)}</dd></div>${priceText(price) ? `<div><dt>Τιμή περίπου</dt><dd>${esc(priceText(price))}</dd></div>` : ''}</dl>${note ? `<p class="pj-text">${esc(note)}</p>` : ''}${extra}</article>`;
  const track = at => `<ol class="fd-track">${['Στάλθηκε', 'Απάντησαν', 'Διάλεξες', 'Προσφορά', 'Κλείστηκε'].map((t, i) => `<li${i <= at ? ' class="on"' : ''}${i === at ? ' aria-current="step"' : ''}>${t}</li>`).join('')}</ol>`;
  const quoteCard = (q, end) => `<article class="fd-card">${quoteLines(q, eur)}
        ${end}</article>`;
  function doneView(){
    const r = readRequest(), q = r.quote, me = r.reply, won = q?.status === 'won';
    const at = won ? 4 : q ? 3 : r.picked ? 2 : me ? 1 : 0;
    const pick = id => `<button type="button" class="${id === 'me' ? 'primary' : 'ghost wide'}" data-pick="${id}">Διαλέγω αυτόν</button>`;
    let body;
    if(!r.picked) body = `<h2 class="play-h2">Απαντήσεις (${EXAMPLES.length + (me ? 1 : 0)})</h2>
      ${me ? person(r, me.name, me.when, me.price, me.note, pick('me')) : `<div class="card"><b>Απάντησε εσύ σαν τεχνικός</b><p>Πέρνα από την άλλη πλευρά και η απάντησή σου θα εμφανιστεί εδώ.</p><button type="button" class="primary fd-see" data-tech>Δες το όπως ο τεχνικός</button></div>`}
      ${EXAMPLES.map(([id, ...x]) => person(r, ...x, pick(id), 'Παράδειγμα')).join('')}`;
    else if(r.picked !== 'me'){ const x = EXAMPLES.find(e => e[0] === r.picked) || EXAMPLES[0];
      body = `<h2 class="play-h2">Διάλεξες</h2>${person(r, ...x.slice(1), '<p class="fd-hint">Αυτός είναι παράδειγμα, οπότε η διαδρομή σταματά εδώ. Κάνε νέο αίτημα και απάντησε εσύ σαν τεχνικός, για να τη δεις ολόκληρη.</p>', 'Παράδειγμα')}`; }
    else body = `<h2 class="play-h2">${won ? 'Κλείσατε τη δουλειά' : q ? 'Η προσφορά του' : 'Διάλεξες'}</h2>
      ${q ? quoteCard(q, won ? '<strong class="pj-ok">Την αποδέχτηκες. Ο τεχνικός το βλέπει στις προσφορές του.</strong>' : '<button type="button" class="primary" data-accept>Αποδέχομαι την προσφορά</button>') : ''}
      ${person(r, me.name, me.when, me.price, me.note, q ? '' : '<p class="fd-hint">Έχει τώρα το όνομα και το τηλέφωνό σου. Μόλις γράψει την προσφορά, θα τη δεις εδώ.</p>')}
      ${won ? '' : '<button type="button" class="ghost wide" data-tech>Δες το όπως ο τεχνικός</button>'}`;
    return `<h1 tabindex="-1">Το αίτημά σου</h1><p class="lede">${esc([r.jobs[0] || r.trade, r.area, r.when].join(' · '))}</p>${track(at)}${body}
      <button type="button" class="linkbtn fd-new" data-new>Νέο αίτημα</button>`;
  }

  // ── Με τη βάση ──
  const isOpen = r => r.status === 'open' && !r.expired, full = () => live.mine().filter(isOpen).length >= MAX_OPEN;
  /** Πόσο περιμένει τον πελάτη: 2 προσφορά για αποδοχή, 1 απαντήσεις, 0 τίποτα. */
  const need = r => r.quote && r.status !== 'won' ? 2 : isOpen(r) && r.replies.length ? 1 : 0;
  // Χωρίς επιλογή, πρώτα όποιο τον περιμένει περισσότερο, μετά το πιο νέο.
  const cur = () => { const all = live.mine(); return all.find(r => r.id === sel) || all.reduce((a, r) => a && need(a) >= need(r) ? a : r, undefined); };
  // Ποιο ποσό έχει ήδη δει, ανά προσφορά: στην καρτέλα, ώστε να το θυμάται και μετά από ξαναφόρτωμα. Μόνο κωδικοί και ποσά.
  const SEEN = 'ergolav.play.quotes';
  const seenAll = () => { try { return JSON.parse(sessionStorage.getItem(SEEN)) || {}; } catch { return {}; } };
  const seenQuote = {
    get: k => seenAll()[live.user() + k],
    set(k, v){ try { sessionStorage.setItem(SEEN, JSON.stringify({...seenAll(), [live.user() + k]: v})); } catch { /* τίποτα */ } },
    clear(){ try { sessionStorage.removeItem(SEEN); } catch { /* τίποτα */ } }
  };
  const retry = `<button type="button" class="ghost wide" data-retry>Δοκίμασε ξανά</button>`;
  function liveView(){
    const r = cur(), old = live.failed() ? `<p class="fd-hint" role="status">Χωρίς σύνδεση. Βλέπεις ό,τι είχε φορτωθεί.</p>${retry}` : '';
    if(!live.loaded()) return `<h1 tabindex="-1">Το αίτημά σου</h1>${live.failed() ? `<div class="card"><b>Δεν φορτώθηκαν τα αιτήματά σου</b><p>Έλεγξε τη σύνδεση στο internet.</p>${retry}</div>` : '<p class="lede" role="status">Φόρτωση…</p>'}`;
    if(!live.member()) return `<h1 tabindex="-1">Το αίτημά σου</h1><div class="card"><b>Σύντομα κοντά σου</b><p>${jobError({message: 'job_not_member'})}</p></div>`;
    if(want) return '<h1 tabindex="-1">Το αίτημά σου</h1><p class="lede" role="status">Φόρτωση…</p>';
    const lost = missed && !live.failed() ? '<p class="notice" role="alert">Αυτό το αίτημα δεν υπάρχει πια.</p>' : '';
    if(!r) return `<h1 tabindex="-1">Το αίτημά σου</h1>${lost}<div class="card"><b>Δεν έχεις ανοιχτό αίτημα</b></div><button type="button" class="linkbtn fd-new" data-new>Νέο αίτημα</button>`;
    sel = r.id;                                   // ό,τι φαίνεται είναι αυτό που αλλάζουν τα κουμπιά
    if(note === JOB_MSG.job_limit_open && !full()) note = '';      // έκλεισε κάποιο, ίσως από άλλο κινητό
    const q = r.quote, won = r.status === 'won', chosen = r.replies.find(y => y.id === r.picked), dead = r.status === 'open' && r.expired;
    const at = won ? 4 : q ? 3 : chosen ? 2 : r.replies.length ? 1 : 0;
    // Η προσφορά άλλαξε ενώ την κοιτά: το λέμε, και το κουμπί περιμένει 2″ ώστε να μην πατηθεί για το παλιό ποσό.
    const was = seenQuote.get(r.id);
    if(q && !won && was && was.version !== q.version){ seenQuote.set(r.id, {version: q.version, total: q.total, before: was.total, since: Date.now()}); }
    else if(q && !was) seenQuote.set(r.id, {version: q.version, total: q.total});
    const fresh = q && !won ? seenQuote.get(r.id) : null, hold = !!fresh?.since && Date.now() - fresh.since < 2000;
    if(hold) setTimeout(() => { if(done && !busy && root.classList.contains('on')) render(false); }, 2100);
    const changed = fresh?.since ? `<p class="fd-hint" role="status">Ο τεχνικός άλλαξε την προσφορά. ${fresh.before === q.total ? 'Το σύνολο είναι ίδιο. Δες τις γραμμές.' : `Πριν ήταν ${eur(fresh.before)}, τώρα είναι ${eur(q.total)}.`}</p>` : '';
    const b = (kind, attr, text) => `<button type="button" class="${kind}" ${attr} ${busy ? 'disabled' : ''}>${text}</button>`;
    const body = dead ? '<div class="card"><b>Το αίτημα έληξε</b><p>Μένει ανοιχτό 14 μέρες. Αν ψάχνεις ακόμα τεχνικό, στείλ’ το ξανά: είναι έτοιμο, το ελέγχεις και φεύγει.</p><button type="button" class="primary" data-again>Στείλ’ το ξανά</button></div>' :
      !chosen ? `<h2 class="play-h2">Απαντήσεις (${r.replies.length})</h2>
        ${r.replies.map(y => person(r, y.name, y.when, y.price, y.note, b('primary', `data-choose="${esc(y.id)}"`, busy === y.id ? 'Περίμενε…' : 'Διαλέγω αυτόν') + safetyLink(live, r.id, y.id, y.name), '', y.at)).join('') ||
          '<div class="card"><b>Δεν έχει απαντήσει κανείς ακόμα</b><p>Μόλις απαντήσει τεχνικός, θα τον δεις εδώ. Το αίτημα μένει ανοιχτό 14 μέρες.</p></div>'}` :
      `<h2 class="play-h2">${won ? 'Κλείσατε τη δουλειά' : q ? 'Η προσφορά του' : 'Διάλεξες'}</h2>
      ${q ? quoteCard(q, won ? '<strong class="pj-ok">Την αποδέχτηκες. Ο τεχνικός το βλέπει στις προσφορές του.</strong>' : changed + b('primary', `data-yes="${+q.version}" ${hold ? 'disabled' : ''}`, busy === 'yes' ? 'Περίμενε…' : 'Αποδέχομαι την προσφορά')) : ''}
      ${person(r, chosen.name, chosen.when, chosen.price, chosen.note, (q ? '' : '<p class="fd-hint">Έχει τώρα το όνομα και το τηλέφωνό σου. Μόλις γράψει την προσφορά, θα τη δεις εδώ.</p>') + safetyLink(live, r.id, chosen.id, chosen.name, !won))}`;
    const pickOne = live.mine().length > 1 ? `<div class="fd-chips pj-filter" role="group" aria-label="Τα αιτήματά σου">${live.mine().map(x =>
      `<button type="button" class="fd-chip" data-sel="${esc(x.id)}" aria-pressed="${x === r}">${esc([x.jobs[0] || x.trade, x.area].join(', '))}${['', ` (${x.replies.length})`, ' · προσφορά'][need(x)]}</button>`).join('')}</div>` : '';
    return `<h1 tabindex="-1">Το αίτημά σου</h1>${lost}${pickOne}<p class="lede">${esc([r.jobs[0] || r.trade, r.area, r.when].join(' · '))}</p>${track(at)}${old}${ph ? uploadLine(r) + photoStrip(live, r) : ''}
      ${note ? `<div class="fd-next"><p role="alert">${esc(note)}</p></div>` : ''}${body}${dead || won ? '' : bell()}
      ${sure === r.id ? `<div class="card"><b>Να κλείσει το αίτημα;</b><p>Δεν θα δέχεται πια απαντήσεις. ${ph && r.photos?.length ? 'Το τηλέφωνό σου και οι φωτογραφίες σβήνονται.' : 'Το τηλέφωνό σου σβήνεται.'}</p>${b('primary', 'data-end', busy === 'close' ? 'Περίμενε…' : 'Ναι, κλείσ’ το')}<button type="button" class="ghost wide" data-keep>Όχι, κράτα το</button></div>` : ''}
      <button type="button" class="linkbtn fd-new" data-new>Νέο αίτημα</button>${won || sure === r.id ? '' : '<button type="button" class="linkbtn fd-new" data-ask>Κλείσε αυτό το αίτημα</button>'}`;
  }
  // ── Ανέβασμα: το αίτημα έχει ήδη σταλεί. Μία μία, αίτημα προς αίτημα, και ό,τι δεν ανέβηκε μένει για «Δοκίμασε ξανά» ──
  const many = n => n === 1 ? '1 φωτογραφία' : n + ' φωτογραφίες';
  function uploadLine(r){
    const u = ups.find(x => x.id === r.id), other = ups.find(x => x.failed && x.id !== r.id && live.mine().some(m => m.id === x.id));
    return (refused.has(r.id) ? '<p class="fd-hint" role="status">Μία φωτογραφία δεν έγινε δεκτή. Το αίτημα στάλθηκε κανονικά.</p>' : '') +
      (other ? `<p class="fd-hint" role="status">Σε άλλο αίτημά σου δεν ανέβηκαν φωτογραφίες. <button type="button" class="linkbtn" data-sel="${esc(other.id)}">Δες το</button></p>` : '') + (!u ? '' : u.failed ? `<div class="card"><b>${u.left.length === 1 ? 'Δεν ανέβηκε' : 'Δεν ανέβηκαν'} ${many(u.left.length)}</b><p>Το αίτημα στάλθηκε κανονικά.</p><button type="button" class="ghost wide" data-up>Δοκίμασε ξανά</button></div>` :
      `<p class="fd-hint" role="status" data-uploading>Το αίτημα στάλθηκε. Ανεβαίνει ${u.total - u.left.length + 1} από ${many(u.total)}. Μην κλείσεις τη σελίδα.</p>`);
  }
  const show = () => { if(done && !busy && root.classList.contains('on')) render(false); };
  const store = () => saveUpload(ups.map(({id, uid, at, total, left}) => ({id, uid, at, total, left})));
  async function upload(){
    if(going) return;
    going = true;
    for(let u; (u = ups.find(x => !x.failed));){
      const me = live.user();
      let bad = '';
      try { await live.addPhoto(u.id, u.left[0].n, u.left[0].b64); } catch(e) { bad = e?.message || 'other'; }
      if(me !== live.user()) break;
      // Το αίτημα έκλεισε ή προχώρησε: δεν έχει νόημα να ξαναδοκιμάσει. Μία που δεν έγινε δεκτή: συνεχίζει με τις επόμενες.
      if(['job_not_open', 'job_not_yours', 'job_not_member'].includes(bad)) u.left = [];
      else if(['job_invalid', 'job_limit_day'].includes(bad)){ u.left.shift(); refused.add(u.id); }
      else if(!bad) u.left.shift();
      else u.failed = true;
      if(!u.left.length){ ups = ups.filter(x => x !== u); void live.refresh(); }
      store(); show();
    }
    going = false;
  }
  function startUpload(id, list){
    if(!list.length) return;
    ups.push({id, uid: live.user(), at: Date.now(), total: list.length, left: list.map((b64, i) => ({n: i + 1, b64}))});
    store();
    void upload();
  }
  /** Μία ενέργεια τη φορά: το δεύτερο πάτημα δεν κάνει τίποτα, και τίποτα δεν φαίνεται έτοιμο αν δεν το πει η βάση. */
  async function doing(name, f){
    if(busy) return false;
    const me = live.user();
    busy = name; note = ''; render(false);
    let ok = false, bad = '';
    try { await f(); ok = true; } catch(e) { bad = jobError(e); if(!/offline|timeout/.test(e?.message)) live.refresh(); }
    if(me !== live.user()) return false;
    busy = ''; note = bad;
    render(false);
    if(bad) root.querySelector('[role=alert]')?.scrollIntoView({block: 'nearest'});
    return ok;
  }
  async function send(){
    if(busy) return;
    // Ίδιο αίτημα ξανά: ίδιο id, άρα ποτέ διπλό. Το άλλαξε μετά από αποτυχία: νέο id, και το παλιό κλείνει αν είχε φτάσει.
    const now = JSON.stringify(d);
    if(!id || (sentAs && sentAs !== now)){ if(id) tried.push(id); id = newId(); }
    // Δεν χωρούν οι φωτογραφίες στην καρτέλα: τουλάχιστον το αίτημα να μη χαθεί στη σύνδεση, και να το πούμε.
    const keep = (uid, more) => { if(!saveDraft(id, d, uid, undefined, undefined, {...more, photos: ph ? photos : []})) saveDraft(id, d, uid, undefined, undefined, {...more, lost: true}); };
    if(!live.user()){ keep('', {tried}); return login(); }
    sentAs = now;
    keep(live.user(), {sent: now, tried});
    const mine = id;
    // Μετά τη διόρθωση κλείνει ό,τι μπορεί να είχε φτάσει νωρίτερα. Αν πιάνει τη θέση του στο όριο των 3, κλείνει πρώτα εκείνο.
    const clear = async () => { for(const x of tried) await live.close(x); };
    again = true;      // σβήνει στην επιτυχία (reset) και σε κάθε αλλαγή (go)
    if(!await doing('send', async () => {
      try { await live.create(mine, d); }
      catch(e) { if(e?.message !== 'job_limit_open' || !tried.length) throw e; await clear(); await live.create(mine, d); }
      await clear().catch(() => {});
    })) return;
    const shots = ph ? photos : [];
    reset(); sel = mine; done = true; startUpload(mine, shots); render();
  }
  const reset = () => { drop(); dropDraft(); d = blank(); step = 0; id = null; sentAs = ''; tried = []; note = ''; sure = resent = ''; edit = again = false; };
  /** Έληξε: η ίδια φόρμα, συμπληρωμένη. Λείπει μόνο η συγκατάθεση, που δίνεται κάθε φορά, και οι φωτογραφίες. Μόλις φύγει το νέο, το παλιό κλείνει (tried). */
  function sendAgain(r){
    reset();
    d = {...blank(), ...Object.fromEntries(Object.entries(publicPart(r)).filter(([, v]) => v)), ...(r.contact && {name: r.contact.name || '', phone: r.contact.phone || '', contact: r.contact.contact || 'Τηλέφωνο'})};
    tried = [r.id]; resent = r.id; done = false; sel = null;
    go(4);
    if(ph && r.photos?.length) alertBox().textContent = 'Οι φωτογραφίες δεν μεταφέρονται. Τις προσθέτεις από τη σύνοψη, στο «Δουλειά».';
  }

  function render(focus = true){
    repaint(root, done ? live ? liveView() : doneView() : `<div class="fd-top"><div class="fd-bar" role="progressbar" aria-label="Βήμα" aria-valuemin="1" aria-valuemax="${TITLES.length}" aria-valuenow="${step + 1}"><i style="width:${(step + 1) / TITLES.length * 100}%"></i></div><small>Βήμα ${step + 1} από ${TITLES.length}</small></div>
      <h1 tabindex="-1">${TITLES[step]}</h1><div class="fd-body">${views[step]()}</div>
      <div class="fd-next"><p role="alert">${esc(note)}</p>${step ? `<button type="button" class="primary" data-next ${busy ? 'disabled' : ''}>${busy ? 'Στέλνεται…' : step === 5 ? again ? 'Δοκίμασε ξανά' : 'Στείλε το αίτημα' : step === 4 || edit ? 'Δες τη σύνοψη' : 'Συνέχεια'}</button>` : ''}</div>`);
    if(!live) root.insertAdjacentHTML('beforeend', '<p class="play-free">Προεπισκόπηση: δεν στέλνεται τίποτα. Το αίτημα μένει μόνο σε αυτή την καρτέλα.</p>');
    if(focus){ window.scrollTo({top: 0}); root.querySelector('h1').focus({preventScroll: true}); }
    if(ph && done) loadPhotos(live, root);
    look();
  }
  const look = () => { if(live && done && sel && !want && !document.hidden && root.classList.contains('on')) seen(sel); };
  /** Το αίτημα της ειδοποίησης, μόλις το έχουμε. asked: ρωτήσαμε και τη βάση, άρα αν λείπει, δεν περιμένουμε άλλο. Αν φανεί αργότερα (γύρισε
   *  η σύνδεση), ανοίγει τότε, εκτός αν πάτησε στο μεταξύ κάτι άλλο. */
  function arrive(asked = false){
    const id = want || missed, has = !!id && live.mine().some(r => r.id === id);
    if(!id || !live.loaded() || !(has || (want && asked))) return false;
    if(has) sel = id;
    want = ''; missed = has ? '' : id;
    if(root.classList.contains('on')) render();
    return true;
  }
  const alertBox = () => root.querySelector('[role=alert]');
  const go = n => { step = n; note = ''; again = false; if(n === 5) edit = false; render(); };
  /** Τι δεν αφήνει το βήμα να προχωρήσει: [μήνυμα, πεδίο] ή null. */
  function problem(n){
    const m = missing(n, d);
    if(m) return [m, spot(n, d)];
    if(live && n === 1 && hasPhone(d.text)) return [NO_PHONE, '#fd-text'];
    return live && n === 2 && hasPhone(d.area, d.floor) ? [NO_PHONE, hasPhone(d.area) ? '#fd-area' : '#fd-floor'] : null;
  }
  /** Λέει τι λείπει και πάει εκεί. */
  function point([text, field]){
    alertBox().textContent = text;
    const el = field && root.querySelector(field);
    if(el){ el.focus({preventScroll: true}); el.scrollIntoView({block: 'center'}); }
  }
  /** Από τη σύνοψη: ξανά στη σύνοψη, εκτός αν η αλλαγή άφησε κάτι κενό. */
  function advance(){
    if(!edit) return go(step + 1);
    const n = [0, 1, 2, 3, 4].find(problem);
    go(n ?? 5);
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if(!b) return;
    const s = b.dataset;
    if(busy) return;
    taps++;
    if(live && done) return void (tapPhoto(live, b) || liveClick(s));
    if(s.trade){ if(d.trade !== s.trade){ d.trade = s.trade; d.jobs = []; return go(1); } return edit ? advance() : go(1); }
    if(s.key){
      if(s.many) d[s.key] = d[s.key].includes(s.v) ? d[s.key].filter(x => x !== s.v) : [...d[s.key], s.v];
      else d[s.key] = d[s.key] === s.v && s.key !== 'contact' ? '' : s.v;
      // Χωρίς ξαναζωγράφισμα: η σελίδα δεν κουνιέται κάτω από το δάχτυλο.
      for(const c of root.querySelectorAll('.fd-chip')) if(c.dataset.key === s.key) c.setAttribute('aria-pressed', String(s.many ? d[s.key].includes(c.dataset.v) : d[s.key] === c.dataset.v));
      alertBox().textContent = '';
      return;
    }
    if(s.del){ const [p] = photos.splice(+s.del, 1); if(!ph) URL.revokeObjectURL(p); return render(false); }
    if(s.go){ edit = true; return go(+s.go); }
    if('tech' in s) return seeTech();
    if(s.pick){ setPicked(s.pick); return render(); }
    if('accept' in s){ acceptQuote(); return render(); }
    if('new' in s){ clearRequest(); drop(); d = blank(); done = false; return go(0); }
    if('next' in s){
      const bad = problem(step);
      if(bad) return point(bad);
      if(fixing){ alertBox().textContent = 'Μισό λεπτό, ετοιμάζονται οι φωτογραφίες.'; return; }
      // «Πίσω» στη μέση μιας αλλαγής μπορεί να άφησε κάτι μισό: δεν φεύγει έτσι.
      const hole = step === 5 ? [0, 1, 2, 3, 4].find(problem) : undefined;
      if(hole !== undefined){ edit = true; go(hole); return point(problem(hole)); }
      if(step === 5 && live) return void send();
      if(step === 5){
        if(!keepRequest(d)){ alertBox().textContent = 'Δεν αποθηκεύτηκε στην καρτέλα. Δοκίμασε χωρίς ιδιωτική περιήγηση.'; return; }
        done = true;
        return render();
      }
      advance();
    }
  });
  // Enter στο πληκτρολόγιο του κινητού: από το όνομα στο τηλέφωνο, αλλιώς προχωρά αν το βήμα είναι έτοιμο ή απλώς κλείνει το πληκτρολόγιο.
  root.addEventListener('keydown', e => {
    if(e.key !== 'Enter' || e.isComposing || !e.target.matches?.('input[data-in]')) return;
    e.preventDefault();
    if(e.target.dataset.in === 'name') return root.querySelector('#fd-phone').focus();
    if(problem(step)) return e.target.blur();
    root.querySelector('[data-next]')?.click();
  });
  /** Μικραίνουν μία μία. Αν στο μεταξύ άλλαξε η φόρμα (νέο αίτημα, άλλος λογαριασμός), πετιούνται. */
  async function addPhotos(files){
    const mine = form;
    let bad = '';
    const paint = () => { const b = root.querySelector('[data-box]'); if(b) b.innerHTML = box(); };      // όχι όλη τη φόρμα: μπορεί να γράφει την περιγραφή
    if(files.length > MAX_PHOTOS - photos.length) bad = `Χωράνε έως ${MAX_PHOTOS}. Κράτησα τις πρώτες.`;
    fixing++; paint();
    for(const f of files){
      if(mine !== form || photos.length >= MAX_PHOTOS) break;
      try { const b = await shrink(f); if(mine === form && photos.length < MAX_PHOTOS) photos.push(b); } catch(e) { bad = 'Μία φωτογραφία δεν άνοιξε. Δοκίμασε άλλη.'; }
    }
    fixing--;
    if(mine !== form || done) return;
    if(step === 1){ paint(); alertBox().textContent = bad; } else if(step === 5 && !busy) render(false);
  }
  function liveClick(s){
    if('retry' in s) return live.refresh();
    missed = '';
    if('up' in s){ for(const u of ups) if(u.id === sel) u.failed = false; show(); return void upload(); }
    if(s.sel){ sel = s.sel; note = ''; sure = ''; return render(false); }
    if(s.choose){ const r = sel; return doing(s.choose, () => live.pick(r, s.choose)); }
    if(s.yes){ const r = sel; return doing('yes', () => live.accept(r, +s.yes)); }
    if('ask' in s){ sure = sel; render(false); return root.querySelector('[data-end]').focus(); }
    if('keep' in s){ sure = ''; return render(false); }
    if('end' in s){ const r = sure; if(!r || r !== sel) return; return doing('close', () => live.close(r)).then(ok => { if(ok){ sure = ''; sel = null; done = live.mine().length > 0; render(); } }); }
    if('new' in s || 'again' in s) return void start('again' in s);
  }
  /** Νέο αίτημα, ή ξανά αυτό που έληξε. Το όριο το λέμε εδώ και αμέσως, όχι αφού γράψει όλο το αίτημα. Μπορεί όμως να έκλεισε κάποιο
   *  από άλλο κινητό: ρωτάμε ξανά τη βάση, και αν χωράει συνεχίζει μόνο του, εκτός αν άργησε ή πάτησε στο μεταξύ κάτι άλλο. */
  async function start(again){
    const r = again ? cur() : null, me = live.user(), my = taps, until = Date.now() + 2000;
    if(full()){
      note = JOB_MSG.job_limit_open; render(false);
      root.querySelector('[role=alert]').scrollIntoView({block: 'nearest'});
      await live.refresh();
      if(my !== taps || me !== live.user() || !done || busy || full() || Date.now() > until || !root.classList.contains('on')) return;
      if(r && !live.mine().some(x => x.id === r.id)) return;      // έκλεισε κι αυτό: δεν πιάνουμε άλλο στη θέση του
    }
    if(r) return sendAgain(r);
    if(step || d.trade){ done = false; note = ''; return render(); }      // μισογραμμένη από πριν
    reset(); done = false; go(0);
  }
  root.addEventListener('input', e => {
    if(e.target.dataset.in){ d[e.target.dataset.in] = e.target.value; alertBox().textContent = ''; }
  });
  root.addEventListener('change', e => {
    if('ok' in e.target.dataset){ d.ok = e.target.checked; alertBox().textContent = ''; }
    if(ph && 'photo' in e.target.dataset) return void addPhotos([...e.target.files]);
    if('photo' in e.target.dataset){
      for(const f of [...e.target.files].filter(f => f.type.startsWith('image/')).slice(0, MAX_PHOTOS - photos.length)) photos.push(URL.createObjectURL(f));
      render(false);
    }
  });
  if(live) restore();
  if(ph){ ups = readUpload(live.user()); void upload(); }
  render(false);
  // Κάτι άλλαξε από την άλλη πλευρά: ξαναζωγραφίζεται μόνο το έτοιμο αίτημα, ποτέ τα βήματα που συμπληρώνονται τώρα.
  let owner = live?.user();
  onRequest(() => {
    if(live){
      // Άλλος λογαριασμός: ούτε η φόρμα μένει. Όποιος μόλις συνδέθηκε κρατά ό,τι έγραψε.
      if(owner && owner !== live.user()){ busy = want = missed = ''; ups = []; refused.clear(); dropUpload(); reset(); seenQuote.clear(); sel = null; done = false; render(false); }
      else if(done && !busy && !arrive(true)) render(false);
      owner = live.user();
      return;
    }
    if(!done) return;
    if(readRequest()) return render(false);
    drop(); d = blank(); done = false; step = 0; render(false);
  });
  if(live) document.addEventListener('visibilitychange', look);
  return {
    /** id: άνοιξε αυτό το αίτημα (από τις «Δουλειές κοντά σου», ή από ειδοποίηση). */
    open(id = ''){
      taps++; want = missed = '';
      if(!live) done = !!readRequest();
      // Αν είχε μισογραμμένη φόρμα, τον περιμένει στο «Νέο αίτημα» (start). Αν το αίτημα δεν έχει φορτωθεί ακόμα, περιμένουμε τη βάση.
      else if(id && live.user()){
        note = sure = ''; done = true; want = id;
        const asked = live.refresh();
        if(arrive()) return;
        void asked.then(() => { if(want === id) arrive(true); });
      }
      // Μισογραμμένη φόρμα: μένει όπως ήταν. Αλλιώς τα αιτήματά του, αν έχει.
      else if(step || d.trade) done = false;
      else {
        // Άλλο αίτημα τον περιμένει περισσότερο από αυτό που είδε τελευταίο: ανοίγει εκείνο, όπως λέει και η επιλογή ρόλου.
        const all = live.mine(), last = all.find(r => r.id === sel);
        if(last && all.some(r => need(r) > need(last))) sel = null;
        // Ξέρουμε ήδη ότι δεν έχει κανένα: κατευθείαν η φόρμα, χωρίς να περάσει από το «Δεν έχεις ανοιχτό αίτημα».
        const has = () => !!live.user() && !(live.loaded() && live.member() && !live.mine().length), was = done = has();
        if(live.user()) live.refresh().then(() => { if(done !== was || has() === was || busy || step || d.trade) return; done = has(); if(root.classList.contains('on')) render(); });
      }
      render();
    },
    /** Γύρισε από τη σύνδεση: το αίτημα περιμένει συμπληρωμένο στη σύνοψη. */
    resume: () => !!live && !!live.user() && restore() && (render(), true),
    polling: () => !!live && done,
    /** Τι περιμένει τον πελάτη, για την επιλογή ρόλου. '' αν τίποτα. */
    news(){
      if(!live?.user()) return '';
      const all = live.mine(), q = all.find(r => need(r) === 2), some = all.filter(r => need(r) === 1), n = some.reduce((sum, r) => sum + r.replies.length, 0);
      return q ? `Έχεις προσφορά ${eur(q.quote.total)}: δες την` : n ? `${n === 1 ? '1 απάντηση' : n + ' απαντήσεις'} ${some.length === 1 ? 'στο αίτημά' : 'στα αιτήματά'} σου` : '';
    },
    /** «Πίσω»: ένα βήμα πίσω. false στο πρώτο βήμα ή αφού ολοκληρωθεί: γυρίζει στην επιλογή ρόλου. */
    back(){
      if(busy) return true;
      if(!done && edit && step !== 5){ go(5); return true; }
      // Από την αρχή της φόρμας, ή από εκεί όπου ανοίγει το «Στείλ’ το ξανά»: πίσω στα αιτήματά του.
      if(live && !done && live.mine().length && (!step || (resent && step === 4))){ sel = resent || sel; reset(); done = true; render(); return true; }
      if(done || !step) return false; go(step - 1); return true;
    }
  };
}
