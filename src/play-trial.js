// Η νέα έκδοση για όσους έχουν πρόσκληση (src/trial.js, docs/pilot.md): πρώτα επιλογή ρόλου, και για τον τεχνικό καλωσόρισμα που λέει τι
// κρατάμε και πού. Με TRIAL_REQUESTS_ENABLED το «Ψάχνω τεχνικό» στέλνει αιτήματα, αφού δεχτεί τους όρους.
// Χωρίς αυτό λέει ότι δεν έχει ανοίξει, και δεν ζητά και δεν στέλνει τίποτα. Μετά την τελευταία μέρα, αρχική χωρίς νέα προσφορά. Μόνο εμφάνιση: στη συσκευή γράφει μόνο την αποδοχή των όρων (src/consent.js), άρα το
// διαβάζει μία φορά, και ξανά σε άλλο κινητό, με άλλον λογαριασμό ή όταν αλλάξουν τα κείμενα.
import { screen, steps, legalHere, pickTech, chose, mountIntro } from './play-preview.js';
import { option, helmet, house } from './max-roles.js';
import { isIos, iosBrowser, inApp } from './offline-ui.js';
import { HELP_EMAIL } from './help.js';
import { accepted, accept } from './consent.js';

const $ = id => document.getElementById(id);
const mail = `<a href="mailto:${HELP_EMAIL}">${HELP_EMAIL}</a>`;

/** Αντιγραφή χωρίς άδεια, και όπου λείπει το navigator.clipboard (browser μέσα σε άλλη εφαρμογή). false: δεν έγινε. */
export async function copy(text){
  try { await navigator.clipboard.writeText(text); return true; } catch { /* παλιός τρόπος */ }
  const box = document.createElement('textarea');
  box.value = text; box.readOnly = true; box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.append(box); box.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { box.remove(); }
}

/** Μέσα σε άλλη εφαρμογή (Viber, Facebook…) φωνή, PDF και Google μπορεί να μη δουλέψουν. Στο Safari του iPhone, το εικονίδιο έχει δική του μνήμη. */
function where(url){
  const p = document.createElement('div');
  p.className = 'card play-where';
  if(inApp()){
    const name = isIos() ? 'Safari' : 'Chrome';
    p.innerHTML = `<b>Άνοιξέ το στο ${name}</b><p>Τώρα είσαι μέσα σε άλλη εφαρμογή. Εδώ μπορεί να μη δουλέψουν η φωνή, το PDF και το Google. Αντίγραψε τον σύνδεσμο και επικόλλησέ τον στο ${name}.</p>
      <button class="ghost wide" type="button">Αντιγραφή συνδέσμου</button><p role="status"></p>`;
    p.querySelector('button').onclick = async () => {
      const ok = await copy(url), say = p.querySelector('[role=status]');
      say.textContent = ok ? `Αντιγράφηκε. Άνοιξε το ${name} και κάνε επικόλληση εκεί που γράφεις διευθύνσεις.` : 'Δεν αντιγράφηκε. Κράτα πατημένο αυτόν τον σύνδεσμο: ' + url;
    };
    return p;
  }
  if(!iosBrowser()) return null;
  p.innerHTML = '<b>Πρώτα στην αρχική οθόνη</b><p>Πάτα «Κοινοποίηση», το τετράγωνο με το βέλος (αν δεν φαίνεται, πρώτα τις τρεις τελείες), και μετά «Προσθήκη στην οθόνη Αφετηρίας». Συνέχισε από το εικονίδιο: ό,τι φτιάξεις εδώ, στο Safari, δεν φαίνεται εκεί.</p>';
  return p;
}

/** Οι οθόνες πριν από την αρχική. Ίδια χειριστήρια με το mountIntro του src/play-preview.js. over: πέρασε η τελευταία μέρα (until: «31 Ιανουαρίου»).
 *  uid(): ο συνδεδεμένος λογαριασμός, '' χωρίς σύνδεση. live, eur, login: η βάση των αιτημάτων και ό,τι θέλει η πλευρά του πελάτη (src/play-preview.js)· χωρίς live, κλειστή. */
export function mountInvite({show, cta, begin, over = false, until, url, uid = () => '', live = null, eur, login}){
  document.documentElement.classList.add('play');
  document.documentElement.classList.toggle('trial-over', over);
  $('demoBar').textContent = over ? 'Η δοκιμή τελείωσε' : 'Δοκιμή ως ' + until;
  $('demoBar').hidden = false;
  const welcome = screen('s-welcome', over ? `
    <div class="lg-logo" role="img" aria-label="ergolav"></div>
    <h1 tabindex="-1">Η δοκιμή τελείωσε</h1>
    <p class="lede">Τελευταία μέρα ήταν η ${until}. Ό,τι έφτιαξες δεν σβήστηκε: μπες στον λογαριασμό σου, στο ίδιο κινητό, και θα το βρεις.</p>
    <button class="primary" id="playBegin" type="button">Μπες</button>
    <p class="play-free">Θες να συνεχίσεις; Γράψε μας: ${mail}</p>` : `
    <div class="lg-logo" role="img" aria-label="ergolav"></div>
    <h1 tabindex="-1"></h1>
    <p class="lede"></p>
    <ol class="play-steps"></ol>
    <div class="card play-know"><b>Πριν ξεκινήσεις</b>
      <ul id="trialKnow"></ul>
      <label class="play-check"><input type="checkbox" id="trialOk" aria-describedby="trialOkErr"><span>Είμαι 18 ετών και πάνω, και δέχομαι τους <a href="legal/trial.html">όρους της δοκιμής</a> και τους <a href="legal/terms.html">Όρους Χρήσης</a>.</span></label>
      <p class="ferr" id="trialOkErr" role="alert"></p>
      <p class="privacy legal">Τι κάνουμε με τα στοιχεία σου: <a href="legal/privacy.html">Απόρρητο</a></p>
    </div>
    <button class="primary" id="playBegin" type="button">Ξεκίνα</button>`);
  const note = !over && where(url);
  if(note) welcome.querySelector('.play-steps').before(note);
  // Ίδιοι όροι και για τους δύο ρόλους. Αλλάζει τι λέμε πριν, και πού συνεχίζει.
  let after = begin;
  const free = `Είναι δοκιμή, δωρεάν, ως τις ${until}. Αργότερα μπορεί να έχει συνδρομή.`, help = `Κάτι δεν δουλεύει; Γράψε μας: ${mail}`;
  const say = {
    tech: ['Πες τη δουλειά.<br>Πάρε την προσφορά.', 'Το ergolav γράφει την προσφορά σου όσο είσαι ακόμα στον πελάτη.', steps, [free,
      'Οι προσφορές, οι πελάτες και οι υπογραφές τους μένουν <strong>μόνο σε αυτό το κινητό</strong>. Αν το χάσεις, αλλάξεις κινητό ή σβήσεις τα δεδομένα του browser, χάνονται. Κράτα τα PDF.',
      'Στον λογαριασμό σου κρατάμε το email, τα στοιχεία της επιχείρησής σου, τις δικές σου τιμές, τους κανόνες και τις αναλύσεις που φτιάχνεις, και ότι είσαι στη δοκιμή. Τον σβήνεις όποτε θέλεις.',
      'Για τα στοιχεία των πελατών σου υπεύθυνος είσαι εσύ. Αν δεν είσαι επαγγελματίας, δοκίμασέ το με φανταστικούς πελάτες.', help]],
    find: ['Γράψε τι χρειάζεσαι.<br>Διάλεξε τεχνικό.', 'Στέλνεις ένα αίτημα και σου απαντούν τεχνικοί.', [
      ['Γράψε το αίτημα', 'Τι δουλειά είναι, πού και πότε. Βάζεις και φωτογραφίες, αν θέλεις.'],
      ['Διάλεξε τεχνικό', 'Βλέπεις ποιοι απάντησαν και διαλέγεις έναν.'],
      ['Δες την προσφορά', 'Την αποδέχεσαι μόνο αν σου κάνει.']], [free,
      'Το αίτημα και τις φωτογραφίες τα βλέπουν <strong>οι τεχνικοί που έχουμε εγκρίνει</strong>. Το όνομα και το τηλέφωνό σου τα βλέπει μόνο όποιος διαλέξεις.',
      'Οι τεχνικοί της δοκιμής είναι λίγοι και μπορεί να μην απαντήσει κανείς. Μην το χρησιμοποιείς για κάτι επείγον.',
      'Δεν στέλνουμε ειδοποίηση. Για να δεις αν σου απάντησαν, άνοιξε ξανά την εφαρμογή.', help]]
  };
  const fill = role => {
    const [title, lede, how, know] = say[role];
    welcome.querySelector('h1').innerHTML = title; welcome.querySelector('.lede').textContent = lede;
    welcome.querySelector('.play-steps').innerHTML = how.map(([t, d]) => `<li><div><b>${t}</b><span>${d}</span></div></li>`).join('');
    welcome.querySelector('#trialKnow').innerHTML = know.map(x => `<li>${x}</li>`).join('');
  };
  if(!over) fill('tech');
  const greet = () => { show('s-welcome', over ? 'Δοκιμή' : 'Καλωσόρισες'); cta(null); welcome.querySelector('h1').focus({preventScroll: true}); };
  // Με ανοιχτά αιτήματα: οι οθόνες της ομάδας, με τους όρους της δοκιμής στη θέση του καλωσορίσματος.
  const intro = live && !over && mountIntro({show, cta, begin, eur, live, login,
    terms: {need: () => !accepted(uid()), ask(role, go){ after = go; fill(role); greet(); }}});
  if(intro) $('demoBar').textContent = 'Δοκιμή ως ' + until;
  // Πρώτη οθόνη: ποιος είσαι. Ίδιες κάρτες με την έκδοση της ομάδας. Μετά την τελευταία μέρα δεν υπάρχει τίποτα να διαλέξει.
  const roles = !over && !intro && screen('s-roles', `
    <h1 tabindex="-1">Τι θες να κάνεις;</h1>
    <p class="lede">Αλλάζεις επιλογή όποτε θέλεις.</p>
    ${option('playTech', 'Είμαι τεχνικός', 'Φτιάξε προσφορές και οργάνωσε τους πελάτες σου.', helmet)}
    ${option('playFind', 'Ψάχνω τεχνικό', 'Δεν έχει ανοίξει ακόμα στη δοκιμή.', house)}`);
  const choose = over ? greet : () => { show('s-roles', 'Επιλογή'); chose(); cta(null); roles.querySelector('h1').focus({preventScroll: true}); };
  if(roles){
    const soon = screen('s-wait', `
      <h1 tabindex="-1">Δεν έχει ανοίξει ακόμα</h1>
      <p class="lede">Στη δοκιμή δουλεύει μόνο η πλευρά του τεχνικού. Όταν ανοίξει το «Ψάχνω τεχνικό», θα γράφεις εδώ τι χρειάζεσαι και θα σου απαντούν τεχνικοί.</p>
      <p class="lede">Θες να δεις πώς φτιάχνεται μια προσφορά; Διάλεξε «Είμαι τεχνικός» και δοκίμασε με φανταστικό πελάτη.</p>
      <button class="primary" id="soonBack" type="button">Πίσω στην επιλογή</button>`);
    soon.querySelector('#soonBack').onclick = choose;
    roles.querySelector('#playFind').onclick = () => { show('s-wait', 'Ψάχνω τεχνικό'); cta(null); soon.querySelector('h1').focus({preventScroll: true}); };
    roles.querySelector('#playTech').onclick = () => { pickTech(true); accepted(uid()) ? begin() : greet(); };
  }
  const ok = welcome.querySelector('#trialOk'), err = welcome.querySelector('#trialOkErr');
  if(ok) ok.onchange = () => { err.textContent = ''; };
  welcome.querySelector('#playBegin').onclick = () => {
    if(ok && !ok.checked){ err.textContent = 'Για να ξεκινήσεις, τσέκαρε ότι δέχεσαι τους όρους.'; ok.focus(); return; }
    if(ok) accept(uid());
    after();
  };
  if(intro){ legalHere(welcome); return intro; }
  legalHere(welcome, $('s-login'), $('s-account'));
  return {pending: () => !over && !accepted(uid()), choose, back: choose, resume: () => false, polling: () => false, see(){}};
}

/** Η αρχική μετά την τελευταία μέρα: προσφορές και πελάτες όπως πριν, χωρίς τίποτα για νέα προσφορά. */
export function closeHome(until){
  const start = $('s-start');
  start.querySelector('h1').textContent = 'Η δοκιμή τελείωσε';
  start.querySelector('.lede').innerHTML = `Τελευταία μέρα ήταν η ${until}. Οι προσφορές και οι πελάτες σου είναι ακόμα εδώ, σε αυτό το κινητό. Στέλνεις ξανά ό,τι έχεις φτιάξει, αλλά νέα προσφορά δεν φτιάχνεται.<br>Θες να συνεχίσεις; Γράψε μας: ${mail}`;
  for(const el of [$('client').closest('.field'), $('clientSug'), $('playClient'), start.querySelector('.mic-wrap'), $('pilotType'), start.querySelector('.play-voice')]) el.classList.add('trial-off');
}
