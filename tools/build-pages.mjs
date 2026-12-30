// Χτίζει τον φάκελο που ανεβαίνει στο GitHub Pages (το καλεί το .github/workflows/pages.yml):
//
//   _site/                 το site (landing/ του repo): index.html, go.js, landing.js, sw.js (αποσύρει τον παλιό), CNAME
//   _site/app/             η εφαρμογή, ΟΠΩΣ είναι στη ρίζα του repo: index.html, src, vendor, media, legal, icons,
//                          sw.js, manifest.webmanifest
//   _site/max/             η ΙΔΙΑ εφαρμογή με INTERNAL_BUILD = true: η ομάδα (TEAM_EMAIL_HASHES) βλέπει τους διακόπτες του
//                          MAX_FLAGS, όλοι οι άλλοι το demo (docs/max.md). Δικό της scope, service worker και cache.
//
// Στο sw.js των δύο εφαρμογών γράφει εδώ τη λίστα των αρχείων και το VERSION (στο repo είναι άδεια, βλ. docs/offline.md).
//
// Στο repo η εφαρμογή μένει στη ρίζα (όλα τα paths της είναι σχετικά: ./sw.js, ./src/…, scope './'), οπότε τα tests,
// ο server δοκιμών και τα ανοιχτά branches δεν αλλάζουν. Η μετακίνηση στο /app γίνεται μόνο εδώ.
//
// Εκτέλεση:  node tools/build-pages.mjs [--out _site] [--version abc1234]
//   --version: μπαίνει ως ?v= σε κάθε import και στο src/app.js του index.html (οι browsers κρατούσαν παλιά αρχεία)
//              και στο «Έκδοση» της εφαρμογής. Χωρίς αυτό: 'dev', χωρίς ?v=.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildManifest, render, isOff } from './sw-manifest.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_DIR = 'app';
/** Τα αρχεία της εφαρμογής (όχι tests, fixtures, tools, docs). */
export const APP_FILES = ['index.html', 'src', 'vendor', 'media', 'legal', 'icons', 'sw.js', 'manifest.webmanifest'];
/** ΔΕΝ ανεβαίνουν ποτέ: 109.067 προϊόντα καταστημάτων με σύνδεσμο και τιμή. Η οθόνη τους είναι κλειστή (PRODUCT_CATALOG_ENABLED), αλλά το αρχείο κατέβαινε
 *  από όποιον ήξερε τη διεύθυνση. Μέχρι να έχουμε άδειες (docs/PRICE_MONITORING.md, «Όρια»). */
export const NOT_PUBLIC = ['src/product-catalog.json.gz'];
/** Το site: όλο το landing/ στη ρίζα. Μαζί και τα .nojekyll, _headers του repo. */
export const ROOT_FILES = ['.nojekyll', '_headers'];
/** Η εσωτερική έκδοση (docs/max.md). Αν μπει ποτέ Cloudflare Access, ο κανόνας του δείχνει σε αυτόν τον φάκελο. */
export const MAX_DIR = 'max';
/** Ό,τι αλλάζει στο src/config.js του /max/. Οι διακόπτες της ομάδας είναι στο MAX_FLAGS του config.js (src/team.js). */
export const MAX_BUILD = {INTERNAL_BUILD: true};

/** Οι υπεύθυνοι στα νομικά κείμενα. Στο repo, που είναι δημόσιο, γράφεται μόνο «η ομάδα»: τα ονόματα έρχονται στη δημοσίευση από το μυστικό
 *  LEGAL_OWNERS του GitHub Actions, χωρισμένα με «;». Χωρίς αυτό ανεβαίνουν τα κείμενα όπως είναι στο repo. */
const TEAM = 'η ομάδα που φτιάχνει το ergolav. Δεν είναι εταιρεία.';
export const OWNER_TEXTS = {
  'privacy.html': ['Υπεύθυνη για τα στοιχεία σου είναι ' + TEAM, who => `Υπεύθυνοι για τα στοιχεία σου είναι, από κοινού: ${who}. Φτιάχνουν μαζί το ergolav, χωρίς εταιρεία. Γράφεις σε ένα email και απευθύνεσαι σε όλους.`],
  'terms.html': ['το παρέχει ' + TEAM, who => `το παρέχουν: ${who}. Φτιάχνουν μαζί το ergolav, χωρίς εταιρεία.`],
  'data.html': ['(β) της ομάδας που φτιάχνει το ergolav, που δεν είναι εταιρεία, ', who => `(β) όσων παρέχουν το ergolav, χωρίς εταιρεία: ${who}, `],
  'trial.html': ['Τη δοκιμή την κάνει ' + TEAM, who => `Τη δοκιμή την κάνουν: ${who}. Φτιάχνουν μαζί το ergolav, χωρίς εταιρεία.`],
};
/** «Α;Β;Γ» → «Α, Β και Γ». Μόνο γράμματα, κενά, παύλες, τελείες: το λάθος δεν γράφει τι βρήκε, γιατί τα logs είναι δημόσια. */
export function ownerNames(list = ''){
  const names = list.split(';').map(n => n.trim()).filter(Boolean);
  if(names.some(n => !/^[\p{L}][\p{L} .-]+$/u.test(n))) throw new Error('LEGAL_OWNERS: μόνο ονόματα, χωρισμένα με «;»');
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} και ${names.at(-1)}` : names.join('');
}
function owners(dir, who){
  if(who) for(const [f, [team, text]] of Object.entries(OWNER_TEXTS)){
    const file = path.join(dir, 'legal', f), html = fs.readFileSync(file, 'utf8');
    if(html.split(team).length !== 2) throw new Error(`legal/${f} χωρίς τη φράση για την ομάδα`);
    fs.writeFileSync(file, html.replace(team, () => text(who)));
  }
}

export function build({out = path.join(repo, '_site'), version = '', legalOwners = ''} = {}){
  const who = ownerNames(legalOwners);
  fs.rmSync(out, {recursive: true, force: true});
  for(const dir of [APP_DIR, MAX_DIR]){
    fs.mkdirSync(path.join(out, dir), {recursive: true});
    for(const f of APP_FILES) fs.cpSync(path.join(repo, f), path.join(out, dir, f), {recursive: true});
    for(const f of NOT_PUBLIC) fs.rmSync(path.join(out, dir, f), {force: true});
  }
  maxify(path.join(out, MAX_DIR));
  for(const dir of [APP_DIR, MAX_DIR]) owners(path.join(out, dir), who);
  for(const dir of [APP_DIR, MAX_DIR]){ slim(path.join(out, dir)); preload(path.join(out, dir)); }
  // Πριν από το stamp: το ?v= αλλάζει σε κάθε commit, και τα κινητά θα κατέβαζαν τα πάντα χωρίς να έχει αλλάξει κάτι.
  const app = precache(path.join(out, APP_DIR));
  precache(path.join(out, MAX_DIR), own => `${app}-max${own.slice(0, 6)}`);
  for(const f of fs.readdirSync(path.join(repo, 'landing'))) fs.cpSync(path.join(repo, 'landing', f), path.join(out, f), {recursive: true});
  for(const f of ROOT_FILES) fs.cpSync(path.join(repo, f), path.join(out, f));
  if(version) for(const dir of [APP_DIR, MAX_DIR]) stamp(path.join(out, dir), version);
  return out;
}

/**
 * Γράφει στο sw.js του φακέλου τη λίστα και το VERSION των αρχείων που έχει ο ίδιος ο φάκελος: ό,τι ανεβαίνει είναι και ό,τι κρατά το κινητό.
 * Ο διακόπτης ανάγκης (tools/sw-off.js, docs/security/incident.md) μένει όπως είναι. Οτιδήποτε άλλο χωρίς το μπλοκ <precache> σταματά το χτίσιμο.
 */
function precache(dir, name = hash => hash){
  const file = path.join(dir, 'sw.js'), sw = fs.readFileSync(file, 'utf8');
  if(isOff(sw)) return '';
  const {version, files} = buildManifest(dir, APP_FILES);
  fs.writeFileSync(file, render(sw, {version: name(version), files}));
  return version;
}

/** Το αντίγραφο του /max/: INTERNAL_BUILD = true και όνομα «ergolav max» στο εικονίδιο. Φρουροί: αν δεν βρεθεί η γραμμή, σταματά. */
export function maxify(dir){
  const config = path.join(dir, 'src', 'config.js');
  let js = fs.readFileSync(config, 'utf8');
  for(const [name, value] of Object.entries(MAX_BUILD)){
    const line = new RegExp(`^export const ${name} = (true|false);$`, 'm');
    if(!line.test(js)) throw new Error(`config.js χωρίς «export const ${name} = true|false;»`);
    js = js.replace(line, `export const ${name} = ${value};`);
  }
  fs.writeFileSync(config, js);
  // Το QR και η κάρτα δεν αντιγράφονται στο /app/. Περιλαμβάνονται μόνο στη χωριστή cache του Max.
  for(const name of ['max-contact.js', 'qr-2.0.4.js']) fs.cpSync(path.join(repo, 'max-only', name), path.join(dir, 'src', name));
  const manifest = path.join(dir, 'manifest.webmanifest');
  const m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  m.name = m.short_name = 'ergolav max';
  fs.writeFileSync(manifest, JSON.stringify(m, null, 2) + '\n');
  // Το εικονίδιο της προεπισκόπησης (src/app.js, REQUEST_PUSH_ENABLED): ανοίγει κατευθείαν το ?preview=play, εκεί που είναι οι δουλειές.
  fs.writeFileSync(path.join(dir, 'manifest-play.webmanifest'), JSON.stringify({...m, name: 'ergolav δοκιμή', short_name: 'ergolav δοκιμή', id: './?preview=play', start_url: './?preview=play'}, null, 2) + '\n');
  // Για όποιον έχει πρόσκληση, σε iPhone (src/app.js · keepUrl): χωρίς start_url το εικονίδιο ανοίγει τη διεύθυνση που ήταν ανοιχτή, μαζί με τον κωδικό της.
  const {id, start_url, ...open} = m;
  fs.writeFileSync(path.join(dir, 'manifest-trial.webmanifest'), JSON.stringify({...open, name: 'ergolav δοκιμή', short_name: 'ergolav δοκιμή'}, null, 2) + '\n');
  const index = path.join(dir, 'index.html');
  const html = fs.readFileSync(index, 'utf8');
  if(!html.includes('<meta name="robots" content="noindex">')) throw new Error('index.html χωρίς noindex');
}

/** Γραμμές που είναι ολόκληρες σχόλιο (// … ή /** … *\/ σε μία γραμμή). Μένουν κενές, ώστε ο αριθμός γραμμής στα λάθη να είναι του repo. */
export const COMMENT_LINE = /^[ \t]*(?:\/\/.*|\/\*\*(?:(?!\*\/).)*\*\/[ \t]*)$/gm;

/** Τα σχόλια δεν ανεβαίνουν: είναι περίπου το ένα τέταρτο από όσα κατεβάζει το κινητό. Όχι σε ξένο κώδικα (άδεια χρήσης). Φρουρός: test/first-open.test.js. */
function slim(dir){
  for(const f of fs.readdirSync(path.join(dir, 'src'))) if(f.endsWith('.js') && !f.startsWith('qr-')){
    const file = path.join(dir, 'src', f);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(COMMENT_LINE, ''));
  }
}

/** Όλα τα αρχεία του ξεκινήματος στο index.html. Αλλιώς ο browser τα βρίσκει ένα επίπεδο imports τη φορά, και σε αργό δίκτυο κάθε επίπεδο κοστίζει.
 *  Μόνο όσα φορτώνει σε όλους: τις οθόνες της νέας έκδοσης δεν τις ζητά ο browser κάποιου που δεν τις έχει (tests/play-preview.mjs). */
function preload(dir){
  const src = path.join(dir, 'src'), seen = new Set(), todo = ['app.js'];
  for(const f of todo){
    if(seen.has(f)) continue;
    seen.add(f);
    for(const m of fs.readFileSync(path.join(src, f), 'utf8').matchAll(/from '\.\/([A-Za-z0-9_.-]+\.js)'/g)) todo.push(m[1]);
  }
  const index = path.join(dir, 'index.html'), html = fs.readFileSync(index, 'utf8'), at = '<script src="src/no-start.js">';
  if(html.split(at).length !== 2) throw new Error('index.html χωρίς ' + at);
  // Στο τέλος της σελίδας: πρώτα να φανεί η ίδια η σελίδα.
  fs.writeFileSync(index, html.replace(at, [...seen].map(f => `<link rel="modulepreload" href="src/${f}">\n`).join('') + at));
}

/** ?v=<έκδοση> σε κάθε import, στο src/app.js και στο src/no-start.js, με φρουρούς: αρχείο χωρίς ?v= θα έμενε παλιό στο κινητό. */
export function stamp(appDir, v){
  if(!/^[0-9a-f]{7,40}$/.test(v)) throw new Error(`Άκυρη έκδοση: ${v}`);
  const index = path.join(appDir, 'index.html');
  const html = fs.readFileSync(index, 'utf8')
    .replace(/src="src\/(app|no-start)\.js"/g, `src="src/$1.js?v=${v}"`)
    .replace(/(<link rel="modulepreload" href="src\/[A-Za-z0-9_.-]+\.js)"/g, `$1?v=${v}"`)
    .replace(/id="build">dev</, `id="build">${v}<`);
  for(const f of ['app', 'no-start']) if(!html.includes(`src/${f}.js?v=${v}`)) throw new Error(`index.html χωρίς ${f}.js?v=`);
  fs.writeFileSync(index, html);
  const src = path.join(appDir, 'src');
  for(const f of fs.readdirSync(src).filter(f => f.endsWith('.js'))){
    const file = path.join(src, f);
    const js = fs.readFileSync(file, 'utf8').replace(/(from '\.\/[A-Za-z0-9_.-]+\.js)'/g, `$1?v=${v}'`);
    if(/from '\.\/[^']+\.js'/.test(js)) throw new Error(`import χωρίς ?v= στο ${f}`);
    fs.writeFileSync(file, js);
  }
}

if(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  const args = process.argv.slice(2), value = (flag, fallback) => args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback;
  const out = build({out: path.resolve(value('--out', path.join(repo, '_site'))), version: value('--version', ''), legalOwners: process.env.LEGAL_OWNERS});
  if(!process.env.LEGAL_OWNERS) console.log('Νομικά κείμενα χωρίς ονόματα: λείπει το LEGAL_OWNERS.');
  console.log(`Pages: ${path.relative(repo, out) || out} (site στη ρίζα, εφαρμογή στο ${APP_DIR}/, εσωτερική στο ${MAX_DIR}/)`);
}
