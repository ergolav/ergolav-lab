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
  // Ο χάρτης της μέρας ανοίγει από ψηλά: τα χωράει όλα, ποτέ πιο κοντά από γειτονιά, ποτέ η μισή Ελλάδα (null).
  assert.equal(D.openZoom(0, 15), null); assert.equal(D.openZoom(3, 12.3), 12.3); assert.equal(D.openZoom(2, 9), 9, 'Κηφισιά και Γλυφάδα μαζί');
  assert.equal(D.openZoom(3, 19), 15); assert.equal(D.openZoom(1, 19), 14); assert.equal(D.openZoom(2, 7), null);
  // Η βάση χωράει κι αυτή, εκτός αν μας ρίχνει κάτω από το ελάχιστο.
  assert.equal(D.keepBase(11), true); assert.equal(D.keepBase(8.5), true); assert.equal(D.keepBase(8.4), false);
  // Σκόρπιες δουλειές: το κέντρο που δείχνει τις περισσότερες. Ό,τι μένει έξω: σημάδι στην άκρη.
  assert.equal(D.bestCenter([0, 10, 11, 12], (a, b) => Math.abs(a - b) <= 1), 11); assert.equal(D.bestCenter([], () => true), null);
  const pad = {top: 10, bottom: 10, left: 10, right: 10};
  assert.equal(D.edgePoint({x: 50, y: 50}, 100, 100, pad), null);
  assert.deepEqual(D.edgePoint({x: 950, y: 50}, 100, 100, pad), {x: 90, y: 50}); assert.deepEqual(D.edgePoint({x: 50, y: -400}, 100, 100, pad), {x: 50, y: 10}); assert.deepEqual(D.edgePoint({x: -150, y: 250}, 100, 100, pad), {x: 10, y: 90});
  // Πάνω από ετικέτα ή κουμπί: γλιστρά στην ίδια άκρη, στην πιο κοντινή ελεύθερη θέση.
  const p26 = {top: 26, bottom: 42, left: 26, right: 26}, label = {left: 10, top: 10, right: 250, bottom: 42}, btn = {left: 290, top: 170, right: 340, bottom: 218};
  assert.deepEqual(D.slide({x: 100, y: 26}, [label, btn], 350, 248, p26), {x: 26, y: 66}); assert.deepEqual(D.slide({x: 200, y: 26}, [label, btn], 350, 248, p26), {x: 274, y: 26});
  assert.deepEqual(D.slide({x: 324, y: 200}, [label, btn], 350, 248, p26), {x: 324, y: 146}); assert.deepEqual(D.slide({x: 26, y: 120}, [label, btn], 350, 248, p26), {x: 26, y: 120});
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
  // Η πόλη είναι υποχρεωτική στο προφίλ· ο Χάρτης δεν ρωτά τίποτα όταν ανοίγει.
  assert.doesNotMatch(read('src/map-section.js'), /hasCity/);
  assert.match(read('src/app.js'), /if\(MAP_ENABLED && !pfCity\) pfCity = exactCity\(/); assert.match(read('src/app.js'), /if\(MAP_ENABLED && !pfCity\)\{ \$\('pfError'\)\.hidden = false;[^\n]*'Γράψε την πόλη όπου δουλεύεις\.'[^\n]*return; \}/);
  const html = read('index.html');
  assert.match(html, /<b>Σε ποια πόλη δουλεύεις;<\/b>/);
  assert.match(html, /Άφησέ το κενό αν δουλεύεις χωρίς μαγαζί\./);
  // Το σημάδι του συνεργείου μόνο αν υπάρχει· δεν μετράει στις πινέζες, δεν αλλάζει το κέντρο.
  const ui = read('src/map-ui.js');
  assert.match(ui, /if\(shop\) home = new M\.Marker/);
});

test('πόλεις: αναζήτηση χωρίς τόνους/κεφαλαία, και με άλλη ονομασία', () => {
  assert.equal(CI.findCities('θεσσαλ')[0].id, 'thessaloniki');
  assert.equal(CI.findCities('ΗΡΑΚΛΕΙΟ')[0].id, 'heraklion');
  assert.equal(CI.findCities('λαρισσα')[0].id, 'larisa');
  assert.equal(CI.findCities('Κεφαλονιά')[0].id, 'argostoli');
  assert.equal(CI.findCities('αττικη')[0].id, 'athens');
  assert.ok(CI.findCities('').length > 0);
  // Δήμοι και γειτονιές: όποιος γράφει «Περιστέρι» δεν κολλά στην πρώτη οθόνη. Η πόλη με το ίδιο όνομα βγαίνει πρώτη.
  const found = s => CI.findCities(s).map(c => [c.via, c.id].filter(Boolean).join('→'));
  assert.deepEqual(found('Περιστέρι'), ['Περιστέρι→athens']); assert.deepEqual(found('νικαια'), ['Νίκαια→piraeus']); assert.deepEqual(found('ηράκλειο'), ['heraklion', 'Νέο Ηράκλειο→athens']); assert.deepEqual(found('Ξξξ'), []);
  assert.deepEqual([CI.exactCity(' περιστερι ')?.id, CI.exactCity('Ρόδος')?.id, CI.exactCity('Νέα Ιωνία'), CI.exactCity('Περιστ'), CI.exactCity('')], ['athens', 'rodos', null, null, null], 'δύο Νέες Ιωνίες: διαλέγει ο ίδιος');
  assert.equal(new Set(CI.CITIES.map(c => c.id)).size, CI.CITIES.length);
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
  // Από πάνω προς τα κάτω: μέρες, χάρτης, κάρτα, λίστα, βοηθός. Τα υπόλοιπα στο γρανάζι.
  const order = ['mapDays', 'mapStage', 'mapCards', 'mapList', 'mapBotRow', 'mapSheet'].map(id => html.indexOf(`id="${id}"`)); assert.deepEqual(order, [...order].sort((a, b) => a - b)); assert.ok(order[0] > 0);
  for(const id of ['mapLook', 'mapLayers', 'mapBase', 'mapCityChange', 'mapShowAll']) assert.ok(html.indexOf(`id="${id}"`) > html.indexOf('id="mapSheet"'), id);
  const part = html.slice(html.indexOf('id="s-map"'), html.indexOf('</section>', html.indexOf('id="s-map"')));
  assert.doesNotMatch(part + sec, /\p{Extended_Pictographic}/u, 'SVG, όχι emoji'); assert.doesNotMatch(part + sec, /μάστορ/i);
  assert.match(html, /Ο χάρτης δεν φόρτωσε τώρα\. Η λίστα και η πλοήγηση δουλεύουν\./); assert.match(sec, /Ο χάρτης θέλει ίντερνετ\. Όλα τα άλλα δουλεύουν\./);
  assert.match(html, /\.demo-basic #mapOpenRow,\.demo-basic #s-map,\.demo-basic #cityAsk,\.demo-basic #pfAreaWrap,/);
  // Χωρίς Waze και χωρίς «Σήμερα» στην αρχική.
  assert.doesNotMatch(html + sec + read('src/map-ui.js'), /waze|todayBox/i);
  // Οι θέσεις και η πόλη δεν μπαίνουν σε στατιστικά ή στο «Τι χρεώνουν οι άλλοι».
  for(const f of ['src/statistics.js', 'src/market-prices.js']) assert.doesNotMatch(read(f), /work-area|workArea|location/i, f);
});
