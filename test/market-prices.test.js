// «Τι χρεώνουν οι άλλοι» (MARKET_PRICES_ENABLED): τι φεύγει από την εφαρμογή, τι δείχνει, και ότι οι κανόνες ανωνυμίας είναι
// στη βάση. Οι κανόνες δοκιμάζονται σε πραγματική PostgreSQL από το supabase/tests/market-prices.sql (run-local.sh):
// 4 τεχνικοί → τίποτα, 5 → εύρος, καμία απάντηση με user_id ή μεμονωμένη τιμή, η «Συμμετοχή» κλειστή αφαιρεί τον τεχνικό.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let data;
beforeEach(() => {
  data = {};
  globalThis.localStorage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; },
    key: i => Object.keys(data)[i] ?? null, get length(){ return Object.keys(data).length; }};
});
const m = await import('../src/market-prices.js');
const h = await import('../src/history.js');
const CONFIG = await import('../src/config.js');
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('flag: MARKET_PRICES_ENABLED κλειστό (μέχρι τον νομικό έλεγχο), μόνο μέσω FLAGS, ποτέ στο demo', () => {
  assert.equal(CONFIG.MARKET_PRICES_ENABLED, false);
  assert.ok(!('MARKET_PRICES_ENABLED' in CONFIG.MAX_FLAGS));
  assert.match(read('src/config.js'), /ΜΕΝΕΙ false μέχρι το «ναι» του Άγγελου, ΜΕΤΑ από νομικό έλεγχο/);
  const app = read('src/app.js');
  assert.match(app, /const MARKET_PRICES_ENABLED = FLAGS\.MARKET_PRICES_ENABLED === true && !DEMO_MODE;/);
  assert.doesNotMatch(app, /CONFIG\.MARKET_PRICES_ENABLED/);
  // χωρίς το flag: καμία κλήση στη βάση, κανένα κείμενο, οι γραμμές της προσφοράς όπως πριν
  assert.match(app, /const uid = MARKET_PRICES_ENABLED \? authUi\?\.userId\?\.\(\) : null;\s*if\(!uid\) return null;/);
  assert.match(app, /shares = MARKET_PRICES_ENABLED \? market\.laborShares\(lines, LABOR\) : \[\]/);
  assert.match(app, /return MARKET_PRICES_ENABLED \? market\.withLabor\(row, shares\[i\]\) : row;/);
  const html = read('index.html');
  const hidden = html.match(/(\.demo-basic[^{}]+)\{\s*display:\s*none\s*!important\s*\}/)[1].split(',').map(x => x.trim());
  assert.ok(hidden.includes('.demo-basic #mktBox') && hidden.includes('.demo-basic .mkt'));
  assert.match(html, /<div class="card acct-box" id="mktBox" hidden>/);
  assert.match(html, /<input type="checkbox" id="mktOn" checked> Συμμετοχή στα ανώνυμα στατιστικά τιμών/);
});

test('εργασία ανά γραμμή: ΜΟΝΟ με δική του εργασία, μοιρασμένη με βάση τον κατάλογο· όχι υλικά, όχι γραμμές εκτός καταλόγου', () => {
  const lines = [{id: 'wc', qty: 1, lab: 6000}, {id: 'pipe', qty: 10, lab: 400}, {id: '', added: true, qty: 1, lab: 0, mat: 5000},
    {id: 'silicone', qty: 1, lab: 0}];
  assert.deepEqual(m.laborShares(lines, null), [null, null, null, null], 'πρόταση καταλόγου: δεν λέει τι χρεώνει');
  assert.deepEqual(m.laborShares(lines, 0), [null, null, null, null]);
  assert.deepEqual(m.laborShares(lines, 15000), [{work: 'wc', lab: 9000}, {work: 'pipe', lab: 6000}, null, null]);
  assert.deepEqual(m.laborShares([{id: 'wc', qty: 1, lab: 0}], 10000), [null]);
  assert.deepEqual(m.laborShares([{id: 'Κακό', qty: 1, lab: 100}], 10000), [null]);
  const row = {name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 18000};
  assert.deepEqual(m.withLabor(row, {work: 'wc', lab: 9000}), {...row, work: 'wc', lab: 9000});
  assert.equal(m.withLabor(row, null), row);
  // Στη συσκευή η προσφορά κρατά μόνο έγκυρα work/lab· τίποτα άλλο δεν περνά.
  const q = {no: 1, at: Date.now(), title: 't', client: 'c', vatRate: 24, sum: {mat: 0, lab: 0, net: 0, vat: 0, total: 0},
    rows: [{...row, work: 'wc', lab: 9000, user_id: 'x'}, {...row, work: 'DROP TABLE', lab: 5}, {...row, work: 'wc', lab: -1}, row]};
  assert.deepEqual(h.clean(q).rows, [{...row, work: 'wc', lab: 9000}, row, row, row]);
});

test('απάντηση της βάσης: κρατά ΜΟΝΟ work/low/high/techs· όχι μία τιμή, όχι κάτω από 5 τεχνικούς, όχι εκτός 5 €', () => {
  assert.deepEqual(m.cleanRange({work: 'wc', low_cents: 4500, high_cents: 7000, techs: 8, user_id: 'u', cents: 5230}),
    {work: 'wc', low: 4500, high: 7000, techs: 8});
  for(const bad of [{work: 'wc', low_cents: 5000, high_cents: 5000, techs: 8}, {work: 'wc', low_cents: 4500, high_cents: 7000, techs: 4},
    {work: 'wc', low_cents: 4520, high_cents: 7000, techs: 8}, {work: 'wc', low_cents: 4500, high_cents: 7010, techs: 8},
    {work: 'wc', low_cents: 7000, high_cents: 4500, techs: 8}, {work: '<b>', low_cents: 4500, high_cents: 7000, techs: 8}, null])
    assert.equal(m.cleanRange(bad), null, JSON.stringify(bad));
});

test('κείμενο: «Στην περιοχή σου: 45–70 € … (από 8 τεχνικούς)», μόνο εύρος', () => {
  assert.equal(m.rangeText({low: 4500, high: 7000, techs: 8}, 'τεμ.'), 'Στην περιοχή σου: 45–70 €/τεμ. εργασία (από 8 τεχνικούς)');
  assert.equal(m.rangeText({low: 1000, high: 1500, techs: 12}, 'μ.'), 'Στην περιοχή σου: 10–15 €/μ. εργασία (από 12 τεχνικούς)');
  assert.equal(m.rangeText({low: 0, high: 500, techs: 5}, 'μ.'), 'Στην περιοχή σου: έως 5 €/μ. εργασία (από 5 τεχνικούς)');
  assert.equal(m.rangeText(null, 'μ.'), '');
});

function fakeClient(rows){
  const log = {rpc: [], upsert: [], select: []};
  const q = {select(c){ log.select.push(c); return q; }, eq(k, v){ log.select.push(`${k}=${v}`); return q; },
    maybeSingle: async () => ({data: rows.prefs ?? null, error: null}),
    upsert: async (r, o) => { log.upsert.push([r, o]); return {error: null}; }};
  return {log, client: {rpc: async (fn, args) => { log.rpc.push([fn, args]); return {data: rows.ranges ?? [], error: null}; }, from: () => q}};
}

test('κλήση: μόνο είδη καταλόγου (≤ 100, χωρίς διπλά)· ό,τι άλλο φέρει η απάντηση πετιέται', async () => {
  const f = fakeClient({ranges: [{work: 'wc', low_cents: 4500, high_cents: 7000, techs: 8, user_id: 'u1'}, {work: 'pipe', low_cents: 500, high_cents: 500, techs: 9}]});
  const got = await m.fetchRanges({client: f.client}, ['wc', 'wc', 'pipe', '', null, 'Χ', ...Array.from({length: 200}, (_, i) => `w${i}`)]);
  assert.equal(f.log.rpc[0][0], 'market_price_ranges');
  assert.deepEqual(f.log.rpc[0][1].p_works.slice(0, 3), ['wc', 'pipe', 'w0']);
  assert.equal(f.log.rpc[0][1].p_works.length, 100);
  assert.deepEqual([...got.entries()], [['wc', {work: 'wc', low: 4500, high: 7000, techs: 8}]]);
  assert.ok(!JSON.stringify([...got.values()]).includes('u1'));
  const none = fakeClient({});
  assert.equal((await m.fetchRanges({client: none.client}, ['', 'Χ'])).size, 0);
  assert.equal(none.log.rpc.length, 0, 'τίποτα έγκυρο: καμία κλήση');
});

test('μνήμη: κάθε είδος ζητιέται μία φορά· ενημέρωση μόνο όταν ήρθε εύρος· χωρίς λογαριασμό τίποτα', async () => {
  const f = fakeClient({ranges: [{work: 'wc', low_cents: 4500, high_cents: 7000, techs: 8}]});
  let updates = 0;
  const c = m.createMarketPrices({getDb: async () => ({client: f.client}), onUpdate: () => updates++});
  await c.want(['wc', 'pipe']);
  await c.want(['wc', 'pipe']);
  assert.equal(f.log.rpc.length, 1);
  assert.deepEqual(c.get('wc'), {work: 'wc', low: 4500, high: 7000, techs: 8});
  assert.equal(c.get('pipe'), null);
  assert.equal(updates, 1);
  c.forget(); await c.want(['wc']); assert.equal(f.log.rpc.length, 2);
  const off = m.createMarketPrices({getDb: async () => null});
  await off.want(['wc']); assert.equal(off.get('wc'), undefined);
});

test('ρυθμίσεις: συμμετοχή ανοιχτή από προεπιλογή, μόνο οι 13 περιφέρειες, γράφει μόνο τη δική του γραμμή', async () => {
  assert.deepEqual(await m.loadPrefs({client: fakeClient({}).client, userId: 'me'}), {participate: true, region: null});
  assert.deepEqual(await m.loadPrefs({client: fakeClient({prefs: {participate: false, region: 'GR-I'}}).client, userId: 'me'}), {participate: false, region: 'GR-I'});
  const f = fakeClient({});
  await m.savePrefs({client: f.client, userId: 'me'}, {participate: false, region: 'GR-M'});
  assert.deepEqual(f.log.upsert[0], [{user_id: 'me', participate: false, region: 'GR-M'}, {onConflict: 'user_id'}]);
  await assert.rejects(m.savePrefs({client: f.client, userId: 'me'}, {participate: true, region: 'GR-Z'}));
  await assert.rejects(m.savePrefs({client: f.client, userId: 'me'}, {participate: 'ναι', region: null}));
  assert.equal(m.REGIONS.length, 13);
});

test('migration: ο υπολογισμός είναι στη βάση με όλους τους κανόνες ανωνυμίας· RLS user_id = auth.uid()', () => {
  const sql = read('supabase/migrations/20261218000002_market_prices.sql');
  assert.match(sql, /participate boolean not null default true/);
  assert.match(sql, /language plpgsql stable security definer set search_path = ''/);
  assert.match(sql, /having count\(\*\) >= 5/);
  assert.match(sql, /now\(\) - interval '30 days'/);
  assert.match(sql, /percentile_cont\(0\.25\)[\s\S]*percentile_cont\(0\.75\)/);
  assert.match(sql, /floor\(r\.p25 \/ 500\) \* 500/);
  assert.match(sql, /ceil\(r\.p75 \/ 500\) \* 500/);
  assert.match(sql, /p\.participate and p\.region = my_region/);
  assert.match(sql, /returns table \(work text, low_cents integer, high_cents integer, techs integer\)/);
  assert.doesNotMatch(sql.slice(sql.indexOf('returns table'), sql.indexOf('language plpgsql stable')), /user_id/);
  assert.match(sql, /revoke all on function public\.market_price_ranges\(text\[\]\) from public, anon, authenticated, service_role;\s*grant execute on function public\.market_price_ranges\(text\[\]\) to authenticated;/);
  for(const op of ['select', 'insert', 'update']) assert.match(sql, new RegExp(`market_price_prefs: ${op === 'select' ? 'read' : op} own[\\s\\S]*?user_id = \\(select auth\\.uid\\(\\)\\)`));
  assert.doesNotMatch(sql, /for delete/);
  // ο έλεγχος σε πραγματική PostgreSQL τρέχει και καλύπτει τα ζητούμενα
  assert.match(read('supabase/tests/run-local.sh'), /market-prices\.sql/);
  const t = read('supabase/tests/market-prices.sql');
  for(const s of ['με 4 τεχνικούς', 'λάθος εύρος', 'περιέχει user_id, πελάτη ή μεμονωμένη τιμή', 'βγήκε από τα στατιστικά μετράει ακόμα'])
    assert.ok(t.includes(s), s);
  assert.match(read('supabase/functions/delete-account/handler.ts'), /'market_price_prefs'/);
});
