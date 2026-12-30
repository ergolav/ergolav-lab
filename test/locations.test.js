// Διευθύνσεις πελατών και πλοήγηση (LOCATIONS_ENABLED). Ο χάρτης και η αναζήτηση διεύθυνσης αφαιρέθηκαν: καμία διεύθυνση δεν φεύγει
// πριν πατηθεί η «Πλοήγηση» · θέσεις που υπήρχαν μένουν · κανένας χρήστης δεν βλέπει διευθύνσεις άλλου (στη συσκευή εδώ· στη βάση:
// supabase/tests/locations-rls.sql) · οι σημειώσεις πρόσβασης δεν στέλνονται ποτέ.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let data;
function env(){
  data = {};
  globalThis.localStorage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; },
    key: i => Object.keys(data)[i] ?? null, get length(){ return Object.keys(data).length; }};
}
const L = await import('../src/locations.js');
const LS = await import('../src/locations-sync.js');
const CONFIG = await import('../src/config.js');
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222';
const NOW = Date.UTC(2026, 11, 19, 10);
let who = A;
beforeEach(() => { env(); who = A; L.setViewer(() => who); });
afterEach(() => L.setViewer(null));
const point = (id, at, geo_status = 'confirmed', now = NOW + 1) => L.saveLocation({id, ...at, geo_status}, now);
const newLoc = (o = {}) => L.saveLocation({client_id: C1, label: 'Σπίτι', address_text: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι',
  access_notes: '2ος όροφος, κουδούνι Παπαδόπουλος, κωδικός 1234', geo_status: 'none', ...o}, NOW);

test('flag: LOCATIONS_ENABLED κλειστό, ανοιχτό μόνο στο MAX_FLAGS· μόνο μέσω FLAGS, μαζί με την καρτέλα πελάτη, ποτέ στο demo', () => {
  assert.equal(CONFIG.LOCATIONS_ENABLED, false);
  assert.equal(CONFIG.MAX_FLAGS.LOCATIONS_ENABLED, true);
  const app = read('src/app.js');
  assert.match(app, /const LOCATIONS_ENABLED = FLAGS\.LOCATIONS_ENABLED === true && CLIENTS_ENABLED;/);
  assert.match(app, /const CLIENTS_ENABLED = FLAGS\.CLIENTS_ENABLED === true && !DEMO_MODE;/);
  assert.doesNotMatch(app, /CONFIG\.LOCATIONS_ENABLED/);
  const html = read('index.html');
  const hidden = [...html.matchAll(/([^{}]*\.demo-basic[^{}]+)\{\s*display:\s*none\s*!important\s*\}/g)].flatMap(m => m[1].split(',').map(x => x.trim()));
  for(const sel of ['#cLocs', '#goAsk']) assert.ok(hidden.includes(`.demo-basic ${sel}`), sel);
  assert.match(html, /id="cLocs"[^>]*hidden/);
  assert.match(html, /<dialog class="go-ask" id="goAsk"/);
});

test('χωρίς χάρτη: ούτε οθόνη, ούτε βιβλιοθήκη, ούτε αναζήτηση διεύθυνσης, ούτε άδεια τοποθεσίας', () => {
  const src = fs.readdirSync(new URL('../src/', import.meta.url)).filter(f => f.endsWith('.js'));
  for(const f of src) assert.doesNotMatch(read('src/' + f), /openfreemap|maplibre|functions\/v1\/geocode|geoapify|geolocation/i, f);
  const html = read('index.html');
  assert.doesNotMatch(html, /openfreemap|maplibre|geoapify|id="(s-map|mapOpen|mapFix|cityAsk|pfCity|pfShop)"|Χάρτης/i);
  assert.match(html, /connect-src 'self' https:\/\/myyecdraxrkkwojppglb\.supabase\.co https:\/\/challenges\.cloudflare\.com;/);
  assert.doesNotMatch(read('_headers'), /openfreemap|geolocation=\(self\)/);
  assert.equal(fs.readdirSync(new URL('../vendor/', import.meta.url)).some(f => /maplibre/.test(f)), false);
});

test('αλλαγή διεύθυνσης: σημείο που έδειξε ο τεχνικός → ερώτηση· σημείο κατά προσέγγιση → φεύγει, αλλιώς η πλοήγηση θα πήγαινε στην παλιά', () => {
  const l = point(newLoc().id, {lat: 38.0412, lng: 23.7999});
  assert.deepEqual([l.address_text, l.area, l.geo_status], ['Αγ. Παρασκευής 12', 'Χαλάνδρι', 'confirmed']);
  assert.equal(L.needsMoveQuestion(l, 'Αγ. Παρασκευής 14'), true); assert.equal(L.needsMoveQuestion(l, l.address_text, 'Μαρούσι'), true);
  assert.equal(L.needsMoveQuestion(l, ' Αγ.  Παρασκευής 12 ', 'Χαλάνδρι'), false); assert.equal(L.needsMoveQuestion({...l, area: ''}, l.address_text, 'Χαλάνδρι'), false, 'συμπλήρωσε περιοχή που έλειπε');
  assert.equal(L.staleAuto(l, 'Αγ. Παρασκευής 14'), false);
  const a = {...l, geo_status: 'auto'}; assert.equal(L.needsMoveQuestion(a, 'Νέα 1'), false); assert.equal(L.staleAuto(a, 'Νέα 1'), true); assert.equal(L.staleAuto(a, a.address_text), false);
  assert.equal(L.needsMoveQuestion(newLoc({client_id: C2}), 'Νέα 1'), false, 'χωρίς σημείο: καμία ερώτηση');
  assert.equal(L.clean({id: l.id, client_id: C1, geo_status: 'needs_choice', lat: 38, lng: 23}).lat, null);
  assert.equal(L.clean({id: l.id, client_id: C1, geo_status: 'confirmed'}).geo_status, 'none', 'confirmed χωρίς θέση → none');
  assert.match(read('index.html'), /Άλλαξε η διεύθυνση\. Πού να σε πηγαίνει η πλοήγηση;/);
});

test('πλοήγηση: το σημείο που είχε βάλει ο ίδιος, αλλιώς το κείμενο, χωρίς τίποτα κανένα κουμπί· πάντα μετά από «Ναι»', () => {
  const G = 'https://www.google.com/maps/dir/?api=1&destination=', l = newLoc(), text = 'Αγ. Παρασκευής 12, Χαλάνδρι';
  assert.deepEqual(L.navAction(l), {url: G + encodeURIComponent(text), what: text});
  const secret = L.saveLocation({client_id: C1, label: 'Μυστικό', address_text: 'Ερμού 5', area: 'Αθήνα', access_notes: 'κουδούνι 3', geo_status: 'none'}, NOW);
  assert.equal(decodeURIComponent(L.navAction(secret).url.split('destination=')[1]), 'Ερμού 5, Αθήνα', 'ποτέ ετικέτα ή σημειώσεις');
  assert.equal(L.navAction(L.saveLocation({client_id: C1, address_text: '', area: 'Αθήνα', geo_status: 'none'}, NOW)), null, 'μόνο περιοχή: δεν στέλνουμε κάπου στο περίπου');
  assert.equal(L.navAction(null), null);
  assert.equal(L.navAction(point(l.id, {lat: 38.0213, lng: 23.7998}, 'auto')).what, text, 'κατά προσέγγιση: καλύτερα η διεύθυνση');
  assert.equal(L.navAction({...l, address_text: '', geo_status: 'auto', lat: 38.0213, lng: 23.7998}).url, G + '38.021300,23.799800');
  assert.equal(L.navAction(point(l.id, {lat: 38.0412, lng: 23.7999}, 'confirmed', NOW + 2)).url, G + '38.041200,23.799900');
  const html = read('index.html'), ui = read('src/locations-ui.js');
  assert.match(html, /Σίγουρα θες να πας στο Google Maps;/); assert.match(html, /Θα σταλεί μόνο: <strong id="goAskWhere">/);
  // Το Google Maps ανοίγει σε ΕΝΑ σημείο: στο «Ναι».
  assert.equal([...ui.matchAll(/openUrl\(url\);/g)].length, 1); assert.match(ui, /goAskYes'\)\.onclick = \(\) => \{ close\(\); openUrl\(url\); \}/);
});

test('πλοήγηση προσφοράς: η δική της διεύθυνση, αλλιώς ό,τι γράφτηκε πάνω της, αλλιώς του πελάτη', () => {
  const home = newLoc(), shop = L.saveLocation({client_id: C1, address_text: 'Ερμού 5', area: 'Αθήνα', geo_status: 'none'}, NOW + 9), deps = {getLocation: L.getLocation, locationsOf: L.listLocations, getClient: () => ({address: 'Νίκης 9', area: 'Αθήνα'})};
  const what = (q, d = deps) => L.quoteGo(q, d)?.what ?? null;
  assert.equal(what({client_id: C1, location_id: shop.id}), 'Ερμού 5, Αθήνα');
  assert.equal(what({client_id: C1, client_address: 'Σκουφά 3'}), 'Σκουφά 3, Αθήνα'); assert.equal(what({client_id: C1}), 'Αγ. Παρασκευής 12, Χαλάνδρι');
  assert.equal(what({client_id: C1, location_id: home.id}, {getClient: deps.getClient}), 'Νίκης 9, Αθήνα', 'στη δοκιμή, χωρίς πολλές διευθύνσεις');
  assert.equal(what({client: 'Μαρία Παππά, Χαλάνδρι'}), null, 'μόνο περιοχή: κανένα κουμπί'); assert.equal(what({client: 'Μαρία Παππά, Γιάννης', client_address: 'Ερμού 5'}, {}), 'Ερμού 5');
});

test('κανένας χρήστης δεν βλέπει θέσεις άλλου (κοινή συσκευή)· ποτέ αλλαγή σε τοποθεσία άλλου', () => {
  const mine = newLoc();
  who = B;
  assert.equal(L.getLocation(mine.id), null);
  assert.deepEqual(L.listLocations(), []);
  assert.equal(L.saveLocation({id: mine.id, client_id: C1, address_text: 'Κλεμμένη'}), null);
  assert.equal(point(mine.id, {lat: 1, lng: 1}), null);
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
  const app = read('src/app.js'); assert.equal([...app.matchAll(/migrateLegacy\(listClients\(\)\)/g)].length, 2); assert.ok(app.indexOf('else if(LOCATIONS_ENABLED) migrateLegacy(') > app.indexOf('setLocationViewer(() =>'));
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

test('καμία διεύθυνση, συντεταγμένη ή token σε console.log / μήνυμα λάθους', () => {
  for(const f of ['src/locations.js', 'src/locations-ui.js', 'src/locations-sync.js'])
    assert.doesNotMatch(read(f), /console\.(log|warn|error|info)/, f);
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

