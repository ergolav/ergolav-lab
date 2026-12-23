// «Ψάχνω τεχνικό» στην προεπισκόπηση της δημόσιας έκδοσης: αίτημα σε βήματα. Οι απαντήσεις μένουν στη μνήμη της
// σελίδας· το αίτημα χωρίς στοιχεία επικοινωνίας μένει στην καρτέλα (src/play-jobs.js). Τίποτα δεν στέλνεται, και το λέει η οθόνη.
import { esc } from './html.js';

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
const MAX_PHOTOS = 4;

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

/** Οι γραμμές της σύνοψης: [βήμα, τίτλος, κείμενο]. */
export function summary(d, photos = 0){
  const j = (...x) => x.flat().filter(Boolean).join(' · ');
  return [
    [0, 'Ειδικότητα', d.trade],
    [1, 'Δουλειά', j(d.jobs, d.text.trim(), photos ? (photos === 1 ? '1 φωτογραφία' : photos + ' φωτογραφίες') : '')],
    [2, 'Πού και πότε', j(d.area.trim(), d.place, d.floor.trim() && 'Όροφος ' + d.floor.trim(), d.when, d.hours)],
    [3, 'Ο τεχνικός', j(d.want, d.budget && (d.budget === 'Δεν ξέρω' ? 'Χωρίς προϋπολογισμό' : d.budget), d.offers) || 'Χωρίς προτιμήσεις'],
    [4, 'Επικοινωνία', j(d.name.trim(), d.phone.trim(), d.contact)]
  ];
}

export function mountFind(root, {onDone = () => {}, seeTech = null} = {}){
  let d = blank(), step = 0, photos = [], done = false;
  const drop = () => { photos.forEach(p => URL.revokeObjectURL(p)); photos = []; };
  const chips = (key, list, many = false) => `<div class="fd-chips" role="group">${list.map(v =>
    `<button type="button" class="fd-chip" data-key="${key}" data-many="${many ? 1 : ''}" data-v="${esc(v)}" aria-pressed="${many ? d[key].includes(v) : d[key] === v}">${esc(v)}</button>`).join('')}</div>`;
  const q = (label, body, opt = false) => `<fieldset class="fd-q"><legend>${label}${opt ? ' <small>(προαιρετικό)</small>' : ''}</legend>${body}</fieldset>`;
  const input = (key, label, extra = '') => `<div class="field"><label for="fd-${key}">${label}</label><input id="fd-${key}" data-in="${key}" value="${esc(d[key])}" autocomplete="off" ${extra}></div>`;
  const trade = () => TRADES.find(t => t[0] === d.trade);

  const views = [
    () => `<div class="fd-trades">${TRADES.map(([n, i]) => `<button type="button" class="fd-trade" data-trade="${n}" aria-pressed="${d.trade === n}">${icon(i)}<span>${n}</span></button>`).join('')}</div>`,
    () => (trade()?.[2].length ? q('Συχνές δουλειές', chips('jobs', trade()[2], true)) : '') +
      `<div class="field"><label for="fd-text">Περίγραψέ το</label><textarea id="fd-text" data-in="text" rows="4" maxlength="600" placeholder="π.χ. Στάζει ο σωλήνας κάτω από τον νεροχύτη από χθες">${esc(d.text)}</textarea></div>` +
      q('Φωτογραφίες', `<div class="fd-photos">${photos.map((p, i) => `<div><img src="${p}" alt="Φωτογραφία ${i + 1}"><button type="button" data-del="${i}" aria-label="Αφαίρεση φωτογραφίας ${i + 1}">×</button></div>`).join('')}
        ${photos.length < MAX_PHOTOS ? `<label class="fd-add">${icon('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>')}<span>Πρόσθεσε</span><input type="file" accept="image/*" multiple data-photo></label>` : ''}</div>
        <p class="fd-hint">Έως ${MAX_PHOTOS}. Ο τεχνικός καταλαβαίνει πιο γρήγορα και δίνει πιο σωστή τιμή.</p>`, true),
    () => input('area', 'Περιοχή', 'maxlength="80" placeholder="π.χ. Παγκράτι, Αθήνα"') + q('Τι χώρος είναι;', chips('place', PLACE)) +
      input('floor', 'Όροφος <small>(προαιρετικό)</small>', 'maxlength="20" placeholder="π.χ. 3ος, χωρίς ασανσέρ"') +
      q('Πότε τον χρειάζεσαι;', chips('when', WHEN)) + q('Ποιες ώρες μπορείς;', chips('hours', HOURS, true), true),
    () => q('Τι μετράει για σένα;', chips('want', WANT, true), true) + q('Τι θέλεις να ξοδέψεις περίπου;', chips('budget', BUDGET), true) +
      q('Πόσες απαντήσεις θέλεις;', chips('offers', OFFERS), true),
    () => input('name', 'Όνομα', 'maxlength="80"') + input('phone', 'Τηλέφωνο', 'type="tel" inputmode="tel" maxlength="30"') +
      q('Πώς προτιμάς να σε βρει;', chips('contact', CONTACT)) +
      `<label class="play-check"><input type="checkbox" data-ok ${d.ok ? 'checked' : ''}><span>Συμφωνώ να δουν το αίτημά μου τεχνικοί της περιοχής. Το τηλέφωνό μου το βλέπει μόνο όποιος διαλέξω.</span></label>`,
    () => `<dl class="fd-sum">${summary(d, photos.length).map(([s, t, v]) => `<div><dt>${t}</dt><dd>${esc(v)}</dd><button type="button" class="linkbtn" data-go="${s}" aria-label="Άλλαξε: ${t}">Άλλαξε</button></div>`).join('')}</dl>
      ${photos.length ? `<div class="fd-photos">${photos.map((p, i) => `<div><img src="${p}" alt="Φωτογραφία ${i + 1}"></div>`).join('')}</div>` : ''}`
  ];
  const doneView = () => `<div class="fd-done"><h1 tabindex="-1">Το αίτημα είναι έτοιμο</h1>
      <p class="lede">Δεν έχουμε ανοίξει ακόμα για αιτήματα. Μόλις ανοίξουμε στην περιοχή σου, από εδώ θα το βλέπουν οι τεχνικοί.</p></div>
    <h2 class="play-h2">Έτσι θα βλέπεις κάθε τεχνικό</h2>
    <article class="fd-card"><small class="fd-tag">Παράδειγμα, όχι πραγματικός τεχνικός</small>
      <div class="fd-who"><span aria-hidden="true">${icon(trade()?.[1] || '')}</span><div><b>Όνομα τεχνικού</b><p>${esc(d.trade)} · ${esc(d.area.trim())}</p></div></div>
      <ul><li>Πότε μπορεί να έρθει</li><li>Τιμή ή εύρος τιμής</li><li>Χρόνια εμπειρίας και άδεια</li><li>Αξιολογήσεις από πελάτες</li><li>Φωτογραφίες από δουλειές του</li></ul></article>
    ${seeTech ? '<button type="button" class="primary fd-see" data-tech>Δες το όπως ο τεχνικός</button>' : ''}<button type="button" class="ghost wide" data-new>Νέο αίτημα</button>`;

  function render(focus = true){
    if(done) root.innerHTML = doneView();
    else root.innerHTML = `<div class="fd-top"><div class="fd-bar" role="progressbar" aria-label="Βήμα" aria-valuemin="1" aria-valuemax="${TITLES.length}" aria-valuenow="${step + 1}"><i style="width:${(step + 1) / TITLES.length * 100}%"></i></div><small>Βήμα ${step + 1} από ${TITLES.length}</small></div>
      <h1 tabindex="-1">${TITLES[step]}</h1><div class="fd-body">${views[step]()}</div>
      <div class="fd-next"><p role="alert"></p>${step ? `<button type="button" class="primary" data-next>${step === 5 ? 'Στείλε το αίτημα' : step === 4 ? 'Δες τη σύνοψη' : 'Συνέχεια'}</button>` : ''}</div>`;
    root.insertAdjacentHTML('beforeend', '<p class="play-free">Προεπισκόπηση: δεν στέλνεται τίποτα. Το αίτημα μένει μόνο σε αυτή την καρτέλα, χωρίς όνομα και τηλέφωνο.</p>');
    if(focus){ window.scrollTo({top: 0}); root.querySelector('h1').focus({preventScroll: true}); }
  }
  const go = n => { step = n; render(); };
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if(!b) return;
    const s = b.dataset;
    if(s.trade){ if(d.trade !== s.trade){ d.trade = s.trade; d.jobs = []; } return go(1); }
    if(s.key){
      if(s.many) d[s.key] = d[s.key].includes(s.v) ? d[s.key].filter(x => x !== s.v) : [...d[s.key], s.v];
      else d[s.key] = d[s.key] === s.v && s.key !== 'contact' ? '' : s.v;
      // Χωρίς ξαναζωγράφισμα: η σελίδα δεν κουνιέται κάτω από το δάχτυλο.
      for(const c of root.querySelectorAll('.fd-chip')) if(c.dataset.key === s.key) c.setAttribute('aria-pressed', String(s.many ? d[s.key].includes(c.dataset.v) : d[s.key] === c.dataset.v));
      root.querySelector('[role=alert]').textContent = '';
      return;
    }
    if(s.del){ const [p] = photos.splice(+s.del, 1); URL.revokeObjectURL(p); return render(false); }
    if(s.go) return go(+s.go);
    if('tech' in s) return seeTech();
    if('new' in s){ drop(); d = blank(); done = false; return go(0); }
    if('next' in s){
      const m = missing(step, d);
      if(m){ root.querySelector('[role=alert]').textContent = m; return; }
      if(step === 5){ done = true; onDone(d); return render(); }
      go(step + 1);
    }
  });
  root.addEventListener('input', e => {
    if(e.target.dataset.in){ d[e.target.dataset.in] = e.target.value; root.querySelector('[role=alert]').textContent = ''; }
  });
  root.addEventListener('change', e => {
    if('ok' in e.target.dataset){ d.ok = e.target.checked; root.querySelector('[role=alert]').textContent = ''; }
    if('photo' in e.target.dataset){
      for(const f of [...e.target.files].filter(f => f.type.startsWith('image/')).slice(0, MAX_PHOTOS - photos.length)) photos.push(URL.createObjectURL(f));
      render(false);
    }
  });
  render(false);
  return {
    open(){ if(done){ drop(); d = blank(); done = false; step = 0; } render(); },
    /** «Πίσω»: ένα βήμα πίσω. false στο πρώτο βήμα ή αφού ολοκληρωθεί: γυρίζει στην επιλογή ρόλου. */
    back(){ if(done || !step) return false; go(step - 1); return true; }
  };
}
