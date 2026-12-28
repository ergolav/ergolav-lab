// Αναφορά και αποκλεισμός χρήστη στα αιτήματα (REQUEST_SAFETY_ENABLED, migration 20261228000000_job_safety). Ένα παράθυρο και για τις δύο
// πλευρές, και στον λογαριασμό η λίστα με όσους έχει αποκλείσει. Ποιος είναι ο άλλος το ξέρει μόνο η βάση: από εδώ φεύγουν ο κωδικός του
// αιτήματος, της απάντησης, ο λόγος και ό,τι γράψει ο ίδιος. Τις αναφορές τις βλέπει η ομάδα: docs/moderation.md.
import { esc } from './html.js';
import { jobError } from './play-request.js';

const $ = id => document.getElementById(id);
export const REASONS = [['fake', 'Δεν είναι αληθινό'], ['fraud', 'Μοιάζει με απάτη'], ['abuse', 'Είναι προσβλητικό'], ['private', 'Γράφει προσωπικά στοιχεία'], ['other', 'Κάτι άλλο']];
/** Το κουμπί, μέσα σε αίτημα (τεχνικός) ή σε απάντηση (πελάτης). busy: η δουλειά είναι στη μέση, άρα ο αποκλεισμός τη σταματά. */
export const safetyLink = (live, request, reply = '', name = '', busy = false) => !live?.safety ? '' :
  `<button type="button" class="linkbtn safe-open" data-safe="${esc(request)}" data-reply="${esc(reply)}" data-name="${esc(name)}"${busy ? ' data-busy' : ''}${name ? ` aria-label="Αναφορά ή αποκλεισμός: ${esc(name)}"` : ''}>Αναφορά ή αποκλεισμός</button>`;

export function mountSafety(live){
  if(!live?.safety) return;
  document.addEventListener('click', e => { const b = e.target.closest('[data-safe]'); if(b) open(b.dataset, b); });

  function open({safe: request, reply, name, busy}, from){
    const box = document.createElement('dialog'), me = live.user();
    let sending = false, sent = false;
    box.className = 'pj-view play-ask play-safe';
    box.setAttribute('aria-labelledby', 'safeTitle');
    box.innerHTML = `<form novalidate><h2 id="safeTitle" tabindex="-1">${reply ? 'Τι πρόβλημα έχει αυτός ο τεχνικός;' : 'Τι πρόβλημα έχει αυτό το αίτημα;'}</h2>${name ? `<p>${esc(name)}</p>` : ''}
      <div role="radiogroup" aria-labelledby="safeTitle">${REASONS.map(([k, t]) => `<label class="safe-row"><input type="radio" name="safeWhy" value="${k}"><span>${t}</span></label>`).join('')}</div>
      <div class="field"><label for="safeNote">Θες να πεις κάτι; <small>(προαιρετικό)</small></label><textarea id="safeNote" rows="2" maxlength="300"></textarea></div>
      <label class="safe-row"><input type="checkbox" id="safeBlock"><span><b>Αποκλεισμός</b><small>Δεν θα βλέπετε πια ο ένας τα αιτήματα του άλλου.${busy !== undefined ? ` Η δουλειά σας σταματά${reply ? ' και το αίτημα ξανανοίγει για άλλους τεχνικούς' : ''}.` : ''}</small></span></label>
      <p role="alert"></p><button class="primary">Στείλε την αναφορά</button><button type="button" class="ghost wide" data-close>Άκυρο</button>
      <small>Δεν στέλνουμε ειδοποίηση στον άλλον.</small></form>`;
    const q = s => box.querySelector(s), why = () => q('[name=safeWhy]:checked')?.value || '', go = q('.primary');
    const label = () => { go.textContent = q('#safeBlock').checked ? why() ? 'Στείλε και απόκλεισε' : 'Απόκλεισε' : 'Στείλε την αναφορά'; };
    q('form').onchange = () => { q('[role=alert]').textContent = ''; label(); };
    q('form').onsubmit = async e => {
      e.preventDefault();
      if(sending) return;
      const reason = why(), block = q('#safeBlock').checked, note = q('#safeNote').value.trim();
      if(!reason && (!block || note)){ q('[role=alert]').textContent = 'Διάλεξε τι πρόβλημα έχει.'; return q('[name=safeWhy]').focus(); }
      sending = true; go.disabled = true; go.textContent = 'Στέλνεται…'; q('[role=alert]').textContent = '';
      let bad = '';
      try {
        // Πρώτα η αναφορά: μετά τον αποκλεισμό δεν τον βλέπει πια, και η βάση δεν τη δέχεται. Αν κοπεί στη μέση, η αναφορά δεν ξαναστέλνεται.
        if(reason && !sent){ await live.report(request, reply, reason, note); sent = true; }
        if(block) await live.block(request, reply);
      } catch(err) { bad = jobError(err); }
      sending = false;
      if(me !== live.user()) return box.close();
      if(bad){ go.disabled = false; label(); if(sent) go.textContent = 'Απόκλεισε'; q('[role=alert]').textContent = sent ? 'Η αναφορά στάλθηκε. Ο αποκλεισμός όχι: ' + bad : bad; return; }
      box.innerHTML = `<h2 id="safeTitle" tabindex="-1">${reason ? 'Το λάβαμε' : 'Έγινε'}</h2>${reason ? '<p>Θα το κοιτάξει η ομάδα του ergolav.</p>' : ''}${block ? '<p>Δεν θα βλέπετε πια ο ένας τα αιτήματα του άλλου. Δουλειές που έχετε κλείσει μένουν. Το αλλάζεις από το «Ο λογαριασμός μου».</p>' : ''}<button type="button" class="primary" data-close>Εντάξει</button>`;
      q('h2').focus({preventScroll: true});
      if(block) void paint();
    };
    box.onclick = e => { if(e.target.closest('[data-close]') && !sending) box.close(); };
    box.oncancel = e => { if(sending) e.preventDefault(); };
    box.onclose = () => { box.remove(); (from.isConnected ? from : document.querySelector('.screen.on h1'))?.focus({preventScroll: true}); };
    $('app').append(box); box.showModal(); q('h2').focus({preventScroll: true});
  }

  // ── Στον λογαριασμό: όσοι έχει αποκλείσει. Κανένας: τίποτα στην οθόνη ──
  const list = document.createElement('div');
  list.id = 'blockBox'; list.className = 'card acct-box play-blocks'; list.hidden = true;
  $('mktBox').after(list);
  let turn = 0;
  async function paint(note = ''){
    const my = ++turn, me = live.user();
    let all = [];
    if(me) try { all = await live.blocked(); } catch { return; }      // χωρίς σήμα: μένει ό,τι φαινόταν
    if(my !== turn || me !== live.user()) return;
    list.hidden = !all.length && !note;
    list.innerHTML = `<b>Αποκλεισμένοι</b>${all.map(x => `<div class="safe-one"><span>${esc(x.label)}</span><button type="button" class="ghost" data-unblock="${esc(x.id)}" aria-label="Άρση αποκλεισμού: ${esc(x.label)}">Άρση</button></div>`).join('')}<p role="status">${esc(note || 'Δεν βλέπετε ο ένας τα αιτήματα του άλλου.')}</p>`;
  }
  list.addEventListener('click', async e => {
    const b = e.target.closest('[data-unblock]');
    if(!b || b.disabled) return;
    b.disabled = true;
    try { await live.unblock(b.dataset.unblock); await paint('Ο αποκλεισμός σου έφυγε.'); }
    catch(err) { b.disabled = false; list.querySelector('[role=status]').textContent = jobError(err); }
  });
  return {/** Κάθε φορά που ανοίγει οθόνη. */ at: id => { if(id === 's-account') void paint(); }};
}
