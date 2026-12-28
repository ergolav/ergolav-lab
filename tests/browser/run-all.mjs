// Τρέχει όλα τα tests/browser/*.e2e.mjs με τη σειρά, με δικό του server δοκιμών (--auth off) στο 127.0.0.1:8087.
//   node tests/browser/run-all.mjs           η εφαρμογή στη ρίζα, όπως στο repo
//   node tests/browser/run-all.mjs --app     το _site όπως ανεβαίνει (tools/build-pages.mjs): η εφαρμογή στο /app/
// Θέλει PLAYWRIGHT_MODULE=…/playwright/index.mjs. Τα παλιά tests περιμένουν browser ΧΩΡΙΣ SpeechRecognition (αλλιώς
// κολλάνε στο #mic): τα τρέχει μέσα από ένα shim που το σβήνει σε κάθε σελίδα· το analysis.e2e βάζει δικό του, χωρίς shim.
// Με --app, το «http://127.0.0.1:8087/» των παλιών tests γίνεται «…/app/» σε προσωρινό αντίγραφο δίπλα στο αρχικό.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createService } from '../../server/app.mjs';
import { build } from '../../tools/build-pages.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const atApp = process.argv.includes('--app');
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const PW = process.env.PLAYWRIGHT_MODULE;
if(!PW) throw new Error('PLAYWRIGHT_MODULE=…/playwright/index.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ergolav-e2e-'));
const shim = path.join(tmp, 'pw-shim.mjs');
fs.writeFileSync(shim, `import * as pw from ${JSON.stringify(pathToFileURL(PW).href)};
const NO_SR = () => { window.SpeechRecognition = window.webkitSpeechRecognition = undefined; };
const launch = pw.chromium.launch.bind(pw.chromium);
export const chromium = {...pw.chromium, launch: async (...a) => {
  const b = await launch(...a), newContext = b.newContext.bind(b), newPage = b.newPage.bind(b);
  b.newContext = async (...o) => { const c = await newContext(...o); await c.addInitScript(NO_SR); return c; };
  b.newPage = async (...o) => { const p = await newPage(...o); await p.addInitScript(NO_SR); return p; };
  return b;
}};
export default {...pw, chromium};
`);
const root = atApp ? build({out: path.join(tmp, 'site')}) : path.resolve(here, '../..');
// Η δημόσια εφαρμογή είναι demo (DEMO_MODE): χωρίς «Πότε πας;», ιστορικό, ημερολόγιο και στατιστικά. Οι οθόνες όμως υπάρχουν, και τις έχει το
// /max/. Αυτά τα tests τρέχουν σε προσωρινό αντίγραφο με DEMO_MODE = false. Το src/config.js του repo δεν αλλάζει ΠΟΤΕ από εδώ.
const FULL = new Set(['allaxe-bot', 'allaxe-library', 'allaxe-pick', 'analysis', 'calendar', 'history', 'installation', 'logo-photos', 'parse-fixes', 'product-catalog-flag', 'service', 'statistics', 'sync', 'xss'].map(n => n + '.e2e.mjs'));
let fullRoot = '';
function full(){
  if(fullRoot) return fullRoot;
  fullRoot = path.join(tmp, 'full');
  fs.cpSync(root, fullRoot, {recursive: true, filter: f => !['.git', 'node_modules'].includes(path.basename(f))});
  const cfg = path.join(fullRoot, atApp ? 'app' : '', 'src/config.js'), was = fs.readFileSync(cfg, 'utf8'), now = was.replace('export const DEMO_MODE = true;', 'export const DEMO_MODE = false;');
  if(now === was) throw new Error('src/config.js: δεν βρέθηκε το DEMO_MODE = true');
  fs.writeFileSync(cfg, now);
  return fullRoot;
}
let server = null, serving = '';
/** Μία θύρα, ένας φάκελος τη φορά. */
async function serve(dir){
  if(serving === dir) return;
  await stop();
  server = createService({root: dir, authOff: true, stateFile: null}); serving = dir;
  await new Promise((ok, fail) => server.listen(8087, '127.0.0.1', ok).on('error', fail));
}
const stop = () => new Promise(ok => { if(!server) return ok(); server.close(() => ok()); server.closeAllConnections?.(); server = null; serving = ''; });
const BASE = 'http://127.0.0.1:8087/' + (atApp ? 'app/' : '');
const files = fs.readdirSync(here).filter(f => f.endsWith('.e2e.mjs') && f !== 'demo-launch.e2e.mjs')
  .filter(f => !only.length || only.some(o => f.includes(o))).sort();
const summary = [];
for(const f of files){
  await serve(FULL.has(f) ? full() : root);
  // Μέσα από το αντίγραφο: όσα σηκώνουν δικό τους server ή διαβάζουν το src/config.js παίρνουν κι εκείνα το πλήρες.
  let file = path.join(FULL.has(f) && !atApp ? path.join(full(), 'tests/browser') : here, f);
  if(atApp){
    file = path.join(here, `.at-app-${f}`);
    fs.writeFileSync(file, fs.readFileSync(path.join(here, f), 'utf8').replaceAll("'http://127.0.0.1:8087/'", JSON.stringify(BASE)));
  }
  // spawn (όχι spawnSync): ο server δοκιμών τρέχει σε ΑΥΤΗ τη διεργασία και πρέπει να απαντά όσο τρέχει το test.
  const r = await new Promise(done => {
    const c = spawn(process.execPath, [file], {env: {...process.env, APP_URL: BASE, PLAYWRIGHT_MODULE: f === 'analysis.e2e.mjs' ? PW : shim}});
    let stdout = '', stderr = '';
    c.stdout.on('data', d => { stdout += d; }); c.stderr.on('data', d => { stderr += d; });
    const t = setTimeout(() => c.kill(), 600_000);
    c.on('close', status => { clearTimeout(t); done({status, stdout, stderr}); });
  });
  if(atApp) fs.rmSync(file, {force: true});
  const out = (r.stdout || '') + (r.stderr || ''), line = out.match(/(\d+)\/(\d+) passed[^\n]*/g)?.pop() || '';
  summary.push({f, code: r.status, line});
  console.log(`${r.status === 0 ? '✓' : '✗'} ${f} ${line || (r.status ? out.trim().split('\n').filter(l => /Error|Timeout|waiting for|e2e\.mjs:\d/.test(l)).slice(0, 4).join(' | ') : '') || out.trim().split('\n').slice(-3).join(' | ')}`);
}
await stop();
fs.rmSync(tmp, {recursive: true, force: true});
const bad = summary.filter(s => s.code !== 0);
console.log(`\n${atApp ? '/app/' : 'ρίζα'}: ${summary.length - bad.length}/${summary.length} αρχεία πέρασαν${bad.length ? ' — απέτυχαν: ' + bad.map(s => s.f).join(', ') : ''}`);
process.exit(bad.length ? 1 : 0);
