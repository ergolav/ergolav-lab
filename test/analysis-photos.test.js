// «Πρόσθεσε φωτογραφία» στην ανάλυση εργασιών: πού μπαίνει, όριο, αλλαγή σημείου, άλλη προσφορά, και ότι μένει μόνο στη μνήμη.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPhotos, MAX_PHOTOS } from '../src/analysis-photos.js';
import { fitScale } from '../src/share.js';

const fit = async f => { if(f === 'bad') throw new Error('όχι εικόνα'); return {url: `data:image/jpeg;base64,${f}`, width: 100, height: f === 'tall' ? 200 : 50}; };
const S = [{key: 'steps', items: [{id: 's1'}, {id: 's2'}]}, {key: 'checks', items: [{id: 'c1'}]}];
const count = html => (html.match(/<img /g) || []).length;

test('η φωτογραφία μπαίνει μόνο στο σημείο που πατήθηκε', async () => {
  const p = createPhotos(fit); p.use('a');
  await p.add(['x', 'tall'], {task: 't', section: 'steps', item: 's2'});
  const at = p.place('t', S);
  assert.equal(count(at('steps', 's2')), 2);
  assert.match(at('steps', 's2'), /class="tall"/);
  for(const html of [at(), at('steps'), at('steps', 's1'), at('checks', 'c1'), p.place('u', S)('steps', 's2')]) assert.equal(html, '');
});

test('σημείο που βγήκε με το «Άλλαξέ το»: η φωτογραφία δεν χάνεται', async () => {
  const p = createPhotos(fit); p.use('a');
  await p.add(['x'], {task: 't', section: 'steps', item: 's2'});
  assert.equal(count(p.place('t', [{key: 'steps', items: [{id: 's1'}]}])('steps')), 1);
  assert.equal(count(p.place('t', [S[1]])()), 1);
});

test('όριο και αρχείο που δεν ανοίγει: το λέει', async () => {
  const p = createPhotos(fit); p.use('a');
  await p.add(['bad', ...Array(MAX_PHOTOS + 1).fill('x')], {task: 't'});
  assert.equal(p.count(), MAX_PHOTOS - 1);
  assert.match(p.place('t', S)(), /2 δεν μπήκαν.*Ένα αρχείο δεν άνοιξε/);
});

test('άλλη προσφορά: φεύγουν, και όσες ετοιμάζονταν δεν μπαίνουν σε αυτήν', async () => {
  const p = createPhotos(fit); p.use('a');
  await p.add(['x'], {task: 't'}); p.use('a'); assert.equal(p.count(), 1);
  const late = p.add(['x'], {task: 't'}); p.use('b');
  assert.equal(await late, false); assert.equal(p.count(), 0);
});

test('αφαίρεση, και σταλμένη προσφορά χωρίς ×', async () => {
  const p = createPhotos(fit); p.use('a');
  await p.add(['x', 'y'], {task: 't'});
  const id = Number(p.place('t', S)().match(/data-photo-del="(\d+)"/)[1]);
  assert.doesNotMatch(p.place('t', S)(null, null, true), /data-photo-del|an-photo-note/);
  p.remove(id); assert.equal(count(p.place('t', S)()), 1);
});

test('Απόρρητο: δεν γράφονται πουθενά και δεν φεύγουν', () => {
  const src = fs.readFileSync(new URL('../src/analysis-photos.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /localStorage|sessionStorage|indexedDB|fetch\(|rpc\(/);
});

test('PDF σε iPhone: μικρό έγγραφο σε πλήρη κλίμακα, μεγάλο όσο χωράει', () => {
  assert.equal(fitScale(718, 3000), 2);
  const s = fitScale(718, 12000);
  assert.ok(s < 2 && 718 * 12000 * s * s <= 16.7e6);
});
