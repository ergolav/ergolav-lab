// Μόνο η πιλοτική προβολή. Μία εγγραφή ανά λογαριασμό και προσφορά στην ίδια συσκευή.
import { UUID } from './history.js';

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

/** play: η νέα έκδοση. trial: λογαριασμός με πρόσκληση· ο αριθμός 5–18/1 διαβάζεται μαζί του στη συνέντευξη (docs/pilot.md). */
export function mountSends({viewer, current, mark, play = false, trial = false}){
  const summary = document.createElement('details');
  summary.className = 'card';
  summary.innerHTML = '<summary>Οι αποστολές μου και το απόρρητο</summary><p role="status"></p><p>Μετράμε μόνο όσα επιβεβαιώνεις μετά την αποστολή, μία φορά ανά προσφορά. Για τη μέτρηση κρατάμε εδώ τους κωδικούς λογαριασμού και προσφοράς και την ημέρα επιβεβαίωσης στην Ελλάδα. Χωρίς στοιχεία πελάτη. Δεν στέλνουμε τη μέτρηση στην ομάδα. Παραμένει στη συσκευή και μετά την αποσύνδεση μέχρι να τη διαγράψεις.</p><button class="ghost" type="button">Διαγραφή μετρήσεων</button>';
  // Προεπισκόπηση: το ιστορικό τα δείχνει ήδη. Στον λογαριασμό μένουν μόνο το απόρρητο και η διαγραφή.
  if(play) document.getElementById('acctDelete').before(summary); else document.getElementById('s-start').append(summary);
  const output = summary.querySelector('[role=status]');
  summary.ontoggle = () => {
    const u = summary.open && usage(viewer());
    output.textContent = !u ? 'Δεν υπάρχουν διαθέσιμες μετρήσεις.' : play ? (trial ? 'Στη δοκιμή, 5–18 Ιανουαρίου: ' + u.trial + ' · ' : '') + 'Αυτόν τον μήνα: ' + u.count
      : 'Αυτόν τον μήνα (' + u.month + ') · ' + u.count + ' — Δοκιμή 5–18/1/2027 · ' + u.trial;
  };
  summary.querySelector('button').onclick = () => {
    const uid = viewer();
    if(uid && confirm('Διαγραφή όλων των δικών σου μετρήσεων από αυτή τη συσκευή; Οι προσφορές παραμένουν. Μετά τη διαγραφή μια νέα επιβεβαίωση θα μετρήσει ξανά.')){
      output.textContent = uid === viewer() && clearUsage(uid) ? 'Οι μετρήσεις διαγράφηκαν.' : 'Η διαγραφή απέτυχε.';
    }
  };
  const box = document.createElement('div');
  box.className = 'card';
  box.innerHTML = '<p>Έφυγε το PDF για πραγματικό πελάτη; Η κοινοποίηση ή η λήψη μόνη της δεν μετράει. Με την επιβεβαίωση κρατάμε για τη μέτρηση μόνο σε αυτή τη συσκευή τους κωδικούς λογαριασμού και προσφοράς και την ημέρα. Διαγραφή από «Οι αποστολές μου και το απόρρητο».</p><button id="pilotConfirm" type="button" class="primary">Ναι, το έστειλα σε πελάτη</button><p role="status"></p>';
  if(play){
    summary.querySelector('summary').textContent = 'Πόσες προσφορές έστειλα';
    box.querySelector('p').textContent = 'Το έλαβε ο πελάτης; Πάτα το κουμπί για να μπει στις σταλμένες. Κρατάμε την ημέρα μόνο σε αυτή τη συσκευή.';
    box.querySelector('button').textContent = 'Ναι, το έστειλα';
  }
  document.getElementById('sentTo').parentElement.after(box);
  const button = box.querySelector('button'), status = box.querySelector('[role=status]');
  return {
    reset(){ summary.open = false; output.textContent = ''; button.onclick = null; box.hidden = true; },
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
        status.textContent = (play ? 'Μπήκε στις σταλμένες.' : 'Πρώτη επιβεβαίωση · ' + date + '. Η προσφορά μετράει μία φορά.') +
          (mark() ? '' : ' Η κατάσταση στο ιστορικό δεν αποθηκεύτηκε.');
      };
    }
  };
}
