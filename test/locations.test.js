// Τοποθεσίες πελατών και χάρτης (MAP_ENABLED). Ελέγχει τα ζητούμενα:
// 2+ αποτελέσματα → needs_choice χωρίς πινέζα · η αλλαγή θέσης δεν αλλάζει το κείμενο · τα URL πλοήγησης με lat,lng ·
// κανένας χρήστης δεν βλέπει θέσεις άλλου (στη συσκευή εδώ· στη βάση: supabase/tests/locations-rls.sql) ·
// με MAP_ENABLED=false κανένα αίτημα σε tiles ή στη function · οι σημειώσεις πρόσβασης δεν στέλνονται ποτέ.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildManifest } from '../tools/sw-manifest.mjs';

let data;
function env(){
  data = {};
  globalThis.localStorage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; },
    key: i => Object.keys(data)[i] ?? null, get length(){ return Object.keys(data).length; }};
}
const L = await import('../src/locations.js');
const G = await import('../src/geocode.js');
const D = await import('../src/day-map.js');
const LS = await import('../src/locations-sync.js');
const CONFIG = await import('../src/config.js');
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222';
const NOW = Date.UTC(2026, 11, 19, 10);
const R = (o = {}) => ({label: 'Αγίας Παρασκευής 12, Χαλάνδρι, 15232', street: 'Αγίας Παρασκευής', housenumber: '12', area: 'Χαλάνδρι',
  postal_code: '15232', lat: 38.0213, lng: 23.7998, ...o});
let who = A;
beforeEach(() => { env(); who = A; L.setViewer(() => who); });
afterEach(() => L.setViewer(null));
const newLoc = (o = {}) => L.saveLocation({client_id: C1, label: 'Σπίτι', address_text: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι',
  access_notes: '2ος όροφος, κουδούνι Παπαδόπουλος, κωδικός 1234', geo_status: 'none', ...o}, NOW);

test('flag: MAP_ENABLED κλειστό, ανοιχτό μόνο στο MAX_FLAGS· μόνο μέσω FLAGS, μαζί με την καρτέλα πελάτη, ποτέ στο demo', () => {
  assert.equal(CONFIG.MAP_ENABLED, false);
  assert.equal(CONFIG.MAX_FLAGS.MAP_ENABLED, true);
  const app = read('src/app.js');
  assert.match(app, /const MAP_ENABLED = FLAGS\.MAP_ENABLED === true && CLIENTS_ENABLED;/);
  assert.match(app, /const CLIENTS_ENABLED = FLAGS\.CLIENTS_ENABLED === true && !DEMO_MODE;/);
  assert.doesNotMatch(app, /CONFIG\.MAP_ENABLED/);
  const html = read('index.html');
  const hidden = [...html.matchAll(/([^{}]*\.demo-basic[^{}]+)\{\s*display:\s*none\s*!important\s*\}/g)].flatMap(m => m[1].split(',').map(x => x.trim()));
  for(const sel of ['#cLocs', '#mapFix', '#goAsk', '#s-map', '.day-view']) assert.ok(hidden.includes(`.demo-basic ${sel}`), sel);
  for(const id of ['cLocs', 'mapFix']) assert.match(html, new RegExp(`id="${id}"[^>]*hidden`), id);
  assert.match(html, /<dialog class="go-ask" id="goAsk"/);
});

test('MAP_ENABLED=false: ΚΑΝΕΝΑ αίτημα σε tiles ή στη function geocoding (ούτε η βιβλιοθήκη, ούτε στο precache)', () => {
  const app = read('src/app.js');
  // Ο χάρτης μόνο με δυναμικό import, μόνο μέσα από κώδικα που τρέχει με το flag.
  assert.doesNotMatch(app, /^import .*map-ui\.js/m);
  const imports = [...app.matchAll(/import\('\.\/map-ui\.js'/g)];
  assert.equal(imports.length, 1, 'σε ένα σημείο, με την έκδοση της εφαρμογής');
  assert.equal([...app.matchAll(/loadMap\(\)/g)].length, 5, 'διόρθωση, θέση δουλειάς, βάση, χάρτης ημέρας, ενότητα «Χάρτης»');
  // Η ενότητα «Χάρτης» στήνεται ΜΟΝΟ μέσα στο if(MAP_ENABLED){…}, και δεν φέρνει μόνη της τη βιβλιοθήκη.
  const mapBlock = app.slice(app.indexOf('if(MAP_ENABLED){\n  geocoder = createGeocoder('), app.indexOf('var mapSection;'));
  assert.match(mapBlock, /mapSection = mountMapSection\(/);
  assert.match(mapBlock, /mapUi: \(\) => loadMap\(\)/);
  assert.doesNotMatch(read('src/map-section.js'), /maplibre|openfreemap|^import .*map-ui/m);
  assert.match(read('index.html'), /id="mapOpenRow" hidden/);
  // Ο geocoder φτιάχνεται ΜΟΝΟ μέσα στο if(MAP_ENABLED){…}· οι υπόλοιπες χρήσεις του περνούν από αυτόν ή από το MAP_ENABLED.
  const block = app.slice(app.indexOf('if(MAP_ENABLED){\n  geocoder = createGeocoder('), app.indexOf('const noSearch'));
  assert.match(block, /geocoder = createGeocoder\(/);
  assert.equal([...app.matchAll(/createGeocoder\(/g)].length, 1);
  assert.match(app, /dayMap: MAP_ENABLED \? \(el, jobs, day\) => renderDayMap\(el, jobs, day\) : null/);
  assert.match(app, /\.\.\.\(MAP_ENABLED && \{onCard: id => locationsUi\?\.render\(id\)/);
  // Κανένα URL tiles ή function έξω από τα δικά τους αρχεία.
  for(const f of ['src/app.js', 'src/locations.js', 'src/locations-ui.js', 'src/day-map.js', 'src/calendar-ui.js', 'src/clients-ui.js'])
    assert.doesNotMatch(read(f), /openfreemap|functions\/v1\/geocode|geoapify/i, f);
  // Το precache δεν έχει τίποτα από τον χάρτη.
  const {files} = buildManifest();
  for(const f of ['maplibre-gl-csp.js', 'maplibre-gl-csp-worker.js', 'maplibre-gl.css'].map(f => 'vendor/maplibre-gl-5.7.3/' + f).concat('src/map-ui.js', 'src/map-style.js')) assert.ok(!files.includes(f), f);
  // Η μόνη εξάρτηση: MapLibre στο vendor/, με την άδειά του, χωρίς CDN, με worker από δικό μας αρχείο.
  assert.match(read('vendor/maplibre-gl-5.7.3/LICENSE'), /MapLibre contributors/);
  for(const f of ['maplibre-gl-csp.js', 'maplibre-gl-csp-worker.js', 'maplibre-gl.css']) assert.ok(read('src/map-ui.js').includes(`'vendor/maplibre-gl-5.7.3/${f}'`), f);
  assert.match(read('index.html'), /worker-src 'self';/);
  assert.doesNotMatch(read('src/map-ui.js'), /unpkg|jsdelivr|cdnjs/);
});

test('πάροχος χάρτη: ΜΙΑ σταθερά, attribution με OpenStreetMap πάντα ορατό, μόνο το ακριβές host στο CSP', () => {
  const m = read('src/map-ui.js');
  assert.equal([...m.matchAll(/https:\/\/tiles\.openfreemap\.org/g)].length, 2, 'στοιχεία και γράμματα, σε ένα σημείο');
  assert.match(m, /© <a href="https:\/\/www\.openstreetmap\.org\/copyright"[^']*>OpenStreetMap<\/a>'/);
  assert.match(m, /attributionControl: \{compact: false\}/);
  assert.doesNotMatch(read('src/map-style.js'), /https?:/, 'το σχέδιο δεν έχει διευθύνσεις');
  const html = read('index.html'), h = read('_headers');
  assert.match(html, /img-src 'self' data: blob:; /);
  assert.match(html, /connect-src 'self' https:\/\/myyecdraxrkkwojppglb\.supabase\.co https:\/\/challenges\.cloudflare\.com https:\/\/tiles\.openfreemap\.org;/);
  assert.equal([...h.matchAll(/connect-src 'self' https:\/\/tiles\.openfreemap\.org; img-src 'self' data: blob:; /g)].length, 2);
  assert.doesNotMatch(html + h, /tile\.openstreetmap|\*\.openfreemap|img-src[^;]*\*/);
});

test('2+ αποτελέσματα → needs_choice ΧΩΡΙΣ πινέζα · 1 → auto · 0 → none · μόνο περιοχή → needs_choice', () => {
  const l = newLoc();
  assert.deepEqual(L.statusFor([R(), R({lat: 38.1})]), {geo_status: 'needs_choice', lat: null, lng: null});
  const two = L.applyAuto(l.id, [R(), R({lat: 38.1, label: 'Αγίας Παρασκευής 12, Αθήνα'})], {}, NOW + 1);
  assert.equal(two.geo_status, 'needs_choice');
  assert.equal(two.lat, null); assert.equal(two.lng, null);
  const one = L.applyAuto(l.id, [R()], {}, NOW + 2);
  assert.deepEqual([one.geo_status, one.lat, one.lng, one.postal_code], ['auto', 38.0213, 23.7998, '15232']);
  assert.equal(L.applyAuto(l.id, [], {}, NOW + 3).geo_status, 'none');
  assert.equal(L.applyAuto(l.id, [R()], {approx: true}, NOW + 4).geo_status, 'needs_choice', 'βρέθηκε μόνο η περιοχή: όχι πινέζα στα τυφλά');
  // Μια επιβεβαιωμένη θέση δεν την αλλάζει ποτέ η αυτόματη αναζήτηση.
  L.setPosition(l.id, {lat: 38.02, lng: 23.80}, NOW + 5);
  assert.equal(L.applyAuto(l.id, [R(), R({lat: 39})], {}, NOW + 6).geo_status, 'confirmed');
  // Κι αν έρθει «needs_choice» με θέση (π.χ. από τον λογαριασμό): χωρίς πινέζα.
  assert.equal(L.clean({id: l.id, client_id: C1, geo_status: 'needs_choice', lat: 38, lng: 23}).lat, null);
  assert.equal(L.clean({id: l.id, client_id: C1, geo_status: 'confirmed'}).geo_status, 'none', 'confirmed χωρίς θέση → none');
});

test('η αλλαγή θέσης ΔΕΝ αλλάζει ποτέ το κείμενο της διεύθυνσης· αλλαγή κειμένου σε επιβεβαιωμένη → ερώτηση', () => {
  const l = newLoc();
  const moved = L.setPosition(l.id, {lat: 38.0412, lng: 23.7999}, NOW + 1);
  assert.deepEqual([moved.address_text, moved.area, moved.geo_status], ['Αγ. Παρασκευής 12', 'Χαλάνδρι', 'confirmed']);
  const again = L.setPosition(l.id, {lat: 38.05, lng: 23.81}, NOW + 2);
  assert.equal(again.address_text, 'Αγ. Παρασκευής 12');
  // Επιλογή αποτελέσματος από τον χάρτη: θέση, περιοχή, ΤΚ — το κείμενο μένει.
  const picked = L.choose(l.id, R({street: 'Άλλη οδός', housenumber: '1'}), NOW + 3);
  assert.equal(picked.address_text, 'Αγ. Παρασκευής 12');
  assert.equal(picked.postal_code, '15232');
  assert.equal(L.setPosition(l.id, {lat: 95, lng: 23}, NOW + 4), null, 'άκυρη θέση');
  assert.equal(L.needsMoveQuestion(L.getLocation(l.id), 'Αγ. Παρασκευής 14'), true);
  assert.equal(L.needsMoveQuestion(L.getLocation(l.id), ' Αγ.  Παρασκευής 12 '), false);
  assert.equal(L.needsMoveQuestion(newLoc({client_id: C2}), 'Νέα 1'), false, 'χωρίς επιβεβαιωμένη πινέζα: καμία ερώτηση');
  // Στη φόρμα: ποτέ αυτόματα.
  assert.match(read('src/locations-ui.js'), /Άλλαξε το κείμενο ενώ η πινέζα είναι επιβεβαιωμένη: ΡΩΤΑΜΕ, ποτέ αυτόματα\./);
  assert.match(read('index.html'), /Άλλαξε η διεύθυνση\. Να μετακινηθεί και η πινέζα;/);
});

test('πλοήγηση: με πινέζα lat,lng, χωρίς πινέζα το κείμενο, χωρίς τίποτα διόρθωση· πάντα μετά από «Ναι»', () => {
  const l = newLoc();
  assert.deepEqual(L.navAction(l), {kind: 'text', url: 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent('Αγ. Παρασκευής 12, Χαλάνδρι'), text: 'Αγ. Παρασκευής 12, Χαλάνδρι'}, 'χωρίς πινέζα: το κείμενο οδός, αριθμός, περιοχή');
  const secret = L.saveLocation({client_id: C1, label: 'Μυστικό', address_text: 'Ερμού 5', area: 'Αθήνα', access_notes: 'κουδούνι 3', geo_status: 'none'}, NOW);
  assert.equal(decodeURIComponent(L.navAction(secret).url.split('destination=')[1]), 'Ερμού 5, Αθήνα', 'ποτέ ετικέτα ή σημειώσεις');
  assert.deepEqual(L.navAction(L.saveLocation({client_id: C1, address_text: '', area: 'Αθήνα', geo_status: 'none'}, NOW)), {kind: 'fix', url: null}, 'μόνο περιοχή: δεν στέλνουμε κάπου στο περίπου');
  const auto = L.applyAuto(l.id, [R()], {}, NOW + 1);
  assert.deepEqual(L.navAction(auto), {kind: 'approx', url: 'https://www.google.com/maps/dir/?api=1&destination=38.021300,23.799800'});
  const ok = L.setPosition(l.id, {lat: 38.0412, lng: 23.7999}, NOW + 2);
  const a = L.navAction(ok);
  assert.equal(a.kind, 'go');
  assert.equal(a.url, 'https://www.google.com/maps/dir/?api=1&destination=38.041200,23.799900');
  assert.doesNotMatch(a.url, /Παρασκευ|%CE/);
  const html = read('index.html'), ui = read('src/locations-ui.js');
  assert.match(html, /Σίγουρα θες να πας στο Google Maps;/); assert.match(html, /Θα σταλεί μόνο:<\/span> <strong id="goAskWhere">/); assert.match(html, /Η θέση είναι κατά προσέγγιση\./);
  // Το Google Maps ανοίγει σε ΕΝΑ σημείο: στο «Ναι».
  assert.equal([...ui.matchAll(/openUrl\(url\);/g)].length, 1); assert.match(ui, /goAskYes'\)\.onclick = \(\) => \{ close\(\); openUrl\(url\); \}/);
});

test('κανένας χρήστης δεν βλέπει θέσεις άλλου (κοινή συσκευή)· ποτέ αλλαγή σε τοποθεσία άλλου', () => {
  const mine = newLoc();
  who = B;
  assert.equal(L.getLocation(mine.id), null);
  assert.deepEqual(L.listLocations(), []);
  assert.equal(L.saveLocation({id: mine.id, client_id: C1, address_text: 'Κλεμμένη'}), null);
  assert.equal(L.setPosition(mine.id, {lat: 1, lng: 1}), null);
  assert.equal(L.deleteLocation(mine.id), false);
  who = A;
  assert.equal(L.getLocation(mine.id).address_text, 'Αγ. Παρασκευής 12');
  L.wipeLocations(B);
  assert.equal(L.listLocations().length, 1, 'το σβήσιμο του Β δεν αγγίζει τον Α');
  assert.match(read('supabase/tests/run-local.sh'), /locations-rls\.sql/);
});

test('κοινή συσκευή: τοποθεσία που γράφτηκε σε λάθος λογαριασμό γυρίζει στον λογαριασμό του πελάτη της', () => {
  who = B; const l = newLoc(), own = newLoc({client_id: C2});
  L.repairOwners(new Map([[C1, A], [C2, B]]));
  assert.equal(L.getLocation(l.id), null); assert.ok(L.getLocation(own.id));
  who = A; assert.equal(L.getLocation(l.id).address_text, 'Αγ. Παρασκευής 12');
  L.repairOwners(new Map([[C1, null]])); assert.ok(L.getLocation(l.id), 'πελάτης χωρίς λογαριασμό: τίποτα δεν αλλάζει');
  // Η μετατροπή των παλιών διευθύνσεων τρέχει μόνο αφού ξέρουμε ποιος είναι συνδεδεμένος.
  const app = read('src/app.js'); assert.equal([...app.matchAll(/migrateLegacy\(listClients\(\)\)/g)].length, 2); assert.ok(app.indexOf('else if(MAP_ENABLED) migrateLegacy(') > app.indexOf('setLocationViewer(() =>'));
});

test('οι σημειώσεις πρόσβασης ΔΕΝ στέλνονται ποτέ στη function (ούτε ετικέτα ή όνομα)', async () => {
  const l = newLoc();
  assert.equal(L.searchText(l), 'Αγ. Παρασκευής 12, Χαλάνδρι');
  assert.deepEqual(G.payload(L.searchText(l), {lat: 38.04123, lng: 23.79987}), {q: 'Αγ. Παρασκευής 12, Χαλάνδρι', bias: {lat: 38.04, lng: 23.8}});
  const sent = [];
  const geo = G.createGeocoder({session: async () => ({url: 'https://x.supabase.co', anonKey: 'anon', token: 'jwt'}),
    fetchImpl: async (url, init) => { sent.push({url, body: init.body, headers: init.headers}); return new Response(JSON.stringify({results: [R()], approx: false}), {status: 200}); }});
  const r = await geo.search(L.searchText(l), {bias: L.biasOf()});
  assert.equal(r.results.length, 1);
  assert.equal(sent[0].url, 'https://x.supabase.co/functions/v1/geocode');
  assert.deepEqual(Object.keys(JSON.parse(sent[0].body)), ['q']);
  for(const secret of ['κουδούνι', 'κωδικός', '1234', 'όροφος', 'Σπίτι']) assert.ok(!sent[0].body.includes(secret), secret);
  // Στη φόρμα: η αναζήτηση παίρνει ΜΟΝΟ διεύθυνση και περιοχή.
  const ui = read('src/locations-ui.js');
  assert.match(ui, /const addressQuery = \(\) => \[\$\('locAddress'\)\.value, \$\('locArea'\)\.value\]/);
  assert.doesNotMatch(ui.match(/const addressQuery[^\n]*/)[0], /locNotes|locLabel/);
  assert.doesNotMatch(read('src/locations.js').match(/export const searchText[^\n]*/)[0], /access_notes|label/);
});

test('αναζήτηση την ώρα που γράφει: 400 ms, από 3 χαρακτήρες, ακύρωση του προηγούμενου', async () => {
  const pending = [], calls = [], results = [];
  const timers = {set: (f, ms) => { pending.push({f, ms}); return pending.length; }, clear: id => { pending[id - 1] = null; }};
  const geocoder = {search: (q, {signal}) => new Promise(res => calls.push({q, signal, res}))};
  const ta = G.typeahead({geocoder, timers, onResults: (list, m) => results.push([list.length, m.text])});
  ta.input('Ερ');
  assert.deepEqual(results, [[0, 'Ερ']]);
  assert.equal(pending.length, 0, 'κάτω από 3 χαρακτήρες: κανένα αίτημα');
  ta.input('Ερμ'); ta.input('Ερμο'); ta.input('Ερμού');
  assert.equal(pending.filter(Boolean).length, 1, 'μόνο το τελευταίο πλήκτρο');
  assert.equal(pending.at(-1).ms, G.DEBOUNCE_MS);
  assert.equal(G.DEBOUNCE_MS, 400);
  pending.at(-1).f();
  ta.input('Ερμού 1');
  pending.at(-1).f();
  assert.equal(calls[0].signal.aborted, true, 'το προηγούμενο ακυρώθηκε');
  calls[1].res({results: [R()], approx: false});
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(results.at(-1), [1, 'Ερμού 1']);
  calls[0].res({results: [R(), R()], approx: false});
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(results.at(-1), [1, 'Ερμού 1'], 'αργοπορημένη απάντηση παλιού αιτήματος: αγνοείται');
});

test('οι διευθύνσεις που υπήρχαν → τοποθεσίες «none», με ΙΔΙΟ id με τη migration· ξανατρέξιμο', () => {
  assert.equal(L.legacyLocationId(C1), '7decb4e5-2f4f-466e-8504-0e0d4c95d484');      // = supabase/tests/locations-rls.sql
  assert.match(read('supabase/tests/locations-rls.sql'), /7decb4e5-2f4f-466e-8504-0e0d4c95d484/);
  const clients = [{id: C1, address: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι', created: NOW}, {id: C2, address: '', area: 'Γλυφάδα'}];
  assert.equal(L.migrateLegacy(clients, NOW), 1);
  assert.equal(L.migrateLegacy(clients, NOW), 0);
  const l = L.getLocation(L.legacyLocationId(C1));
  assert.deepEqual([l.address_text, l.area, l.geo_status, l.lat], ['Αγ. Παρασκευής 12', 'Χαλάνδρι', 'none', null]);
  // Αν ο τεχνικός τη σβήσει, δεν ξαναβγαίνει.
  L.deleteLocation(l.id, NOW + 1);
  assert.equal(L.migrateLegacy(clients, NOW + 2), 0);
});

test('προτίμηση αναζήτησης: ΜΟΝΟ το στρογγυλεμένο κέντρο των θέσεων (όχι οι διευθύνσεις)', () => {
  assert.equal(L.biasOf(), null);
  const a = newLoc(), b = newLoc({client_id: C2});
  L.setPosition(a.id, {lat: 38.0412, lng: 23.7999}, NOW + 1);
  L.setPosition(b.id, {lat: 37.8710, lng: 23.7550}, NOW + 2);
  assert.deepEqual(L.biasOf(), {lat: 37.96, lng: 23.78});
});

test('χάρτης ημέρας: σειρά ώρας 1, 2, 3· γεμάτη = confirmed, αχνή = auto· οι υπόλοιπες στις λίστες', () => {
  const conf = newLoc(), auto = newLoc({client_id: C2}), choice = newLoc({client_id: '33333333-3333-4333-8333-333333333333'});
  L.setPosition(conf.id, {lat: 38.04, lng: 23.80}, NOW + 1);
  L.applyAuto(auto.id, [R()], {}, NOW + 2);
  L.applyAuto(choice.id, [R(), R({lat: 39})], {}, NOW + 3);
  const day = '2026-12-19';
  const jobs = [
    {no: 4, client: 'Γ. Π., Χαλάνδρι', scheduled_date: day, scheduled_time: '09:00', location_id: conf.id},
    {no: 9, client: 'Χωρίς θέση', scheduled_date: day, scheduled_time: '11:00'},
    {no: 5, client: 'Μ. Κ.', scheduled_date: day, scheduled_time: '13:00', client_id: C2},                    // η 1η τοποθεσία του πελάτη
    {no: 6, client: 'Ν. Χ.', scheduled_date: day, location_id: choice.id},
  ];
  const plan = D.dayPlan(jobs, day, {getLocation: L.getLocation, locationsOf: id => L.listLocations(id)});
  assert.deepEqual(plan.pins.map(i => [i.n, i.q.no, i.faint, i.time]), [[1, 4, false, '09:00'], [3, 5, true, '13:00']]);
  assert.deepEqual(plan.noPlace.map(i => i.n), [2]);
  assert.deepEqual(plan.needsChoice.map(i => i.n), [4]);
  assert.equal(plan.pins[0].place, 'Αγ. Παρασκευής 12, Χαλάνδρι');
});

test('ομαδοποίηση πινεζών που πέφτουν η μία πάνω στην άλλη (απλή, σε pixels)', () => {
  const g = D.clusterPoints([{x: 0, y: 0, n: 1}, {x: 10, y: 5, n: 3}, {x: 200, y: 200, n: 2}, {x: 30, y: 0, n: 4}], 36);
  assert.deepEqual(g.map(x => x.items.map(i => i.n)), [[1, 3, 4], [2]]);
  assert.equal(D.groupLabel(g[0].items), '1, 3, 4');
  assert.equal(D.groupLabel([1, 2, 3, 4, 5].map(n => ({n}))), '1, 2, 3 +2');
  assert.equal(D.GPS_OK_METERS, 30);
});

test('«Είμαι εδώ τώρα»: άδεια μόνο στο πάτημα, η θέση του τεχνικού ΔΕΝ αποθηκεύεται, άρνηση = τίποτα δεν χαλάει', () => {
  const m = read('src/map-ui.js');
  const here = m.slice(m.indexOf("$('[data-fix-here]').onclick"), m.indexOf("$('[data-fix-save]').onclick"));
  assert.match(here, /navigator\.geolocation\.getCurrentPosition\(/);
  assert.doesNotMatch(here, /onSave|setPosition|localStorage|choose\(/, 'η θέση του κινητού δεν πάει πουθενά');
  assert.match(here, /accuracy > GPS_OK_METERS/);
  assert.match(here, /Δεν δόθηκε άδεια τοποθεσίας\. Σύρε τον χάρτη με το χέρι\./);
  assert.equal([...read('src/app.js').matchAll(/geolocation/g)].length, 0, 'κανένα αίτημα θέσης στο άνοιγμα');
  assert.match(read('_headers'), /geolocation=\(self\)/);
});

test('χωρίς σήμα: λίστα και πλοήγηση κανονικά, χωρίς χάρτη, χωρίς σφάλμα', () => {
  const app = read('src/app.js');
  assert.match(app, /if\(!online\(\)\)\{ box\.outerHTML = '<p class="privacy">Ο χάρτης θέλει σήμα· η λίστα και η πλοήγηση δουλεύουν κανονικά\.<\/p>'; return; \}/);
  assert.match(app, /\.catch\(\(\) => \{ box\.outerHTML = '<p class="privacy">Ο χάρτης δεν φόρτωσε τώρα/);
});

test('καμία διεύθυνση, συντεταγμένη ή token σε console.log / μήνυμα λάθους', () => {
  for(const f of ['src/locations.js', 'src/locations-ui.js', 'src/geocode.js', 'src/day-map.js', 'src/map-ui.js', 'src/locations-sync.js'])
    assert.doesNotMatch(read(f), /console\.(log|warn|error|info)/, f);
  // Τα σφάλματα του geocoder είναι κωδικοί, όχι κείμενο με την αναζήτηση.
  assert.doesNotMatch(read('src/geocode.js'), /new Error\(`/);
  // Οι θέσεις δεν μπαίνουν σε στατιστικά ή στο «Τι χρεώνουν οι άλλοι».
  for(const f of ['src/statistics.js', 'src/market-prices.js', 'supabase/migrations/20261218000002_market_prices.sql'])
    assert.doesNotMatch(read(f), /location|lat\b|lng\b/i, f);
});

test('συγχρονισμός: τοποθεσία στον δικό της πίνακα, σβησμένη = χωρίς στοιχεία· η προσφορά στη στήλη location_id', async () => {
  const l = newLoc();
  const log = {upsert: [], update: []};
  const chain = {select: () => chain, eq: () => chain, gte: () => chain, order: () => chain, limit: async () => ({data: [], error: null}),
    upsert: async rows => { log.upsert.push(rows); return {error: null}; },
    update: patch => { log.update.push(patch); return {eq: () => ({eq: async () => ({error: null})})}; }};
  await LS.syncLocations({client: {from: () => chain}, userId: A});
  assert.equal(log.upsert[0][0].id, l.id);
  assert.equal(log.upsert[0][0].access_notes, l.access_notes, 'στον ΔΙΚΟ του λογαριασμό: ναι (μόνο αυτός τις βλέπει, RLS)');
  L.deleteLocation(l.id, NOW + 5);
  await LS.syncLocations({client: {from: () => chain}, userId: A});
  const dead = log.update[0];
  for(const k of ['label', 'address_text', 'area', 'postal_code', 'lat', 'lng', 'access_notes']) assert.equal(dead[k], null, k);
  assert.ok(dead.deleted_at);
  const sync = read('src/sync.js');
  assert.match(sync, /locationColumn \? ',location_id' : ''/);
  assert.match(read('src/app.js'), /locationColumn: LOCATIONS_SYNC,/);
});

test('απόδοση παρόχου: «© OpenStreetMap contributors · Powered by Geoapify» κάτω από κάθε λίστα αποτελεσμάτων', () => {
  assert.match(G.CREDIT_HTML, /© <a href="https:\/\/www\.openstreetmap\.org\/copyright"[^>]*>OpenStreetMap<\/a> contributors · Powered by <a href="https:\/\/www\.geoapify\.com\/"/);
  assert.match(read('src/address-box.js'), /\+ \(list\.length \? CREDIT_HTML : ''\)/);
  assert.match(read('src/map-ui.js'), /\+ \(list\.length \? CREDIT_HTML : ''\)/);
});
