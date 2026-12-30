// Δοκιμή με υδραυλικούς (src/trial.js, docs/pilot.md): ποιος μπαίνει με την πρόσκληση, ως πότε, και τι ΔΕΝ ανοίγει ποτέ έτσι.
// Οι οθόνες σε αληθινό browser: tests/play-live.mjs (trial, trialover).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as CONFIG from '../src/config.js';
import { TRIAL, TRIAL_SALT, trialHash, trialFor, joined, invited, lastDay, inviteUrl } from '../src/trial.js';
import { build, APP_DIR, MAX_DIR } from '../tools/build-pages.mjs';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const CODE = 'abcdefghjk23456789mn', OTHER = 'zzzzzzzzzz2222222222', UNTIL = '2027-02-01T00:00:00+02:00', END = Date.parse(UNTIL);
const cfg = {INTERNAL_BUILD: true, TRIAL_HASHES: [await trialHash(CODE)], TRIAL_UNTIL: UNTIL};
/** Μια συσκευή. at(): τι βλέπει όποιος ανοίγει αυτή τη διεύθυνση. */
function device(kept){
  const m = new Map(kept ? [[TRIAL, kept]] : []), store = () => ({getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)});
  return {store, kept: () => m.get(TRIAL) ?? null, at: (search, o = {}) => trialFor({team: false, search, cfg, now: END - 1, store, ...o})};
}
const NONE = {state: '', code: ''}, OPEN = {state: 'open', code: CODE}, OVER = {state: 'over', code: CODE};
const account = code => ({id: 'u', email: 'a@example.test', user_metadata: {trial: code}});

test('ο σύνδεσμος ανοίγει τη δοκιμή, η συσκευή τον θυμάται, και μετά αρκεί σκέτη η διεύθυνση', async () => {
  const d = device();
  assert.deepEqual(await d.at('?preview=play'), NONE, 'χωρίς πρόσκληση'); assert.equal(d.kept(), null);
  assert.deepEqual(await d.at('?preview=play&dokimi=' + CODE), OPEN); assert.equal(d.kept(), CODE);
  for(const search of ['', '?preview=play', '?preview=play&code=google', '?pilot=1']) assert.deepEqual(await d.at(search), OPEN, search);
});

test('άγνωστος ή χαλασμένος κωδικός δεν ανοίγει τίποτα, δεν γράφεται, και δεν χαλά την πρόσκληση που ήδη έχει', async () => {
  for(const bad of [OTHER, '', 'a', CODE + 'a', CODE.toUpperCase(), '<img src=x>', cfg.TRIAL_HASHES[0]]){
    const d = device(); assert.deepEqual(await d.at('?dokimi=' + encodeURIComponent(bad)), NONE, bad); assert.equal(d.kept(), null, bad);
    const e = device(CODE); assert.deepEqual(await e.at('?dokimi=' + encodeURIComponent(bad)), OPEN, bad); assert.equal(e.kept(), CODE);
  }
  // Άλλαξε ο κωδικός στο config: ο παλιός δεν ισχύει πια πουθενά, ούτε στη συσκευή ούτε στον λογαριασμό. Ο νέος σύνδεσμος ανοίγει.
  const next = {...cfg, TRIAL_HASHES: [await trialHash(OTHER)]}, d = device(CODE);
  assert.deepEqual(await d.at('?dokimi=' + CODE, {cfg: next, user: account(CODE)}), NONE);
  assert.deepEqual(await d.at('?dokimi=' + OTHER, {cfg: next, user: account(CODE)}), {state: 'open', code: OTHER}); assert.equal(d.kept(), OTHER);
});

test('ο λογαριασμός φέρνει την πρόσκληση σε άλλο κινητό, και η συσκευή τη θυμάται και χωρίς σύνδεση', async () => {
  const d = device(); assert.deepEqual(await d.at('?preview=play', {user: account(CODE)}), OPEN); assert.deepEqual(await d.at('?preview=play'), OPEN);
  for(const user of [null, {}, {user_metadata: null}, account(5), account(null), account(['x']), account(OTHER)]) assert.deepEqual(await device().at('', {user}), NONE);
  assert.deepEqual([joined(null), joined({}), joined(account({})), joined(account(CODE))], ['', '', '', CODE]);
});

test('η ομάδα δεν μπαίνει ποτέ στη δοκιμή, και η συσκευή της ξεχνά την πρόσκληση. Έξω από το /max/ τίποτα', async () => {
  const d = device(CODE); assert.deepEqual(await d.at('?dokimi=' + CODE, {team: true, user: account(CODE)}), NONE); assert.equal(d.kept(), null);
  const e = device(CODE); assert.deepEqual(await e.at('?dokimi=' + CODE, {cfg: {...cfg, INTERNAL_BUILD: false}}), NONE); assert.equal(e.kept(), CODE, 'το /app/ δεν πειράζει τίποτα');
});

test('ως την τελευταία μέρα, ώρα Ελλάδας. Μετά «over»: βλέπει ό,τι έχει φτιάξει', async () => {
  const d = device(CODE);
  assert.deepEqual([await d.at('', {now: END - 1}), await d.at('', {now: END}), await d.at('?dokimi=' + CODE, {now: END + 9e9})], [OPEN, OVER, OVER]);
  assert.equal(lastDay({TRIAL_UNTIL: UNTIL}), '31 Ιανουαρίου');
  for(const TRIAL_UNTIL of [undefined, '', 'αύριο', null]) assert.deepEqual(await d.at('', {cfg: {...cfg, TRIAL_UNTIL}}), NONE, 'χωρίς σωστή ημερομηνία κλειστή');
  for(const TRIAL_HASHES of [[], undefined, null, 'x']) assert.deepEqual(await d.at('', {cfg: {...cfg, TRIAL_HASHES}}), NONE, 'κενή λίστα = καμία δοκιμή');
});

test('χωρίς μνήμη συσκευής: ο σύνδεσμος και ο λογαριασμός δουλεύουν, κανένα σφάλμα', async () => {
  const store = () => { throw new Error('SecurityError'); };
  assert.deepEqual(await device().at('?dokimi=' + CODE, {store}), OPEN); assert.deepEqual(await device().at('', {store, user: account(CODE)}), OPEN); assert.deepEqual(await device().at('', {store}), NONE);
  assert.equal(invited(null, store), false);
});

test('ο σύνδεσμος που αντιγράφεται ανοίγει τη δοκιμή, και το /app/ ξέρει ποιος έχει πρόσκληση', async () => {
  const url = inviteUrl(CODE, new URL('https://ergolav.app/max/?x=1#y')); assert.equal(url, 'https://ergolav.app/max/?preview=play&dokimi=' + CODE);
  assert.deepEqual(await device().at(new URL(url).search), OPEN);
  assert.deepEqual([invited(null, device().store), invited(null, device(CODE).store), invited(account(CODE), device().store), invited(account('x'), device('x').store)], [false, true, true, false]);
});

test('config: μόνο αποτυπώματα, σωστή ημερομηνία, και κανένας διακόπτης που στέλνει στοιχεία πελατών ή θέλει τη βάση', () => {
  for(const h of CONFIG.TRIAL_HASHES) assert.match(h, /^[0-9a-f]{64}$/);
  assert.match(CONFIG.TRIAL_UNTIL, /^\d{4}-\d\d-\d\dT00:00:00\+0[23]:00$/); assert.ok(Date.parse(CONFIG.TRIAL_UNTIL) > 0);
  // Ό,τι δεν είναι εδώ θέλει απόφαση. Τα αιτήματα (TRIAL_REQUESTS_ENABLED) ανοίγουν μόνο την πλευρά του πελάτη, με τους όρους της 31/12 και τη migration 26.
  assert.deepEqual(Object.keys(CONFIG.TRIAL_FLAGS).sort(), ['CLIENTS_ENABLED', 'DEMO_MODE', 'SIGNATURE_ENABLED']);
  assert.deepEqual([CONFIG.LOCATIONS_ENABLED, CONFIG.REQUESTS_ENABLED, CONFIG.QUOTES_SYNC_ENABLED, CONFIG.PRODUCT_CATALOG_ENABLED, CONFIG.PRICE_COMPARE_ENABLED], [false, false, false, false, false], 'οι υδραυλικοί παίρνουν τα υπόλοιπα από τις δημόσιες τιμές');
  const app = read('src/app.js');
  assert.match(app, /^const FLAGS = TRIAL && PLAY \? \{\.\.\.CONFIG, \.\.\.CONFIG\.TRIAL_FLAGS\} :/m);
  assert.match(app, /^const LIVE = CONFIG\.INTERNAL_BUILD === true && \(!TRIAL \|\| \(CONFIG\.TRIAL_REQUESTS_ENABLED === true && !ENDED\)\) && /m);
  assert.match(app, /^const PUSH = LIVE && !TRIAL && /m);
  if(CONFIG.TRIAL_REQUESTS_ENABLED){
    assert.match(read('legal/trial.html'), /Αν ψάχνεις τεχνικό/); const sql = read('supabase/migrations/20261231000000_trial_join.sql');
    for(const h of CONFIG.TRIAL_HASHES) assert.ok(sql.includes(`'${h}', '${CONFIG.TRIAL_UNTIL}'`), 'η βάση δεν ξέρει αυτή την πρόσκληση, ή ως πότε');
    assert.ok(sql.includes(`'${TRIAL_SALT}'`)); assert.match(sql, /values \(me, '\{\}'\)/, 'μπαίνει μόνο ως πελάτης');
  }
  assert.match(app, /mountPlay\(\{[^\n]*requests: !TRIAL,/);
});

test('ο κωδικός δεν γράφεται πουθενά στο repo, και το αλάτι δεν άλλαξε', async () => {
  assert.equal(TRIAL_SALT, 'ergolav-trial-v1:');
  const root = new URL('..', import.meta.url).pathname, skip = /(^|\/)(\.git|node_modules|vendor|\.cache|\.data|\.service-data)$/;
  const walk = d => fs.readdirSync(path.join(root, d), {withFileTypes: true}).flatMap(e => { const f = path.join(d, e.name); return skip.test(f) ? [] : e.isDirectory() ? walk(f) : /\.(m?js|ts|md|html|json|webmanifest|txt|yml|sh|sql)$/.test(f) ? [f] : []; });
  const files = walk('.'); assert.ok(files.length > 100);
  for(const f of files) for(const m of read(f).matchAll(/(?<![A-Za-z0-9])[a-z0-9]{20}(?![A-Za-z0-9])/g)) assert.ok(!CONFIG.TRIAL_HASHES.includes(await trialHash(m[0])), f);
});

test('tools/trial-invite.mjs: ο κωδικός μπαίνει μόνο στο αρχείο, έξω από κάθε repo· τυπώνεται μόνο το αποτύπωμα', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invite-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const run = to => spawnSync(process.execPath, ['tools/trial-invite.mjs', ...to], {cwd: new URL('..', import.meta.url), encoding: 'utf8'});
  const file = path.join(dir, 'μήνυμα.txt'), r = run([file]); assert.equal(r.status, 0, r.stderr);
  const text = fs.readFileSync(file, 'utf8'), code = text.match(/https:\/\/ergolav\.app\/max\/\?preview=play&dokimi=([a-z0-9]{20})\n/)[1];
  assert.equal(r.stdout, `export const TRIAL_HASHES = [\n  '${await trialHash(code)}',\n];\n`); assert.ok(!(r.stdout + r.stderr).includes(code));
  assert.equal(fs.statSync(file).mode & 0o077, 0, 'το διαβάζει μόνο ο χρήστης του υπολογιστή');
  assert.deepEqual(await device().at(new URL(text.match(/https:\S+/)[0]).search, {cfg: {...cfg, TRIAL_HASHES: [await trialHash(code)]}}), {state: 'open', code});
  // Δεύτερη φορά στο ίδιο αρχείο, μέσα σε repo, ή χωρίς αρχείο: σταματά χωρίς να γράψει.
  assert.equal(run([file]).status, 1); assert.equal(fs.readFileSync(file, 'utf8'), text);
  fs.mkdirSync(path.join(dir, 'repo/.git'), {recursive: true}); fs.mkdirSync(path.join(dir, 'repo/a'));
  for(const to of [['x.txt'], ['docs/x.txt'], [path.join(dir, 'repo/a/x.txt')], []]) assert.equal(run(to).status, 1, String(to));
  assert.deepEqual([fs.existsSync(new URL('../x.txt', import.meta.url)), fs.existsSync(new URL('../docs/x.txt', import.meta.url)), fs.readdirSync(path.join(dir, 'repo/a'))], [false, false, []]);
});

test('εικονίδιο στο iPhone: χωρίς start_url, άρα ανοίγει τη διεύθυνση με την πρόσκληση· μόνο στο /max/', () => {
  const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'trial-')), version: 'abc1234'});
  try {
    const m = f => JSON.parse(fs.readFileSync(path.join(out, MAX_DIR, f), 'utf8')), one = m('manifest-trial.webmanifest'), play = m('manifest-play.webmanifest');
    assert.deepEqual([one.start_url, one.id, one.display, one.name], [undefined, undefined, 'standalone', play.name]);
    assert.deepEqual({...one, id: play.id, start_url: play.start_url}, play);
    assert.ok(!fs.existsSync(path.join(out, APP_DIR, 'manifest-trial.webmanifest')));
  } finally { fs.rmSync(out, {recursive: true, force: true}); }
});
