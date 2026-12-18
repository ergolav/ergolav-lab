// Φτιάχνει τα «αποτυπώματα» (SHA-256) των email της ομάδας για το TEAM_EMAIL_HASHES του src/config.js (docs/max.md).
// Τα email διαβάζονται από την είσοδο, ΟΧΙ από τη γραμμή εντολών (να μη μένουν στο ιστορικό του τερματικού), και δεν
// τυπώνονται ποτέ: βγαίνουν μόνο τα αποτυπώματα.
//
//   node tools/team-hash.mjs        → γράψε ένα email ανά γραμμή, και στο τέλος Ctrl+D (Windows: Ctrl+Z, Enter)
import { emailHash, normEmail } from '../src/team.js';

let input = '';
process.stdin.setEncoding('utf8');
if(process.stdin.isTTY) process.stderr.write('Ένα email ανά γραμμή, και στο τέλος Ctrl+D:\n');
for await (const chunk of process.stdin) input += chunk;
const emails = [...new Set(input.split(/\r?\n/).map(normEmail).filter(Boolean))];
if(!emails.length){ process.stderr.write('Κανένα email.\n'); process.exit(1); }
const hashes = await Promise.all(emails.map(emailHash));
console.log('export const TEAM_EMAIL_HASHES = [');
for(const h of hashes) console.log(`  '${h}',`);
console.log('];');
process.stderr.write(`${hashes.length} αποτυπώματα. Αντικατέστησε τη γραμμή TEAM_EMAIL_HASHES του src/config.js.\n`);
