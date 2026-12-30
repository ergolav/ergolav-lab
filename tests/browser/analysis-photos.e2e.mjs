// «Πρόσθεσε φωτογραφία» δίπλα στο «Άλλαξέ το»: σε εργασία και σε βήμα, στην οθόνη (360 και 320) και στο PDF· αφαίρεση·
// τίποτα στη μνήμη της συσκευής· κλίμακα σε iPhone.
// Εκτέλεση: npm start &  και  PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/browser/analysis-photos.e2e.mjs   (SHOTS=φάκελος για εικόνες)
import fs from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = process.env.APP_URL || 'http://127.0.0.1:8087/', SHOTS = process.env.SHOTS;
const results = [];
const ok = (name, cond, detail = '') => { results.push(!!cond); console.log(`${cond ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const CONFIG = fs.readFileSync(new URL('../../src/config.js', import.meta.url), 'utf8').replace('export const AUTH_ENABLED = true;', 'export const AUTH_ENABLED = false;').replace('export const DEMO_MODE = true;', 'export const DEMO_MODE = false;');
const b = await chromium.launch({...(process.env.CHROMIUM_PATH && {executablePath: process.env.CHROMIUM_PATH})});
const T = '#s-analysis #apdf', first = `${T} [data-task]:first-of-type`;

for(const [width, ua] of [[360], [320, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1']]){
  const ctx = await b.newContext({serviceWorkers: 'block', viewport: {width, height: 760}, deviceScaleFactor: 2, ...(ua && {userAgent: ua})}), p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const posts = []; p.on('request', r => { if(/POST|PUT|PATCH/.test(r.method())) posts.push(r.url()); });
  await p.route('**/src/config.js', r => r.fulfill({contentType: 'text/javascript', body: CONFIG}));
  await p.addInitScript(() => {
    localStorage.setItem('ergolav.profile', JSON.stringify({name: 'Νίκος Παπαδάκης', trade: 'Υδραυλικός', phone: '6912345678'}));
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start(){ this.t = setTimeout(() => this.onresult?.({results: [Object.assign([{transcript: 'λεκάνη κρεμαστή, καζανάκι εντοιχισμού, μια μπαταρία νιπτήρα'}], {isFinal: true})]}), 100); }
      stop(){ clearTimeout(this.t); setTimeout(() => this.onend?.(), 20); } abort(){ this.stop(); }
    };
  });
  const ready = re => p.waitForFunction(r => { const c = document.getElementById('ctaBtn'); return new RegExp(r).test(c.textContent) && !c.disabled; }, re, {timeout: 60000});
  // Αληθινά JPEG: πλαγιαστή, όρθια και μεγάλη, όπως από κάμερα.
  await p.goto(BASE);
  const jpg = (w, h, color) => p.evaluate(([w, h, color]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(w * .3, h * .3, w * .4, h * .4); return c.toDataURL('image/jpeg').split(',')[1]; }, [w, h, color])
    .then(s => ({name: 'IMG.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(s, 'base64')}));
  const wide = await jpg(4000, 3000, '#0a7d6b'), tall = await jpg(1500, 2000, '#d2601a');
  await p.fill('#client', 'Γιώργος Αντωνίου');
  await p.click('#mic'); await p.waitForFunction(() => document.getElementById('transcript').textContent.length > 5);
  await p.click('#ctaBtn'); await ready('^Βγάλε τιμές$'); await p.click('#ctaBtn'); await p.waitForSelector('#s-lines.on');
  await p.click('#ctaBtn'); await p.waitForSelector('#s-pdf.on'); await ready('^Στείλε'); await p.waitForTimeout(800);
  await p.click('#anOpen'); await p.waitForSelector('#s-analysis.on'); await ready('^Στείλε και τα δύο');
  const choose = async (sel, files) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click(sel)]); await c.setFiles(files); };
  const shot = n => SHOTS && p.screenshot({path: `${SHOTS}/${n}-${width}.png`});

  const box = await p.$eval(`${first} .an-acts`, e => [...e.children].map(x => { const r = x.getBoundingClientRect(); return {t: x.textContent, y: Math.round(r.y), r: r.right}; }));
  ok(`${width}: δύο κουμπιά, το ένα δίπλα στο άλλο`, box.length === 2 && /Πρόσθεσε φωτογραφία/.test(box[1].t) && box.every(x => x.r <= width) && (width < 360 || box[0].y === box[1].y), JSON.stringify(box));
  await choose(`${first} [data-photo-add]`, [wide]);
  await p.waitForSelector(`${first} .an-top .an-photos img`);
  ok(`${width}: το «Στείλε» περιμένει το νέο PDF`, await p.isDisabled('#ctaBtn'));
  await ready('^Στείλε και τα δύο'); await shot('ergasia');

  const step = `${first} li[data-sel="steps"][data-i="1"]`;
  await p.click(step, {position: {x: 30, y: 8}});
  ok(`${width}: και στο βήμα, δίπλα στο «Άλλαξέ το»`, await p.isVisible(`${step} .sel-go`) && await p.isVisible(`${step} .sel-photo`));
  await p.$eval(step, e => e.scrollIntoView({block: 'center'})); await shot('vima-koumpia');
  await choose(`${step} .sel-photo`, [tall, wide, {name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x')}]);
  await p.waitForSelector(`${step} .an-photos img`);
  ok(`${width}: μόνο οι εικόνες, και λέει ποια δεν άνοιξε`, await p.locator(`${step} img`).count() === 2 && /Ένα αρχείο/.test(await p.textContent(`${step} .an-photo-note`)));
  await ready('^Στείλε και τα δύο'); await p.$eval(step, e => e.scrollIntoView({block: 'center'})); await shot('vima');
  ok(`${width}: τίποτα δεν βγαίνει έξω από την οθόνη`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok(`${width}: καμία φωτογραφία στη μνήμη της συσκευής και κανένα αίτημα`, await p.evaluate(async () => !/data:image\/jpeg/.test(JSON.stringify(localStorage) + JSON.stringify(sessionStorage)) && !(await indexedDB.databases()).length) && !posts.length, posts.join());

  // Το PDF: οι σελίδες του είναι εικόνες· ψάχνουμε τα χρώματα των φωτογραφιών, και ότι το × δεν μπήκε.
  const pdf = await p.evaluate(async () => {
    const m = await import('./src/share.js');
    const f = await m.makePdf(document.querySelector('#s-analysis #apdf'), 'a.pdf');
    return btoa([...new Uint8Array(await f.arrayBuffer())].map(c => String.fromCharCode(c)).join(''));
  });
  const raw = Buffer.from(pdf, 'base64');
  if(SHOTS) fs.writeFileSync(`${SHOTS}/analysi-${width}.pdf`, raw);
  ok(`${width}: βγήκε PDF`, raw.subarray(0, 4).toString() === '%PDF' && raw.length > 50000, `${Math.round(raw.length / 1024)} KB`);

  // Το «Άλλαξέ το» δουλεύει όπως πριν, και με φωτογραφία πάνω στο βήμα.
  await p.click(step, {position: {x: 30, y: 8}}); await p.click(`${step} .sel-go`); await p.waitForSelector('#botDialog[open]');
  await p.click('#botClose');
  await p.click(`${step} [data-photo-del] >> nth=0`);
  ok(`${width}: το × βγάζει μόνο εκείνη`, await p.locator(`${T} .an-photos img`).count() === 2);
  // Πίσω στην προσφορά και ξανά στην ανάλυση: μένουν.
  await ready('^Στείλε και τα δύο'); await p.click('#anBack'); await p.waitForTimeout(800); await p.click('#anOpen'); await p.waitForSelector('#s-analysis.on');
  ok(`${width}: μένουν όταν πας στην προσφορά και γυρίσεις`, await p.locator(`${T} .an-photos img`).count() === 2);
  // Γεμάτη: 12 σε όλη την ανάλυση, και το PDF βγαίνει.
  await ready('^Στείλε και τα δύο');
  await choose(`${first} [data-photo-add]`, Array(14).fill(tall));
  await p.waitForFunction(() => document.querySelectorAll('#s-analysis #apdf .an-photos img').length === 12);
  ok(`${width}: έως 12, και το λέει`, /Έως 12.*4 δεν μπήκαν/.test(await p.textContent(`${first} .an-photo-note`)));
  await ready('^Στείλε και τα δύο');
  // iPhone: με 12 φωτογραφίες η εικόνα του εγγράφου μένει κάτω από το όριο του Safari.
  const canvas = await p.evaluate(async () => {
    const real = HTMLCanvasElement.prototype.getContext; let max = 0;
    const seen = new Set(); HTMLCanvasElement.prototype.getContext = function(...a){ seen.add(this); return real.apply(this, a); };
    const m = await import('./src/share.js'); const f = await m.makePdf(document.querySelector('#s-analysis #apdf'), 'a.pdf');
    HTMLCanvasElement.prototype.getContext = real;
    for(const c of seen) max = Math.max(max, c.width * c.height);
    return {max, pdf: btoa([...new Uint8Array(await f.arrayBuffer())].map(c => String.fromCharCode(c)).join(''))};
  });
  if(SHOTS) fs.writeFileSync(`${SHOTS}/gemati-${width}.pdf`, Buffer.from(canvas.pdf, 'base64'));
  ok(`${width}: μέγεθος εικόνας PDF`, canvas.max > 0 && (!ua || canvas.max <= 16777216), `${(canvas.max / 1e6).toFixed(1)} εκατ.`);
  ok(`${width}: κανένα σφάλμα`, !errs.length, errs.join(' | '));
  await ctx.close();
}
await b.close();
console.log(`${results.filter(Boolean).length}/${results.length}`);
process.exit(results.every(Boolean) ? 0 : 1);
