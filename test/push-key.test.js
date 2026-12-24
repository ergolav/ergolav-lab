// Το εργαλείο που φτιάχνει το κλειδί των ειδοποιήσεων, με ψεύτικη εντολή supabase: το κλειδί δεν τυπώνεται και δεν μένει στον δίσκο.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { main, newKey, PROJECTS } from '../tools/push/make-key.mjs';
const { vapid } = await import('../supabase/functions/job-push/webpush.ts');

async function go(args, {names = '  EDGE | digest', list = true, set = true} = {}){
  const log = {said: [], calls: [], file: null, key: ''};
  const run = (a, capture) => {
    log.calls.push(a.map(x => x.includes('ergolav-push-') ? '<file>' : x).join(' '));
    if(a[1] === 'list'){ assert.equal(capture, true); return {ok: list, out: names}; }
    log.file = a[a.indexOf('--env-file') + 1];
    log.mode = fs.statSync(log.file).mode & 0o777;
    log.key = /^PUSH_KEY=(\S+)\n$/.exec(fs.readFileSync(log.file, 'utf8'))[1];
    return {ok: set, out: ''};
  };
  log.code = await main(args, {run, say: x => log.said.push(x)});
  return log;
}

test('φτιάχνει κλειδί που διαβάζει η function, το βάζει στο σωστό project, δεν το τυπώνει και δεν το αφήνει στον δίσκο', async () => {
  for(const name of ['dev', 'prod']) for(const set of [true, false]){
    const r = await go([name], {set});
    assert.deepEqual([r.code, r.calls], [set ? 0 : 1, [`secrets list --project-ref ${PROJECTS[name]}`, `secrets set --env-file <file> --project-ref ${PROJECTS[name]}`]]);
    assert.ok(await vapid(r.key), 'η function δεν το διαβάζει');
    assert.equal(r.mode, 0o600);
    assert.equal(fs.existsSync(r.file) || fs.existsSync(path.dirname(r.file)), false, 'έμεινε στον δίσκο');
    for(const part of r.key.split('.')) assert.ok(!r.said.join().includes(part) && !r.calls.join().includes(part), 'φάνηκε το κλειδί');
  }
  assert.notEqual(await newKey(), await newKey());
});

test('υπάρχει ήδη: δεν το πειράζει, εκτός αν το ζητήσεις. Χωρίς σύνδεση ή με άλλο όνομα: δεν κάνει τίποτα', async () => {
  const names = '  NAME     | DIGEST\n  PUSH_KEY | 0123abcd';
  assert.deepEqual([(await go(['dev'], {names})).calls.length, (await go(['dev'], {names})).code], [1, 0]);
  assert.equal((await go(['dev', '--replace'], {names})).calls.length, 2);
  assert.deepEqual([(await go(['dev'], {list: false})).calls.length, (await go(['dev'], {list: false})).code], [1, 1]);
  for(const bad of [[], ['x'], ['toString'], ['dev', 'prod'], ['dev', '--force']]) assert.deepEqual([(await go(bad)).calls.length, (await go(bad)).code], [0, 2], bad.join(' '));
});
