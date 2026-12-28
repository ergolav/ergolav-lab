// Παλιά κινητά: ένα lookbehind σε οποιοδήποτε αρχείο του src/ είναι συντακτικό λάθος σε iPhone πριν από το iOS 16.4, και τότε δεν ανοίγει
// ΤΙΠΟΤΑ από την εφαρμογή, ούτε για όποιον δεν θα χρησιμοποιούσε ποτέ εκείνο το σημείο. Ελάχιστο: iOS 15.4. Πιο κάτω, το λέει το src/no-start.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { attributes, packLength, hasNumber, matchItem } from '../src/price-match.js';
import { stripPersonal } from '../src/rewrite-client.js';
import { HELP_EMAIL } from '../src/help.js';

const root = new URL('..', import.meta.url), read = f => fs.readFileSync(new URL(f, root), 'utf8'), js = d => fs.readdirSync(new URL(d, root)).filter(f => f.endsWith('.js')).map(f => d + f);
// Ό,τι κατεβάζει ο browser στο άνοιγμα. Έξω: ο χάρτης και η φωτογραφία με AI, που φορτώνουν χωριστά, μόνο όταν ανοίξουν.
const APP = [...js('src/'), ...js('landing/'), 'sw.js', 'vendor/supabase-2.118.0.js', 'vendor/html2pdf.bundle.min.js'];

test('κανένα lookbehind σε ό,τι φορτώνει η εφαρμογή (iPhone πριν από το iOS 16.4: δεν ανοίγει καθόλου)', () => {
  assert.ok(APP.length > 90);
  for(const f of APP) for(const [i, line] of read(f).split('\n').entries()) assert.ok(!line.includes('(?<=') && !line.includes('(?<!'), `${f}:${i + 1}`);
});

test('τίποτα νεότερο από το iOS 15.4 χωρίς εναλλακτική', () => {
  const NEWER = {'16.0': /\.to(?:Sorted|Reversed|Spliced)\(|AbortSignal\.timeout/, '16.4': /\bstatic\s*\{|Array\.fromAsync|\.(?:isWellFormed|toWellFormed)\(|new (?:De)?CompressionStream|new OffscreenCanvas/,
    '17+': /(?:Object|Map)\.groupBy|Promise\.(?:withResolvers|try)|URL\.canParse|AbortSignal\.any|\.checkVisibility\(|startViewTransition|\bwith\s*\{\s*type\s*:|RegExp\.escape|\.showPopover\(|Iterator\.from|[\w)\]]\.(?:values|keys|entries)\(\)\.(?:map|filter|take|drop|flatMap|reduce|toArray|forEach|some|every|find)\(/};
  // Κατάλογος προϊόντων: κλειστός (PRODUCT_CATALOG_ENABLED).
  const KNOWN = new Set(['src/product-catalog-ui.js 16.4']);
  for(const f of [...js('src/'), ...js('landing/'), 'sw.js']) for(const [since, re] of Object.entries(NEWER)){
    const hit = re.exec(read(f).replace(/^\s*(?:\/\/|\*).*$/gm, ''));
    assert.ok(!hit || KNOWN.has(`${f} ${since}`), `${f}: «${hit?.[0]}» θέλει iOS ${since}`);
  }
  assert.match(read('src/config.js'), /export const PRODUCT_CATALOG_ENABLED = false;/);
});

test('το no-start.js τρέχει πριν από την εφαρμογή, και είναι όλο σε παλιά JavaScript', () => {
  const html = read('index.html'), src = read('src/no-start.js'), code = src.replace(/\/\/.*$/gm, '').replace(/'(?:[^'\\\n]|\\.)*'/g, "''");
  assert.ok(html.indexOf('<script src="src/no-start.js"></script>') > html.indexOf('</dialog>') && html.indexOf('src="src/no-start.js"') < html.indexOf('src="src/app.js"'));
  assert.doesNotMatch(code, /=>|\b(?:const|let|class|async|await|import|export|of)\b|`|\?\.|\?\?|\.\.\.|\*\*/, 'ES5');
  new Function(src);
  assert.ok(src.includes(`'${HELP_EMAIL}'`), 'ίδιο email με τη «Βοήθεια»');
  // Ό,τι νεότερο χρησιμοποιεί η εφαρμογή παντού, το ελέγχει και το no-start.js: αλλιώς θα άνοιγε και θα χαλούσε στη μέση.
  const all = js('src/').filter(f => !/no-start|photo\.js/.test(f)).map(read).join('\n');
  for(const [used, asked] of [[/\.at\(-1\)/, 'Array.prototype.at'], [/\.findLast/, 'Array.prototype.findLast'], [/Object\.hasOwn\(/, 'Object.hasOwn'], [/structuredClone\(/, 'window.structuredClone'], [/\.showModal\(/, 'window.HTMLDialogElement']]){
    assert.match(all, used); assert.ok(src.includes(asked), asked);
  }
});

test('χωρίς lookbehind, ίδια ανάγνωση: μεγέθη, μήκη, αριθμοί, τηλέφωνα', () => {
  assert.deepEqual(attributes('Ντουζιέρα 1.50cm'), {}, 'όχι 50 εκ.'); assert.deepEqual(attributes('Σιφώνι 30cm και 1,20cm'), {cm: ['30']});
  assert.deepEqual(attributes('Κλιματιστικό 12.000 btu'), {btu: ['12000']}); assert.deepEqual(attributes('Θερμοσίφωνας 3.5kw 80lt'), {kw: ['3.5'], l: ['80']});
  assert.deepEqual(attributes('Διακόπτης διπολικός 40A', true), {poles: ['2'], a: ['40']}); assert.deepEqual(attributes('Διακόπτης υπερδιπολικός', true), {});
  assert.deepEqual(attributes('Συλλέκτης 3παροχές4παροχές', true), {out: ['3', '4']}, 'κολλητά: και τα δύο');
  assert.equal(packLength('Σωλήνας Φ.110x200cm', true), 2); assert.equal(packLength('Πλακάκι 170x70cm', true), null); assert.equal(packLength('Σωλήνας -250cm', true), 2.5);
  assert.deepEqual([hasNumber('ρελε 16', '16'), hasNumber('ρελε 1.16', '16'), hasNumber('ρελε α16', '16'), hasNumber('ρελε 16.5', '16'), hasNumber('75 uw', '75')], [true, false, false, false, true]);
  const spec = {unit: 'piece', all: ['καλωδ'], any: [], order: [], none: [], attrs: {}, alt: {}, first: [], must: [], materials: true, v2: true, strict: false};
  assert.equal(matchItem(spec, {name: 'Μπαλαντέζα με καλώδιο', unit: 'piece'}).ok, false, 'μετά το «με» είναι συστατικό');
  assert.equal(stripPersonal('Πάρε 6912345678, ή +30 210 1234567, ή 0030 6912345678.'), 'Πάρε [τηλέφωνο], ή [τηλέφωνο], ή [τηλέφωνο].');
  assert.equal(stripPersonal('κωδικός 16912345678'), 'κωδικός 16912345678', 'μέσα σε μεγαλύτερο αριθμό δεν είναι τηλέφωνο');
  assert.equal(stripPersonal('(2101234567)'), '([τηλέφωνο])', 'ό,τι ήταν πριν από το τηλέφωνο μένει');
});
