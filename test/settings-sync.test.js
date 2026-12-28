// Συγχρονισμός ρυθμίσεων και μνήμης του τεχνίτη (src/settings-sync.js): ίδια δεδομένα σε κάθε συσκευή του λογαριασμού.
// Δύο «συσκευές» = δύο ξεχωριστά localStorage, ένας ψεύτικος server με τους ΙΔΙΟΥΣ κανόνες με τη βάση
// (supabase/migrations/20261203000000_user_settings.sql): ο καθένας μόνο τα δικά του (RLS), νεότερο κερδίζει ανά κλειδί,
// synced_at από τον server. Καλύπτει: συγχρονισμό, νέα συσκευή, χωρίς σήμα, συγκρούσεις, κοινή συσκευή, αποσύνδεση.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// ── Συσκευές: κάθε μία με το δικό της localStorage· use(d) = «τώρα δουλεύουμε σε αυτή» ──
function device(initial = {}){
  const data = {...initial};
  return {data, ls: {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; },
    key: i => Object.keys(data)[i] ?? null, get length(){ return Object.keys(data).length; }}};
}
const use = d => { globalThis.localStorage = d.ls; return d; };
use(device());

const S = await import('../src/settings-sync.js');
const prices = await import('../src/prices.js');
const an = await import('../src/analysis-store.js');
const ax = await import('../src/allaxe-store.js');
const h = await import('../src/history.js');
const prof = await import('../src/profile.js');
const { ANALYSES } = await import('../src/analyses-data.js');
const { applyRewrite } = await import('../src/rewrite-client.js');
// Μια έγκυρη εκδοχή του τεχνίτη (ίδια με το analysis-store.test.js).
const WC = 'plumb-wc-wall-hung';
const mine = applyRewrite(ANALYSES[WC], {scope: 'item', section: 'steps', item_id: `${WC}.steps.3`}, ['Συνδέουμε το νερό και την αποχέτευση της λεκάνης.']).analysis;

const A = '00000000-0000-4000-8000-0000000000a1', B = '00000000-0000-4000-8000-0000000000b1';
const T0 = Date.parse('2026-12-01T10:00:00Z');
const analysis = (id, title = 'Αλλαγή λεκάνης') => ({id, title, sections: [{title: 'Βήματα', items: ['Αποξήλωση', 'Τοποθέτηση']}]});

/** Ψεύτικο Supabase: user_settings με RLS (ο client βλέπει/γράφει μόνο του uid του) και trigger «νεότερο κερδίζει». */
function server(){
  const rows = new Map();          // `${user_id}|${key}` → γραμμή
  let tick = 0;
  const ts = () => `2026-12-03T10:00:00.${String(++tick).padStart(6, '0')}+00:00`;
  const srv = {rows, calls: 0, down: false, mine: uid => [...rows.values()].filter(r => r.user_id === uid),
    client(uid){
      return {from(table){
        assert.equal(table, 'user_settings');
        return {
          select(){
            const f = {};
            const q = {eq(k, v){ f[k] = v; return q; }, gte(k, v){ f.gte = v; return q; }, order(){ return q; },
              async limit(n){
                srv.calls++;
                if(srv.down) return {data: null, error: {message: 'Failed to fetch'}};
                // RLS: μόνο του uid, όποιο κι αν ζητηθεί
                const out = [...rows.values()].filter(r => r.user_id === uid && r.user_id === f.user_id && r.synced_at >= f.gte)
                  .sort((a, b) => a.synced_at.localeCompare(b.synced_at)).slice(0, n);
                return {data: structuredClone(out), error: null};
              }};
            return q;
          },
          async upsert(list, opts){
            srv.calls++;
            assert.equal(opts.onConflict, 'user_id,key');
            if(srv.down) return {error: {message: 'Failed to fetch'}};
            for(const r of list){
              if(r.user_id !== uid) return {error: {code: '42501', message: 'new row violates row-level security policy'}};
              if(JSON.stringify(r.value ?? null).length > 60000) return {error: {code: '23514'}};
              const k = `${r.user_id}|${r.key}`, old = rows.get(k);
              if(old && Date.parse(r.updated_at) <= Date.parse(old.updated_at)) continue;    // trigger: νεότερο κερδίζει
              rows.set(k, {...structuredClone(r), synced_at: ts()});
            }
            return {error: null};
          },
        };
      }};
    }};
  return srv;
}
const db = (srv, uid) => ({client: srv.client(uid), userId: uid});
/** Σύνδεση του uid στη συσκευή (όπως κάνει η εφαρμογή σε κάθε κλήση της βάσης) και ένας γύρος. */
async function sync(d, srv, uid){ use(d); S.claimDevice(uid); return S.syncSettings(db(srv, uid)); }

let srv, phone, laptop;
beforeEach(() => { srv = server(); phone = device(); laptop = device(); use(phone); });

test('φτιάχνω στο κινητό → εμφανίζεται στο laptop: ΦΠΑ, μνήμη τιμών, εκδοχή ανάλυσης, κανόνες ύφους', async () => {
  use(phone);
  S.saveVat(13, T0);
  prices.remember('lekani|K1', 12500, T0);
  assert.equal(an.saveVersion(mine), true);
  an.addRule('Πάντα με λίγα λόγια');
  const up = await sync(phone, srv, A);
  assert.equal(up.pushed, 4);
  assert.deepEqual(srv.mine(A).map(r => r.key).sort(), ['price:lekani|K1', 'styleRules', 'vat', `version:${WC}`]);

  // νέα συσκευή: μετά τη σύνδεση κατεβαίνουν όλα
  const down = await sync(laptop, srv, A);
  assert.equal(down.pulled, 4);
  assert.equal(S.loadVat(), 13);
  assert.deepEqual(prices.history('lekani|K1'), [{c: 12500, at: T0}]);
  assert.deepEqual(an.getVersion(WC), mine);
  assert.deepEqual(an.listRules().map(r => r.text), ['Πάντα με λίγα λόγια']);
  assert.equal((await sync(laptop, srv, A)).pushed, 0, 'ό,τι ήρθε από τον λογαριασμό δεν ξαναπάει πίσω');
});

test('αλλάζω στο laptop → αλλάζει στο κινητό· και «Επαναφορά» ανάλυσης φτάνει ως σβήσιμο', async () => {
  use(phone); S.saveVat(24, T0); assert.equal(an.saveVersion(mine), true);
  await sync(phone, srv, A);
  await sync(laptop, srv, A);
  use(laptop); assert.deepEqual(an.getVersion(WC), mine, 'έφτασε στο laptop');
  S.saveVat(6, T0 + 60e3); an.resetVersion(WC, Date.now() + 1000);
  await sync(laptop, srv, A);
  await sync(phone, srv, A);
  use(phone);
  assert.equal(S.loadVat(), 6);
  assert.equal(an.getVersion(WC), null, 'η εκδοχή σβήστηκε και στο κινητό');
});

test('σύγκρουση: η ίδια ρύθμιση αλλαγμένη σε δύο συσκευές χωρίς σήμα → κερδίζει η πιο πρόσφατη αλλαγή, όποια κι αν συγχρονίσει πρώτη', async () => {
  for(const firstOnline of ['phone', 'laptop']){
    srv = server(); phone = device(); laptop = device();
    use(phone); S.saveVat(24, T0); await sync(phone, srv, A); await sync(laptop, srv, A);
    // και οι δύο χωρίς σήμα: κινητό 13% στις 10:05, laptop 6% στις 10:10 (νεότερο)
    use(phone); S.saveVat(13, T0 + 5 * 60e3);
    use(laptop); S.saveVat(6, T0 + 10 * 60e3);
    const order = firstOnline === 'phone' ? [phone, laptop, phone] : [laptop, phone, laptop];
    for(const d of order) await sync(d, srv, A);
    use(phone); assert.equal(S.loadVat(), 6, `${firstOnline} πρώτο: κινητό`);
    use(laptop); assert.equal(S.loadVat(), 6, `${firstOnline} πρώτο: laptop`);
    assert.equal(srv.mine(A).find(r => r.key === 'vat').value, 6, `${firstOnline} πρώτο: λογαριασμός`);
  }
});

test('σύγκρουση ανά κλειδί: δύο συσκευές θυμούνται τιμές ΔΙΑΦΟΡΕΤΙΚΩΝ ειδών → κρατιούνται και οι δύο', async () => {
  use(phone); prices.remember('lekani|K1', 12000, T0);
  use(laptop); prices.remember('niptiras|N1', 8000, T0 + 1);
  await sync(phone, srv, A); await sync(laptop, srv, A); await sync(phone, srv, A);
  for(const d of [phone, laptop]){
    use(d);
    assert.equal(prices.history('lekani|K1')[0]?.c, 12000);
    assert.equal(prices.history('niptiras|N1')[0]?.c, 8000);
  }
});

test('σύγκρουση με ίδια ώρα: μένει ό,τι υπάρχει (και στον server και στη συσκευή)', async () => {
  use(phone); S.saveVat(13, T0); await sync(phone, srv, A);
  use(laptop); S.saveVat(6, T0);
  await sync(laptop, srv, A);
  assert.equal(srv.mine(A).find(r => r.key === 'vat').value, 13, 'ο server κράτησε την πρώτη');
  use(laptop); assert.equal(S.loadVat(), 6, 'η συσκευή κράτησε τη δική της (ίδια ώρα: τίποτα δεν πατιέται)');
});

test('χωρίς σήμα: σφάλμα δικτύου, τίποτα δεν χάνεται· εκκρεμεί και ανεβαίνει μόλις γυρίσει το σήμα', async () => {
  use(phone); S.claimDevice(A); S.saveVat(9, T0); prices.remember('lekani|K1', 15000, T0);
  srv.down = true;
  await assert.rejects(S.syncSettings(db(srv, A)));
  assert.equal(S.pendingCount(A), 2);
  assert.equal(S.loadVat(), 9);
  srv.down = false;
  const r = await S.syncSettings(db(srv, A));
  assert.equal(r.pushed, 2);
  assert.equal(S.pendingCount(A), 0);
});

test('createSettingsSync: χωρίς λογαριασμό ή σήμα (getDb → null) καμία κλήση· σφάλμα → null, ποτέ exception', async () => {
  use(phone); S.claimDevice(A); S.saveVat(9, T0);
  let pulled = 0;
  const off = S.createSettingsSync({getDb: async () => null});
  assert.equal(await off.run(), null);
  assert.equal(srv.calls, 0);
  srv.down = true;
  const bad = S.createSettingsSync({getDb: async () => db(srv, A)});
  assert.equal(await bad.run(), null);
  srv.down = false;
  await sync(laptop, srv, A); use(laptop); S.saveVat(4, T0 + 1); await S.syncSettings(db(srv, A));
  use(phone);
  const ok = S.createSettingsSync({getDb: async () => db(srv, A), onPulled: () => { pulled++; }});
  const r = await ok.run();
  assert.ok(r); assert.equal(pulled, 1);
  assert.equal(S.loadVat(), 4);
});

test('νέα συσκευή: ανάλυση ανά προσφορά (στιγμιότυπο του PDF) ταξιδεύει με το id της προσφοράς, όχι με τον αριθμό', async () => {
  const q = {no: 5, at: T0, title: 'μπάνιο', client: 'Πελάτης', rows: [{name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 12000}],
    sum: {mat: 12000, lab: 5000, net: 17000, vat: 4080, total: 21080}, vatRate: 24, profile: {name: 'Ν', trade: '', phone: ''}};
  use(phone); h.saveQuote(q); h.ensureIds();
  const id = h.listQuotes()[0].id;
  ax.saveQuoteSnapshot(5, 'sig-1', [{id: 't1', lines: [0], analysis: analysis('t1'), pick: null}]);
  await sync(phone, srv, A);
  assert.ok(srv.mine(A).some(r => r.key === `qa:${id}`));
  // στο laptop η προσφορά (ίδιο id) έχει άλλον αριθμό: το στιγμιότυπο πάει στη σωστή
  use(laptop); h.saveQuote({...q, id, no: 12});
  await sync(laptop, srv, A);
  use(laptop);
  assert.equal(ax.quoteSnapshot(12)?.sig, 'sig-1');
  assert.equal(ax.quoteSnapshot(5), null);
});

test('μη αξιόπιστα δεδομένα από τον server: άκυρος ΦΠΑ, χαλασμένη ανάλυση, άκυρες τιμές → αγνοούνται', async () => {
  srv.rows.set(`${A}|vat`, {user_id: A, key: 'vat', value: 7.25, updated_at: '2026-12-02T10:00:00Z', synced_at: '2026-12-02T10:00:00.1+00:00'});
  srv.rows.set(`${A}|version:t1`, {user_id: A, key: 'version:t1', value: {id: 'άλλο', title: 1}, updated_at: '2026-12-02T10:00:00Z', synced_at: '2026-12-02T10:00:00.2+00:00'});
  srv.rows.set(`${A}|price:x`, {user_id: A, key: 'price:x', value: [{c: -5, at: 1}, {c: 'x'}], updated_at: '2026-12-02T10:00:00Z', synced_at: '2026-12-02T10:00:00.3+00:00'});
  const r = await sync(laptop, srv, A);
  use(laptop);
  assert.equal(S.loadVat(), 24);
  assert.equal(an.getVersion('t1'), null);
  assert.deepEqual(prices.history('x'), []);
  assert.ok(r.pulled <= 1);
});

test('πολύ μεγάλη τιμή (> MAX_VALUE_CHARS): μένει στη συσκευή, δεν μπλοκάρει τα υπόλοιπα ούτε την αποσύνδεση', async () => {
  use(phone); S.claimDevice(A);
  h.saveQuote({no: 1, at: T0, title: 't', client: 'Π', rows: [], sum: {mat: 0, lab: 0, net: 0, vat: 0, total: 0}, vatRate: 24, profile: {}});
  h.ensureIds(); h.claimUnowned(A);
  ax.saveQuoteSnapshot(1, 'sig', [{id: 'x', lines: [0], analysis: {text: 'α'.repeat(S.MAX_VALUE_CHARS + 10)}, pick: null}]);
  S.saveVat(13, T0);
  const r = await S.syncSettings(db(srv, A));
  assert.equal(r.pushed, 1);
  assert.deepEqual(srv.mine(A).map(x => x.key), ['vat']);
  assert.equal(S.pendingCount(A), 0);
});

test('παλιός ΦΠΑ χωρίς ώρα (πριν από τον συγχρονισμό): ανεβαίνει αν ο λογαριασμός δεν έχει· αλλιώς κερδίζει του λογαριασμού', async () => {
  use(phone); localStorage.setItem(S.VAT, '13');
  await sync(phone, srv, A);
  assert.equal(srv.mine(A)[0].value, 13);
  use(laptop); localStorage.setItem(S.VAT, '6');
  await sync(laptop, srv, A);
  use(laptop);
  assert.equal(S.loadVat(), 13, 'όλες οι συσκευές καταλήγουν στον ίδιο ΦΠΑ');
});

// ── Κοινή συσκευή (εύρημα H4): τίποτα δεν ανεβαίνει σε λάθος λογαριασμό ──
test('κοινή συσκευή: τα δεδομένα του Α ΔΕΝ ανεβαίνουν ποτέ στον Β· όταν συνδεθεί ο Β σβήνονται και κατεβαίνουν τα δικά του', async () => {
  use(phone); S.saveVat(13, T0); prices.remember('lekani|K1', 12000, T0); prof.saveProfile({name: 'Επιχείρηση Α', trade: '', phone: ''});
  await sync(phone, srv, A);
  // ο Β έχει ήδη δικό του ΦΠΑ στον λογαριασμό (από άλλη συσκευή)
  use(laptop); S.saveVat(6, T0); await sync(laptop, srv, B);
  // ο Α αποσυνδέεται ΧΩΡΙΣ σβήσιμο, συνδέεται ο Β στο ίδιο κινητό
  use(phone);
  assert.equal(S.claimDevice(B), 'reset');
  assert.equal(prof.loadProfile(), null, 'τα στοιχεία επιχείρησης του Α έφυγαν από την οθόνη του Β');
  assert.deepEqual(prices.history('lekani|K1'), []);
  await S.syncSettings(db(srv, B));
  assert.equal(S.loadVat(), 6, 'του Β');
  assert.deepEqual(srv.mine(B).map(r => r.key), ['vat'], 'τίποτα του Α στον λογαριασμό του Β');
  assert.equal(srv.mine(A).length, 2, 'ο Α ανέπαφος');
});

test('κοινή συσκευή: συγχρονισμός χωρίς να ανήκει η συσκευή στον χρήστη → καμία κλήση (skipped)', async () => {
  use(phone); S.claimDevice(A); S.saveVat(13, T0);
  const r = await S.syncSettings(db(srv, B));
  assert.ok(r.skipped);
  assert.equal(srv.calls, 0);
  assert.equal(S.pendingCount(B), 0);
});

test('δεδομένα από πριν τον συγχρονισμό (χωρίς ιδιοκτήτη): τα παίρνει ο πρώτος που συνδέεται', async () => {
  use(phone); prices.remember('lekani|K1', 12000, T0);
  assert.equal(S.claimDevice(A), 'claimed');
  assert.equal(prices.history('lekani|K1')[0].c, 12000, 'δεν σβήστηκαν');
  assert.equal(S.claimDevice(A), 'same');
});

// ── Αποσύνδεση: σβήνονται από τη συσκευή όλα τα δεδομένα του λογαριασμού ──
test('αποσύνδεση με σβήσιμο: φεύγουν προσφορές, στοιχεία, λογότυπα, τιμές, κανόνες, αναλύσεις, ρυθμίσεις και αντίγραφα· μένουν οι ρυθμίσεις συσκευής', async () => {
  const keep = {'ergolav.calView': 'list', 'ergolav.deviceId': '11111111-2222-4333-8444-555555555555', 'ergolav.botMetrics': '[]',
    'ergolav.iosHint': '1', 'sb-abc-auth-token': '{}', 'other.app': 'x'};
  const d = use(device({...keep}));
  S.claimDevice(A);
  S.saveVat(13, T0); prices.remember('k', 100, T0); assert.equal(an.saveVersion(mine), true); an.addRule('Λίγα λόγια');
  ax.setCaseRule('lekani', {type: 'κρεμαστή'}, 'κρεμαστή'); ax.saveLibrary('Σίτες', {kind: 'own', analysis: analysis('s')});
  prof.saveProfile({name: 'Επιχείρηση', trade: '', phone: '', logo: 'data:image/png;base64,AAAA'});
  prof.backupProfile(T0);
  localStorage.setItem('ergolav.quotes.backup.2026-11-20', '[{"client":"Πελάτης"}]');
  localStorage.setItem('ergolav.customProducts', '{}'); localStorage.setItem('ergolav.account.pendingUpload', '1'); localStorage.setItem('ergolav.account.deleting', '{}');
  h.saveQuote({no: 1, at: T0, title: 't', client: 'Πελάτης Α', rows: [], sum: {mat: 0, lab: 0, net: 0, vat: 0, total: 0}, vatRate: 24, profile: {}});
  h.ensureIds(); h.claimUnowned(A);
  S.wipeAccountData(A);
  const left = Object.keys(d.data).sort();
  assert.deepEqual(left, Object.keys(keep).sort(), `έμειναν: ${left.join(', ')}`);
});

test('αποσύνδεση με σβήσιμο σε κοινή συσκευή: οι προσφορές του άλλου λογαριασμού μένουν', async () => {
  use(phone);
  const q = n => ({no: n, at: T0 + n, title: 't', client: `Πελάτης ${n}`, rows: [], sum: {mat: 0, lab: 0, net: 0, vat: 0, total: 0}, vatRate: 24, profile: {}});
  h.saveQuote(q(1)); h.ensureIds(); h.claimUnowned(B);           // του Β, από πριν
  h.saveQuote(q(2)); h.ensureIds(); h.claimUnowned(A);           // του Α
  S.claimDevice(A);
  S.wipeAccountData(A);
  h.setViewer(() => B);
  assert.deepEqual(h.listQuotes().map(x => x.client), ['Πελάτης 1']);
  h.setViewer(null);
});

// ── RLS: η migration (ο πραγματικός έλεγχος τρέχει στη βάση: supabase/tests/settings-rls.sql → «SETTINGS RLS OK») ──
test('migration user_settings: RLS, πολιτικές μόνο για τα δικά του (auth.uid), ΚΑΜΙΑ για delete, όχι anon, trigger «νεότερο κερδίζει»', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261203000000_user_settings.sql', import.meta.url), 'utf8');
  assert.match(sql, /alter table public\.user_settings enable row level security/);
  const policies = [...sql.matchAll(/create policy "[^"]+" on public\.user_settings for (\w+) to (\w+)\s+(?:using|with check) \(user_id = \(select auth\.uid\(\)\)\)/g)];
  assert.deepEqual(policies.map(m => m[1]).sort(), ['insert', 'select', 'update']);
  assert.ok(policies.every(m => m[2] === 'authenticated'));
  assert.doesNotMatch(sql, /for (delete|all) to/);
  assert.match(sql, /revoke all on public\.user_settings from anon/);
  assert.match(sql, /grant select, insert, update on public\.user_settings to authenticated/);
  assert.match(sql, /if new\.updated_at <= old\.updated_at then return null/);
  assert.match(sql, /references auth\.users \(id\) on delete cascade/);
  const t = fs.readFileSync(new URL('../supabase/tests/settings-rls.sql', import.meta.url), 'utf8');
  assert.match(t, /ο Α βλέπει % ρυθμίσεις του Β/);
  assert.match(t, /SETTINGS RLS OK/);
});

test('ψεύτικος server = RLS: ο χρήστης Α δεν βλέπει ούτε αλλάζει τα δεδομένα του Β', async () => {
  use(laptop); S.saveVat(6, T0); await sync(laptop, srv, B);
  use(phone);
  S.claimDevice(A);
  const {data} = await srv.client(A).from('user_settings').select().eq('user_id', B).gte('synced_at', S.EPOCH).order().limit(500);
  assert.deepEqual(data, []);
  const {error} = await srv.client(A).from('user_settings').upsert([{user_id: B, key: 'vat', value: 0, updated_at: new Date().toISOString()}], {onConflict: 'user_id,key'});
  assert.equal(error.code, '42501');
  assert.equal(srv.mine(B)[0].value, 6);
});

test('monitoring: αποτυχία με σύνδεση → onError (για το Sentry)· χωρίς σήμα (getDb null) → τίποτα', async () => {
  use(phone); S.claimDevice(A); S.saveVat(9, T0);
  const errs = [];
  await S.createSettingsSync({getDb: async () => null, onError: e => errs.push(e)}).run();
  assert.equal(errs.length, 0, 'χωρίς σήμα δεν είναι σφάλμα');
  srv.down = true;
  await S.createSettingsSync({getDb: async () => db(srv, A), onError: e => errs.push(e)}).run();
  assert.equal(errs.length, 1);
});

test('κοινή συσκευή: όσα του Α δεν πρόλαβαν να ανέβουν μπαίνουν στην άκρη, ο Β δεν τα παίρνει, και γυρίζουν στον Α', async () => {
  use(phone); prices.remember('lekani|K1', 12000, T0); prof.saveProfile({name: 'Επιχείρηση Α', trade: '', phone: ''}); S.claimDevice(A); prices.remember('niptiras|K2', 7700, T0 + 5);      // χωρίς σήμα: δεν ανέβηκε τίποτα
  assert.equal(S.claimDevice(B), 'reset'); assert.equal(prof.loadProfile(), null); assert.deepEqual(prices.history('niptiras|K2'), []); prices.remember('vrisi|K3', 900, T0 + 9);
  await S.syncSettings(db(srv, B)); assert.deepEqual(srv.mine(B).map(r => r.key), ['price:vrisi|K3'], 'μόνο του Β');
  assert.equal(S.claimDevice(A), 'reset'); assert.equal(prof.loadProfile().name, 'Επιχείρηση Α'); assert.equal(prices.history('niptiras|K2')[0].c, 7700); assert.deepEqual(prices.history('vrisi|K3'), [], 'ούτε ο Α του Β');
  await S.syncSettings(db(srv, A)); assert.deepEqual(srv.mine(A).map(r => r.key).sort(), ['price:lekani|K1', 'price:niptiras|K2']); assert.equal([...Array(localStorage.length).keys()].some(i => localStorage.key(i).startsWith(S.KEPT + A)), false);
});

test('στοιχεία χωρίς ιδιοκτήτη σε κινητό με δύο λογαριασμούς: δεν ανεβαίνουν πριν απαντήσει, και το «όχι» δεν σβήνει τίποτα', async () => {
  for(const how of ['shared', 'profile']){
    use(phone = device()); prices.remember('lekani|K1', 12000, T0); S.saveVat(13, T0); localStorage.setItem('ergolav.quoteNo', '57'); if(how === 'profile') localStorage.setItem('ergolav.account.profileSynced', B);
    assert.equal(S.claimDevice(A, {shared: how === 'shared'}), 'reset', how); assert.equal(S.pendingCount(A), 0); assert.equal(localStorage.getItem('ergolav.quoteNo'), '57', 'ο αριθμός δεν ξαναρχίζει'); assert.equal(S.unsure(A), true); assert.equal(S.unsure(B), false);
    S.answer(A, false); assert.equal(S.unsure(A), false); assert.equal(S.pendingCount(A), 0);
    assert.equal(S.claimDevice(B, {shared: true}), 'reset'); assert.equal(S.unsure(B), true); prices.remember('lekani|K1', 9000, T0 + 9); S.answer(B, true);
    assert.deepEqual(prices.history('lekani|K1').map(e => e.c), [9000, 12000], 'ενώνονται'); assert.equal(S.loadVat(), 13); assert.equal(S.unsure(B), false);
  }
});

test('μόνος του σε κινητό, από πριν: τα παίρνει χωρίς ερώτηση', () => {
  use(phone = device()); prices.remember('lekani|K1', 12000, T0); localStorage.setItem('ergolav.account.profileSynced', A);
  assert.equal(S.claimDevice(A), 'claimed'); assert.equal(S.unsure(A), false); assert.equal(S.pendingCount(A), 1);
});

test('γεμάτη συσκευή: αν δεν χωρά, δεν σβήνεται τίποτα και δεν ανεβαίνει τίποτα· αν χωρά έστω το ίδιο, γυρίζουν όλα', async () => {
  use(phone = device()); S.claimDevice(A); prices.remember('lekani|K1', 7700, T0); prof.saveProfile({name: 'Επιχείρηση Α', trade: '', phone: ''}); S.saveVat(9, T0);
  const m = localStorage, set = m.setItem, before = JSON.stringify([m.getItem('ergolav.prices'), m.getItem('ergolav.vat'), m.getItem('ergolav.profile')]), size = () => { let n = 0; for(let i = 0; i < m.length; i++) n += m.key(i).length + m.getItem(m.key(i)).length; return n; };
  const limit = extra => { const cap = size() + extra; m.setItem = (k, v) => { if(size() - (m.getItem(k)?.length ?? -k.length) + String(v).length > cap) throw Object.assign(new Error('q'), {name: 'QuotaExceededError'}); set.call(m, k, v); }; };
  limit(0); assert.equal(S.claimDevice(B), 'full'); assert.equal(S.deviceOwner(), A); assert.equal(JSON.stringify([m.getItem('ergolav.prices'), m.getItem('ergolav.vat'), m.getItem('ergolav.profile')]), before); assert.equal((await S.syncSettings(db(srv, B))).skipped, true);
  limit(2500); assert.equal(S.claimDevice(B), 'reset'); assert.deepEqual(prices.history('lekani|K1'), []); assert.equal(S.claimDevice(A), 'reset');
  assert.equal(JSON.stringify([m.getItem('ergolav.prices'), m.getItem('ergolav.vat'), m.getItem('ergolav.profile')]), before); m.setItem = set;
});

test('γύρισε στα δικά του, αλλά στο μεταξύ έγραψε κι άλλα: ενώνονται, και ο αριθμός είναι ο μεγαλύτερος', () => {
  use(phone = device()); S.claimDevice(A); prices.remember('lekani|K1', 7700, T0); localStorage.setItem('ergolav.quoteNo', '57'); S.claimDevice(B); S.wipeAccountData(B);
  prices.remember('lekani|K1', 8000, T0 + 9); prices.remember('vrisi|K3', 900, T0 + 9); localStorage.setItem('ergolav.quoteNo', '1');
  assert.equal(S.claimDevice(A), 'claimed'); assert.deepEqual(prices.history('lekani|K1').map(e => e.c), [8000, 7700]); assert.equal(prices.history('vrisi|K3')[0].c, 900); assert.equal(localStorage.getItem('ergolav.quoteNo'), '57');
  assert.equal([...Array(localStorage.length).keys()].some(i => localStorage.key(i).startsWith(S.KEPT)), false);
});

test('«Ναι, δικές μου» πάνω σε στοιχεία από άλλο κινητό: ανά εγγραφή κερδίζει ολόκληρη η νεότερη, ποτέ ανάμεικτη', () => {
  use(phone = device()); const put = o => localStorage.setItem(S.SYNCED_KEYS[3], JSON.stringify(o)), one = analysis('t1', 'Νεότερη εδώ'); put({t1: {analysis: one, updated: T0 + 50}, t2: {analysis: analysis('t2', 'Παλιά εδώ'), updated: T0}}); S.saveVat(13, T0 + 50); localStorage.setItem('ergolav.customProducts', JSON.stringify({a: {name: 'α', cents: 900, at: T0 + 50}, b: {name: 'β', cents: 100, at: T0}}));
  S.claimDevice(A, {shared: true}); put({t1: {analysis: {...analysis('t1', 'Παλιά αλλού'), extra: 'x'}, updated: T0}, t2: {analysis: analysis('t2', 'Νεότερη αλλού'), updated: T0 + 90}}); S.saveVat(24, T0 + 5); localStorage.setItem('ergolav.customProducts', JSON.stringify({a: {name: 'α', cents: 500, at: T0}, b: {name: 'β', cents: 700, at: T0 + 90}}));
  S.answer(A, true); const v = an.allVersions(); assert.deepEqual(v.t1.analysis, one); assert.equal(v.t2.analysis.title, 'Νεότερη αλλού'); assert.equal(S.loadVat(), 13); const c = JSON.parse(localStorage.getItem('ergolav.customProducts')); assert.deepEqual([c.a.cents, c.b.cents], [900, 700]); assert.equal(S.unsure(A), false);
});

test('γεμάτη συσκευή χωρίς ιδιοκτήτη: ο μοναδικός λογαριασμός δεν κλειδώνεται έξω· με άγνωστα στοιχεία μπαίνει, αλλά τίποτα δεν ανεβαίνει', async () => {
  for(const [opts, want] of [[{}, 'unset'], [{shared: true}, 'hold']]){
    use(phone = device()); prices.remember('lekani|K1', 7700, T0); const m = localStorage, set = m.setItem, was = m.getItem('ergolav.prices'), size = () => { let n = 0; for(let i = 0; i < m.length; i++) n += m.key(i).length + m.getItem(m.key(i)).length; return n; }, cap = size() + 20; m.setItem = (k, v) => { if(size() - (m.getItem(k)?.length ?? -k.length) + String(v).length > cap) throw Object.assign(new Error('q'), {name: 'QuotaExceededError'}); set.call(m, k, v); };
    assert.equal(S.claimDevice(A, opts), want); m.setItem = set; assert.equal(m.getItem('ergolav.prices'), was); assert.equal((await S.syncSettings(db(srv, A))).skipped, true); assert.equal(S.claimDevice(A, opts), want === 'hold' ? 'reset' : 'claimed', 'μόλις γίνει χώρος');
  }
});

test('γεμάτη συσκευή, τα στοιχεία επιχείρησης γράφουν ότι είναι του Α: ο Β δεν μπαίνει, ο Α μπαίνει', () => {
  for(const [uid, want] of [[B, 'full'], [A, 'hold']]){
    use(phone = device()); prof.saveProfile({name: 'Επιχείρηση Α', trade: '', phone: ''}); localStorage.setItem('ergolav.account.profileSynced', A); const m = localStorage, set = m.setItem, was = m.getItem('ergolav.profile'); m.setItem = (k, v) => { if(/kept|sync.device/.test(k)) throw Object.assign(new Error('q'), {name: 'QuotaExceededError'}); set.call(m, k, v); };
    assert.equal(S.claimDevice(uid, {shared: true}), want); m.setItem = set; assert.equal(m.getItem('ergolav.profile'), was);
  }
});

test('«Ναι, δικές μου» με κανόνες ύφους και εδώ και αλλού: ενώνονται και περιμένουν να ανέβουν', () => {
  use(phone = device()); an.putRules([{id: 'r1', text: 'Σύντομα', created: T0 + 50}], T0 + 50); S.claimDevice(A, {shared: true}); an.putRules([{id: 'r2', text: 'Απλά', created: T0}], T0); S.answer(A, true);
  assert.deepEqual(an.listRules().map(r => r.id).sort(), ['r1', 'r2']); assert.ok(S.pending(A).some(([k, e]) => k === 'styleRules' && e.updated > T0 + 50));
});
