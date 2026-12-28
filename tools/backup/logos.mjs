#!/usr/bin/env node
// Αντίγραφο και επαναφορά των ΑΡΧΕΙΩΝ λογοτύπων (Supabase Storage, bucket «logos»). Βλ. docs/backup.md.
// Το tools/backup/backup.sh κρατά τη βάση και μόνο τα μεταδεδομένα των αρχείων· αυτό κρατά τις εικόνες.
//
//   node tools/backup/logos.mjs backup  --project prod|dev [φάκελος]   → <φάκελος>/ergolav-logos-<ref>-<ώρα>.json.gz.enc (+ .counts)
//   node tools/backup/logos.mjs restore <αρχείο .json.gz.enc>          → ΜΟΝΟ στο ergolav-dev
//
// Το μυστικό κλειδί του project (sb_secret_…) και ο κωδικός κρυπτογράφησης ζητούνται κρυφά (ή LOGOS_SECRET_KEY /
// LOGOS_PASSPHRASE)· δεν γράφονται πουθενά. Το αντίγραφο είναι κρυπτογραφημένο (AES-256-GCM, κλειδί από scrypt): τα
// λογότυπα είναι στοιχεία επιχειρήσεων. Χωρίς εξαρτήσεις.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import os from 'node:os';
import { DEV_REF, PROD_REF, assertDev, cleanKey } from '../load/sync-load.mjs';

export const BUCKET = 'logos';
const PAGE = 100;
const urlOf = ref => `https://${ref}.supabase.co`;
export const refOf = project => ({prod: PROD_REF, dev: DEV_REF})[project] ?? null;

// ── Κρυπτογράφηση: [magic 8][salt 16][iv 12][tag 16][δεδομένα] ──
const MAGIC = Buffer.from('ERGLOGO1');
export function seal(plain, pass){
  if(String(pass).length < 12) throw new Error('Ο κωδικός κρυπτογράφησης θέλει τουλάχιστον 12 χαρακτήρες');
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(pass, salt, 32, {N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024});
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(zlib.gzipSync(plain)), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}
export function open(sealed, pass){
  if(!sealed.subarray(0, 8).equals(MAGIC)) throw new Error('Δεν είναι αντίγραφο λογοτύπων');
  const salt = sealed.subarray(8, 24), iv = sealed.subarray(24, 36), tag = sealed.subarray(36, 52);
  const key = crypto.scryptSync(pass, salt, 32, {N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024});
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return zlib.gunzipSync(Buffer.concat([d.update(sealed.subarray(52)), d.final()]));
}

/** Μόνο διαδρομές της μορφής <uuid χρήστη>/<id>.png|jpg (όπως τις γράφει η εφαρμογή, src/account.js). */
export const validPath = p => /^[0-9a-f-]{36}\/[0-9a-f]{8}\.(png|jpe?g)$/.test(p);

async function hidden(question, env){
  if(process.env[env]) return process.env[env];
  const stdin = process.stdin;
  if(!stdin.isTTY) throw new Error(`Δώσε το από τερματικό ή στο ${env}`);
  process.stdout.write(question);
  stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
  return new Promise(resolve => {
    let s = '';
    const on = chunk => { for(const ch of chunk){
      if(ch === '\r' || ch === '\n'){ stdin.setRawMode(false); stdin.pause(); stdin.off('data', on); process.stdout.write('\n'); return resolve(s); }
      if(ch === '\u0003') process.exit(130);
      if(ch === '\u007f') s = s.slice(0, -1); else s += ch;
    } };
    stdin.on('data', on);
  });
}
const headersOf = secret => ({apikey: secret, ...(secret.startsWith('eyJ') && {Authorization: `Bearer ${secret}`})});

async function list(url, h, prefix){
  const out = [];
  for(let offset = 0; offset < 100000; offset += PAGE){
    const r = await fetch(`${url}/storage/v1/object/list/${BUCKET}`, {method: 'POST', headers: {...h, 'Content-Type': 'application/json'},
      body: JSON.stringify({prefix, limit: PAGE, offset, sortBy: {column: 'name', order: 'asc'}})});
    if(!r.ok) throw new Error(`list ${prefix || '/'}: ${r.status}`);
    const page = await r.json();
    out.push(...page);
    if(page.length < PAGE) break;
  }
  return out;
}

// ── Παλιά αντίγραφα: ίδιος κανόνας με το prune.sh (23 ημέρες, ίδιο project, ακριβής μορφή ονόματος, ηλικία από το όνομα) ──
export const PRUNE_DAYS = 23;
const stampOf = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
/** Σβήνει τα παλιά αντίγραφα λογοτύπων του ref, ποτέ το fresh. Επιστρέφει τα ονόματά τους. */
export function pruneLogos(dir, ref, fresh, now = Date.now()){
  const cut = stampOf(now - PRUNE_DAYS * 864e5), re = new RegExp(`^ergolav-logos-${ref}-(\\d{8}T\\d{6}Z)\\.json\\.gz\\.enc$`), gone = [];
  for(const f of fs.readdirSync(dir, {withFileTypes: true})){
    const m = f.isFile() && f.name !== path.basename(fresh) && f.name.match(re);
    if(!m || m[1] >= cut) continue;
    fs.rmSync(path.join(dir, f.name)); fs.rmSync(path.join(dir, f.name + '.counts'), {force: true});
    gone.push(f.name);
  }
  return gone;
}

async function backup(project, dir){
  const ref = refOf(project);
  if(!ref) throw new Error('--project prod ή --project dev');
  const url = urlOf(ref), h = headersOf(cleanKey(await hidden(`Μυστικό κλειδί του ${project} (sb_secret_…, δεν εμφανίζεται): `, 'LOGOS_SECRET_KEY')));
  const pass = await hidden('Κωδικός κρυπτογράφησης του αντιγράφου (Bitwarden «ergolav / backups»): ', 'LOGOS_PASSPHRASE');
  const t0 = Date.now(), files = {};
  // Στη ρίζα του bucket: ένας φάκελος ανά χρήστη (id: null = φάκελος).
  for(const folder of (await list(url, h, '')).filter(x => x.id === null)){
    for(const f of await list(url, h, folder.name)){
      const p = `${folder.name}/${f.name}`;
      if(!validPath(p)) { console.log(`  παράλειψη (άγνωστη μορφή): ${p.replace(/^[^/]+/, '<χρήστης>')}`); continue; }
      const r = await fetch(`${url}/storage/v1/object/${BUCKET}/${p}`, {headers: h});
      if(!r.ok) throw new Error(`download: ${r.status}`);
      files[p] = {type: r.headers.get('content-type') || 'image/png', data: Buffer.from(await r.arrayBuffer()).toString('base64')};
    }
  }
  fs.mkdirSync(dir, {recursive: true, mode: 0o700});
  const stamp = stampOf(Date.now());
  const file = path.join(dir, `ergolav-logos-${ref}-${stamp}.json.gz.enc`);
  fs.writeFileSync(file, seal(Buffer.from(JSON.stringify({ref, at: new Date().toISOString(), files})), pass), {mode: 0o600});
  fs.writeFileSync(`${file}.counts`, `logos ${Object.keys(files).length}\n`, {mode: 0o600});
  console.log(`Λογότυπα: ${Object.keys(files).length} αρχεία → ${file} (${Math.round(fs.statSync(file).size / 1024)} KB, ${Math.round((Date.now() - t0) / 1000)}″)`);
  // Σβήνει παλιά μόνο αν το νέο ανοίγει και έχει λογότυπα μέσα.
  const saved = Object.keys(JSON.parse(open(fs.readFileSync(file), pass).toString('utf8')).files).length;
  if(!saved) return console.log('Χωρίς λογότυπα: δεν σβήστηκε κανένα παλιό αντίγραφο.');
  const gone = pruneLogos(dir, ref, file);
  if(gone.length) console.log(`Σβήστηκαν παλιά αντίγραφα (πάνω από ${PRUNE_DAYS} ημέρες):\n  ${gone.join('\n  ')}\nΑν κρατάς δεύτερο αντίτυπο αλλού, σβήσε και εκεί τα ίδια ονόματα.`);
}

async function restore(file){
  const url = urlOf(DEV_REF);
  assertDev(url);                                    // ΜΟΝΟ στο dev, όπως το restore-to-dev.sh
  const h = headersOf(cleanKey(await hidden('Μυστικό κλειδί του ergolav-dev (sb_secret_…): ', 'LOGOS_SECRET_KEY')));
  const pass = await hidden('Κωδικός κρυπτογράφησης του αντιγράφου: ', 'LOGOS_PASSPHRASE');
  const t0 = Date.now();
  const {files} = JSON.parse(open(fs.readFileSync(file), pass).toString('utf8'));
  let ok = 0;
  for(const [p, f] of Object.entries(files)){
    if(!validPath(p)) continue;
    const r = await fetch(`${url}/storage/v1/object/${BUCKET}/${p}`, {method: 'POST', headers: {...h, 'Content-Type': f.type, 'x-upsert': 'true'},
      body: Buffer.from(f.data, 'base64')});
    if(r.ok) ok++; else console.log(`  ✗ ${r.status}`);
  }
  const want = Number(fs.readFileSync(`${file}.counts`, 'utf8').match(/logos (\d+)/)?.[1]);
  console.log(`Επαναφορά λογοτύπων στο dev: ${ok}/${want} (${Math.round((Date.now() - t0) / 1000)}″) ${ok === want ? '✓' : '✗'}`);
  process.exitCode = ok === want ? 0 : 1;
}

if(import.meta.url === `file://${process.argv[1]}`){
  const [cmd, ...args] = process.argv.slice(2);
  const opt = k => args.includes(k) ? args[args.indexOf(k) + 1] : null;
  const run = cmd === 'backup' ? backup(opt('--project'), args.find(a => !a.startsWith('--') && a !== opt('--project')) || path.join(os.homedir(), 'ergolav-backups'))
    : cmd === 'restore' ? restore(args[0]) : Promise.reject(new Error('Χρήση: logos.mjs backup --project prod|dev [φάκελος] | restore <αρχείο>'));
  run.catch(e => { console.error(e.message); process.exit(1); });
}
