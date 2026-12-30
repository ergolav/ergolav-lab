// Εσωτερική έκδοση /max/ (docs/max.md): ίδια εφαρμογή με το /app/· η ομάδα βλέπει τους διακόπτες του MAX_FLAGS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as CONFIG from '../src/config.js';
import { emailHash, isTeam, flagsFor, TEAM_SALT } from '../src/team.js';
import { build, APP_DIR, MAX_DIR, MAX_BUILD, COMMENT_LINE } from '../tools/build-pages.mjs';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const flag = (js, name) => js.match(new RegExp(`^export const ${name} = (true|false);$`, 'm'))?.[1];
const EMAIL = 'tester@example.com';

test('repo: INTERNAL_BUILD false, TEAM_EMAIL_HASHES μόνο αποτυπώματα (κανένα email σε καθαρό κείμενο)', () => {
  assert.equal(CONFIG.INTERNAL_BUILD, false);
  assert.equal(MAX_DIR, 'max');
  assert.deepEqual(MAX_BUILD, {INTERNAL_BUILD: true});
  assert.ok(Array.isArray(CONFIG.TEAM_EMAIL_HASHES));
  for(const h of CONFIG.TEAM_EMAIL_HASHES) assert.match(h, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(read('src/config.js'), /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/, 'email στο config.js');
});

test('MAX_FLAGS: μόνο υπαρκτοί διακόπτες, ποτέ όσοι θέλουν Supabase ή άδειες', () => {
  for(const name of ['LOCATIONS_SYNC_ENABLED', 'TECH_PRICES_ENABLED', 'PRODUCT_CATALOG_ENABLED', 'AUTH_ENABLED', 'SUPABASE_URL',
    'SUPABASE_ANON_KEY', 'INTERNAL_BUILD', 'TEAM_EMAIL_HASHES', 'MARKET_PRICES_ENABLED']) assert.ok(!(name in CONFIG.MAX_FLAGS), name);
  for(const name of Object.keys(CONFIG.MAX_FLAGS)) assert.ok(name in CONFIG, name);
  // Αιτήματα ανάμεσα σε συσκευές: ανοιχτά για την ομάδα ΜΟΝΟ αφού η migration τους έχει ✓ και στο prod (docs/migrations.md).
  if(CONFIG.MAX_FLAGS.REQUESTS_ENABLED) assert.match(read('docs/migrations.md'), /^\| \d+ \| `20261223000000_job_requests` \|.*\| ✓ \| ✓ \|/m);
  if(CONFIG.MAX_FLAGS.REQUEST_PHOTOS_ENABLED) assert.match(read('docs/migrations.md'), /^\| \d+ \| `20261224000000_job_photos` \|.*\| ✓ \| ✓ \|/m);
  if(CONFIG.MAX_FLAGS.REQUEST_PUSH_ENABLED) assert.match(read('docs/migrations.md'), /^\| \d+ \| `20261225000000_job_push` \|.*\| ✓ \| ✓ \|/m);
  // Χωρίς την 20 η συσκευή δεν γράφεται πουθενά (job_note_on), άρα θα έκλειναν και οι ειδοποιήσεις που ήδη δουλεύουν.
  if(CONFIG.MAX_FLAGS.REQUEST_UPDATES_ENABLED) assert.match(read('docs/migrations.md'), /^\| \d+ \| `20261226000000_job_notes` \|.*\| ✓ \| ✓ \|/m);
  assert.deepEqual([CONFIG.REQUESTS_ENABLED, CONFIG.REQUEST_PHOTOS_ENABLED, CONFIG.REQUEST_PUSH_ENABLED, CONFIG.REQUEST_UPDATES_ENABLED], [false, false, false, false], 'όχι ακόμα σε όλους');
  // Συγχρονισμός: για την ομάδα ΜΟΝΟ αφού κάθε πίνακας και στήλη που ζητά έχει ✓ στο prod. Σε όλους, όχι ακόμα.
  assert.equal(CONFIG.QUOTES_SYNC_ENABLED, false, 'όχι ακόμα σε όλους');
  assert.equal(CONFIG.LOCATIONS_SYNC_ENABLED, false, 'οι θέσεις μένουν στη συσκευή');
  if(CONFIG.MAX_FLAGS.QUOTES_SYNC_ENABLED) for(const m of ['20261123000000_quotes', '20261203000000_user_settings', '20261218000000_clients', '20261218000001_quote_signatures'])
    assert.match(read('docs/migrations.md'), new RegExp(`^\\| \\d+ \\| \`${m}\` \\|.*\\| ✓ \\| ✓ \\|`, 'm'), m);
  // Ο χάρτης θέλει την καρτέλα πελάτη (οι τοποθεσίες ανήκουν σε πελάτη).
  if(CONFIG.MAX_FLAGS.MAP_ENABLED) assert.equal(CONFIG.MAX_FLAGS.CLIENTS_ENABLED, true);
});

test('team.js: αποτύπωμα ανεξάρτητο από κεφαλαία/κενά· ομάδα μόνο στο /max/ και μόνο για τη λίστα', async () => {
  const h = await emailHash(EMAIL);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(await emailHash(`  Tester@Example.COM `), h);
  assert.equal(await emailHash(''), '');
  assert.equal(TEAM_SALT, 'ergolav-team-v1:');
  const max = {INTERNAL_BUILD: true, TEAM_EMAIL_HASHES: [h]};
  assert.equal(await isTeam(EMAIL, max), true);
  assert.equal(await isTeam('other@example.com', max), false);
  assert.equal(await isTeam(null, max), false);
  assert.equal(await isTeam(EMAIL, {...max, INTERNAL_BUILD: false}), false, 'στο /app/ ποτέ');
  assert.equal(await isTeam(EMAIL, {INTERNAL_BUILD: true}), false, 'χωρίς λίστα κανείς');
  const cfg = {DEMO_MODE: true, X: 1, MAX_FLAGS: {DEMO_MODE: false}};
  assert.equal(flagsFor(true, cfg).DEMO_MODE, false);
  assert.equal(flagsFor(true, cfg).X, 1);
  assert.equal(flagsFor(false, cfg).DEMO_MODE, true);
});

test('tools/team-hash.mjs: email από την είσοδο → μόνο αποτυπώματα, ποτέ το email', async () => {
  const r = spawnSync(process.execPath, ['tools/team-hash.mjs'], {cwd: new URL('..', import.meta.url), input: `${EMAIL}\n Tester@example.com\n\n`, encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `export const TEAM_EMAIL_HASHES = [\n  '${await emailHash(EMAIL)}',\n];\n`);
  assert.ok(!(r.stdout + r.stderr).includes('tester'), 'το email δεν τυπώνεται');
});

test('build: /app/ όπως το repo, /max/ μόνο με INTERNAL_BUILD = true, δικό του όνομα και VERSION, ίδιο ?v=', () => {
  const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'max-')), version: 'abc1234'});
  try {
    const app = p => fs.readFileSync(path.join(out, APP_DIR, p), 'utf8');
    const max = p => fs.readFileSync(path.join(out, MAX_DIR, p), 'utf8');
    assert.equal(app('src/config.js'), read('src/config.js').replace(COMMENT_LINE, '').replace(/(from '\.\/[A-Za-z0-9_.-]+\.js)'/g, "$1?v=abc1234'"));
    assert.equal(flag(max('src/config.js'), 'INTERNAL_BUILD'), 'true');
    assert.equal(max('src/config.js'), app('src/config.js').replace('export const INTERNAL_BUILD = false;', 'export const INTERNAL_BUILD = true;'));
    for(const f of ['src/app.js', 'src/team.js', 'src/parse.js', 'index.html']) assert.equal(max(f), app(f), f);
    assert.match(max('index.html'), /<meta name="robots" content="noindex">/);
    assert.match(max('index.html'), /src\/app\.js\?v=abc1234"/);
    for(const name of ['max-contact.js','qr-2.0.4.js']){
      assert.throws(()=>app('src/'+name),{code:'ENOENT'});
      assert.ok(max('src/'+name).length>0);
      assert.ok(!app('sw.js').includes(name));
      if(max('sw.js').includes('const FILES = [')) assert.ok(max('sw.js').includes('src/'+name));
    }
    assert.equal(JSON.parse(max('manifest.webmanifest')).name, 'ergolav max');
    assert.equal(JSON.parse(app('manifest.webmanifest')).name, 'ergolav');
    // Το εικονίδιο της προεπισκόπησης ανοίγει τις δουλειές: στο iPhone οι ειδοποιήσεις έρχονται μόνο από εκεί (docs/push.md).
    const {name, short_name, id, start_url, ...same} = JSON.parse(max('manifest-play.webmanifest')), plain = JSON.parse(max('manifest.webmanifest'));
    assert.deepEqual([id, start_url, {...plain, ...same}], ['./?preview=play', './?preview=play', plain]);
    assert.notEqual(name, plain.name, 'ξεχωρίζει από το εικονίδιο του απλού Max');
    assert.equal(short_name, name);
    assert.throws(() => app('manifest-play.webmanifest'), {code: 'ENOENT'});
    const v = js => js.match(/^const VERSION = '([^']+)';$/m)?.[1];
    if(v(app('sw.js'))) assert.match(v(max('sw.js')), new RegExp(`^${v(app('sw.js'))}-max[0-9a-f]{6}$`));
    else assert.equal(max('sw.js'), app('sw.js'), 'διακόπτης ανάγκης: ίδιο sw.js και στα δύο');
  } finally { fs.rmSync(out, {recursive: true, force: true}); }
});

test('εφαρμογή: διακόπτες από flagsFor(TEAM), μπάρα μόνο για την ομάδα, ξαναφόρτωμα στην αλλαγή λογαριασμού', () => {
  const app = read('src/app.js');
  assert.match(app, /const TEAM = CONFIG\.INTERNAL_BUILD === true && await isTeam\(storedSession\(\)\?\.user\?\.email\);/);
  assert.match(app, /const DEMO_MODE = FLAGS\.DEMO_MODE !== false;/);
  assert.match(app, /if\(TEAM\)\{\s*\$\('demoBar'\)\.textContent = '🔧 Εσωτερική έκδοση \(max\): μόνο για την ομάδα';\s*\$\('demoBar'\)\.hidden = false;/);
  assert.match(app, /onLogin: async \(\) => \{[^\n]*moving = await teamRecheck\(\);[^\n]*return moving; \},/);
  assert.match(app, /onLockChange: v => \{[^\n]*if\(v\) teamRecheck\(\)\.then\(other => other && reload\(\)\); \},/);
  assert.match(app, /async function teamRecheck\(\)\{\s*if\(CONFIG\.INTERNAL_BUILD !== true\) return false;/);
});

test('_headers: ίδιοι κανόνες για /max/ με το /app/', () => {
  const h = read('_headers');
  const block = p => h.slice(h.indexOf(`\n${p}\n`) + 1).split('\n\n')[0].split('\n').slice(1).join('\n');
  assert.equal(block('/max/*'), block('/app/*'));
  assert.match(h, /\/max\/sw\.js\n {2}Cache-Control: no-cache/);
});
