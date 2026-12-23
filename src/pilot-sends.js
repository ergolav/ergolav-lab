// Μόνο η πιλοτική προβολή. Μία εγγραφή ανά λογαριασμό και προσφορά στην ίδια συσκευή.
import { UUID } from './history.js';
import { esc } from './html.js';

export function athensDay(now){
  const parts = new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Athens',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  return ['year','month','day'].map(k => parts.find(p => p.type === k).value).join('-');
}

const prefix = uid => 'ergolav.max.sent.' + uid + '.';
const valid = id => typeof id === 'string' && UUID.test(id);
const day = /^\d{4}-\d{2}-\d{2}$/;

export function recordSend(uid, id, now = Date.now(), store = () => globalThis.localStorage){
  if(!valid(uid) || !valid(id)) return null;
  try {
    const s = store(), key = prefix(uid) + id;
    const prev = s.getItem(key);
    if(prev !== null) return day.test(prev) ? prev : null;
    const date = athensDay(now);
    s.setItem(key,date);
    return s.getItem(key) === date ? date : null;
  } catch { return null; }
}

export function usage(uid, now = Date.now(), store = () => globalThis.localStorage){
  if(!valid(uid)) return null;
  try {
    const s = store(), p = prefix(uid), month = athensDay(now).slice(0,7);
    let count = 0, trial = 0;
    for(let i=0; i<s.length; i++){
      const k = s.key(i);
      if(!k?.startsWith(p) || !valid(k.slice(p.length))) continue;
      const date = s.getItem(k);
      if(!day.test(date)) return null;
      if(date.startsWith(month)) count++;
      if(date >= '2027-01-05' && date <= '2027-01-18') trial++;
    }
    return {count,trial,month};
  } catch { return null; }
}

/** Οι σταλμένες του τρέχοντος μήνα (ώρα Ελλάδας), νεότερες πρώτα: [{id, date}]. Μόνο ανάγνωση, ίδιοι κανόνες με το usage(). */
export function monthSends(uid, now = Date.now(), store = () => globalThis.localStorage){
  if(!valid(uid)) return null;
  try {
    const s = store(), p = prefix(uid), month = athensDay(now).slice(0,7), out = [];
    for(let i=0; i<s.length; i++){
      const k = s.key(i), id = k?.startsWith(p) ? k.slice(p.length) : '';
      if(!valid(id)) continue;
      const date = s.getItem(k);
      if(!day.test(date)) return null;
      if(date.startsWith(month)) out.push({id, date});
    }
    return out.sort((a,b) => b.date.localeCompare(a.date));
  } catch { return null; }
}

const MONTHS = ['Ιανουάριο','Φεβρουάριο','Μάρτιο','Απρίλιο','Μάιο','Ιούνιο','Ιούλιο','Αύγουστο','Σεπτέμβριο','Οκτώβριο','Νοέμβριο','Δεκέμβριο'];
/** '2026-12' → «τον Δεκέμβριο». */
export const inMonth = month => 'τον ' + MONTHS[+month.slice(5,7) - 1];
const offers = n => n === 1 ? 'προσφορά' : 'προσφορές';
/** Η μικρή γραμμή στην αρχική. */
export const sendsLine = u => !u ? 'Δεν υπάρχουν διαθέσιμες μετρήσεις' : u.count ? `${u.count} ${offers(u.count)} ${inMonth(u.month)}` : 'Καμία ακόμα αυτόν τον μήνα';

/** Οι εβδομάδες του μήνα, Δευτέρα με Κυριακή, κομμένες στα όριά του: [{from, to, count, future}]. */
export function monthWeeks(list, today){
  const [y, m] = today.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate(), weeks = [];
  for(let from = 1; from <= last;){
    const weekday = (new Date(Date.UTC(y, m - 1, from)).getUTCDay() + 6) % 7, to = Math.min(last, from + 6 - weekday);
    weeks.push({from, to, count: list.filter(x => +x.date.slice(8) >= from && +x.date.slice(8) <= to).length, future: from > +today.slice(8)});
    from = to + 1;
  }
  return weeks;
}
const shortDay = date => new Date(date + 'T12:00:00Z').toLocaleDateString('el-GR', {weekday:'short', day:'numeric', month:'short', timeZone:'UTC'});

export function clearUsage(uid, store = () => globalThis.localStorage){
  if(!valid(uid)) return false;
  try {
    const s = store(), p = prefix(uid);
    for(let i=s.length-1;i>=0;i--){
      const k = s.key(i);
      if(k?.startsWith(p) && valid(k.slice(p.length))) s.removeItem(k);
    }
    return true;
  } catch { return false; }
}

const PRIVACY = 'Μετράμε μόνο όσα επιβεβαιώνεις μετά την αποστολή, μία φορά ανά προσφορά. Για τη μέτρηση κρατάμε εδώ τους κωδικούς λογαριασμού και προσφοράς και την ημέρα επιβεβαίωσης στην Ελλάδα. Χωρίς στοιχεία πελάτη. Δεν στέλνουμε τη μέτρηση στην ομάδα. Παραμένει στη συσκευή και μετά την αποσύνδεση μέχρι να τη διαγράψεις.';
const ASK_CLEAR = 'Διαγραφή όλων των δικών σου μετρήσεων από αυτή τη συσκευή; Οι προσφορές παραμένουν. Μετά τη διαγραφή μια νέα επιβεβαίωση θα μετρήσει ξανά.';

/** ?pilot=1: η σύνοψη με το πλήρες κείμενο, στο κάτω μέρος της αρχικής. */
function mountSummary({viewer}){
  const summary = document.createElement('details');
  summary.className = 'card';
  summary.innerHTML = '<summary>Οι αποστολές μου και το απόρρητο</summary><p role="status"></p><p>' + PRIVACY + '</p><button class="ghost" type="button">Διαγραφή μετρήσεων</button>';
  document.getElementById('s-start').append(summary);
  const output = summary.querySelector('[role=status]');
  summary.ontoggle = () => {
    const u = summary.open && usage(viewer());
    output.textContent = u ? 'Αυτόν τον μήνα (' + u.month + ') · ' + u.count + ' — Δοκιμή 5–18/1/2027 · ' + u.trial : 'Δεν υπάρχουν διαθέσιμες μετρήσεις.';
  };
  summary.querySelector('button').onclick = () => {
    const uid = viewer();
    if(uid && confirm(ASK_CLEAR)){
      output.textContent = uid === viewer() && clearUsage(uid) ? 'Οι μετρήσεις διαγράφηκαν.' : 'Η διαγραφή απέτυχε.';
    }
  };
  return {refresh(){}, reset(){ summary.open = false; output.textContent = ''; }};
}

const PLANE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/></svg>';

/** Προεπισκόπηση: μία γραμμή στην αρχική που ανοίγει δική της οθόνη. Τα ποσά και οι πελάτες διαβάζονται από τις προσφορές, δεν αποθηκεύονται εδώ. */
function mountSendsScreen({viewer, quote, name, show, cta, eur, openQuote, home, newQuote}){
  const row = document.createElement('button');
  row.type = 'button'; row.id = 'sendsOpen';
  row.innerHTML = `<span class="sd-icon">${PLANE}</span><span class="sd-text"><b>Οι αποστολές μου</b><small></small></span><i aria-hidden="true">›</i>`;
  document.getElementById('s-start').append(row);
  const screen = document.createElement('section');
  screen.id = 's-sends'; screen.className = 'screen';
  document.querySelector('main').append(screen);
  const on = () => screen.classList.contains('on');
  let homeAt = 0, listAt = 0, info = false, asking = false, said = '';

  const refresh = () => { row.querySelector('small').textContent = sendsLine(usage(viewer())); };
  function item({id, date}){
    const q = quote(id), when = esc(shortDay(date));
    return q ? `<li><button type="button" data-quote="${esc(id)}"><span><b>${esc(name(q) || 'Χωρίς πελάτη')}</b><small>${when}</small></span><strong>${eur(q.sum?.total ?? 0)}</strong></button></li>`
      : `<li class="sd-gone"><span><b>Διαγραμμένη προσφορά</b><small>${when}</small></span></li>`;
  }
  function weeks(list){
    if(list.length < 2) return '';
    const all = monthWeeks(list, athensDay(Date.now())), top = Math.max(...all.map(w => w.count));
    return `<ol class="sd-weeks" aria-label="Ανά εβδομάδα του μήνα">${all.map(w => `<li${w.future ? ' class="sd-future"' : ''}><b>${w.future ? '' : w.count}</b><i style="height:${Math.round(w.count / top * 72)}px"></i><small>${w.from === w.to ? w.from : w.from + '–' + w.to}</small></li>`).join('')}</ol>`;
  }
  function render(){
    const uid = viewer(), u = usage(uid), list = monthSends(uid);
    screen.innerHTML = '<h1 tabindex="-1">Οι αποστολές μου</h1>' +
      (!u || !list ? '<p class="lede">Δεν υπάρχουν διαθέσιμες μετρήσεις.</p>' :
       !u.count ? '<p class="sd-empty">Μόλις στείλεις μια προσφορά και πατήσεις «Ναι, το έστειλα», θα τη δεις εδώ.</p><button type="button" class="primary" data-new>Νέα προσφορά</button>' :
       `<p class="sd-total"><b>${u.count}</b><span>${offers(u.count)} έστειλες ${inMonth(u.month)}</span></p>${weeks(list)}<ul class="sd-list">${list.map(item).join('')}</ul>`) +
      `<p class="sd-foot">Ο αριθμός μένει μόνο σε αυτή τη συσκευή.<button type="button" class="linkbtn" data-info aria-expanded="${info}" aria-controls="sdInfo">Απόρρητο και διαγραφή</button></p>
      <div class="card" id="sdInfo" ${info ? '' : 'hidden'}><p>${PRIVACY}</p><p role="status">${said}</p>${asking ?
        `<p id="sdAsk"><b>${ASK_CLEAR}</b></p><button type="button" class="primary danger-bg" data-yes aria-describedby="sdAsk">Ναι, διάγραψέ τες</button><button type="button" class="ghost wide" data-no>Άκυρο</button>` :
        '<button type="button" class="ghost wide" data-clear>Διαγραφή μετρήσεων</button>'}</div>`;
  }
  // Ξαναζωγραφίζει χωρίς να κουνηθεί η σελίδα, και αφήνει την εστίαση εκεί που πρέπει.
  function again(focus){ const y = scrollY; render(); scrollTo({top: y}); if(focus) screen.querySelector(focus)?.focus({preventScroll: true}); }
  function open(at = 0){
    show('s-sends', 'Αποστολές'); cta(null); render();
    screen.querySelector('h1').focus({preventScroll: true});
    scrollTo({top: at});
  }
  row.onclick = () => { homeAt = scrollY; info = asking = false; said = ''; open(); };
  screen.onclick = e => {
    const b = e.target.closest('button'), d = b?.dataset;
    if(!d) return;
    if(d.quote){ listAt = scrollY; openQuote(d.quote, () => open(listAt)); }
    else if('new' in d) newQuote();
    else if('info' in d){ info = !info; asking = false; said = ''; again('[data-info]'); if(info) screen.querySelector('#sdInfo').scrollIntoView({block: 'nearest'}); }
    else if('clear' in d){ asking = true; said = ''; again('[data-no]'); screen.querySelector('[data-no]').scrollIntoView({block: 'nearest'}); }
    else if('no' in d){ asking = false; again('[data-clear]'); }
    else if('yes' in d){
      const uid = viewer();
      asking = false;
      said = uid && clearUsage(uid) ? 'Οι μετρήσεις διαγράφηκαν.' : 'Η διαγραφή απέτυχε.';
      refresh(); again('[data-clear]');
    }
  };
  // Άλλαξε ο μήνας όσο η εφαρμογή ήταν στο παρασκήνιο.
  document.addEventListener('visibilitychange', () => { if(document.hidden) return; refresh(); if(on() && !asking) again(); });
  refresh();
  return {refresh,
    /** Άλλος λογαριασμός: τίποτα από τον προηγούμενο στην οθόνη. */
    reset(){ info = asking = false; said = ''; screen.replaceChildren(); refresh(); if(on()) render(); },
    back(){ home(); scrollTo({top: homeAt}); row.focus({preventScroll: true}); }};
}

export function mountSends({viewer, current, mark, play = false, ...app}){
  const view = play ? mountSendsScreen({viewer, ...app}) : mountSummary({viewer});
  const box = document.createElement('div');
  box.className = 'card';
  box.innerHTML = '<p>Έφυγε το PDF για πραγματικό πελάτη; Η κοινοποίηση ή η λήψη μόνη της δεν μετράει. Με την επιβεβαίωση κρατάμε για τη μέτρηση μόνο σε αυτή τη συσκευή τους κωδικούς λογαριασμού και προσφοράς και την ημέρα. Διαγραφή από «Οι αποστολές μου και το απόρρητο».</p><button id="pilotConfirm" type="button" class="primary">Ναι, το έστειλα σε πελάτη</button><p role="status"></p>';
  if(play){
    box.querySelector('p').textContent = 'Το έλαβε ο πελάτης; Πάτα το κουμπί για να μπει στις σταλμένες. Κρατάμε την ημέρα μόνο σε αυτή τη συσκευή.';
    box.querySelector('button').textContent = 'Ναι, το έστειλα';
  }
  document.getElementById('sentTo').parentElement.after(box);
  const button = box.querySelector('button'), status = box.querySelector('[role=status]');
  return {
    refresh: view.refresh,
    back: view.back,
    reset(){ view.reset(); button.onclick = null; box.hidden = true; },
    prompt(id){
      const uid = viewer();
      box.hidden = false;
      button.disabled = !uid || !valid(id) || !current(id);
      status.textContent = button.disabled ? 'Δεν γίνεται μέτρηση χωρίς αποθηκευμένη προσφορά και λογαριασμό.' : '';
      button.onclick = () => {
        if(uid !== viewer() || !current(id) || !uid){ button.disabled = true; status.textContent = 'Άνοιξε ξανά την προσφορά.'; return; }
        const date = recordSend(uid,id);
        if(!date){ status.textContent = 'Δεν αποθηκεύτηκε η επιβεβαίωση. Δοκίμασε ξανά.'; return; }
        button.disabled = true;
        view.refresh();
        status.textContent = (play ? 'Μπήκε στις σταλμένες.' : 'Πρώτη επιβεβαίωση · ' + date + '. Η προσφορά μετράει μία φορά.') +
          (mark() ? '' : ' Η κατάσταση στο ιστορικό δεν αποθηκεύτηκε.');
      };
    }
  };
}
