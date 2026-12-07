// Χτίζει τον φάκελο που ανεβαίνει στο GitHub Pages (το καλεί το .github/workflows/pages.yml):
//
//   _site/                 το site (landing/ του repo): index.html, go.js, landing.js, sw.js (αποσύρει τον παλιό), CNAME
//   _site/app/             η εφαρμογή, ΟΠΩΣ είναι στη ρίζα του repo: index.html, src, vendor, media, legal, icons,
//                          sw.js, manifest.webmanifest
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

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_DIR = 'app';
/** Τα αρχεία της εφαρμογής (όχι tests, fixtures, tools, docs). */
export const APP_FILES = ['index.html', 'src', 'vendor', 'media', 'legal', 'icons', 'sw.js', 'manifest.webmanifest'];
/** Το site: όλο το landing/ στη ρίζα. Μαζί και τα .nojekyll, _headers του repo. */
export const ROOT_FILES = ['.nojekyll', '_headers'];

export function build({out = path.join(repo, '_site'), version = ''} = {}){
  fs.rmSync(out, {recursive: true, force: true});
  fs.mkdirSync(path.join(out, APP_DIR), {recursive: true});
  for(const f of APP_FILES) fs.cpSync(path.join(repo, f), path.join(out, APP_DIR, f), {recursive: true});
  for(const f of fs.readdirSync(path.join(repo, 'landing'))) fs.cpSync(path.join(repo, 'landing', f), path.join(out, f), {recursive: true});
  for(const f of ROOT_FILES) fs.cpSync(path.join(repo, f), path.join(out, f));
  if(version) stamp(path.join(out, APP_DIR), version);
  return out;
}

/** ?v=<έκδοση> σε κάθε import και στο src/app.js, με φρουρούς: αρχείο χωρίς ?v= θα έμενε παλιό στο κινητό. */
export function stamp(appDir, v){
  if(!/^[0-9a-f]{7,40}$/.test(v)) throw new Error(`Άκυρη έκδοση: ${v}`);
  const index = path.join(appDir, 'index.html');
  const html = fs.readFileSync(index, 'utf8')
    .replace(/src\/app\.js"/, `src/app.js?v=${v}"`)
    .replace(/id="build">dev</, `id="build">${v}<`);
  if(!html.includes(`src/app.js?v=${v}`)) throw new Error('index.html χωρίς app.js?v=');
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
  console.log(`Pages: ${path.relative(repo, out) || out} (site στη ρίζα, εφαρμογή στο ${APP_DIR}/)`);
}
