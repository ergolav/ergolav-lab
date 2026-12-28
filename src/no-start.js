// Όταν η εφαρμογή δεν ανοίγει, το λέει, αντί για άδεια σελίδα: παλιό iPhone ή browser (δεν ξέρει τη JavaScript του app.js), ή αρχείο που
// δεν κατέβηκε. Κλασικό script, πριν από το app.js, και ΟΛΟ σε παλιά JavaScript (ES5): πρέπει να τρέχει εκεί που δεν τρέχει τίποτα άλλο.
// Δεν στέλνει τίποτα. Στο «γράψε μας» μπαίνουν η συσκευή και το αρχείο που σταμάτησε, ποτέ το κείμενο του σφάλματος (μπορεί να έχει στοιχεία πελάτη).
(function(){
  var MAIL = 'myergolav@gmail.com', WAIT = 8000;      // ίδιο με το HELP_EMAIL του src/help.js (test/old-phones.test.js)
  var ua = navigator.userAgent || '', box = null, where = '';

  function started(){ return !!document.querySelector('.screen.on'); }

  // Ό,τι χρησιμοποιεί η εφαρμογή χωρίς εναλλακτική. Όλα μαζί υπάρχουν από: iOS 15.4, Chrome 98, Firefox 104.
  function modern(){
    return !!(Array.prototype.at && Array.prototype.findLast && Object.hasOwn && window.structuredClone && window.HTMLDialogElement && window.Promise && window.fetch);
  }

  function add(parent, tag, text, cls){
    var el = document.createElement(tag);
    if(cls) el.className = cls;
    if(text) el.appendChild(document.createTextNode(text));
    parent.appendChild(el);
    return el;
  }

  function show(title, lines, again){
    if(box) return;
    box = document.createElement('div');
    box.id = 'noStart';
    box.setAttribute('role', 'alert');
    add(box, 'h1', title);
    for(var i = 0; i < lines.length; i++) add(box, 'p', lines[i]);
    if(again) add(box, 'button', 'Δοκίμασε ξανά', 'primary').onclick = function(){ location.reload(); };
    var help = add(box, 'p', again ? 'Αν συνεχίσει, γράψε μας: ' : 'Κάτι άλλο; Γράψε μας: '), a = add(help, 'a', MAIL);
    a.href = 'mailto:' + MAIL + '?subject=' + encodeURIComponent('ergolav: δεν ανοίγει') + '&body=' + encodeURIComponent('\n\n———\nΣυσκευή: ' + ua.slice(0, 220) + (where ? '\nΣταμάτησε στο: ' + where : ''));
    document.body.appendChild(box);
    document.getElementById('app').hidden = true;
  }

  // Άνοιξε τελικά, απλώς άργησε: φεύγει το μήνυμα.
  function hide(){
    document.body.removeChild(box);
    box = null;
    document.getElementById('app').hidden = false;
  }

  if(!modern()){
    var ios = (/iPhone|iPad/.exec(ua) || [''])[0], android = /Android/.test(ua);
    return show(ios ? 'Το ' + ios + ' θέλει ενημέρωση' : 'Ο browser είναι παλιός', [
      ios ? 'Το ergolav ανοίγει σε iOS 15.4 ή νεότερο. Πήγαινε Ρυθμίσεις → Γενικά → Ενημέρωση λογισμικού, και μετά άνοιξε ξανά τη σελίδα.' :
        android ? 'Ενημέρωσε το Chrome από το Google Play και άνοιξε ξανά τη σελίδα.' : 'Ενημέρωσέ τον και άνοιξε ξανά τη σελίδα.',
      'Δεν βρίσκει ενημέρωση; Άνοιξε το ergolav από νεότερο κινητό ή υπολογιστή.'
    ], false);
  }

  // Συντακτικό λάθος ή λάθος στο ξεκίνημα (window), ή αρχείο που δεν κατέβηκε (<script>). Από εικόνες και γραμματοσειρές, όχι.
  window.addEventListener('error', function(e){
    if(where || started() || !(e.target === window || (e.target && e.target.tagName === 'SCRIPT'))) return;
    where = String(e.filename || e.target.src || 'άγνωστο').split('?')[0].split('/').pop() + (e.lineno ? ':' + e.lineno : '');
  }, true);

  window.addEventListener('load', function(){
    var from = new Date().getTime(), timer = setInterval(function(){
      if(started()){ if(box) hide(); clearInterval(timer); return; }
      // Με λάθος που φάνηκε, αμέσως. Χωρίς λάθος, μπορεί απλώς να αργεί το δίκτυο.
      if(!box && new Date().getTime() - from > (where ? 1000 : WAIT)) show('Το ergolav δεν άνοιξε', ['Έλεγξε το σήμα σου και δοκίμασε ξανά. Ό,τι έχεις φτιάξει μένει σε αυτή τη συσκευή.'], true);
    }, 500);
  });
})();
