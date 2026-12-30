// Edge Function «geocode» με ψεύτικο admin client και ψεύτικο πάροχο (χωρίς Supabase, χωρίς δίκτυο).
// Ελέγχει: μόνο συνδεδεμένοι, όριο ανά χρήστη, cache χωρίς user_id, μόνο Ελλάδα/ελληνικά, παραλλαγές (χωρίς αριθμό,
// μόνο περιοχή), στον πάροχο ΜΟΝΟ το κείμενο (ποτέ σημειώσεις/όνομα), κανένα log με αναζήτηση ή θέση.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const g = await import('../supabase/functions/geocode/handler.ts');
const a = await import('../supabase/functions/geocode/address.ts');

const A = '00000000-0000-4000-8000-00000000000a';
const ORIGIN = 'https://ergolav.app';
const geo = (o = {}) => ({country_code: 'gr', street: 'Αγίας Παρασκευής', housenumber: '12', suburb: 'Χαλάνδρι', postcode: '152 32',
  lat: 38.0213, lon: 23.7998, ...o});

function fakes({allow = true, cache = {}, provider = () => [geo()], providerStatus = 200} = {}){
  const log = {rpc: [], fetched: [], upserts: [], cacheReads: []};
  const admin = {
    auth: {getUser: async jwt => jwt === 'jwt-a' ? {data: {user: {id: A}}, error: null} : {data: {user: null}, error: {status: 401}}},
    rpc: async (fn, args) => { log.rpc.push([fn, args]); return {data: allow, error: null}; },
    from: table => {
      const q = {key: null};
      const chain = {select: () => chain, eq: (k, v) => { q.key = v; return chain; }, gt: () => chain,
        maybeSingle: async () => { log.cacheReads.push([table, q.key]); return {data: cache[q.key] ? {results: cache[q.key]} : null, error: null}; },
        upsert: async row => { log.upserts.push([table, row]); return {error: null}; }};
      return chain;
    },
  };
  const fetchImpl = async url => {
    const u = new URL(url); log.fetched.push(u);
    return new Response(JSON.stringify({results: provider(u.searchParams.get('text'))}), {status: providerStatus});
  };
  return {log, deps: {admin, fetch: fetchImpl, apiKey: 'test-key', now: () => Date.UTC(2026, 11, 19, 10)}};
}
const req = (body, {jwt = 'jwt-a', method = 'POST'} = {}) => new Request('https://x.supabase.co/functions/v1/geocode', {method,
  headers: {Origin: ORIGIN, 'Content-Type': 'application/json', ...(jwt && {Authorization: `Bearer ${jwt}`})},
  ...(method === 'POST' && {body: JSON.stringify(body)})});

test('μόνο συνδεδεμένος, μόνο POST, 3–200 χαρακτήρες· χωρίς κλειδί παρόχου: 503 (όχι κλήση)', async () => {
  const {deps, log} = fakes();
  assert.equal((await g.handle(req({q: 'Ερμού 1'}, {jwt: ''}), deps)).status, 401);
  assert.equal((await g.handle(req({q: 'Ερμού 1'}, {jwt: 'fake-jwt'}), deps)).status, 401);
  assert.equal((await g.handle(req(null, {method: 'GET'}), deps)).status, 405);
  assert.equal((await g.handle(req({q: 'Ερ'}), deps)).status, 400);
  assert.equal((await g.handle(req({q: 'x'.repeat(201)}), deps)).status, 400);
  assert.equal((await g.handle(req({q: 'Ερμού 1'}), {...deps, apiKey: ''})).status, 503);
  assert.equal(log.fetched.length, 0);
  assert.equal((await g.handle(req(null, {method: 'OPTIONS'}), deps)).headers.get('Access-Control-Allow-Origin'), ORIGIN);
});

test('όριο ανά χρήστη: πρώτα geocode_take(uid)· «όχι» → 429 χωρίς κλήση στον πάροχο', async () => {
  const {deps, log} = fakes({allow: false});
  const r = await g.handle(req({q: 'Ερμού 1, Αθήνα'}), deps);
  assert.equal(r.status, 429);
  assert.deepEqual(log.rpc, [['geocode_take', {p_user: A, p_per_day: g.PER_DAY, p_per_minute: g.PER_MINUTE}]]);
  assert.equal(log.fetched.length, 0);
});

test('πάροχος: μόνο Ελλάδα, ελληνικά, έως 5, κέντρο στρογγυλεμένο· στον πάροχο ΜΟΝΟ το κείμενο', async () => {
  const {deps, log} = fakes({provider: () => [geo(), geo({country_code: 'cy', lat: 35})]});
  const r = await g.handle(req({q: 'Αγ. Παρασκευής 12, Χαλάνδρι', bias: {lat: 38.0412345, lng: 23.7998765}, notes: 'Κουδούνι 3', name: 'Γ.Π.'}), deps);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.deepEqual(body.results, [{label: 'Αγίας Παρασκευής 12, Χαλάνδρι, 15232', street: 'Αγίας Παρασκευής', housenumber: '12',
    area: 'Χαλάνδρι', city: '', postal_code: '15232', lat: 38.0213, lng: 23.7998}]);
  const u = log.fetched[0];
  assert.equal(u.origin + u.pathname, g.PROVIDER_URL);
  assert.equal(u.searchParams.get('filter'), 'countrycode:gr');
  assert.equal(u.searchParams.get('lang'), 'el');
  assert.equal(u.searchParams.get('limit'), '5');
  assert.equal(u.searchParams.get('bias'), 'proximity:23.8,38.04');
  assert.equal(u.searchParams.get('text'), 'Αγίας Παρασκευής 12, Χαλάνδρι');
  assert.deepEqual([...u.searchParams.keys()].sort(), ['apiKey', 'bias', 'filter', 'format', 'lang', 'limit', 'text']);
  assert.doesNotMatch(u.href, /Κουδούνι|%CE%9A%CE%BF%CF%85%CE%B4|00000000-0000/);
});

test('δεν βρέθηκε: ξανά χωρίς αριθμό, μετά μόνο η περιοχή (approx = δεν μπαίνει στην cache)', async () => {
  const {deps, log} = fakes({provider: t => t === 'Χαλάνδρι' ? [geo({street: '', housenumber: '', name: 'Χαλάνδρι'})] : []});
  const body = await (await g.handle(req({q: 'Αγ. Παρασκευής 999, Χαλάνδρι'}), deps)).json();
  assert.deepEqual(log.fetched.map(u => u.searchParams.get('text')), ['Αγίας Παρασκευής 999, Χαλάνδρι', 'Αγίας Παρασκευής, Χαλάνδρι', 'Χαλάνδρι']);
  assert.equal(body.approx, true);
  assert.equal(body.results.length, 1);
  assert.equal(log.upserts.length, 0);
});

test('cache: χωρίς τόνους/κεφαλαία, ΧΩΡΙΣ user_id, με λήξη· δεύτερη ίδια αναζήτηση = καμία κλήση στον πάροχο', async () => {
  const {deps, log} = fakes();
  await g.handle(req({q: 'Αγ. Παρασκευής 12'}), deps);
  const [table, row] = log.upserts[0];
  assert.equal(table, 'geocode_cache');
  assert.deepEqual(Object.keys(row).sort(), ['created_at', 'expires_at', 'key', 'results']);
  assert.equal(row.key, 'αγιασ παρασκευησ 12|-');
  assert.equal(Date.parse(row.expires_at) - Date.UTC(2026, 11, 19, 10), g.CACHE_DAYS * 86400e3);
  assert.doesNotMatch(JSON.stringify(row), new RegExp(A));
  const again = fakes({cache: {[row.key]: row.results}});
  const body = await (await g.handle(req({q: 'αγ. ΠΑΡΑΣΚΕΥΉΣ 12'}), again.deps)).json();
  assert.equal(body.cached, true);
  assert.equal(again.log.fetched.length, 0);
});

test('ίδια οδός σε άλλη περιοχή: χωριστά· «Κέντρο» δύο πόλεων: η πόλη τις ξεχωρίζει', async () => {
  const center = (city, postcode, lat, lon) => geo({street: 'Ερμού', housenumber: '5', suburb: 'Κέντρο', city, postcode, lat, lon});
  const {deps} = fakes({provider: () => [center('Θεσσαλονίκη', '546 24', 40.63, 22.94), center('Πάτρα', '262 21', 38.25, 21.73), geo({street: 'Ερμού', housenumber: '5', suburb: 'Κυψέλη', postcode: ''}), geo({street: 'Ερμού', housenumber: '5', suburb: 'Κυψέλη', postcode: '', lat: 39.1})]});
  const {results} = await (await g.handle(req({q: 'Ερμού 5'}), deps)).json();
  assert.deepEqual(results.map(r => r.label), ['Ερμού 5, Κέντρο, Θεσσαλονίκη, 54624', 'Ερμού 5, Κέντρο, Πάτρα, 26221', 'Ερμού 5, Κυψέλη', 'Ερμού 5, Κυψέλη']);
  assert.equal(a.fromProvider(geo({lat: null})), null, 'χωρίς θέση: όχι 0,0'); assert.equal(a.dedupe([a.fromProvider(geo()), a.fromProvider(geo())]).length, 1);
});

test('πάροχος που αργεί ή απαντά χαλασμένα: σταματά, και δεν γράφεται «δεν βρέθηκε» στην cache', async () => {
  const orig = console.error, keep = setInterval(() => {}, 20); const said = []; console.error = (...x) => said.push(x.join(' '));
  try {
    const {deps, log} = fakes(), t0 = Date.now();
    const slow = await g.handle(req({q: 'Ερμού 5'}), {...deps, timeoutMs: 40, fetch: (u, {signal}) => new Promise((ok, no) => signal.addEventListener('abort', () => no(signal.reason)))});
    assert.equal(slow.status, 502); assert.deepEqual(said.splice(0), ['geocode: provider_timeout']);
    await g.handle(req({q: 'Ερμού 5'}), {...deps, timeoutMs: 40, fetch: async (u, {signal}) => ({ok: true, json: () => new Promise((ok, no) => signal.addEventListener('abort', () => no(signal.reason)))})}); assert.deepEqual(said.splice(0), ['geocode: provider_timeout'], 'κόλλησε στη μέση');
    await g.handle(req({q: 'Ερμού 5'}), {...deps, fetch: async u => { throw new TypeError('error sending request for url (' + u + ')'); }}); assert.deepEqual(said.splice(0), ['geocode: provider_down']); assert.ok(Date.now() - t0 < 2000);
    for(const body of ['όχι json', '{}', '{"results": "x"}']) assert.equal((await g.handle(req({q: 'Ερμού 5'}), {...deps, fetch: async () => new Response(body)})).status, 502, body);
    assert.equal(log.upserts.length, 0);
    const empty = fakes({provider: () => []}); await g.handle(req({q: 'Ερμού 5'}), empty.deps); assert.equal(Date.parse(empty.log.upserts[0][1].expires_at) - Date.UTC(2026, 11, 19, 10), 86400e3, '«δεν βρέθηκε»: μία μέρα');
  } finally { console.error = orig; clearInterval(keep); }
});

test('ο έλεγχος λογαριασμού δεν απαντά: όχι «συνδέσου»', async () => {
  const {deps} = fakes(), broken = error => ({...deps, admin: {...deps.admin, auth: {getUser: async () => ({data: {user: null}, error})}}});
  assert.equal((await g.handle(req({q: 'Ερμού 5'}), broken({name: 'AuthRetryableFetchError', status: 0}))).status, 503); assert.equal((await g.handle(req({q: 'Ερμού 5'}), broken({status: 500}))).status, 503); assert.equal((await g.handle(req({q: 'Ερμού 5'}), broken({status: 403}))).status, 401);
});

test('συντομογραφίες, τόνοι, κέντρο προτίμησης μόνο μέσα στην Ελλάδα', () => {
  assert.deepEqual(a.variants('Λεωφ. Κηφισίας 12, Μαρούσι'), ['Λεωφόρος Κηφισίας 12, Μαρούσι', 'Λεωφόρος Κηφισίας, Μαρούσι', 'Μαρούσι']);
  assert.equal(a.expand('Αγ. Δημητρίου 5'), 'Αγίου Δημητρίου 5');
  assert.equal(a.expand('Αγ. Αναργύρων 3'), 'Αγίων Αναργύρων 3');
  assert.equal(a.expand('Πλ. Συντάγματος'), 'Πλατεία Συντάγματος');
  for(const [x, y] of [['Αγ. Παρασκευή', 'Αγία Παρασκευή'], ['Αγ. Βαρβάρα', 'Αγία Βαρβάρα'], ['Αγ. Δημήτριος', 'Άγιος Δημήτριος'], ['Αγ. Ανάργυροι', 'Άγιοι Ανάργυροι'], ['Αγ. Ιωάννης Ρέντης', 'Άγιος Ιωάννης Ρέντης'], ['Αγ. Ιωάννου 3', 'Αγίου Ιωάννου 3'], ['Αγ. Βαρβάρας 3', 'Αγίας Βαρβάρας 3'], ['Αγ. Ανδρέα 10, Πάτρα', 'Αγίου Ανδρέα 10, Πάτρα'], ['Αγ. Λουκά 3', 'Αγίου Λουκά 3'], ['Αγ. Ιωάννη Θεολόγου', 'Αγίου Ιωάννη Θεολόγου'], ['Αγ. Σάββα', 'Αγίου Σάββα'], ['Αγ. Σπυρίδωνος 4', 'Αγίου Σπυρίδωνος 4'], ['Αγ. Παντελεήμονος', 'Αγίου Παντελεήμονος'], ['Αγ. Παντελεήμων', 'Άγιος Παντελεήμων'], ['Αγ. Τριάδος 7', 'Αγίας Τριάδος 7'], ['Αγ. Τριάδα', 'Αγία Τριάδα'], ['Αγ. Παντελεήμονα', 'Αγίου Παντελεήμονα'], ['Αγ. Σπυρίδωνα', 'Αγίου Σπυρίδωνα'], ['Αγ. Τρύφωνα', 'Αγίου Τρύφωνα'], ['Αγ. Σώστη', 'Αγίου Σώστη'], ['Αγ. Νικήτα', 'Αγίου Νικήτα'], ['Αγ. Θεράποντος', 'Αγίου Θεράποντος'], ['Αγ. Συμεών', 'Αγίου Συμεών'], ['ΑΓ. ΣΟΦΙΑ', 'Αγία ΣΟΦΙΑ'], ['Αγ. Μαρίνα', 'Αγία Μαρίνα'], ['Αγ. Πάντων', 'Αγίων Πάντων'], ['Αγ.Παρασκευής 12', 'Αγίας Παρασκευής 12'], ['Λ.Κηφισίας 20', 'Λεωφόρος Κηφισίας 20'], ['Ερμού 5, Αγ.Παρασκευή', 'Ερμού 5, Αγία Παρασκευή']]) assert.equal(a.expand(x), y);
  assert.equal(a.fold('ΧΑΛΆΝΔΡΙ'), a.fold('χαλανδρι'));
  assert.deepEqual(a.cleanBias({lat: 38.04123, lng: 23.79987}), {lat: 38.04, lng: 23.8});
  assert.equal(a.cleanBias({lat: 48.85, lng: 2.35}), null, 'Παρίσι');
  assert.equal(a.cleanBias(null), null);
});

test('κανένα log με αναζήτηση, θέση ή στοιχεία· σφάλμα παρόχου = μόνο κωδικός', async () => {
  const logs = [], orig = console.error;
  console.error = (...x) => logs.push(x.join(' '));
  try {
    const {deps} = fakes({providerStatus: 500});
    const r = await g.handle(req({q: 'Αγ. Παρασκευής 12, Χαλάνδρι'}), deps);
    assert.equal(r.status, 502);
    assert.deepEqual(await r.json(), {error: 'geocode_failed'});
  } finally { console.error = orig; }
  assert.deepEqual(logs, ['geocode: provider_500']);
  const src = fs.readFileSync(new URL('../supabase/functions/geocode/handler.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /console\.(log|error|warn)\([^)]*\b(q|text|bias|lat|lng|jwt|uid)\b/);
  assert.doesNotMatch(src, /nominatim\.openstreetmap\.org/i, 'ποτέ το δημόσιο Nominatim');
});

test('CORS της function: ergolav.app και localhost, με content-type (αλλιώς ο browser κόβει το αίτημα)', () => {
  for(const o of ['https://ergolav.app', 'http://localhost:8087', 'http://127.0.0.1:8087']) assert.ok(g.ALLOWED_ORIGINS.includes(o), o);
  const h = g.corsHeaders('https://ergolav.app');
  assert.match(h['Access-Control-Allow-Headers'], /content-type/);
  assert.match(h['Access-Control-Allow-Headers'], /authorization/);
  assert.match(h['Access-Control-Allow-Headers'], /apikey/);
  assert.equal(g.corsHeaders('https://evil.example')['Access-Control-Allow-Origin'], undefined);
  assert.match(g.USER_AGENT, /^ergolav-geocode\//);
});
