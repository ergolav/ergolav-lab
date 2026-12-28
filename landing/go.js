// Ρίζα του site (ergolav.app): αν σε αυτή τη συσκευή υπάρχει σύνδεση στο ergolav, πήγαινε κατευθείαν στην εφαρμογή
// (app/), πριν φανεί το site. ΔΕΝ φορτώνει τίποτα από την εφαρμογή: διαβάζει μόνο το localStorage, όπως το
// storedSession() του app/src/account.js (ακόμα και ληγμένη συνεδρία μετράει· ανανεώνεται μέσα στην εφαρμογή).
//   ?site          → δείξε το site ακόμα και σε συνδεδεμένο (π.χ. για να δει τα πλάνα)
//   πρόσκληση για τη νέα έκδοση στη συσκευή (ergolav.trial, app/src/trial.js) → max/?preview=play, και χωρίς σύνδεση: εκεί είναι οι προσφορές
//                    του. Φεύγει μόλις η νέα έκδοση γίνει το app/ (docs/pilot.md).
//   ?code= / #access_token= / #error= → επιστροφή από Google ή email που ήρθε στη ρίζα αντί για το app/: τα περνάμε
//                    στην εφαρμογή, που ολοκληρώνει τη σύνδεση (PKCE).
// Το PROJECT πρέπει να είναι το ίδιο με το SUPABASE_URL του src/config.js (το ελέγχει το test/landing.test.js).
(function(){
  var PROJECT = 'myyecdraxrkkwojppglb';
  try {
    var q = location.search, h = location.hash;
    if(/[?&]site(=|&|$)/.test(q)) return;
    if(/[?&](code|error)=/.test(q) || /^#(access_token|error)=/.test(h)) return location.replace('app/' + q + h);
    if(/^[a-z0-9]{20}$/.test(localStorage.getItem('ergolav.trial') || '')) return location.replace('max/?preview=play' + h);
    var raw = localStorage.getItem('sb-' + PROJECT + '-auth-token');
    var s = raw ? JSON.parse(raw) : null;
    s = s && (s.currentSession || s);
    if(s && s.refresh_token && s.user && s.user.id) location.replace('app/' + h);
  } catch(e) { /* χωρίς localStorage (ιδιωτική λειτουργία): μένει το site */ }
})();
