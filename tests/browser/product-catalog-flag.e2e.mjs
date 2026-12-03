// «Κατάλογος προϊόντων» πίσω από το PRODUCT_CATALOG_ENABLED, σε πραγματικό browser με service worker:
//   false: κουμπί κρυφό, η οθόνη δεν ανοίγει (ούτε με κλικ από script, ούτε με hash), το product-catalog.json.gz δεν
//          ζητείται ποτέ (ούτε από τη σελίδα, ούτε από το precache του service worker)
//   true:  όπως σήμερα: κουμπί → οθόνη → φόρτωση → αναζήτηση με αποτελέσματα → «Πίσω» στην αρχική
// Εκτέλεση: node server/app.mjs --auth off &  και  PLAYWRIGHT_MODULE=… node tests/browser/product-catalog-flag.e2e.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = process.env.APP_URL || 'http://127.0.0.1:8087/';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
const results = [];
const ok = (name, cond, detail = '') => { results.push({name, pass: !!cond}); console.log(`${cond ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const GZ = /product-catalog\.json\.gz/;

async function device(enabled){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}});
  const p = await ctx.newPage();
  p.errs = []; p.gz = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('request', r => { if(GZ.test(r.url())) p.gz.push(r.url()); });
  await p.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await p.route('**/src/config.js', async r => {
    const res = await r.fetch();
    const src = (await res.text()).replace(/export const AUTH_ENABLED = (true|false)/, 'export const AUTH_ENABLED = false')
      .replace(/export const PRODUCT_CATALOG_ENABLED = (true|false)/, `export const PRODUCT_CATALOG_ENABLED = ${enabled}`);
    return r.fulfill({response: res, body: src});
  });
  await p.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    localStorage.setItem('ergolav.profile', JSON.stringify({name: 'Υδραυλικές Δοκιμές'}));
  });
  await p.goto(BASE); await p.waitForSelector('#s-start.on');
  return p;
}
const screen = p => p.evaluate(() => document.querySelector('.screen.on')?.id);

try {
  // ── false ──
  const off = await device(false);
  ok('false: το κουμπί «Κατάλογος προϊόντων» και η γραμμή του είναι κρυφά',
    await off.locator('#productCatalogOpen').isHidden() && await off.evaluate(() => document.getElementById('productCatalogRow').hidden));
  ok('false: τα «📊 Στατιστικά επιχείρησης» φαίνονται κανονικά', await off.locator('#statsOpen').isVisible());
  await off.evaluate(() => document.getElementById('productCatalogOpen').click());
  await off.waitForTimeout(500);
  ok('false: κλικ από script στο κρυφό κουμπί → η οθόνη ΔΕΝ ανοίγει', await screen(off) === 's-start');
  await off.goto(BASE + '#s-product-catalog'); await off.waitForSelector('#s-start.on');
  ok('false: διεύθυνση με #s-product-catalog → αρχική', await screen(off) === 's-start');
  // Ο service worker κατεβάζει όλη τη λίστα precache στην εγκατάσταση: περιμένουμε να τελειώσει και κοιτάμε την cache.
  const cached = await off.evaluate(async () => {
    const reg = await navigator.serviceWorker?.ready;
    if(!reg) return null;
    for(let i = 0; i < 50 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 100));
    const names = await caches.keys(), urls = [];
    for(const n of names) for(const req of await (await caches.open(n)).keys()) urls.push(req.url);
    return urls;
  });
  ok('false: ο service worker εγκαταστάθηκε και η cache του ΔΕΝ έχει το product-catalog.json.gz',
    Array.isArray(cached) && cached.length > 20 && !cached.some(u => GZ.test(u)), cached ? `${cached.length} αρχεία στην cache` : 'χωρίς service worker');
  ok('false: κανένα αίτημα για το product-catalog.json.gz', off.gz.length === 0, off.gz.join(' | '));
  ok('false: χωρίς σφάλματα JavaScript', off.errs.length === 0, off.errs.join(' | '));
  await off.context().close();

  // ── true: όπως σήμερα ──
  const on = await device(true);
  ok('true: το κουμπί «Κατάλογος προϊόντων» φαίνεται', await on.locator('#productCatalogOpen').isVisible());
  ok('true: πριν το άνοιγμα, κανένα αίτημα για τον κατάλογο', on.gz.length === 0);
  await on.click('#productCatalogOpen'); await on.waitForSelector('#s-product-catalog.on');
  await on.waitForFunction(() => /αποτελέσματα/.test(document.querySelector('#s-product-catalog [role=status]').textContent), null, {timeout: 30000});
  ok('true: η οθόνη ανοίγει και ο κατάλογος φορτώνει (ένα αίτημα)', on.gz.length === 1, on.gz.join(' | '));
  await on.fill('#productSearch', 'βαλβίδα');
  await on.waitForFunction(() => document.querySelectorAll('#s-product-catalog ul li').length > 0, null, {timeout: 10000});
  ok('true: η αναζήτηση βρίσκει προϊόντα', await on.locator('#s-product-catalog ul li').count() > 0,
    await on.textContent('#s-product-catalog [role=status]'));
  await on.click('#navBack'); await on.waitForSelector('#s-start.on');
  ok('true: «‹ Πίσω» → αρχική', await screen(on) === 's-start');
  ok('true: χωρίς σφάλματα JavaScript', on.errs.length === 0, on.errs.join(' | '));
  await on.context().close();
} finally {
  await b.close();
}
const failed = results.filter(r => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? ' — απέτυχαν: ' + failed.map(r => r.name).join(' | ') : ''}`);
process.exit(failed.length ? 1 : 0);
