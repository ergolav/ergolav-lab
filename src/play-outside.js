// Συνδέθηκε στη νέα έκδοση (/max/?preview=play) λογαριασμός που δεν είναι στη δοκιμή (src/team.js · outsideFor). Το λέμε, και δίνουμε τους
// δύο δρόμους: άλλος λογαριασμός, ή το σημερινό ergolav. Μόνο εμφάνιση: δεν διαβάζει και δεν γράφει τίποτα.
import { esc } from './html.js';
import { HELP_EMAIL } from './help.js';

/** email: ποιος μπήκε. unsent: είχε γράψει αίτημα που περίμενε τη σύνδεση. change(κουμπί): αποσύνδεση και πίσω στη σύνδεση. */
export function mountOutside({show, cta, email, unsent, change}){
  document.documentElement.classList.add('play');
  document.getElementById('demoBar').textContent = 'Προεπισκόπηση';
  const el = document.createElement('section');
  el.id = 's-outside'; el.className = 'screen';
  el.innerHTML = `
    <div class="lg-logo" role="img" aria-label="ergolav"></div>
    <h1>Αυτός ο λογαριασμός δεν είναι στη δοκιμή</h1>
    <p class="lede">Μπήκες ως <b>${esc(email)}</b>. Η νέα έκδοση του ergolav ανοίγει μόνο με πρόσκληση.</p>
    ${unsent ? '<p class="notice">Το αίτημα που έγραψες δεν στάλθηκε και δεν κρατήθηκε.</p>' : ''}
    <p class="lede">Έχεις πρόσκληση; Άνοιξε ξανά τον σύνδεσμο που σου στείλαμε, σε αυτό το κινητό. Αν δεν ανοίγει, γράψε μας: <a class="play-mail" href="mailto:${HELP_EMAIL}">${HELP_EMAIL}</a></p>
    <button class="primary" type="button">Μπες με άλλον λογαριασμό</button>
    <a class="ghost wide" href="../app/">Άνοιξε το σημερινό ergolav</a>
    <p class="play-free">Οι προσφορές που έχεις σε αυτή τη συσκευή δεν σβήνονται.</p>`;
  document.querySelector('main').append(el);
  el.querySelector('button').onclick = e => change(e.currentTarget);
  show('s-outside', 'Δοκιμή');
  cta(null);
}
