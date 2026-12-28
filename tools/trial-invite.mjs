// Φτιάχνει την πρόσκληση για τη δοκιμή με τους υδραυλικούς (docs/pilot.md): έναν τυχαίο κωδικό, το έτοιμο μήνυμα με τον σύνδεσμο σε αρχείο ΕΞΩ
// από το repo, και το «αποτύπωμα» (SHA-256) για το TRIAL_HASHES του src/config.js. Ο κωδικός δεν τυπώνεται πουθενά: μόνο το αποτύπωμα.
//
//   node tools/trial-invite.mjs ~/prosklisi.txt
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { trialHash, inviteUrl, lastDay } from '../src/trial.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';      // χωρίς i, l, o, 0, 1: αν χρειαστεί να τον πει κάποιος στο τηλέφωνο
export const newCode = () => Array.from({length: 20}, () => LETTERS[randomInt(LETTERS.length)]).join('');

/** Το μήνυμα που στέλνεται. Λέει να ανοίξει σε αληθινό browser: μέσα στο Viber μπορεί να μη δουλέψουν η φωνή, το PDF και το Google. */
export const message = url => `Γεια σου! Το ergolav γράφει την προσφορά σου όσο είσαι ακόμα στον πελάτη: λες τη δουλειά, βλέπεις τις τιμές, στέλνεις το PDF.

Η δοκιμή είναι δωρεάν, ως τις ${lastDay()}.

1. Αντίγραψε αυτόν τον σύνδεσμο:
${url}

2. Άνοιξέ τον στο Chrome (Android) ή στο Safari (iPhone), όχι μέσα από το Viber.

3. Πάτα «Ξεκίνα» και φτιάξε λογαριασμό.

Κάτι δεν δουλεύει; Απάντησέ μου εδώ.
`;

if(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  const to = process.argv[2] && path.resolve(process.argv[2]);
  const stop = text => { process.stderr.write(text + '\n'); process.exit(1); };
  if(!to) stop('Πού να γράψω το μήνυμα;  node tools/trial-invite.mjs ~/prosklisi.txt');
  // Το repo είναι δημόσιο: ο σύνδεσμος δεν γράφεται ποτέ μέσα του, ούτε σε άλλο αντίγραφό του.
  for(let d = path.dirname(to); ; d = path.dirname(d)){
    if(d === repo || fs.existsSync(path.join(d, '.git'))) stop('Το αρχείο πρέπει να είναι έξω από το repo.');
    if(d === path.dirname(d)) break;
  }
  if(fs.existsSync(to)) stop('Το αρχείο υπάρχει ήδη· δεν το αλλάζω.');
  const code = newCode();
  fs.writeFileSync(to, message(inviteUrl(code, {origin: 'https://ergolav.app', pathname: '/max/'})), {mode: 0o600});
  console.log(`export const TRIAL_HASHES = [\n  '${await trialHash(code)}',\n];`);
  process.stderr.write(`Το μήνυμα είναι στο ${to}\nΑντικατέστησε τη γραμμή TRIAL_HASHES του src/config.js, τρέξε «npm run sw:manifest» και «npm test», και κάνε PR.\n`);
}
