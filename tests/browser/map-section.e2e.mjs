// Ενότητα «Χάρτης» (MAP_ENABLED) σε πραγματικό browser. Tiles και Edge Function «geocode» τα απαντά το test (τα μετράει).
// Ελέγχει: κανένας χάρτης κάτω από zoom 10 · ερώτηση πόλης όταν λείπει · σημάδι συνεργείου μόνο με συνεργείο · φίλτρα ημέρας ·
// διόρθωση α → β → γ · 2+ αποτελέσματα χωρίς αυτόματη πινέζα · «Είμαι εδώ τώρα» μόνο σε κινητό · πραγματική αιτία λάθους.
// Εκτέλεση: PLAYWRIGHT_MODULE=… node tests/browser/run-all.mjs map-section
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = process.env.APP_URL || 'http://127.0.0.1:8087/';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
const results = [];
const ok = (name, cond, detail = '') => { results.push({name, pass: !!cond}); console.log(`${cond ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };

const TILE = /^https:\/\/tiles\.openfreemap\.org\/(?:t\/(\d+)\/)?/, GEO = /\/functions\/v1\/geocode$/;
const TILEJSON = JSON.stringify({tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14, vector_layers: []});
const ymd = ms => new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit'}).format(ms);
const NOW = Date.now(), DAY = 864e5, today = ymd(NOW), tomorrow = ymd(NOW + DAY);
const C = n => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${String(n).repeat(12)}`;
const Lid = n => `aaaaaaaa-1111-4111-8111-00000000000${n}`;
const quote = (no, o) => ({id: `bbbbbbbb-0000-4000-8000-${String(no).padStart(12, '0')}`, no, at: NOW - DAY, updated: NOW - DAY, title: 'Δουλειά ' + no,
  client: 'Πελάτης ' + no, rows: [{name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 18000}], sum: {mat: 18000, lab: 5000, net: 23000, vat: 5520, total: 28520},
  vatRate: 24, profile: {name: 'Νίκος', trade: 'Υδραυλικός', phone: '6912345678'}, scheduled_date: today, duration_days: 1, status: 'sent', ...o});
const seed = ({city = 'athens', shop = true} = {}) => ({
  'ergolav.profile': JSON.stringify({name: 'Νίκος', trade: 'Υδραυλικός', phone: '6912345678'}),
  'ergolav.clients': JSON.stringify([1, 2, 3].map(n => ({id: C(n), name: `Πελάτης ${n}`, address: 'Ολύμπου 15', area: '', created: NOW - 9 * DAY, updated: NOW - 9 * DAY}))),
  'ergolav.locations': JSON.stringify([
    {id: Lid(1), client_id: C(1), label: 'Σπίτι', address_text: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι', lat: 38.0213, lng: 23.7998, geo_status: 'confirmed', created: NOW - 9 * DAY, updated: NOW - 9 * DAY},
    {id: Lid(2), client_id: C(2), label: 'Σπίτι', address_text: 'Κηφισίας 210', area: 'Μαρούσι', lat: 38.0506, lng: 23.8055, geo_status: 'auto', created: NOW - 9 * DAY, updated: NOW - 9 * DAY},
    {id: Lid(3), client_id: C(3), label: 'Μαγαζί', address_text: 'Ολύμπου 15', area: '', geo_status: 'needs_choice', created: NOW - 9 * DAY, updated: NOW - 9 * DAY},
  ]),
  'ergolav.quotes': JSON.stringify([
    quote(1, {client_id: C(1), location_id: Lid(1), scheduled_time: '13:00'}),
    quote(2, {client_id: C(2), location_id: Lid(2), scheduled_time: '09:00'}),
    quote(3, {client_id: C(3), location_id: Lid(3), scheduled_time: '11:00'}),
    quote(4, {client_id: C(1), location_id: Lid(1), scheduled_date: tomorrow, scheduled_time: '10:00'}),
    quote(5, {client_id: C(2), location_id: Lid(2), scheduled_date: today, status: 'lost'}),
  ]),
  'ergolav.quoteNo': '5',
  'ergolav.workArea': JSON.stringify(city ? {'': {city, shop: shop ? {address: 'Κύπρου 7', area: 'Χαλάνδρι', lat: 38.0251, lng: 23.8012} : null}} : {}),
});
// «Ολύμπου 15»: πολλές περιοχές (Αθήνα, Καλλιθέα, Θεσσαλονίκη)· «Άγνωστη»: τίποτα.
const OLYMPOU = [{label: 'Ολύμπου 15, Θεσσαλονίκη, 54631', street: 'Ολύμπου', housenumber: '15', area: 'Θεσσαλονίκη', postal_code: '54631', lat: 40.6378, lng: 22.9405},
  {label: 'Ολύμπου 15, Κυψέλη, 11361', street: 'Ολύμπου', housenumber: '15', area: 'Κυψέλη', postal_code: '11361', lat: 38.0010, lng: 23.7390},
  {label: 'Ολύμπου 15, Καλλιθέα, 17671', street: 'Ολύμπου', housenumber: '15', area: 'Καλλιθέα', postal_code: '17671', lat: 37.9560, lng: 23.7020}];

async function device({mobile = true, geo = 'ok', ...s} = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, ...(mobile && {isMobile: true, hasTouch: true}),
    permissions: ['geolocation'], geolocation: {latitude: 38.0215, longitude: 23.7995, accuracy: 45}});
  const p = await ctx.newPage();
  Object.assign(p, {errs: [], zooms: [], geo: []});
  p.on('pageerror', e => p.errs.push(e.message));
  await p.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await p.route(TILE, r => { const z = TILE.exec(r.request().url())[1]; if(z) p.zooms.push(+z + 1); return r.fulfill({status: 200, headers: {'access-control-allow-origin': '*'}, contentType: 'application/json', body: /\/planet$/.test(r.request().url()) ? TILEJSON : ''}); });
  await p.route(GEO, r => {
    const body = JSON.parse(r.request().postData() || '{}');
    p.geo.push(body);
    if(geo === 'down') return r.abort('failed');                        // όπως το 404 χωρίς CORS: ο browser κόβει το αίτημα
    const list = /ολυμπου|ολύμπου/i.test(body.q) ? OLYMPOU : [];
    return r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({results: list, approx: false})});
  });
  await p.route('**/src/config.js', async r => {
    const res = await r.fetch();
    let src = await res.text();
    for(const [k, v] of Object.entries({AUTH_ENABLED: false, DEMO_MODE: false, CLIENTS_ENABLED: true, SIGNATURE_ENABLED: true, MAP_ENABLED: true}))
      src = src.replace(new RegExp(`export const ${k} = (true|false)`), `export const ${k} = ${v}`);
    return r.fulfill({response: res, body: src});
  });
  await p.route('**/src/app.js', async r => {
    const res = await r.fetch();
    return r.fulfill({response: res, body: (await res.text()).replace('const db = await authUi?.db?.();\n    if(!db) return null;', 'return {url: CONFIG.SUPABASE_URL, anonKey: "test", token: "test-jwt"};')});
  });
  await p.addInitScript(sd => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    window.__opened = []; window.open = url => { window.__opened.push(url); return null; };
    if(!sessionStorage.getItem('seeded')){ for(const [k, v] of Object.entries(sd)) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); }
  }, seed(s));
  await p.goto(BASE); await p.waitForSelector('#s-start.on');
  return p;
}
const loc = (p, id) => p.evaluate(id => JSON.parse(localStorage.getItem('ergolav.locations')).find(l => l.id === id), id);
const openMap = async p => { await p.click('#mapOpen'); await p.waitForSelector('#s-map.on'); };
const pins = p => p.$$eval('.map-pin', e => e.map(x => x.textContent.trim()).sort());

try {
  // ── με πόλη και συνεργείο ──
  const m = await device();
  ok('κουμπί «🗺️ Χάρτης» στην αρχική, δίπλα στα άλλα', await m.locator('#mapOpen').isVisible() && await m.locator('#startGrid #mapOpen').count() === 1);
  await openMap(m); await m.click('#mapMore summary');
  await m.waitForSelector('.map-pin', {timeout: 15000});
  ok('δεν ρωτά πόλη όταν υπάρχει', await m.locator('#cityAsk').isHidden());
  ok('«Σήμερα»: μόνο οι σημερινές (όχι οι «Χάθηκε»), αριθμημένες με τη σειρά ώρας', JSON.stringify(await pins(m)) === JSON.stringify(['1', '3']),
    JSON.stringify(await pins(m)));
  ok('«Σήμερα»: η δουλειά χωρίς θέση στο «Χωρίς θέση (1)»', /Χωρίς θέση \(1\)/.test(await m.textContent('#mapNoPlace')) && /2\./.test(await m.textContent('#mapNoPlace')));
  ok('σημάδι συνεργείου (δεν μετράει στις πινέζες)', await m.locator('.map-shop').count() === 1 && (await pins(m)).length === 2);
  ok('κανένα tile κάτω από zoom 10 (ποτέ όλη η Ελλάδα)', m.zooms.length > 0 && Math.min(...m.zooms) >= 10, `zoom ${Math.min(...m.zooms)}–${Math.max(...m.zooms)}`);
  await m.click('[data-range=tomorrow]'); await m.waitForTimeout(800);
  ok('«Αύριο»: μόνο η αυριανή', JSON.stringify(await pins(m)) === JSON.stringify(['1']) && /1 δουλειά/.test(await m.textContent('#mapSummary')));
  await m.click('[data-range=week]'); await m.waitForTimeout(800);
  ok('«Αυτή την εβδομάδα»: σήμερα και αύριο (αν είναι στην ίδια εβδομάδα), μία φορά η καθεμία',
    /δουλει/.test(await m.textContent('#mapSummary')) && (await pins(m)).length >= 2);
  await m.fill('#mapDay', tomorrow); await m.dispatchEvent('#mapDay', 'change'); await m.waitForTimeout(800);
  ok('«Επιλογή ημέρας»: η μέρα που διάλεξε', JSON.stringify(await pins(m)) === JSON.stringify(['1']));
  await m.click('[data-show=clients]'); await m.waitForTimeout(800);
  ok('«Όλοι οι πελάτες»: κουκίδες χωρίς αριθμό (γεμάτη = επιβεβαιωμένη, αχνή = αυτόματη)', await m.locator('.map-dot').count() === 2
    && await m.locator('.map-dot.faint').count() === 1 && await m.locator('.map-pin').count() === 0);
  ok('«Όλοι οι πελάτες»: όποιος δεν έχει θέση στο «Χωρίς θέση (1)»', /Χωρίς θέση \(1\)/.test(await m.textContent('#mapNoPlace')));
  await m.click('[data-show=jobs]'); await m.click('[data-range=today]'); await m.waitForTimeout(800);
  await m.click('.map-pin:has-text("1")');
  const card = await m.textContent('#mapGuide') + await m.textContent('#mapSteps') + await m.textContent('#mapCard');
  ok('κάρτα πινέζας: ώρα, πελάτης, δουλειά, [Πλοήγηση] [Διόρθωση θέσης] [Άνοιγμα πελάτη]', /09:00/.test(card) && /Πελάτης 2/.test(card)
    && /Δουλειά 2/.test(card) && /Πλοήγηση/.test(card) && /Διόρθωση θέσης/.test(card) && /Άνοιγμα πελάτη/.test(card));
  await m.click('#mapGo');
  ok('πλοήγηση σε «κατά προσέγγιση» → πρώτα ερώτηση', await m.locator('#navAsk').isVisible());
  await m.click('#navAskGo');
  ok('«Πάμε έτσι» → Google Maps με lat,lng', /destination=38\.050600,23\.805500$/.test(await m.evaluate(() => window.__opened.at(-1))));

  // ── διόρθωση α → β → γ ──
  await m.click('#mapBot'); await m.waitForTimeout(1000);      // πάλι όλες οι δουλειές
  await m.click('.map-pin:has-text("3")'); await m.click('#mapCard [data-c=fix]');
  await m.waitForSelector('#mapFix:not([hidden]) .maplibregl-canvas');
  ok('α) με θέση: ανοίγει στη θέση του πελάτη, zoom 17', await m.getAttribute('#mapFix', 'data-from') === 'a' && m.zooms.at(-1) >= 15, `zoom ${m.zooms.at(-1)}`);
  ok('«Είμαι εδώ τώρα» φαίνεται σε κινητό', await m.locator('[data-fix-here]').isVisible());
  await m.click('[data-fix-cancel]');
  await m.click('#mapNoPlace [data-np]');                      // η needs_choice «Ολύμπου 15»
  await m.waitForSelector('#mapFix:not([hidden]) [data-fix-results] .sug');
  await m.waitForTimeout(300);
  const labels = await m.$$eval('[data-fix-results] .sug', e => e.map(x => x.textContent));
  ok('β) χωρίς θέση: το πρώτο αποτέλεσμα (το πιο κοντινό στην πόλη), zoom 17', await m.getAttribute('#mapFix', 'data-from') === 'b' && /Κυψέλη/.test(labels[0]),
    labels.join(' | '));
  ok('η αναζήτηση «Ολύμπου 15» επιστρέφει αποτελέσματα με περιοχή, κοντινότερα πρώτα', labels.length === 3 && labels.every(l => /, [^,]+, \d{5}$/.test(l))
    && /Θεσσαλονίκη/.test(labels[2]));
  const msg2 = await m.textContent('[data-fix-msg]'), l3 = await loc(m, Lid(3));
  ok('2+ αποτελέσματα: μήνυμα να διαλέξει, και ΚΑΜΙΑ πινέζα αυτόματα', /Διάλεξε τη σωστή/.test(msg2) && l3.geo_status === 'needs_choice' && l3.lat == null,
    `${msg2} | ${l3.geo_status} ${l3.lat}`);
  ok('το κουτί αναζήτησης έχει ήδη τη διεύθυνση του πελάτη', await m.inputValue('[data-fix-q]') === 'Ολύμπου 15');
  await m.click('[data-fix-results] .sug:has-text("Κυψέλη")');
  await m.click('[data-fix-save]');
  const saved = await loc(m, Lid(3));
  ok('επιλογή + «Αποθήκευση εδώ» → confirmed, και το κείμενο ΙΔΙΟ', saved.geo_status === 'confirmed' && saved.address_text === 'Ολύμπου 15' && saved.area === 'Κυψέλη');
  ok('χωρίς σφάλματα JavaScript', !m.errs.length, m.errs.join(' | '));
  await m.context().close();

  // ── χωρίς πόλη, χωρίς συνεργείο, υπολογιστής, υπηρεσία που δεν απαντά ──
  const d = await device({city: null, shop: false, mobile: false, geo: 'down'});
  await openMap(d); await d.evaluate(() => { document.getElementById('mapMore').open = true; });
  ok('χωρίς πόλη → «Σε ποια πόλη δουλεύεις;»', await d.locator('#cityAsk').isVisible() && /Σε ποια πόλη δουλεύεις;/.test(await d.textContent('#cityAsk')));
  ok('μέχρι να απαντήσει, ο χάρτης είναι στην Αθήνα', /Αθήνα/.test(await d.textContent('#mapCityName')));
  await d.waitForSelector('.map-pin', {timeout: 15000});
  ok('χωρίς συνεργείο: κανένα σημάδι', await d.locator('.map-shop').count() === 0);
  await d.fill('#caInput', 'θεσσαλ');
  await d.click('#caList [data-city=thessaloniki]');
  await d.waitForTimeout(800);
  ok('διάλεξε πόλη → ο χάρτης πάει εκεί', await d.locator('#cityAsk').isHidden() && /Θεσσαλονίκη/.test(await d.textContent('#mapCityName')));
  ok('κανένα tile κάτω από zoom 10', Math.min(...d.zooms) >= 10, `zoom ${Math.min(...d.zooms)}`);
  await d.click('[data-show=clients]'); await d.waitForTimeout(500);
  await d.click('#mapNoPlace [data-np]');
  await d.waitForSelector('#mapFix:not([hidden]) .maplibregl-canvas');
  await d.waitForFunction(() => document.querySelector('[data-fix-msg]').textContent.length > 0, null, {timeout: 5000}).catch(() => {});
  ok('γ) χωρίς θέση και χωρίς αποτέλεσμα: στην πόλη του τεχνικού', await d.getAttribute('#mapFix', 'data-from') === 'c');
  ok('υπηρεσία που δεν απαντά (με σύνδεση) → «Η υπηρεσία δεν απαντά, δοκίμασε ξανά» (όχι «θέλει σήμα»)',
    /Η υπηρεσία δεν απαντά, δοκίμασε ξανά/.test(await d.textContent('[data-fix-msg]')), await d.textContent('[data-fix-msg]'));
  ok('«Είμαι εδώ τώρα» ΔΕΝ φαίνεται σε υπολογιστή', await d.locator('[data-fix-here]').isHidden());
  await d.click('[data-fix-cancel]');
  // χωρίς σύνδεση: λίστα με πλοήγηση, χωρίς χάρτη
  await d.click('[data-show=jobs]');
  await d.context().setOffline(true); await d.evaluate(() => window.dispatchEvent(new Event('offline')));
  await d.click('[data-range=today]'); await d.waitForTimeout(500);
  ok('χωρίς σύνδεση: λίστα δουλειών με «Πλοήγηση», χωρίς χάρτη', await d.locator('#mapArea').isHidden()
    && await d.locator('#mapOffline [data-off]').count() === 2 && /Χωρίς σύνδεση/.test(await d.textContent('#mapOffline')));
  await d.click('#mapOffline [data-off]');
  if(await d.locator('#navAsk').isVisible()) await d.click('#navAskGo'); else await d.click('#goAskYes');      // κατά προσέγγιση: πρώτα η ερώτηση
  ok('χωρίς σύνδεση: η πλοήγηση δουλεύει', /google\.com\/maps\/dir/.test(await d.evaluate(() => window.__opened.at(-1) || '')));
  ok('χωρίς σφάλματα JavaScript', !d.errs.length, d.errs.join(' | '));
  await d.context().close();
} finally {
  await b.close();
}
const failed = results.filter(r => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? ' — απέτυχαν: ' + failed.map(r => r.name).join(' | ') : ''}`);
process.exitCode = failed.length ? 1 : 0;
