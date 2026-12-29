// Η λίστα των αρχείων που κρατά ο service worker (precache) και το VERSION της. Στο sw.js τα γράφει το χτίσιμο (tools/build-pages.mjs), από τα
// αρχεία που ανεβαίνουν, και στις τοπικές δοκιμές ο server (server/app.mjs). Στο repo το sw.js τα έχει άδεια (EMPTY) και δεν αλλάζει μαζί με
// την εφαρμογή: όσο ήταν γραμμένα εκεί, δύο PR συγκρούονταν πάντα στο VERSION, και κανείς δεν μπορούσε να το λύσει από το GitHub.
// Εκτέλεση: npm run sw:manifest   (δείχνει τι κρατά το κινητό και τι μένει έξω· δεν γράφει τίποτα)
//
// Η λίστα βγαίνει από το ίδιο το tools/build-pages.mjs (APP_FILES, ό,τι ανεβαίνει στο /app/), ώστε ό,τι ανεβαίνει να
// είναι και ό,τι κρατιέται. Έξω μένουν: τα αρχεία του hosting (.nojekyll, _headers), το ίδιο το sw.js, ό,τι είναι
// στο EXCLUDE και κάθε αρχείο πάνω από MAX_BYTES (αναφέρονται στην έξοδο).
// VERSION = hash των διαδρομών και των περιεχομένων: αλλάζει ΜΟΝΟ όταν αλλάξει κάποιο αρχείο της λίστας.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MAX_BYTES = 2 * 1024 * 1024;
// Ανεβαίνουν, αλλά δεν τα χρειάζεται η εφαρμογή χωρίς σήμα.
export const EXCLUDE = new Map([
  ['media/ergolav-social-x065.mp4', 'βίντεο για τα social· δεν το χρησιμοποιεί η εφαρμογή'],
  ['src/material-prices.json', 'τιμές λιστών υλικών: μόνο με MATERIALS_V2_ENABLED (αλλιώς δεν το ζητά η εφαρμογή)'],
  ['src/product-catalog.json.gz', 'πλήρης κατάλογος (~3,3 MB): ποτέ στο precache. Μόνο με PRODUCT_CATALOG_ENABLED, και τότε στο άνοιγμα της οθόνης'],
  ['src/material-keys.json', 'αντιστοίχιση γραμμής → παραλλαγή: μόνο με TECH_PRICES_ENABLED (αλλιώς δεν το ζητά η εφαρμογή)'],
  // Χάρτης (MAP_ENABLED): ΤΙΠΟΤΑ στο precache — με το flag κλειστό δεν κατεβαίνει ούτε η βιβλιοθήκη· με ανοιχτό φορτώνεται
  // όταν ανοίξει ο χάρτης (θέλει έτσι κι αλλιώς σήμα για τα tiles, που ΠΟΤΕ δεν μπαίνουν στην cache).
  ...['maplibre-gl-csp.js', 'maplibre-gl-csp-worker.js', 'maplibre-gl.css'].map(f => ['vendor/maplibre-gl-5.7.3/' + f, 'MapLibre: μόνο με MAP_ENABLED, όταν ανοίξει ο χάρτης']),
  ['src/map-style.js', 'το σχέδιο του χάρτη: μόνο μαζί με το src/map-ui.js'],
  ['vendor/maplibre-gl-5.7.3/LICENSE', 'άδεια του MapLibre (BSD-3)'],
  ['src/map-ui.js', 'χάρτης: μόνο με MAP_ENABLED, όταν ανοίξει ο χάρτης'],
]);
const NOT_APP = new Set(['.nojekyll', '_headers', 'sw.js']);
const OPEN = '// <precache>', END = '// </precache>';
// Το sw.js είναι ο διακόπτης ανάγκης (tools/sw-off.js): καμία λίστα, κανένα VERSION.
export const OFF_MARK = '// ergolav-sw: off';
export const isOff = sw => sw.startsWith(OFF_MARK);

/**
 * Τα αρχεία/φάκελοι της εφαρμογής που ανεβαίνουν. Από 7/12 τα αντιγράφει στο _site/app/ το tools/build-pages.mjs
 * (APP_FILES), που το καλεί το pages.yml· πριν, μια γραμμή «cp -r … _site/» του pages.yml (μένει για παλιά δέντρα).
 */
export function deployed(root = ROOT){
  const builder = path.join(root, 'tools/build-pages.mjs');
  if(fs.existsSync(builder)){
    const m = /export const APP_FILES = \[([^\]]+)\]/.exec(fs.readFileSync(builder, 'utf8'));
    if(!m) throw new Error('tools/build-pages.mjs: δεν βρέθηκε το APP_FILES');
    return [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
  }
  const yml = fs.readFileSync(path.join(root, '.github/workflows/pages.yml'), 'utf8');
  const m = /cp -r ([^\n&]+?) _site\//.exec(yml);
  if(!m) throw new Error('pages.yml: δεν βρέθηκε η γραμμή «cp -r … _site/»');
  return m[1].trim().split(/\s+/);
}

function walk(root, rel){
  const abs = path.join(root, rel);
  if(!fs.existsSync(abs)) throw new Error(`pages.yml αντιγράφει το ${rel}, που δεν υπάρχει`);
  if(fs.statSync(abs).isFile()) return [rel];
  return fs.readdirSync(abs).filter(n => !n.startsWith('.')).sort()
    .flatMap(n => walk(root, path.posix.join(rel, n)));
}

/** {version, files, skipped: [{file, bytes, reason}]} από τα αρχεία στον δίσκο. entries: ποια αρχεία και φάκελοι του root είναι η εφαρμογή. */
export function buildManifest(root = ROOT, entries = deployed(root)){
  const files = [], skipped = [], h = crypto.createHash('sha256');
  const all = [...new Set(entries.filter(e => !NOT_APP.has(e)).flatMap(e => walk(root, e)))].sort();
  for(const file of all){
    const buf = fs.readFileSync(path.join(root, file));
    if(EXCLUDE.has(file)){ skipped.push({file, bytes: buf.length, reason: EXCLUDE.get(file)}); continue; }
    if(buf.length > MAX_BYTES){ skipped.push({file, bytes: buf.length, reason: 'πάνω από 2 MB'}); continue; }
    files.push(file);
    h.update(`${file}\0${crypto.createHash('sha256').update(buf).digest('hex')}\n`);
  }
  return {version: h.digest('hex').slice(0, 12), files, skipped};
}

function block({version, files}){
  return [OPEN + ' — άδειο στο repo: τη λίστα και το VERSION τα γράφει το χτίσιμο, από τα αρχεία που ανεβαίνουν (tools/build-pages.mjs).',
    `const VERSION = '${version}';`, `const FILES = [${files.map(f => `\n  '${f}',`).join('')}${files.length ? '\n' : ''}];`, END].join('\n');
}
/** Το μπλοκ όπως είναι στο repo. */
export const EMPTY = block({version: 'dev', files: []});

/** Το sw.js με γεμάτο μπλοκ precache, ό,τι κι αν έγραφε πριν. */
export function render(sw, manifest){
  const a = sw.indexOf(OPEN), b = sw.indexOf(END);
  if(a < 0 || b < a) throw new Error('sw.js: λείπουν οι γραμμές <precache> … </precache>, και δεν είναι ο διακόπτης ανάγκης (tools/sw-off.js)');
  return sw.slice(0, a) + block(manifest) + sw.slice(b + END.length);
}

/** Ό,τι γράφει ένα sw.js: {version, files}. */
export function readSw(sw){
  const version = /^const VERSION = '([^']+)';$/m.exec(sw)?.[1] ?? null;
  const list = /const FILES = \[([\s\S]*?)\];/.exec(sw)?.[1] ?? '';
  return {version, files: [...list.matchAll(/'([^']+)'/g)].map(m => m[1])};
}

if(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  if(isOff(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'))){ console.log('sw.js: ο service worker είναι ΑΠΕΝΕΡΓΟΠΟΙΗΜΕΝΟΣ (tools/sw-off.js)· το κινητό δεν κρατά τίποτα.'); process.exit(0); }
  const {version, files, skipped} = buildManifest(), bytes = files.reduce((n, f) => n + fs.statSync(path.join(ROOT, f)).size, 0);
  for(const s of skipped) console.log(`έξω: ${s.file} (${(s.bytes / 1024).toFixed(0)} KB) — ${s.reason}`);
  console.log(`Το κινητό κρατά ${files.length} αρχεία, ${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB · VERSION ${version}. Δεν γράφτηκε τίποτα: τα βάζει στο sw.js το χτίσιμο.`);
}
