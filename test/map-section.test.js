// Ενότητα «Χάρτης», πόλη/συνεργείο, όρια χαρτών, διόρθωση α → β → γ, «Είμαι εδώ τώρα» μόνο σε κινητό, αναζήτηση με την
// πραγματική αιτία λάθους. (Η συμπεριφορά στον browser: tests/browser/map-section.e2e.mjs.)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let data;
beforeEach(() => {
  data = {};
  globalThis.localStorage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; },
    key: i => Object.keys(data)[i] ?? null, get length(){ return Object.keys(data).length; }};
});
const S = await import('../src/map-section.js');
const D = await import('../src/day-map.js');
const CI = await import('../src/cities.js');
const W = await import('../src/work-area.js');
const G = await import('../src/geocode.js');
const MU = await import('../src/map-ui.js');
const GF = await import('../supabase/functions/geocode/handler.ts');
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const ATH = CI.cityById('athens'), THESS = CI.cityById('thessaloniki');
const q = (no, o = {}) => ({id: `bbbbbbbb-0000-4000-8000-${String(no).padStart(12, '0')}`, no, client: `Πελάτης ${no}`, status: 'sent', duration_days: 1, ...o});

test('κανένας χάρτης κάτω από zoom 10 ή σε όλη την Ελλάδα: minZoom 10, όρια Ελλάδας, κάθε πόλη ≥ 10', () => {
  assert.equal(CI.MIN_ZOOM, 10);
  const o = MU.mapOptions();
  assert.equal(o.minZoom, 10);
  assert.deepEqual(o.maxBounds, [[34.6, 19.2], [41.9, 29.9]]);
  for(const c of CI.CITIES){
    assert.ok(c.zoom >= 10 && c.zoom <= 14, c.name);
    assert.ok(c.lat > 34.6 && c.lat < 41.9 && c.lng > 19.2 && c.lng < 29.9, c.name);
  }
  assert.equal(ATH.zoom, 11);
  // Καμία παλιά προβολή «όλη η Ελλάδα» (zoom 7) πουθενά.
  const ui = read('src/map-ui.js');
  assert.doesNotMatch(ui, /zoom: 7|GREECE = \{/);
  assert.match(ui, /zoom: gl\(Math\.max\(MIN_ZOOM, zoom\)\)/);
  // Ανοίγει όσο πιο κοντά χωράνε ΟΛΕΣ οι πινέζες· χωρίς πινέζες, ή αν θα φαινόταν η μισή Ελλάδα, στην πόλη (null).
  assert.equal(D.openZoom(0, 15), null);
  assert.equal(D.openZoom(2, 14), 14);
  assert.equal(D.openZoom(2, 10.4), 10.4, 'πιο μακριά από την πόλη, αν έτσι χωράνε όλες');
  assert.equal(D.openZoom(2, 8), null);
  assert.equal(D.openZoom(3, 19), 17); assert.equal(D.openZoom(1, 19), 15);
  // Η βάση μπαίνει στην εικόνα μόνο αν δεν απομακρύνει τον χάρτη από τις δουλειές.
  assert.equal(D.keepBase(13, 12.6), true); assert.equal(D.keepBase(13, 11), false); assert.equal(D.keepBase(9.2, 8.8), false);
});

test('πόλη και συνεργείο: πόλη υποχρεωτική (στο προφίλ), χωρίς πόλη → Αθήνα και ερώτηση· συνεργείο μόνο σημάδι', () => {
  assert.equal(W.hasCity(), false);
  assert.equal(W.reference().id, 'athens', 'χωρίς πόλη: Αθήνα (Σύνταγμα)');
  assert.equal(W.setCity('δεν-υπάρχει'), false);
  assert.equal(W.setCity('thessaloniki'), true);
  assert.equal(W.reference().name, 'Θεσσαλονίκη');
  assert.equal(W.setShop({address: 'Τσιμισκή 10', area: 'Κέντρο', lat: 40.633, lng: 22.944}), true);
  assert.deepEqual(W.getWorkArea().shop, {address: 'Τσιμισκή 10', area: 'Κέντρο', lat: 40.633, lng: 22.944});
  assert.equal(W.setShop({address: '', area: '', lat: 40.6, lng: 22.9, kind: 'home', x: 1}), true);
  assert.deepEqual(W.getWorkArea().shop, {address: '', area: '', lat: 40.6, lng: 22.9, kind: 'home'}, 'βάση από τον χάρτη, χωρίς διεύθυνση');
  assert.equal(W.setShop({address: 'Παρίσι', lat: 48.85, lng: 2.35}), false, 'μόνο Ελλάδα');
  assert.equal(W.setShop(null), true);
  assert.equal(W.getWorkArea().shop, null);
  // Ανά λογαριασμό.
  W.setViewer(() => 'B');
  assert.equal(W.hasCity(), false);
  W.setViewer(null);
  // Η πόλη ζητιέται στο άνοιγμα του Χάρτη αν λείπει, και είναι υποχρεωτική στο προφίλ.
  assert.match(read('src/map-section.js'), /if\(!hasCity\(\)\) askCity\(render\);/);
  assert.match(read('src/app.js'), /if\(MAP_ENABLED && !pfCity\)\{ \$\('pfError'\)\.hidden = false; \$\('pfError'\)\.textContent = 'Διάλεξε την πόλη όπου δουλεύεις\.'/);
  const html = read('index.html');
  assert.match(html, /<b>Σε ποια πόλη δουλεύεις;<\/b>/);
  assert.match(html, /Άφησέ το κενό αν δουλεύεις χωρίς μαγαζί\./);
  // Το σημάδι του συνεργείου μόνο αν υπάρχει· δεν μετράει στις πινέζες, δεν αλλάζει το κέντρο.
  const ui = read('src/map-ui.js');
  assert.match(ui, /if\(shop\)\{\s*const name = shop\.kind === 'home'/);
  assert.match(ui, /pts = \[\.\.\.pins, \.\.\.dots\]\.map/, 'το zoom από τις πινέζες, όχι από τη βάση');
});

test('πόλεις: αναζήτηση χωρίς τόνους/κεφαλαία, και με άλλη ονομασία', () => {
  assert.equal(CI.findCities('θεσσαλ')[0].id, 'thessaloniki');
  assert.equal(CI.findCities('ΗΡΑΚΛΕΙΟ')[0].id, 'heraklion');
  assert.equal(CI.findCities('λαρισσα')[0].id, 'larisa');
  assert.equal(CI.findCities('Κεφαλονιά')[0].id, 'argostoli');
  assert.equal(CI.findCities('αττικη')[0].id, 'athens');
  assert.ok(CI.findCities('').length > 0);
});

test('η διόρθωση θέσης ανοίγει με τη σειρά α → β → γ (ποτέ σε όλη την Ελλάδα)', () => {
  const pinned = {geo_status: 'confirmed', lat: 38.0213, lng: 23.7998}, auto = {geo_status: 'auto', lat: 38.05, lng: 23.80};
  const first = {lat: 37.98, lng: 23.73, label: 'Ολύμπου 15, Αθήνα'};
  assert.deepEqual(D.fixStart({loc: pinned, first, city: ATH}), {lat: 38.0213, lng: 23.7998, zoom: 17, from: 'a'});
  assert.equal(D.fixStart({loc: auto, first, city: ATH}).from, 'a');
  assert.deepEqual(D.fixStart({loc: {geo_status: 'needs_choice', lat: null}, first, city: ATH}), {lat: 37.98, lng: 23.73, zoom: 17, from: 'b'});
  assert.deepEqual(D.fixStart({loc: {geo_status: 'none'}, city: THESS}), {lat: THESS.lat, lng: THESS.lng, zoom: 12, from: 'c'});
  assert.deepEqual(D.fixStart({loc: null, city: ATH}), {lat: ATH.lat, lng: ATH.lng, zoom: 11, from: 'c'});
  // Η υλοποίηση: πρώτα α ή γ, και το β όταν έρθει η πρώτη απάντηση της αναζήτησης (αν ο τεχνικός δεν έσυρε τον χάρτη).
  const ui = read('src/map-ui.js');
  assert.match(ui, /const start = fixStart\(\{loc, city\}\);/);
  assert.match(ui, /if\(!firstDone && list\.length && !touched\)\{\s*const b = fixStart\(\{first: list\[0\], city\}\);/);
});

test('2+ αποτελέσματα: δεν διαλέγουμε μόνοι μας — λίστα, και καμία πινέζα χωρίς «Αποθήκευση εδώ»', () => {
  const ui = read('src/map-ui.js');
  assert.match(ui, /if\(list\.length > 1\) msg\('Βρέθηκαν πολλές διευθύνσεις με αυτό το όνομα\. Διάλεξε τη σωστή\.'\);/);
  // Η μόνη αποθήκευση στη διόρθωση είναι το κουμπί.
  const code = ui.split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n');
  assert.equal([...code.matchAll(/onSave\(\{/g)].length, 1);
  assert.match(ui, /\$\('\[data-fix-save\]'\)\.onclick = \(\) => \{\s*const ctr = map\.getCenter\(\)/);
});

test('«Είμαι εδώ τώρα» ΜΟΝΟ σε κινητό: όχι σε υπολογιστή (ποντίκι), όχι χωρίς τοποθεσία', () => {
  const env = ({touch = 0, coarse = false, fine = true, geo = true}) => ({navigator: {maxTouchPoints: touch, geolocation: geo ? {} : undefined},
    matchMedia: q => ({matches: q === '(pointer: coarse)' ? coarse : q === '(any-pointer: fine)' ? fine : false})});
  assert.equal(D.canLocateHere(env({})), false, 'υπολογιστής');
  assert.equal(D.canLocateHere(env({touch: 10, coarse: false, fine: true})), false, 'laptop με οθόνη αφής και ποντίκι');
  assert.equal(D.canLocateHere(env({touch: 5, coarse: true, fine: false})), true, 'κινητό');
  assert.equal(D.canLocateHere(env({touch: 5, coarse: true, fine: false, geo: false})), false);
  assert.match(read('src/map-ui.js'), /\$\('\[data-fix-here\]'\)\.hidden = !canLocateHere\(env\);/);
});

test('φίλτρα ημέρας σε ώρα Ελλάδας: Σήμερα, Αύριο, Αυτή την εβδομάδα (Δευ–Κυρ), Επιλογή ημέρας', () => {
  // Σάββατο 19/12/2026 23:30 Ελλάδας = 21:30 UTC.
  const NOW = Date.UTC(2026, 11, 19, 21, 30);
  assert.deepEqual(S.rangeFor('today', NOW), {from: '2026-12-19', to: '2026-12-19'});
  assert.deepEqual(S.rangeFor('tomorrow', NOW), {from: '2026-12-20', to: '2026-12-20'});
  assert.deepEqual(S.rangeFor('week', NOW), {from: '2026-12-14', to: '2026-12-20'});
  assert.deepEqual(S.rangeFor('day', NOW, '2027-01-05'), {from: '2027-01-05', to: '2027-01-05'});
  assert.deepEqual(S.rangeFor('day', NOW, 'σκουπίδια'), {from: '2026-12-19', to: '2026-12-19'});
  // 22:30 UTC της 19ης = 00:30 της 20ής στην Ελλάδα (ενώ σε UTC είναι ακόμα 19): «Σήμερα» = 20.
  assert.deepEqual(S.rangeFor('today', Date.UTC(2026, 11, 19, 22, 30)), {from: '2026-12-20', to: '2026-12-20'});
  const quotes = [
    q(1, {scheduled_date: '2026-12-19', scheduled_time: '13:00'}),
    q(2, {scheduled_date: '2026-12-19', scheduled_time: '08:30'}),
    q(3, {scheduled_date: '2026-12-20', scheduled_time: '09:00'}),
    q(4, {scheduled_date: '2026-12-19', status: 'lost'}),
    q(5, {scheduled_date: '2026-12-17', duration_days: 3}),                    // 17, 18, 19
    q(6, {scheduled_date: '2026-12-21'}),                                       // επόμενη εβδομάδα
    q(7, {scheduled_date: null}),
  ];
  const nos = r => S.jobsIn(quotes, r).map(x => x.q.no);
  assert.deepEqual(nos(S.rangeFor('today', NOW)), [2, 1, 5], 'με τη σειρά ώρας, οι πολυήμερες κι αυτές, όχι οι «Χάθηκε»');
  assert.deepEqual(nos(S.rangeFor('tomorrow', NOW)), [3]);
  assert.deepEqual(nos(S.rangeFor('week', NOW)), [5, 2, 1, 3], 'μία φορά η καθεμία, με σειρά μέρας');
});

test('πινέζες: δουλειές αριθμημένες 1, 2, 3 (χωρίς θέση → λίστα)· όλοι οι πελάτες: κουκίδες χωρίς αριθμό', () => {
  const L = {l1: {id: 'l1', client_id: 'c1', geo_status: 'confirmed', lat: 38, lng: 23.8, address_text: 'Α 1', area: 'Χ'},
    l2: {id: 'l2', client_id: 'c2', geo_status: 'auto', lat: 38.1, lng: 23.7, address_text: 'Β 2', area: ''},
    l3: {id: 'l3', client_id: 'c3', geo_status: 'needs_choice', lat: null, lng: null, address_text: 'Ολύμπου 15', area: ''}};
  const deps = {getLocation: id => L[id] ?? null, locationsOf: c => Object.values(L).filter(l => l.client_id === c)};
  const jobs = [{q: q(1, {location_id: 'l1', scheduled_date: 'd', scheduled_time: '09:00'}), day: 'd'}, {q: q(2, {location_id: 'l3'}), day: 'd'},
    {q: q(3, {client_id: 'c2'}), day: 'd'}, {q: q(4), day: 'd'}];
  const p = S.jobsPlan(jobs, deps);
  assert.deepEqual(p.pins.map(i => [i.n, i.q.no, i.faint, i.time]), [[1, 1, false, '09:00'], [3, 3, true, '']]);
  assert.deepEqual(p.noPlace.map(i => i.n), [2, 4], '«Χωρίς θέση (2)»');
  const c = S.clientsPlan([{id: 'c1', name: 'Α'}, {id: 'c2', name: 'Β'}, {id: 'c3', name: 'Γ'}, {id: 'c4', name: 'Δ', address: 'Οδός 1'}], deps.locationsOf);
  assert.deepEqual(c.dots.map(d => [d.name, d.faint, 'n' in d]), [['Α', false, false], ['Β', true, false]]);
  assert.deepEqual(c.noPlace.map(i => [i.name, i.loc?.id ?? null]), [['Γ', 'l3'], ['Δ', null]]);
});

test('αναζήτηση: η ΠΡΑΓΜΑΤΙΚΗ αιτία λάθους (όχι «θέλει σήμα» με σύνδεση)', async () => {
  assert.equal(G.messageFor('not_found'), 'Δεν βρέθηκε η διεύθυνση.');
  assert.equal(G.messageFor('unavailable'), 'Η υπηρεσία δεν απαντά, δοκίμασε ξανά.');
  assert.equal(G.messageFor('offline'), 'Χωρίς σύνδεση.');
  const session = async () => ({url: 'https://x.supabase.co', anonKey: 'a', token: 't'});
  const fails = online => G.createGeocoder({session, online: () => online, fetchImpl: async () => { throw new TypeError('Failed to fetch'); }});
  // Το fetch απέτυχε (π.χ. CORS σε function που δεν έχει γίνει deploy) ΕΝΩ υπάρχει σύνδεση → «η υπηρεσία δεν απαντά».
  await assert.rejects(fails(true).search('Ολύμπου 15'), {message: 'unavailable'});
  await assert.rejects(fails(false).search('Ολύμπου 15'), {message: 'offline'});
  const status = code => G.createGeocoder({session, fetchImpl: async () => new Response('{"code":"NOT_FOUND"}', {status: code})});
  for(const code of [404, 500, 502, 503]) await assert.rejects(status(code).search('Ολύμπου 15'), {message: 'unavailable'}, String(code));
  await assert.rejects(status(429).search('Ολύμπου 15'), {message: 'too_many'});
  // Κανένα αποτέλεσμα → «Δεν βρέθηκε η διεύθυνση».
  const errs = [], empty = G.createGeocoder({session, fetchImpl: async () => new Response('{"results":[]}', {status: 200})});
  const pending = [];
  const ta = G.typeahead({geocoder: empty, onResults(){}, onError: c => errs.push(c), timers: {set: f => { pending.push(f); return 1; }, clear(){}}});
  ta.input('Ολύμπου 999'); await pending[0](); assert.deepEqual(errs, ['not_found']);
  assert.doesNotMatch(read('src/map-ui.js'), /Η αναζήτηση θέλει σήμα/);
});

test('η αναζήτηση «Ολύμπου 15» επιστρέφει αποτελέσματα με περιοχή, πιο κοντά στην πόλη πρώτα', async () => {
  // Απάντηση του παρόχου (Geoapify, format=json) με την ίδια οδό σε πολλές περιοχές.
  const geo = (o) => ({country_code: 'gr', street: 'Ολύμπου', housenumber: '15', ...o});
  const provider = [geo({city: 'Θεσσαλονίκη', suburb: 'Κέντρο', postcode: '546 31', lat: 40.6378, lon: 22.9405}),
    geo({suburb: 'Κυψέλη', city: 'Αθήνα', postcode: '113 61', lat: 38.0010, lon: 23.7390}),
    geo({district: 'Καλλιθέα', city: 'Δήμος Καλλιθέας', postcode: '176 71', lat: 37.9560, lon: 23.7020}),
    geo({city: 'Κατερίνη', postcode: '601 00', lat: 40.2700, lon: 22.5050})];
  const admin = {auth: {getUser: async () => ({data: {user: {id: 'u'}}, error: null})}, rpc: async () => ({data: true, error: null}),
    from: () => { const c = {select: () => c, eq: () => c, gt: () => c, maybeSingle: async () => ({data: null}), upsert: async () => ({error: null})}; return c; }};
  const res = await GF.handle(new Request('https://x/functions/v1/geocode', {method: 'POST', headers: {Authorization: 'Bearer t', 'Content-Type': 'application/json', Origin: 'https://ergolav.app'},
    body: JSON.stringify({q: 'Ολύμπου 15'})}), {admin, apiKey: 'k', fetch: async () => new Response(JSON.stringify({results: provider}), {status: 200})});
  const body = await res.json();
  assert.equal(body.results.length, 4);
  for(const r of body.results) assert.ok(r.area, `περιοχή για ${r.label}`);
  assert.deepEqual(body.results.map(r => r.area), ['Κέντρο', 'Κυψέλη', 'Καλλιθέα', 'Κατερίνη']);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://ergolav.app');
  // Στην εφαρμογή: σειρά απόστασης από την πόλη του τεχνικού (Αθήνα).
  const sorted = G.byDistance(body.results, ATH);
  assert.deepEqual(sorted.map(r => r.area), ['Κυψέλη', 'Καλλιθέα', 'Κατερίνη', 'Κέντρο']);
  assert.deepEqual(G.byDistance(body.results, THESS).map(r => r.area)[0], 'Κέντρο');
});

test('CORS της function: ergolav.app και localhost, με content-type (αλλιώς ο browser κόβει το αίτημα)', () => {
  for(const o of ['https://ergolav.app', 'http://localhost:8087', 'http://127.0.0.1:8087']) assert.ok(GF.ALLOWED_ORIGINS.includes(o), o);
  const h = GF.corsHeaders('https://ergolav.app');
  assert.match(h['Access-Control-Allow-Headers'], /content-type/);
  assert.match(h['Access-Control-Allow-Headers'], /authorization/);
  assert.match(h['Access-Control-Allow-Headers'], /apikey/);
  assert.equal(GF.corsHeaders('https://evil.example')['Access-Control-Allow-Origin'], undefined);
  assert.match(GF.USER_AGENT, /^ergolav-geocode\//);
});

test('ενότητα «Χάρτης»: κουμπί στην αρχική (μόνο με το flag), φίλτρα, κάρτα με Πλοήγηση/Διόρθωση/Άνοιγμα πελάτη, χωρίς σύνδεση λίστα', () => {
  const html = read('index.html'), sec = read('src/map-section.js');
  assert.match(html, /<div class="alt" id="mapOpenRow" hidden><button class="ghost" id="mapOpen" type="button">🗺️ Χάρτης<\/button><\/div>/);
  assert.ok(html.indexOf('id="mapOpenRow"') > html.indexOf('id="startGrid"') && html.indexOf('id="mapOpenRow"') < html.indexOf('id="productCatalogRow"'));
  for(const t of ['>Σήμερα<', '>Αύριο<', '>Εβδομάδα<', '>Μέρα<', 'aria-label="Επιλογή ημέρας"', '>Δουλειές<', '>Όλοι οι πελάτες<']) assert.ok(html.includes(t), t);
  for(const t of ['🧭 Πλοήγηση', 'Διόρθωση θέσης', 'Άνοιγμα πελάτη', 'Χωρίς θέση (${noPlace.length})']) assert.ok(sec.includes(t), t);
  assert.match(sec, /Χωρίς σύνδεση: ο χάρτης θέλει ίντερνετ\. Η πλοήγηση δουλεύει κανονικά\./);
  assert.match(html, /\.demo-basic #mapOpenRow,\.demo-basic #s-map,\.demo-basic #cityAsk,\.demo-basic #pfAreaWrap,/);
  // Χωρίς Waze και χωρίς «Σήμερα» στην αρχική.
  assert.doesNotMatch(html + sec + read('src/map-ui.js'), /waze|todayBox/i);
  // Οι θέσεις και η πόλη δεν μπαίνουν σε στατιστικά ή στο «Τι χρεώνουν οι άλλοι».
  for(const f of ['src/statistics.js', 'src/market-prices.js']) assert.doesNotMatch(read(f), /work-area|workArea|location/i, f);
});
