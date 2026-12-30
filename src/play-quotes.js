// Οθόνες της νέας έκδοσης: «Διόρθωση προσφοράς», «Αντίγραφο για νέο πελάτη» (src/quote-edit.js) και «Οι όροι μου» (src/terms.js).
// Φορτώνεται μόνο με τη νέα έκδοση (src/play-preview.js). Στο /app/ δεν υπάρχει τίποτα από αυτά.
import { draftOf, matOf, stepQty, sumsOf, changed, sameContent, edited, copied, MAX_QTY } from './quote-edit.js';
import { getTerms, setTerms, cleanTerms, DEFAULT, DAYS, DEPOSITS, MAX_NOTE } from './terms.js';
import { parseAmount, toCents, formatQty } from './number.js';
import { icon } from './icons.js';
import { esc } from './html.js';

export const DOWN = icon('M12 4v11M7 10.5l5 5 5-5M5 20h14');
export const PEN = icon('M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19 4 20ZM13.5 7l3.5 3.5');
const NOT_KEPT = 'Δεν αποθηκεύτηκε σε αυτή τη συσκευή.';
const plain = c => (c / 100).toFixed(2).replace('.', ',').replace(',00', '');

function section(id){
  const el = document.createElement('section');
  el.id = id; el.className = 'screen';
  document.querySelector('main').append(el);
  return el;
}

/** Μήνυμα πάνω από το κάτω κουμπί, για λίγα δευτερόλεπτα. undo: κουμπί «Αναίρεση». */
function messages(){
  const el = document.createElement('div');
  el.id = 'playMsg'; el.hidden = true; el.setAttribute('role', 'status');
  document.getElementById('app').append(el);
  let timer;
  return (text, undo = null) => {
    clearTimeout(timer);
    el.textContent = text; el.hidden = !text;
    if(undo){
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = 'Αναίρεση'; b.onclick = () => { el.hidden = true; undo(); };
      el.append(b);
    }
    if(text) timer = setTimeout(() => { el.hidden = true; }, undo ? 8000 : 5000);
  };
}

/**
 * show/cta/eur: της εφαρμογής. get(key), save(q) → true αν αποθηκεύτηκε. locked(q): την έχει αποδεχτεί ο πελάτης, δεν αλλάζει.
 * number(): ο αριθμός της επόμενης προσφοράς, taken(): δόθηκε. profile(): τα στοιχεία της επιχείρησης για το PDF.
 * client(όνομα, next): ο πελάτης του αντιγράφου, next(πεδία της προσφοράς). done(q, copy): αποθηκεύτηκε, άνοιξε το PDF της.
 * gone(): η προσφορά δεν υπάρχει πια. last(): προσφορά για το δείγμα των όρων. preview(q): το PDF της ως HTML. home(): αρχική.
 */
export function mountQuoteTools({show, cta, eur, get, save, newId, number, taken, locked, profile, client, done, gone, last, preview, home}){
  const say = messages(), E = section('s-qedit'), T = section('s-terms');
  const stay = () => confirm('Οι αλλαγές δεν αποθηκεύτηκαν. Αν φύγεις, θα χαθούν. Συνέχεια;');

  // ── Διόρθωση και αντιγραφή ──
  let now = null;      // {key, q, d, copy, back, bad: Set}
  const at = s => E.querySelector(s);
  const dirty = () => !!now && (changed(now.q, now.d) || now.bad.size > 0 || !!at('#qeClient')?.value.trim());

  /** back(): πού γυρίζει το «Πίσω». */
  function open(key, copy, back){
    const q = get(key);
    if(!q) return gone();
    if(!copy && locked(q)) return say('Ο πελάτης την έχει αποδεχτεί, γι’ αυτό δεν αλλάζει. Μπορείς να φτιάξεις ίδια για νέο πελάτη.');
    now = {key, q, d: draftOf(q), copy, back, bad: new Set()};
    const no = copy ? number() : q.no;
    E.innerHTML = `<h1>${copy ? 'Αντίγραφο για νέο πελάτη' : 'Διόρθωση προσφοράς'}</h1>
      <p class="lede">${copy ? `Ίδια υλικά και τιμές, νέα προσφορά με Αρ. ${no}.` : `Αρ. ${no} · ${esc(q.client || 'Χωρίς όνομα πελάτη')}. Ο αριθμός μένει ίδιος.`}</p>
      ${copy ? '<div class="field"><label for="qeClient">Πελάτης</label><input id="qeClient" autocomplete="off" maxlength="200" placeholder="Όνομα πελάτη, περιοχή"></div>' : ''}
      <div class="qe-lines"></div>
      <div class="labor"><div class="prices"><label>Εργασία για όλη τη δουλειά €<input id="qeLab" inputmode="decimal" autocomplete="off" value="${plain(q.sum.lab)}"><small class="parsed err" role="alert"></small></label></div></div>
      <div class="totals"></div>`;
    lines(); totals();
    show('s-qedit', copy ? 'Αντίγραφο' : 'Διόρθωση');
    button();
    say('');
  }
  function lines(focus = ''){
    now.bad = new Set([...now.bad].filter(k => k === 'lab'));      // οι γραμμές ξαναγράφονται με την τελευταία σωστή ποσότητα
    at('.qe-lines').innerHTML = now.d.rows.map((r, i) => `<div class="ln" data-i="${i}"><div class="ln-top"><span class="ln-name">${esc(r.name)}</span><span class="ln-sum num">${sum(r)}</span></div>
      <div class="ln-row"><div class="qty">${r.qty <= 1 ? `<button type="button" class="rm" data-a="rm" aria-label="Αφαίρεση: ${esc(r.name)}">Αφαίρεση</button>` : `<button type="button" data-a="less" aria-label="Λιγότερα: ${esc(r.name)}">−</button>`}
        <input class="num" inputmode="decimal" autocomplete="off" value="${formatQty(r.qty).replace(/\./g, '')}" aria-label="Ποσότητα: ${esc(r.name)}"><span class="u">${esc(r.unit)}</span><button type="button" data-a="more" aria-label="Περισσότερα: ${esc(r.name)}">+</button></div>
        ${r.mat0 ? `<span class="split">${eur(Math.round(r.mat0 / r.qty0))}/${esc(r.unit)}</span>` : ''}</div><small class="parsed err" role="alert"></small></div>`).join('');
    if(focus) at(focus)?.focus({preventScroll: true});
  }
  const sum = r => r.mat0 ? eur(matOf(r)) : 'στην εργασία';
  function totals(){
    const s = sumsOf(now.d), t = (a, b, big = '') => `<div class="t${big}"><span>${a}</span><span class="num">${eur(b)}</span></div>`;
    at('.totals').innerHTML = t('Υλικά', s.mat) + t('Εργασία', s.lab) + t(`ΦΠΑ ${now.d.vatRate}%`, s.vat) + t('Σύνολο', s.total, ' big');
  }
  const button = () => cta(now.copy ? 'Φτιάξε την προσφορά' : 'Αποθήκευσε τις αλλαγές', store, now.bad.size > 0 || (!now.d.rows.length && !now.d.lab));
  E.addEventListener('click', e => {
    const b = e.target.closest('button[data-a]');
    if(!b || !now) return;
    const i = +b.closest('[data-i]').dataset.i, {rows} = now.d, r = rows[i], a = b.dataset.a;
    if(a === 'rm'){
      const mine = now;
      rows.splice(i, 1);
      say(`Αφαιρέθηκε: ${r.name}.`, () => { if(now !== mine) return; rows.splice(Math.min(i, rows.length), 0, r); lines(`[data-i="${i}"] input`); totals(); button(); });
      lines();
    } else {
      r.qty = stepQty(r.qty, a === 'more' ? 1 : -1);
      lines(`[data-i="${i}"] [data-a="${a === 'less' && r.qty <= 1 ? 'more' : a}"]`);
    }
    totals(); button();
  });
  E.addEventListener('input', e => {
    if(!now || e.target.id === 'qeClient') return;
    const lab = e.target.id === 'qeLab', row = e.target.closest('[data-i]'), key = lab ? 'lab' : +row.dataset.i;
    const p = parseAmount(e.target.value, lab ? {allowZero: true} : {maxDecimals: 3});
    const error = p.error || (!lab && p.value > MAX_QTY ? 'Πολύ μεγάλη ποσότητα.' : '');
    (lab ? at('.labor .parsed') : row.querySelector('.parsed')).textContent = error;
    if(error) now.bad.add(key);
    else {
      now.bad.delete(key);
      if(lab) now.d.lab = toCents(p.value);
      else { now.d.rows[key].qty = p.value; row.querySelector('.ln-sum').textContent = sum(now.d.rows[key]); }
      totals();
    }
    button();
  });
  // Τελείωσε την πληκτρολόγηση: το «−» γίνεται «Αφαίρεση» (ή ανάποδα) μόνο τότε, όχι κάτω από το δάχτυλό του.
  E.addEventListener('change', e => {
    const row = e.target.closest('[data-i]');
    if(!now || !row || now.bad.has(+row.dataset.i)) return;
    const r = now.d.rows[+row.dataset.i], b = row.querySelector('button'), rm = r.qty <= 1;
    b.dataset.a = rm ? 'rm' : 'less'; b.className = rm ? 'rm' : ''; b.textContent = rm ? 'Αφαίρεση' : '−';
    b.setAttribute('aria-label', `${rm ? 'Αφαίρεση' : 'Λιγότερα'}: ${r.name}`);
  });

  function store(){
    const {key, q, d, copy} = now, fresh = get(key);
    if(!fresh){ now = null; say('Η προσφορά δεν υπάρχει πια σε αυτή τη συσκευή.'); return gone(); }
    if(copy) return storeCopy(q, d);
    if(!changed(q, d)){ now = null; return done(fresh, false); }
    // Όσο διόρθωνε, την αποδέχτηκε ο πελάτης ή άλλαξε από άλλο κινητό: δεν γράφουμε από πάνω.
    if(locked(fresh)) return say('Ο πελάτης την αποδέχτηκε μόλις τώρα, γι’ αυτό δεν αλλάζει.');
    if(!sameContent(fresh, q)){ const {back} = now; now = null; open(key, false, back); return say('Η προσφορά άλλαξε από άλλο κινητό. Δες την ξανά.'); }
    const next = edited(fresh, d, {at: Date.now(), profile: profile()});
    if(!save(next)) return say(NOT_KEPT);
    now = null;
    done(next, false);
    say(`Η προσφορά Αρ. ${next.no} άλλαξε. Στείλ’ τη ξανά στον πελάτη.`);
  }
  function storeCopy(q, d){
    const mine = now, name = at('#qeClient').value.trim();
    if(!name){ at('#qeClient').focus(); return say('Γράψε πρώτα τον νέο πελάτη.'); }
    client(name, fields => {
      if(now !== mine) return;
      const next = {...copied(q, d, {id: newId(), no: number(), at: Date.now(), client: name, profile: profile(), terms: getTerms()}), ...fields()};
      if(!save(next)) return say(NOT_KEPT);
      taken();
      now = null;
      done(next, true);
      say(`Έτοιμη η προσφορά Αρ. ${next.no}.`);
    });
  }

  // ── Οι όροι μου ──
  let t = null, sample = null;
  const label = {days: v => `${v} ημέρες`, dep: v => v ? `${v}%` : 'Καμία'};
  const chips = (k, list) => `<div class="qe-chips" role="group" aria-labelledby="tm-${k}">${list.map(v => `<button type="button" class="wchip" data-set="${k}" data-v="${v}" aria-pressed="${t[k] === v}">${label[k](v)}</button>`).join('')}</div>`;
  const paint = () => { T.querySelector('.pdf').innerHTML = preview({...sample, terms: t}); };
  const same = () => JSON.stringify(cleanTerms(t)) === JSON.stringify(getTerms());
  function terms(){
    t = {...DEFAULT, ...getTerms()};
    sample = last();
    T.innerHTML = `<h1>Οι όροι μου</h1><p class="lede">Τους γράφεις μία φορά και μπαίνουν σε κάθε προσφορά.</p>
      <h2 class="qe-h2" id="tm-days">Πόσο ισχύει η προσφορά</h2>${chips('days', DAYS)}
      <h2 class="qe-h2" id="tm-dep">Προκαταβολή</h2>${chips('dep', DEPOSITS)}
      <div class="field"><label for="termsNote">Σημείωση</label><textarea id="termsNote" rows="2" maxlength="${MAX_NOTE}" placeholder="π.χ. Δεν περιλαμβάνονται μερεμέτια.">${esc(t.note)}</textarea></div>
      <h2 class="qe-h2">Έτσι βγαίνουν στο PDF</h2><div class="pdf"></div>`;
    paint();
    show('s-terms', 'Οι όροι μου');
    cta('Αποθήκευσε τους όρους', () => say(setTerms(t) ? 'Θα μπαίνουν μόνοι τους σε κάθε νέα προσφορά.' : NOT_KEPT));
  }
  T.addEventListener('click', e => {
    const b = e.target.closest('[data-set]');
    if(!b) return;
    t[b.dataset.set] = +b.dataset.v;
    b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    paint();
  });
  T.addEventListener('input', e => { if(e.target.id === 'termsNote'){ t.note = e.target.value; paint(); } });

  return {
    open, terms, say,
    /** «Πίσω» της εφαρμογής: true αν το χειρίστηκε. */
    back(){
      const cur = document.querySelector('.screen.on')?.id;
      if(cur === 's-qedit'){ if(!dirty() || stay()){ const b = now?.back ?? gone; now = null; say(''); b(); } return true; }
      if(cur === 's-terms'){ if(same() || stay()){ t = null; say(''); home(); } return true; }
      return false;
    },
    /** Πριν ξαναφορτώσει η σελίδα (νέα έκδοση): ρωτά αν θα χαθεί κάτι. */
    leaveOk(){
      const cur = document.querySelector('.screen.on')?.id;
      return !((cur === 's-qedit' && dirty()) || (cur === 's-terms' && !same())) || stay();
    },
  };
}
