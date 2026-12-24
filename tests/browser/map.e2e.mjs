// Χάρτης και τοποθεσίες (MAP_ENABLED), σε πραγματικό browser. Τα tiles και η Edge Function «geocode» ΔΕΝ ζητιούνται από
// το δίκτυο: τα απαντά το test (και τα μετράει). Η «σύνδεση» για την αναζήτηση είναι ψεύτικη (μόνο εδώ).
//   false: κανένα αίτημα σε tiles, στη function ή για τη βιβλιοθήκη του χάρτη· η καρτέλα και το ημερολόγιο όπως πριν
//   true:  χάρτης ημέρας με αριθμημένες πινέζες, κάρτα, πλοήγηση με lat,lng, ερώτηση για «κατά προσέγγιση»,
//          διόρθωση με σταυρόνημα (το κείμενο δεν αλλάζει), αναζήτηση την ώρα που γράφει (μόνο κείμενο, χωρίς σημειώσεις
//          πρόσβασης), 2+ αποτελέσματα → «χρειάζεται επιλογή» χωρίς πινέζα, χωρίς σήμα: χωρίς χάρτη και χωρίς σφάλμα
// Εκτέλεση: PLAYWRIGHT_MODULE=… node tests/browser/run-all.mjs map
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = process.env.APP_URL || 'http://127.0.0.1:8087/';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
const results = [];
const ok = (name, cond, detail = '') => { results.push({name, pass: !!cond}); console.log(`${cond ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };

const TILE = /^https:\/\/tiles\.openfreemap\.org\//, GEO = /\/functions\/v1\/geocode$/, LEAF = /vendor\/maplibre|map-ui\.js|map-style\.js/;
const TILEJSON = JSON.stringify({tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14, vector_layers: []});
const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222', C3 = '33333333-3333-4333-8333-333333333333';
const L1 = 'aaaaaaaa-1111-4111-8111-000000000001', L2 = 'aaaaaaaa-1111-4111-8111-000000000002', L3 = 'aaaaaaaa-1111-4111-8111-000000000003';
const NOW = Date.now(), DAY = 864e5;
const quote = (no, o) => ({id: `bbbbbbbb-0000-4000-8000-${String(no).padStart(12, '0')}`, no, at: NOW - DAY, updated: NOW - DAY, title: 'Δουλειά ' + no,
  client: 'Πελάτης ' + no, rows: [{name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 18000}], sum: {mat: 18000, lab: 5000, net: 23000, vat: 5520, total: 28520},
  vatRate: 24, profile: {name: 'Νίκος Υδραυλικός', trade: 'Υδραυλικός', phone: '6912345678'}, scheduled_date: today, duration_days: 1, status: 'sent', ...o});
const SEED = {
  'ergolav.profile': JSON.stringify({name: 'Νίκος Υδραυλικός', trade: 'Υδραυλικός', phone: '6912345678'}),
  'ergolav.clients': JSON.stringify([
    {id: C1, name: 'Γ. Παπαδόπουλος', address: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι', created: NOW - 9 * DAY, updated: NOW - 9 * DAY},
    {id: C2, name: 'Μαρία Κωνσταντίνου', address: 'Λαζαράκη 3', area: 'Γλυφάδα', created: NOW - 9 * DAY, updated: NOW - 9 * DAY},
    {id: C3, name: 'Νίκος Χ.', address: 'Ερμού 5', area: 'Αθήνα', created: NOW - 9 * DAY, updated: NOW - 9 * DAY},
  ]),
  'ergolav.locations': JSON.stringify([
    {id: L1, client_id: C1, label: 'Σπίτι', address_text: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι', postal_code: '15232', lat: 38.0213, lng: 23.7998,
      geo_status: 'confirmed', access_notes: '2ος όροφος, κουδούνι 3', created: NOW - 9 * DAY, updated: NOW - 9 * DAY},
    {id: L2, client_id: C2, label: 'Σπίτι', address_text: 'Λαζαράκη 3', area: 'Γλυφάδα', lat: 37.8650, lng: 23.7540, geo_status: 'auto', created: NOW - 9 * DAY, updated: NOW - 9 * DAY},
    {id: L3, client_id: C3, label: 'Μαγαζί', address_text: 'Ερμού 5', area: '', geo_status: 'needs_choice', created: NOW - 9 * DAY, updated: NOW - 9 * DAY},
  ]),
  'ergolav.quotes': JSON.stringify([
    quote(1, {client: 'Γ. Παπαδόπουλος, Χαλάνδρι', client_id: C1, location_id: L1, scheduled_time: '09:00'}),
    quote(2, {client: 'Μαρία Κωνσταντίνου, Γλυφάδα', client_id: C2, location_id: L2, scheduled_time: '11:30'}),
    quote(3, {client: 'Νίκος Χ., Αθήνα', client_id: C3, location_id: L3, scheduled_time: '13:00'}),
    quote(4, {client: 'Χωρίς διεύθυνση', scheduled_time: '16:00'}),
  ]),
  'ergolav.quoteNo': '4',
};
const results2 = q => /ερμου|ermou/i.test(q.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  ? [{label: 'Ερμού 5, Αθήνα, 10563', street: 'Ερμού', housenumber: '5', area: 'Αθήνα', postal_code: '10563', lat: 37.9763, lng: 23.7290},
     {label: 'Ερμού 5, Κηφισιά, 14562', street: 'Ερμού', housenumber: '5', area: 'Κηφισιά', postal_code: '14562', lat: 38.0735, lng: 23.8110}]
  : [{label: 'Κύπρου 7, Χαλάνδρι, 15233', street: 'Κύπρου', housenumber: '7', area: 'Χαλάνδρι', postal_code: '15233', lat: 38.0251, lng: 23.8012}];

async function device(map, {seed = SEED} = {}){
  // Κινητό (οθόνη αφής): εκεί μόνο εμφανίζεται το «Είμαι εδώ τώρα».
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, permissions: ['geolocation'], geolocation: {latitude: 38.0215, longitude: 23.7995, accuracy: 45}});
  const p = await ctx.newPage();
  Object.assign(p, {errs: [], tiles: [], geo: [], leaf: []});
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('request', r => { if(LEAF.test(r.url())) p.leaf.push(r.url()); });
  await p.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await p.route(TILE, r => { p.tiles.push(r.request().url()); return r.fulfill({status: 200, headers: {'access-control-allow-origin': '*'}, contentType: 'application/json', body: /\/planet$/.test(r.request().url()) ? TILEJSON : ''}); });
  await p.route(GEO, r => {
    const body = JSON.parse(r.request().postData() || '{}');
    p.geo.push(body);
    return r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({results: results2(body.q || ''), approx: false})});
  });
  await p.route('**/src/config.js', async r => {
    const res = await r.fetch();
    let src = await res.text();
    for(const [k, v] of Object.entries({AUTH_ENABLED: false, DEMO_MODE: false, CLIENTS_ENABLED: true, SIGNATURE_ENABLED: true, MAP_ENABLED: map}))
      src = src.replace(new RegExp(`export const ${k} = (true|false)`), `export const ${k} = ${v}`);
    return r.fulfill({response: res, body: src});
  });
  // Ψεύτικη «σύνδεση» μόνο για την αναζήτηση (ο server δοκιμών τρέχει χωρίς λογαριασμούς).
  await p.route('**/src/app.js', async r => {
    const res = await r.fetch();
    const src = (await res.text()).replace('const db = await authUi?.db?.();\n    if(!db) return null;', 'return {url: CONFIG.SUPABASE_URL, anonKey: "test", token: "test-jwt"};');
    return r.fulfill({response: res, body: src});
  });
  await p.addInitScript(s => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    window.__opened = []; window.open = url => { window.__opened.push(url); return null; };
    if(!sessionStorage.getItem('seeded')){ for(const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); }
  }, seed);
  await p.goto(BASE); await p.waitForSelector('#s-start.on');
  return p;
}
const loc = (p, id) => p.evaluate(id => JSON.parse(localStorage.getItem('ergolav.locations') || '[]').find(l => l.id === id), id);
async function openDay(p){
  await p.evaluate(() => document.getElementById('historyOpen').click()); await p.waitForSelector('#s-history.on');
  await p.click('#calViews [data-view=month]');
}

try {
  // ── false ──
  const off = await device(false);
  await openDay(off);
  ok('false: καμία εναλλαγή «Λίστα / Χάρτης» στη μέρα', await off.locator('[data-dayview]').count() === 0);
  await off.evaluate(() => document.getElementById('clientsOpen').click()); await off.waitForSelector('#s-clients.on');
  await off.click(`[data-card="${C1}"]`); await off.waitForSelector('#s-client.on');
  ok('false: η καρτέλα πελάτη όπως πριν (διεύθυνση/περιοχή, χωρίς «Διευθύνσεις»)',
    await off.locator('#cAddress').isVisible() && await off.locator('#cLocs').isHidden());
  await off.fill('#cAddress', 'Ερμού 5'); await off.waitForTimeout(700);
  ok('false: ΚΑΝΕΝΑ αίτημα σε tiles, στη function geocoding ή για τη βιβλιοθήκη του χάρτη',
    !off.tiles.length && !off.geo.length && !off.leaf.length, `${off.tiles.length}/${off.geo.length}/${off.leaf.length}`);
  ok('false: καμία κάρτα «Σήμερα» και κανένα Waze στην αρχική', await off.evaluate(() => !document.getElementById('todayBox') && !/waze/i.test(document.body.innerHTML)));
  ok('false: χωρίς σφάλματα JavaScript', !off.errs.length, off.errs.join(' | '));
  await off.context().close();

  // ── true: χάρτης ημέρας ──
  const on = await device(true);
  ok('true: πριν ανοίξει χάρτης, κανένα αίτημα σε tiles ή για τη βιβλιοθήκη του χάρτη', !on.tiles.length && !on.leaf.length);
  await openDay(on);
  await on.click('[data-dayview=map]');
  await on.waitForSelector('.map-pin', {timeout: 15000});
  const pins = await on.$$eval('.map-pin', els => els.map(e => [e.textContent.trim(), e.classList.contains('faint')]));
  ok('true: πινέζες αριθμημένες με τη σειρά της ώρας (1 γεμάτη, 2 αχνή)', JSON.stringify(pins.sort()) === JSON.stringify([['1', false], ['2', true]]), JSON.stringify(pins));
  ok('true: attribution «© OpenStreetMap» ορατό πάνω στον χάρτη',
    /© OpenStreetMap/.test(await on.textContent('.maplibregl-ctrl-attrib')) && await on.locator('.maplibregl-ctrl-attrib').isVisible());
  ok('true: στοιχεία χάρτη ζητήθηκαν από το tiles.openfreemap.org', on.tiles.length > 0, `${on.tiles.length} tiles`);
  const lists = await on.textContent('.day-list');
  ok('true: κάτω από τον χάρτη «Χρειάζεται επιλογή περιοχής (1)» και «Χωρίς θέση (1)»',
    /Χρειάζεται επιλογή περιοχής \(1\)/.test(lists) && /Χωρίς θέση \(1\)/.test(lists), lists.replace(/\s+/g, ' ').slice(0, 120));
  await on.click('.map-pin:has-text("1")');
  await on.waitForSelector('[data-daycard] .card');
  const card = await on.textContent('[data-daycard]');
  ok('true: πάτημα σε πινέζα → κάρτα με ώρα, πελάτη, «οδός, περιοχή», τίτλο, σημειώσεις πρόσβασης',
    /09:00/.test(card) && /Γ\. Παπαδόπουλος/.test(card) && /Αγ\. Παρασκευής 12, Χαλάνδρι/.test(card) && /Δουλειά 1/.test(card) && /κουδούνι 3/.test(card));
  await on.click('[data-daycard] [data-nav]');
  ok('true: πρώτα «Σίγουρα θες να πας στο Google Maps;»', await on.locator('#goAsk').isVisible() && await on.evaluate(() => window.__opened.length) === 0);
  await on.click('#goAskYes');
  const opened = await on.evaluate(() => window.__opened.at(-1));
  ok('true: «Πλοήγηση» → Google Maps με lat,lng', opened === 'https://www.google.com/maps/dir/?api=1&destination=38.021300,23.799800', opened);
  await on.click('.map-pin:has-text("2")');
  await on.click('[data-daycard] [data-nav]');
  ok('true: θέση κατά προσέγγιση → το λέει, με «Διόρθωσέ τη πρώτα»', await on.locator('#goAsk').isVisible() && await on.locator('#goAskApprox').isVisible() && await on.locator('#goAskFix').isVisible());
  await on.click('#goAskYes');
  ok('true: «Ναι, πάμε» → πλοήγηση στη θέση (lat,lng)', /destination=37\.865000,23\.754000$/.test(await on.evaluate(() => window.__opened.at(-1))));

  // ── διόρθωση με σταυρόνημα ──
  await on.click('.map-pin:has-text("1")');
  await on.click('[data-daycard] [data-fix]');
  await on.waitForSelector('#mapFix:not([hidden]) .maplibregl-canvas');
  ok('true: «Διόρθωση θέσης» → σταθερό σταυρόνημα στο κέντρο', await on.locator('#mapFix .crosshair').isVisible());
  await on.click('[data-fix-here]');
  await on.waitForFunction(() => /±45 μ\./.test(document.querySelector('[data-fix-msg]').textContent));
  ok('true: «Είμαι εδώ τώρα» με ακρίβεια > 30 μ. → πρόταση διόρθωσης με το σταυρόνημα',
    /Σύρε τον χάρτη/.test(await on.textContent('[data-fix-msg]')));
  ok('true: η θέση του τεχνικού ΔΕΝ αποθηκεύτηκε', (await loc(on, L1)).lat === 38.0213);
  const box = await on.locator('[data-fix-map]').boundingBox();
  await on.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await on.mouse.down();
  await on.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 + 40, {steps: 8}); await on.mouse.up();
  await on.click('[data-fix-save]');
  const after = await loc(on, L1);
  ok('true: «Αποθήκευση εδώ» → νέα θέση, confirmed, και το ΚΕΙΜΕΝΟ ίδιο',
    after.geo_status === 'confirmed' && (after.lat !== 38.0213 || after.lng !== 23.7998) && after.address_text === 'Αγ. Παρασκευής 12' && after.area === 'Χαλάνδρι',
    `${after.lat},${after.lng}`);
  ok('true: η θέση του κινητού δεν μπήκε ως θέση πελάτη', Math.abs(after.lat - 38.0215) > 1e-6 || Math.abs(after.lng - 23.7995) > 1e-6);

  // ── καρτέλα πελάτη: αναζήτηση την ώρα που γράφει ──
  await on.click('#navBack'); await on.waitForSelector('#s-start.on').catch(() => {});
  await on.evaluate(() => document.getElementById('clientsOpen').click()); await on.waitForSelector('#s-clients.on');
  await on.click(`[data-card="${C1}"]`); await on.waitForSelector('#s-client.on');
  ok('true: η καρτέλα δείχνει «Διευθύνσεις» (όχι τα παλιά πεδία)', await on.locator('#cLocs').isVisible() && await on.locator('#cAddress').isHidden());
  const geoBefore = on.geo.length;
  await on.click('#locAdd');
  await on.fill('#locNotes', 'Κωδικός πόρτας 4321');
  await on.type('#locAddress', 'Κύ', {delay: 30});
  await on.waitForTimeout(600);
  ok('true: κάτω από 3 χαρακτήρες, καμία αναζήτηση', on.geo.length === geoBefore);
  await on.type('#locAddress', 'πρου 7', {delay: 40});
  await on.waitForSelector('#locSug:not([hidden]) .sug');
  ok('true: μία αναζήτηση μετά το τελευταίο πλήκτρο (καθυστέρηση 400 ms)', on.geo.length === geoBefore + 1, `${on.geo.length - geoBefore}`);
  ok('true: αποτελέσματα «οδός αριθμός, περιοχή, ΤΚ»', (await on.innerText('#locSug .sug')).replace(/\s*\n\s*/g, ', ').trim() === 'Κύπρου 7, Χαλάνδρι, 15233', await on.innerText('#locSug .sug'));
  ok('true: στη function ΜΟΝΟ κείμενο (+ κέντρο)· ΠΟΤΕ οι σημειώσεις πρόσβασης',
    on.geo.every(g => Object.keys(g).every(k => k === 'q' || k === 'bias') && !/4321|Κωδικός/.test(JSON.stringify(g))), JSON.stringify(on.geo.at(-1)));
  await on.click('#locSug .sug');
  await on.click('#locSave');
  const saved = await on.evaluate(c => JSON.parse(localStorage.getItem('ergolav.locations')).find(l => l.client_id === c && /Κύπρου/.test(l.address_text)), C1);
  ok('true: επιλογή αποτελέσματος → lat/lng, περιοχή, ΤΚ, confirmed', saved?.geo_status === 'confirmed' && saved.lat === 38.0251 && saved.postal_code === '15233');

  // Νέα διεύθυνση χωρίς επιλογή, με 2 αποτελέσματα → needs_choice, χωρίς πινέζα.
  await on.click('#locAdd');
  await on.fill('#locLabel', 'Αποθήκη');
  await on.fill('#locAddress', 'Ερμού 5');
  await on.click('#locSave');
  await on.waitForFunction(() => JSON.parse(localStorage.getItem('ergolav.locations')).some(l => l.label === 'Αποθήκη' && l.geo_status !== 'none'));
  const nc = await on.evaluate(() => JSON.parse(localStorage.getItem('ergolav.locations')).find(l => l.label === 'Αποθήκη'));
  ok('true: αποθήκευση χωρίς επιλογή, 2+ αποτελέσματα → needs_choice ΧΩΡΙΣ πινέζα', nc.geo_status === 'needs_choice' && nc.lat === null && nc.lng === null);

  // Αλλαγή κειμένου σε επιβεβαιωμένη → ερώτηση, ποτέ αυτόματα.
  await on.click(`[data-loc="${L1}"] [data-a=edit]`);
  await on.fill('#locAddress', 'Αγ. Παρασκευής 14');
  await on.click('#locSave');
  ok('true: αλλαγή κειμένου σε επιβεβαιωμένη → «Να μετακινηθεί και η πινέζα;»', await on.locator('#locAsk').isVisible());
  await on.click('#locAskNo');
  const kept = await loc(on, L1);
  ok('true: «Όχι» → νέο κείμενο, η πινέζα μένει εκεί (confirmed)', kept.address_text === 'Αγ. Παρασκευής 14' && kept.lat === after.lat && kept.geo_status === 'confirmed');

  // ── χωρίς σήμα ──
  await on.context().setOffline(true);
  await on.evaluate(() => window.dispatchEvent(new Event('offline')));
  await openDay(on);
  await on.click('[data-dayview=map]');
  await on.waitForTimeout(500);
  ok('true: χωρίς σήμα → χωρίς χάρτη, με τη λίστα (καμία πινέζα, μήνυμα)', await on.locator('.map-pin').count() === 0
    && /θέλει σήμα|δεν φόρτωσε/.test(await on.textContent('#calDay')) && /Χωρίς θέση/.test(await on.textContent('#calDay')));
  await on.click('[data-dayview=list]');
  ok('true: χωρίς σήμα → η λίστα της μέρας κανονικά', await on.locator('#calDay .q-item').count() === 4);
  ok('true: χωρίς σφάλματα JavaScript', !on.errs.length, on.errs.join(' | '));
  await on.context().close();
} finally {
  await b.close();
}
const failed = results.filter(r => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? ' — απέτυχαν: ' + failed.map(r => r.name).join(' | ') : ''}`);
process.exitCode = failed.length ? 1 : 0;
