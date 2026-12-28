// Τα παλιά αντίγραφα σβήνονται μόνα τους, και μόνο αφού το νέο βρεθεί ολόκληρο. Ψεύτικα pg_dump και psql, προσωρινός φάκελος, κανένα δίκτυο.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pruneLogos, PRUNE_DAYS } from '../tools/backup/logos.mjs';

const SH = new URL('../tools/backup/backup.sh', import.meta.url).pathname, REF = 'abcdefghij0123456789', OTHER = 'zzzzzzzzzz0123456789', HOUR = 36e5, DAY = 24 * HOUR;
const T0 = Date.now(), stamp = age => new Date(T0 - age).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), db = (age, ref = REF) => `ergolav-${ref}-${stamp(age)}.sql.gz.enc`, logo = (age, ref = REF) => `ergolav-logos-${ref}-${stamp(age)}.json.gz.enc`;
function folder(t, files){
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ergolav-prune-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const out = path.join(dir, 'με κενό'); fs.mkdirSync(out);
  for(const f of files) fs.writeFileSync(path.join(out, f), 'x');
  return {dir, out, left: () => fs.readdirSync(out).sort()};
}
/** dump: τι κάνει το ψεύτικο pg_dump. mac: η εντολή date δέχεται μόνο τη μορφή του macOS (σε αληθινό Mac, η δική του). */
function run({dir, out}, {dump = 'echo "data"; echo "-- PostgreSQL database dump complete"', users = 3, mac = false} = {}){
  const bin = path.join(dir, 'bin'), put = (n, body) => fs.writeFileSync(path.join(bin, n), '#!/bin/bash\n' + body + '\n', {mode: 0o755}); fs.mkdirSync(bin, {recursive: true});
  put('pg_dump', dump); put('psql', `case "$*" in *pg_stat_user_tables*) printf 'public.profiles 1\\nauth.users ${users}\\nstorage.objects 0\\n';; *) echo 7;; esac`);
  const real = spawnSync('bash', ['-c', 'command -v date']).stdout.toString().trim();
  if(mac && process.platform !== 'darwin') put('date', `case "$*" in *-d*) exit 1;; "-u -v-"*) d="\${2#-v-}"; exec ${real} -u -d "\${d%d} days ago" "$3";; esac; exec ${real} "$@"`);
  const r = spawnSync('bash', [SH, out], {env: {...process.env, PATH: bin + ':' + process.env.PATH}, input: `postgresql://postgres.${REF}:x@localhost/postgres\nkodikos-dokimis\n`, encoding: 'utf8'});
  return {code: r.status, text: r.stdout + r.stderr};
}
const isNew = f => f.startsWith(`ergolav-${REF}-2`) && f.slice(29, 45) > stamp(DAY);

for(const mac of [false, true]) test('σβήνει μόνο τα παλιά του ίδιου project' + (mac ? ' (date του macOS)' : ''), t => {
  const old = [db(23 * DAY + HOUR), db(40 * DAY)], keep = [db(23 * DAY - HOUR), db(7 * DAY), db(60 * DAY, OTHER), logo(60 * DAY), 'σημειώσεις.txt', `ergolav-${REF}-παλιό.sql.gz.enc`, `x-${db(60 * DAY)}`];
  const f = folder(t, [...old, old[0] + '.counts', ...keep]); fs.symlinkSync(path.join(f.out, 'σημειώσεις.txt'), path.join(f.out, db(50 * DAY)));
  const r = run(f, {mac}); assert.equal(r.code, 0, r.text); const left = f.left(), fresh = left.filter(isNew);
  assert.deepEqual(fresh.map(x => x.endsWith('.counts')), [false, true]); assert.deepEqual(left.filter(x => !isNew(x)), [...keep, db(50 * DAY)].sort());
  for(const n of old) assert.ok(r.text.includes(n)); assert.match(r.text, /δεύτερο αντίτυπο/); assert.match(r.text, /ΔΕΝ σβήστηκε από εδώ: ergolav-logos/); assert.doesNotMatch(r.text, /kodikos|ΑΠΕΤΥΧΕ/);
});
test('νέο που δεν ολοκληρώθηκε: λέει ΑΠΕΤΥΧΕ, δεν σβήνει κανένα παλιό, και δεν αφήνει μισό αρχείο', t => {
  const old = [db(30 * DAY), db(50 * DAY)].sort();
  for(const o of [{dump: 'echo μισό; exit 1'}, {dump: 'echo μισό'}, {dump: 'true'}, {users: 0}]){
    const f = folder(t, old), r = run(f, o); assert.notEqual(r.code, 0, JSON.stringify(o)); assert.match(r.text, /ΑΠΕΤΥΧΕ/); assert.deepEqual(f.left(), old, JSON.stringify(o)); assert.doesNotMatch(r.text, /Σβήστηκαν παλιά/);
  }
});
test('κανένα παλιό: καμία κουβέντα για σβήσιμο', t => { const f = folder(t, [db(5 * DAY)]), r = run(f); assert.equal(r.code, 0, r.text); assert.doesNotMatch(r.text, /Σβήστηκαν|Παλιό/); });
test('λογότυπα: ίδιος κανόνας, ποτέ το νέο', t => {
  const old = logo(24 * DAY), keep = [logo(22 * DAY), logo(60 * DAY, OTHER), db(60 * DAY)], fresh = logo(50 * DAY), f = folder(t, [old, old + '.counts', ...keep, fresh]);
  assert.deepEqual(pruneLogos(f.out, REF, path.join(f.out, fresh)), [old]); assert.deepEqual(f.left(), [...keep, fresh].sort());
});
test('ίδιο όριο και στα δύο εργαλεία, και με ένα την εβδομάδα κανένα δεν κλείνει τις 30', () => {
  assert.equal(fs.readFileSync(new URL('../tools/backup/prune.sh', import.meta.url), 'utf8').match(/^PRUNE_DAYS=(\d+)$/m)[1], String(PRUNE_DAYS)); assert.ok(PRUNE_DAYS + 7 <= 30);
});
test('Windows: BOM στα .ps1 (αλλιώς χαλούν τα ελληνικά), CRLF στα .cmd, κανένας κωδικός μέσα, και το αντίγραφο παίρνει τα στοιχεία χωρίς ερώτηση', t => {
  const read = f => fs.readFileSync(new URL('../tools/backup/windows/' + f, import.meta.url));
  for(const f of ['setup.ps1', 'run.ps1']) assert.deepEqual([...read(f).subarray(0, 3)], [0xef, 0xbb, 0xbf], f);
  for(const f of ['EGKATASTASI.cmd', 'AFAIRESI.cmd']) assert.doesNotMatch(read(f).toString(), /[^\r]\n/, f);
  for(const f of ['setup.ps1', 'run.ps1', 'check.sh']) assert.doesNotMatch(read(f).toString(), /postgres:\/\/[^'"\s]*:[^@\[]+@|sb_secret|eyJ/, f);
  const f = folder(t, []); process.env.ERGOLAV_BACKUP_DB = `postgresql://postgres.${REF}:x@localhost/postgres`; process.env.ERGOLAV_BACKUP_PASS = 'allos-kodikos-12';
  try { const r = run(f); assert.equal(r.code, 0, r.text); assert.doesNotMatch(r.text, /Connection string|Κωδικός κρυπτογράφησης|allos-kodikos/); } finally { delete process.env.ERGOLAV_BACKUP_DB; delete process.env.ERGOLAV_BACKUP_PASS; }
});
