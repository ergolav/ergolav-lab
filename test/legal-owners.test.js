// Τα ονόματα των υπευθύνων μπαίνουν μόνο στη δημοσίευση (tools/build-pages.mjs · LEGAL_OWNERS), ποτέ στο repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, ownerNames, OWNER_TEXTS } from '../tools/build-pages.mjs';

test('ονόματα σε όλα τα κείμενα και των δύο εκδόσεων. Χωρίς αυτά, ό,τι γράφει το repo', t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'owners-'));
  t.after(() => fs.rmSync(out, {recursive: true, force: true}));
  const read = (dir, f) => fs.readFileSync(path.join(out, dir, 'legal', f), 'utf8');
  build({out, legalOwners: 'Άλφα Δοκιμής; Βήτα-Γάμα Δοκιμής;Δέλτα Δοκιμής'});
  for(const dir of ['app', 'max']) for(const [f, [team]] of Object.entries(OWNER_TEXTS)){
    assert.ok(read(dir, f).includes('Άλφα Δοκιμής, Βήτα-Γάμα Δοκιμής και Δέλτα Δοκιμής'), `${dir}/${f}`);
    assert.ok(!read(dir, f).includes(team), `${dir}/${f}`);
  }
  build({out});
  for(const f of Object.keys(OWNER_TEXTS)) assert.equal(read('app', f), fs.readFileSync(new URL(`../legal/${f}`, import.meta.url), 'utf8'), f);
});

test('ό,τι δεν είναι όνομα σταματά το χτίσιμο, χωρίς να το γράφει στο μήνυμα', () => {
  assert.throws(() => ownerNames('Άλφα;<b>x</b>'), e => !e.message.includes('<b>'));
  assert.equal(ownerNames(''), ''); assert.equal(ownerNames('Άλφα Δοκιμής'), 'Άλφα Δοκιμής');
});
