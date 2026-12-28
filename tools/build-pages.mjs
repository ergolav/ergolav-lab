// Χτίζει τον φάκελο που ανεβαίνει στο GitHub Pages (το καλεί το .github/workflows/pages.yml):
//
//   _site/                 το site (landing/ του repo): index.html, go.js, landing.js, sw.js (αποσύρει τον παλιό), CNAME
//   _site/app/             η εφαρμογή, ΟΠΩΣ είναι στη ρίζα του repo: index.html, src, vendor, media, legal, icons,
//                          sw.js, manifest.webmanifest
//   _site/max/             η ΙΔΙΑ εφαρμογή με INTERNAL_BUILD = true: η ομάδα (TEAM_EMAIL_HASHES) βλέπει τους διακόπτες του
//                          MAX_FLAGS, όλοι οι άλλοι το demo (docs/max.md). Δικό της scope, service worker και cache.
//
// Στο repo η εφαρμογή μένει στη ρίζα (όλα τα paths της είναι σχετικά: ./sw.js, ./src/…, scope './'), οπότε τα tests,
// ο server δοκιμών και τα ανοιχτά branches δεν αλλάζουν. Η μετακίνηση στο /app γίνεται μόνο εδώ.
//
// Εκτέλεση:  node tools/build-pages.mjs [--out _site] [--version abc1234]
//   --version: μπαίνει ως ?v= σε κάθε import και στο src/app.js του index.html (οι browsers κρατούσαν παλιά αρχεία)
//              και στο «Έκδοση» της εφαρμογής. Χωρίς αυτό: 'dev', χωρίς ?v=.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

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

export function build({out = path.join(repo, '_site'), version = ''} = {}){
  fs.rmSync(out, {recursive: true, force: true});
  for(const dir of [APP_DIR, MAX_DIR]){
    fs.mkdirSync(path.join(out, dir), {recursive: true});
    for(const f of APP_FILES) fs.cpSync(path.join(repo, f), path.join(out, dir, f), {recursive: true});
    for(const f of NOT_PUBLIC) fs.rmSync(path.join(out, dir, f), {force: true});
  }
  maxify(path.join(out, MAX_DIR));
  for(const f of fs.readdirSync(path.join(repo, 'landing'))) fs.cpSync(path.join(repo, 'landing', f), path.join(out, f), {recursive: true});
  for(const f of ROOT_FILES) fs.cpSync(path.join(repo, f), path.join(out, f));
  if(version) for(const dir of [APP_DIR, MAX_DIR]) stamp(path.join(out, dir), version);
  return out;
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
  // Δική του VERSION στο sw.js του /max/: το config.js του διαφέρει από του /app/ (αλλιώς, αν άλλαζε μόνο το MAX_BUILD,
  // τα κινητά θα κρατούσαν το παλιό config.js από την cache του service worker).
  const sw = path.join(dir, 'sw.js');
  // Το QR και η κάρτα δεν αντιγράφονται στο /app/. Περιλαμβάνονται μόνο στη χωριστή cache του Max.
  const hash = crypto.createHash('sha256').update(JSON.stringify(MAX_BUILD));
  const extras = ['max-contact.js','qr-2.0.4.js'];
  for(const name of extras){
    const bytes=fs.readFileSync(path.join(repo,'max-only',name));
    hash.update(name).update(bytes);
    fs.writeFileSync(path.join(dir,'src',name),bytes);
  }
  const tag = hash.digest('hex').slice(0, 6);
  const swJs = fs.readFileSync(sw, 'utf8');
  // Χωρίς VERSION = ο διακόπτης ανάγκης (tools/sw-off.js, docs/security/incident.md): μένει όπως είναι.
  if(/^const VERSION = '[0-9a-f]+';$/m.test(swJs)){
    const marker='const FILES = [';
    if(!swJs.includes(marker)) throw Error('Max build lacks precache list');
    fs.writeFileSync(sw,swJs.replace(marker,marker+extras.map(name=>"\n  'src/"+name+"',").join(''))
      .replace(/^const VERSION = '([0-9a-f]+)';$/m,"const VERSION = '$1-max"+tag+"';"));
  }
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

/** ?v=<έκδοση> σε κάθε import, στο src/app.js και στο src/no-start.js, με φρουρούς: αρχείο χωρίς ?v= θα έμενε παλιό στο κινητό. */
export function stamp(appDir, v){
  if(!/^[0-9a-f]{7,40}$/.test(v)) throw new Error(`Άκυρη έκδοση: ${v}`);
  const index = path.join(appDir, 'index.html');
  const html = fs.readFileSync(index, 'utf8')
    .replace(/src="src\/(app|no-start)\.js"/g, `src="src/$1.js?v=${v}"`)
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
  const out = build({out: path.resolve(value('--out', path.join(repo, '_site'))), version: value('--version', '')});
  console.log(`Pages: ${path.relative(repo, out) || out} (site στη ρίζα, εφαρμογή στο ${APP_DIR}/, εσωτερική στο ${MAX_DIR}/)`);
}
