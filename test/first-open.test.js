// Πρώτο άνοιγμα: τι κατεβαίνει πριν φανεί η εφαρμογή (tools/build-pages.mjs, src/analysis-data.js), και το μικρό PNG της υπογραφής.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { build, COMMENT_LINE } from '../tools/build-pages.mjs';
import { deflate, smallPng } from '../src/small-png.js';
import { cleanSignature } from '../src/signature.js';

const SRC = new URL('../src/', import.meta.url), read = f => fs.readFileSync(new URL(f, SRC), 'utf8');

test('χτίσιμο: όλα τα αρχεία του ξεκινήματος στο index.html με ?v=, και τα κείμενα των αναλύσεων έξω από αυτό', t => {
  const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'first-')), version: 'abc1234'}); t.after(() => fs.rmSync(out, {recursive: true, force: true}));
  for(const d of ['app', 'max']){
    const html = fs.readFileSync(path.join(out, d, 'index.html'), 'utf8');
    const list = [...html.matchAll(/<link rel="modulepreload" href="src\/([^"?]+)([^"]*)">/g)].map(m => [m[1], m[2]]);
    assert.ok(list.length > 60, d); assert.ok(list.every(([, v]) => v === '?v=abc1234'), d);
    const files = list.map(([f]) => f);
    assert.equal(new Set(files).size, files.length);
    for(const f of files) assert.ok(fs.existsSync(path.join(out, d, 'src', f)), f);
    for(const f of ['app.js', 'parse.js', 'history.js']) assert.ok(files.includes(f), f);
    for(const f of ['cases-data.js', 'analyses-data.js', 'map-ui.js']) assert.ok(!files.includes(f), `${f}: δεν χρειάζεται για να ανοίξει η εφαρμογή`);
    assert.ok(!files.some(f => f.startsWith('play-')), 'οι οθόνες της νέας έκδοσης φορτώνονται μόνο σε όποιον τις έχει');
  }
  // Κάθε γραμμή στη θέση της: ο αριθμός γραμμής στα λάθη είναι του repo.
  assert.equal(fs.readFileSync(path.join(out, 'app/src/history.js'), 'utf8').split('\n').length, read('history.js').split('\n').length);
  assert.match(fs.readFileSync(path.join(out, 'max/src/qr-2.0.4.js'), 'utf8'), /MIT License/);
});

// Γραμμή που μοιάζει με σχόλιο μπορεί να είναι μέσα σε κείμενο με `…`, και τότε δεν πρέπει να σβηστεί. Ο ίδιος ο Node το κρίνει: βάζουμε στη
// θέση της κάτι που δεν είναι JavaScript. Αν ήταν σχόλιο, το αρχείο δεν διαβάζεται πια· αν ήταν κείμενο, διαβάζεται κανονικά.
test('χτίσιμο: ό,τι σβήνεται ως σχόλιο είναι στ’ αλήθεια σχόλιο, σε κάθε αρχείο του src', () => {
  const probe = `
    const fs = require('node:fs'), vm = require('node:vm'), bad = [];
    const reads = s => { try { new vm.SourceTextModule(s); return true; } catch(e) { return false; } };
    const re = new RegExp(process.env.COMMENT, 'gm');
    let lines = 0;
    for(const f of ['.', '../max-only'].flatMap(d => fs.readdirSync(d).map(f => d + '/' + f)).filter(f => f.endsWith('.js') && !f.includes('/qr-'))){
      const s = fs.readFileSync(f, 'utf8');
      if(!re.test(s)) continue;
      re.lastIndex = 0;
      if(!reads(s.replace(re, ''))) bad.push(f + ': δεν διαβάζεται');
      for(const m of s.matchAll(re)){ lines++; if(reads(s.slice(0, m.index) + '@@' + s.slice(m.index + m[0].length))) bad.push(f + ':' + s.slice(0, m.index).split('\\n').length); }
    }
    console.log(JSON.stringify({bad, lines}));`;
  const r = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '-e', probe], {cwd: SRC, encoding: 'utf8', env: {...process.env, COMMENT: COMMENT_LINE.source}});
  assert.equal(r.status, 0, r.stderr);
  const {bad, lines} = JSON.parse(r.stdout);
  assert.deepEqual(bad, [], 'γράψε το αλλιώς: αυτή η γραμμή δεν είναι σχόλιο');
  assert.ok(lines > 1000);
});

test('κείμενα αναλύσεων: μόνο από το src/analysis-data.js, και μετά το loadAnalysisData είναι τα ίδια', async () => {
  for(const f of fs.readdirSync(SRC).filter(f => f.endsWith('.js'))) assert.doesNotMatch(read(f), /from '\.\/(cases|analyses)-data\.js'/, f);
  const a = await import('../src/analysis-data.js');
  assert.equal(a.analysisReady(), false);
  await a.loadAnalysisData();
  assert.equal(a.analysisReady(), true);
  assert.equal(a.CASE_DATA, (await import('../src/cases-data.js')).CASE_DATA);
  assert.equal(a.ANALYSES, (await import('../src/analyses-data.js')).ANALYSES);
});

test('deflate: ό,τι μπαίνει βγαίνει ίδιο από το zlib, σε κάθε μήκος επανάληψης και απόσταση', () => {
  const noise = Uint8Array.from({length: 40000}, (_, i) => Math.imul(i + 1, 2654435761) >>> 24);
  const cases = [new Uint8Array(0), Uint8Array.of(7), new Uint8Array(70000), noise, Uint8Array.from([...noise, ...noise])];
  for(let n = 1; n < 300; n++) cases.push(Uint8Array.from([...noise.slice(0, n), 1, ...noise.slice(0, n)]));
  for(const d of [100, 1000, 5000, 20000, 32000, 32768, 33000]) cases.push(Uint8Array.from([...noise.slice(0, 40), ...new Uint8Array(d - 40), ...noise.slice(0, 40)]));
  for(const c of cases) assert.deepEqual(new Uint8Array(zlib.inflateSync(deflate(c))), c, `μήκος ${c.length}`);
});

/** Οι 4 διαφάνειες του PNG, όπως τις διαβάζει όποιος ξέρει PNG. */
function decode(url){
  const b = Buffer.from(url.split(',')[1], 'base64'), chunks = {};
  for(let i = 8; i < b.length;){
    const n = b.readUInt32BE(i), type = b.toString('latin1', i + 4, i + 8);
    assert.equal(b.readUInt32BE(i + 8 + n), zlib.crc32(b.subarray(i + 4, i + 8 + n)), type);
    chunks[type] = b.subarray(i + 8, i + 8 + n); i += 12 + n;
  }
  const w = chunks.IHDR.readUInt32BE(0), h = chunks.IHDR.readUInt32BE(4), row = Math.ceil(w / 4), raw = zlib.inflateSync(chunks.IDAT), out = [], last = new Uint8Array(row);
  for(let y = 0; y < h; y++){
    assert.equal(raw[y * (row + 1)], 2);
    for(let i = 0; i < row; i++) last[i] += raw[y * (row + 1) + 1 + i];
    for(let x = 0; x < w; x++) out.push(chunks.tRNS[last[x >> 2] >> 6 - 2 * (x & 3) & 3]);
  }
  return {w, h, out};
}
test('υπογραφή: έγκυρο PNG με τα ίδια σχήματα, δεκτό από τον κανόνα της συσκευής και της βάσης, πολύ κάτω από το όριο', () => {
  for(const [w, h] of [[1, 1], [5, 3], [317, 140], [600, 250]]){
    const alpha = Uint8Array.from({length: w * h}, (_, i) => { const x = i % w, y = i / w | 0, d = Math.abs(y - h / 2 - h * .4 * Math.sin(x / 9)); return d < 2 ? 255 : d < 3 ? 130 : 0; });
    const url = smallPng(alpha, w, h), got = decode(url);
    assert.deepEqual([got.w, got.h], [w, h]);
    assert.deepEqual(got.out, Array.from(alpha, a => Math.round(a / 85) * 85));
    assert.equal(cleanSignature({png: url, name: 'Χ', at: 1, hash: 'a'.repeat(64)})?.png, url);
    assert.ok(url.length < 12000, `${w}x${h}: ${url.length}`);
  }
});
