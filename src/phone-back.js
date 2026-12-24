// «Πίσω» του κινητού (κουμπί Android, σύρσιμο στο iPhone, βελάκι του browser): ένα βήμα πίσω ΜΕΣΑ στην εφαρμογή, όπως το ‹.
// Χωρίς αυτό ο browser φεύγει από τη σελίδα από οποιαδήποτε οθόνη, και χάνεται π.χ. ένα μισογραμμένο αίτημα.
//
// Κάθε βήμα της εφαρμογής πιάνει μία θέση στο ιστορικό του browser, με την ίδια διεύθυνση. Το «πίσω» γυρίζει μία θέση και
// εμείς ζητάμε από την εφαρμογή ένα βήμα πίσω. Το ΠΟΥ το ξέρει μόνο η εφαρμογή (goBack του app.js): το ιστορικό δεν το ορίζει
// ποτέ, άρα δεν μπορεί να ανοίξει λάθος οθόνη. Στην πρώτη οθόνη δεν μένει δική μας θέση: το επόμενο «πίσω» βγαίνει κανονικά.
//
// Οι κανόνες των browser που ορίζουν τον κώδικα (μετρημένοι σε Chromium και WebKit, 24/12/2026):
// - Θέση που μπαίνει χωρίς άγγιγμα μετά το τελευταίο «πίσω», το Chrome την προσπερνά μαζί με ΟΛΕΣ τις από κάτω. Το Safari το ίδιο
//   όταν πέρασαν 10″ από το άγγιγμα. Άρα pushState μόνο με πρόσφατο άγγιγμα. Το history.go() δεν έχει τέτοιο κανόνα.
// - history.go() μετά το location.reload() ακυρώνει το reload (leaving). history.go(0) ξαναφορτώνει τη σελίδα.
const KEY = 'ergolav', MAX = 20, TOUCH = 8000, LATE = 1500, SETTLE = 50;

/**
 * place(): κείμενο που αλλάζει σε κάθε βήμα (μένει μόνο στη μνήμη). atTop(): πρώτη οθόνη, από εδώ το «πίσω» βγαίνει.
 * back(): ένα βήμα πίσω· αν η οθόνη μείνει ίδια (π.χ. «Άκυρο» σε ερώτηση), τίποτα δεν χάνεται. leaving(): η σελίδα ξαναφορτώνει ήδη.
 */
export function mountPhoneBack({place, atTop, back, leaving = () => false, win = window}){
  const {document, history} = win, read = () => history.state?.[KEY];
  const write = (how, n) => { try { history[how]({...history.state, [KEY]: n}, ''); return true; } catch { return false; } };      // Safari: έως 100 κάθε 30″
  let depth = read();                  // σε ποια θέση είμαστε: 0 = η δική της θέση της σελίδας. Επιζεί από ξαναφόρτωμα.
  if(depth === undefined){ write('replaceState', 0); depth = 0; }
  try { history.scrollRestoration = 'manual'; } catch { /* παλιός browser */ }      // την κύλιση την ορίζει η οθόνη που ανοίγει (show)
  let last = depth;                    // η πιο ψηλή θέση που υπάρχει
  let trail = [];                      // ποια οθόνη φαινόταν σε κάθε θέση
  // Δική μας κίνηση που περιμένει το popstate της. Σε αργό κινητό κάνει και δευτερόλεπτα: μέχρι να έρθει δεν ξεκινά δεύτερη, και
  // όποτε έρθει δεν μετράει ως πάτημα του χρήστη. Αν χαθεί, το επόμενο «πίσω» ξαναβάζει τα πράγματα στη θέση τους.
  let hop = null, hopAt = 0, soon;
  let touched = -Infinity, busy = false;

  function go(to){
    if(to === depth) return;
    hop = to;
    hopAt = Date.now();
    history.go(to - depth);
  }

  /** Φέρνει το ιστορικό εκεί που είναι η εφαρμογή. */
  function sync(){
    clearTimeout(soon);
    if(hop !== null || busy || leaving() || document.body.hidden) return;
    const now = place(), top = atTop();
    // Πίσω με το ‹, «Κλείσιμο» ή «στην αρχή»: το ιστορικό ακολουθεί. Μετά από ξαναφόρτωμα μένει μία θέση, οι παλιές δεν λένε κάτι.
    const seen = !trail.length ? 1 : depth ? trail.lastIndexOf(now, depth - 1) : 0, to = top ? 0 : seen > 0 ? Math.min(seen, depth) : depth;
    if(to < depth){
      trail[depth] = now;
      if(document.readyState === 'complete') soon = setTimeout(() => { if(!leaving() && !document.body.hidden) go(to); }, SETTLE);
      return;
    }
    if(top){ trail = [now]; return; }
    if(depth && (trail[depth] === now || !trail.length)){ trail[depth] = now; return; }
    if(depth < MAX && Date.now() - touched < TOUCH && write('pushState', depth + 1)) last = ++depth;
    else if(!depth && last) return go(1);
    trail.length = depth;
    trail[depth] = now;
  }

  win.addEventListener('popstate', async () => {
    const was = depth, ours = hop !== null && read() === hop;
    clearTimeout(soon); hop = null;
    if(leaving() || document.body.hidden) return win.location.reload();      // ξαναφόρτωνε, και αυτή η κίνηση το σταμάτησε
    depth = read();
    if(depth === undefined){ depth = was + 1; write('replaceState', depth); last = depth; }      // σύνδεσμος με #
    last = Math.max(last, was, depth);
    trail.length = Math.min(trail.length, depth + 1);
    if(!ours || Date.now() - hopAt > LATE) touched = -Infinity;
    if(ours || depth >= was || atTop()) return sync();      // το «μπροστά» του browser δεν αλλάζει οθόνη
    if(busy) return;
    const from = place();
    busy = true;
    try { await back(); } finally { busy = false; }
    if(!leaving() && !atTop() && place() === from) go(was); else sync();
  });

  for(const type of ['pointerup', 'click', 'keydown']) win.addEventListener(type, e => { if(e.isTrusted && e.key !== 'Escape'){ touched = Date.now(); sync(); } }, true);
  new win.MutationObserver(sync).observe(document.body, {subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'open']});
  win.addEventListener('load', sync);
  win.addEventListener('pageshow', sync);
  sync();
}
