// Το κλειδί των ειδοποιήσεων (PUSH_KEY της Edge Function job-push): το φτιάχνει και το βάζει στα secrets της Supabase. Δεν το δείχνει,
// δεν το γράφει στο repo και δεν χρειάζεται αντίγραφο: αν χαθεί, φτιάχνεις άλλο και κάθε κινητό ξαναγράφεται μόνο του όταν ανοίξει την
// εφαρμογή. Πρώτα «npx supabase login», και μετά από τη ρίζα του repo:
//   node tools/push/make-key.mjs dev
//   node tools/push/make-key.mjs prod
// Αν υπάρχει ήδη κλειδί, δεν το πειράζει. Αλλαγή (π.χ. διέρρευσε): στο τέλος --replace.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export const PROJECTS = {dev: 'xykffuqjeruljtwpbrdf', prod: 'myyecdraxrkkwojppglb'};
const supabase = (args, capture) => { const r = spawnSync('npx', ['--yes', 'supabase', ...args], {encoding: 'utf8', stdio: ['inherit', capture ? 'pipe' : 'inherit', 'inherit']}); return {ok: r.status === 0, out: r.stdout || ''}; };

/** Νέο κλειδί: «x.y.d», όπως το διαβάζει το supabase/functions/job-push/webpush.ts. */
export async function newKey(){
  const pair = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const {x, y, d} = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return `${x}.${y}.${d}`;
}

/** Επιστρέφει τον κωδικό εξόδου. run, say: για το test. */
export async function main(args, {run = supabase, say = console.log} = {}){
  const [name, ...rest] = args, ref = Object.hasOwn(PROJECTS, name || '') ? PROJECTS[name] : null;
  if(!ref || rest.some(x => x !== '--replace')){ say('Γράψε: node tools/push/make-key.mjs dev   (ή prod)'); return 2; }
  const list = run(['secrets', 'list', '--project-ref', ref], true);
  if(!list.ok){ say(`Δεν μπορώ να δω τα secrets του ${name}. Τρέξε πρώτα: npx supabase login (με τον λογαριασμό που έχει το ${name}).`); return 1; }
  if(/\bPUSH_KEY\b/.test(list.out) && !rest.length){ say(`Το ${name} έχει ήδη κλειδί ειδοποιήσεων. Δεν άλλαξα τίποτα.`); return 0; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ergolav-push-')), file = path.join(dir, 'secret.env');
  try {
    fs.writeFileSync(file, `PUSH_KEY=${await newKey()}\n`, {mode: 0o600});
    if(!run(['secrets', 'set', '--env-file', file, '--project-ref', ref], false).ok){ say('Το κλειδί δεν μπήκε. Δοκίμασε ξανά.'); return 1; }
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
  say(`Έτοιμο: το ${name} έχει κλειδί ειδοποιήσεων. Δεν εμφανίστηκε πουθενά και δεν χρειάζεται αντίγραφο.`);
  return 0;
}
if(import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = await main(process.argv.slice(2));
