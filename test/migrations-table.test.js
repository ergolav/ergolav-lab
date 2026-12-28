// Dev και prod (στόχος 9): κάθε migration έχει γραμμή στον πίνακα του docs/migrations.md (με τη σειρά), έλεγχο στο
// supabase/tests/migration-status.sql και θέση στο τοπικό run-local.sh. Νέα migration χωρίς αυτά → αποτυγχάνει.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const files = fs.readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter(f => f.endsWith('.sql')).sort();
const names = files.map(f => f.replace(/\.sql$/, ''));
const doc = read('docs/migrations.md');
const rows = doc.split('\n').filter(l => /^\| \d+ \| `\d{14}_/.test(l)).map(l => l.split('|').slice(1, -1).map(c => c.trim()));

test('υπάρχουν migrations και όλες έχουν όνομα «ΕΕΕΕΜΜΗΗωωλλδδ_όνομα.sql»', () => {
  assert.ok(files.length >= 10);
  for(const f of files) assert.match(f, /^\d{14}_[a-z0-9_]+\.sql$/, f);
});

test('docs/migrations.md: μία γραμμή ανά migration, με τη σειρά, αριθμημένες 1, 2, 3…', () => {
  assert.deepEqual(rows.map(r => r[1].replace(/`/g, '')), names);
  assert.deepEqual(rows.map(r => +r[0]), names.map((_, i) => i + 1));
});

test('docs/migrations.md: dev και prod μόνο ✓, ✗ ή ?· το test κάθε γραμμής υπάρχει στο supabase/tests', () => {
  for(const r of rows){
    assert.ok(['✓', '✗', '?'].includes(r[4]), `dev: ${r[1]} → «${r[4]}»`);
    assert.ok(['✓', '✗', '?'].includes(r[5]), `prod: ${r[1]} → «${r[5]}»`);
    for(const t of r[3].match(/[a-z-]+\.sql/g) || []) assert.ok(fs.existsSync(new URL(`../supabase/tests/${t}`, import.meta.url)), `${r[1]}: ${t}`);
    // Στο prod δεν μπαίνει ✓ πριν από το dev, εκτός από όσες εφαρμόστηκαν πριν υπάρξει το dev (έως 27/11).
    if(r[5] === '✓' && r[4] !== '✓') assert.ok(r[1].replace(/`/g, '') < '20261128', `${r[1]}: prod ✓ χωρίς dev ✓`);
  }
});

test('supabase/tests/migration-status.sql: έλεγχος για κάθε migration, με τη σειρά, και μόνο ανάγνωση', () => {
  const sql = read('supabase/tests/migration-status.sql');
  assert.deepEqual([...sql.matchAll(/\('(\d{14}_[a-z0-9_]+)',/g)].map(m => m[1]), names);
  // Χωρίς σχόλια και κείμενα σε '…' (π.χ. has_table_privilege(…, 'INSERT')): καμία εντολή που αλλάζει κάτι.
  const code = sql.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''");
  assert.doesNotMatch(code, /\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|call|do)\b/i);
  assert.equal(code.split(';').filter(s => s.trim()).length, 1, 'μία μόνο εντολή select');
});

test('supabase/tests/run-local.sh: τρέχει κάθε migration (δύο φορές, ξανατρέξιμη) και στο τέλος το migration-status.sql', () => {
  const sh = read('supabase/tests/run-local.sh');
  for(const f of files) assert.equal(sh.split(`migrations/${f}"`).length - 1, 2, f);
  assert.match(sh, /migration-status\.sql/);
});

const dir = d => fs.readdirSync(new URL(`../supabase/${d}/`, import.meta.url)).filter(f => f.endsWith('.sql')).sort();

test('ό,τι τρέχει στο SQL Editor της Supabase δεν έχει εντολές του psql (\\set, \\ir)', () => {
  for(const d of ['migrations', 'rollback', 'tests']) for(const f of dir(d)) assert.doesNotMatch(read(`supabase/${d}/${f}`), /^\\/m, `${d}/${f}`);
});

test('locations-rls.sql: η μετατροπή των διευθύνσεων είναι ίδια με της migration, δύο φορές', () => {
  const sql = read('supabase/migrations/20261219000000_client_locations.sql').match(/insert into public\.client_locations [\s\S]*?on conflict \(id\) do nothing;\n/)[0];
  assert.equal(read('supabase/tests/locations-rls.sql').split(sql).length - 1, 2);
});

test('job_note_won: η συνάρτηση είναι ίδια με της job_notes συν το «won», και η αναίρεση τη γυρίζει όπως ήταν', () => {
  const take = f => read(`supabase/${f}.sql`).match(/create or replace function public\.job_note_take\([\s\S]*?\nend \$\$;/)[0];
  const old = take('migrations/20261226000000_job_notes'), now = take('migrations/20261227000000_job_note_won'), won = /  elsif p_kind = 'won' then\n(?:    .*\n)+/;
  assert.match(now, won); assert.doesNotMatch(old, won);
  assert.equal(now.replace(won, ''), old);
  assert.equal(take('rollback/20261227000000_job_note_won'), old);
});

test('supabase/rollback: κάθε migration από την 12 έχει αναίρεση που παίρνει ό,τι έφτιαξε, σε μία συναλλαγή', () => {
  const newer = names.filter(n => n >= '20261203');
  assert.deepEqual(dir('rollback').map(f => f.replace(/\.sql$/, '')), newer);
  const before = new Set();      // συναρτήσεις που υπήρχαν ήδη: η αναίρεση τις γυρίζει πίσω, δεν τις σβήνει
  for(const n of newer){
    const up = read(`supabase/migrations/${n}.sql`).replace(/--.*$/gm, ''), down = read(`supabase/rollback/${n}.sql`).replace(/--.*$/gm, '');
    const has = (re, what) => assert.match(down, re, `${n}: μένει ${what}`);
    for(const [, t] of up.matchAll(/create table if not exists (public\.\w+)/g)) has(new RegExp(`drop table if exists [^;]*${t}\\b`), t);
    for(const [, f] of up.matchAll(/create or replace function (public\.\w+)/g)) has(before.has(f) ? new RegExp(`create or replace function ${f}\\(`) : new RegExp(`drop function if exists ${f}\\(`), f);
    for(const [, f] of up.matchAll(/create or replace function (public\.\w+)/g)) before.add(f);
    for(const [, c] of up.matchAll(/alter table public\.quotes add column if not exists (\w+)/g)) has(new RegExp(`drop column if exists ${c}\\b`), c);
    for(const [, j] of up.matchAll(/cron\.schedule\('([^']+)'/g)) has(new RegExp(`'${j}'`), j);
    assert.match(down, /^\s*begin;[\s\S]*\ncommit;\s*select '[A-Z ]+ REMOVED' as result;\s*$/, n);
  }
});

test('supabase/run/22-23: ακριβώς οι ίδιες migrations και τα ίδια tests, ενωμένα για λιγότερες επικολλήσεις', () => {
  const join = (d, list) => list.map(f => read(`supabase/${d}/${f}.sql`)).join('\n'), one = read('supabase/run/22-23-1.sql'), two = read('supabase/run/22-23-2.sql');
  assert.ok(one.includes(join('migrations', ['20261228000000_job_safety', '20261228000001_private_price_sources'])));
  assert.ok(two.includes(join('tests', ['job-safety-rls', 'private-price-sources-rls'])));
  // Μια συναλλαγή στην πρώτη θα ακύρωνε τις migrations μαζί με τα tests: γι' αυτό είναι δύο επικολλήσεις.
  assert.doesNotMatch(one, /^\s*(begin|commit|rollback);/im);
});
