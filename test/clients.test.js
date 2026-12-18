// Καρτέλα πελάτη (CLIENTS_ENABLED): αυτόματη συμπλήρωση μόνο από τους πελάτες του ίδιου τεχνικού, δημιουργία στην
// αποθήκευση της προσφοράς, καρτέλα, «Σήμερα» σε ώρα Ελλάδας, πλοήγηση χωρίς API, συγχρονισμός, και flag κλειστό =
// τίποτα. Ο έλεγχος RLS του πίνακα clients στη βάση: supabase/tests/clients-rls.sql (τρέχει με το run-local.sh).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let data;
function env(initial = {}){
  data = {...initial};
  globalThis.localStorage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; },
    key: i => Object.keys(data)[i] ?? null, get length(){ return Object.keys(data).length; }};
}
const c = await import('../src/clients.js');
const h = await import('../src/history.js');
const t = await import('../src/today.js');
const cs = await import('../src/clients-sync.js');
const qs = await import('../src/sync.js');
const CONFIG = await import('../src/config.js');
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const NOW = Date.UTC(2026, 11, 18, 10, 0);
const quote = (no, extra = {}) => ({no, at: NOW - no * 86400000, title: 'Ανακαίνιση μπάνιου', client: 'Γ. Παπαδόπουλος, Χαλάνδρι',
  rows: [{name: 'Λεκάνη', qty: 1, unit: 'τεμ.', mat: 12000}], sum: {mat: 12000, lab: 5000, net: 17000, vat: 4080, total: 21080},
  vatRate: 24, profile: {name: 'Νίκος', trade: 'Υδραυλικός', phone: '6912345678'}, scheduled_date: '2026-12-10', status: 'sent', ...extra});

let who = A;
beforeEach(() => { env(); who = A; c.setViewer(() => who); h.setViewer(() => who); });
afterEach(() => { c.setViewer(null); h.setViewer(null); });

test('flag: CLIENTS_ENABLED κλειστό στο repo, μόνο μέσω FLAGS και ΠΟΤΕ στο demo', () => {
  assert.equal(CONFIG.CLIENTS_ENABLED, false);
  assert.equal(CONFIG.MAX_FLAGS.CLIENTS_ENABLED, true, 'μόνο η ομάδα στο /max/ (απόφαση Άγγελου)');
  const app = read('src/app.js');
  assert.match(app, /const CLIENTS_ENABLED = FLAGS\.CLIENTS_ENABLED === true && !DEMO_MODE;/);
  assert.match(app, /const clientsUi = CLIENTS_ENABLED \? mountClients\(/);
  // Κανένα άλλο σημείο δεν διαβάζει το flag κατευθείαν από το CONFIG.
  assert.doesNotMatch(app, /CONFIG\.CLIENTS_ENABLED/);
  // Ό,τι γράφει/σβήνει πελάτες περνά από το clientsUi ή το CLIENTS_ENABLED.
  for(const m of app.matchAll(/\b(wipeClients|claimClients|syncClients|setClientViewer)\(/g)){
    const lineText = app.slice(app.lastIndexOf('\n', m.index), app.indexOf('\n', m.index));
    assert.match(lineText, /CLIENTS_ENABLED/, lineText.trim());
  }
  // Demo (δωρεάν): και η CSS κρύβει όλα τα στοιχεία της καρτέλας.
  const html = read('index.html');
  const hidden = html.match(/(\.demo-basic[^{}]+)\{\s*display:\s*none\s*!important\s*\}/)[1].split(',').map(x => x.trim());
  for(const id of ['clientSug', 'clientMore', 'todayBox', 'clientsOpenRow', 's-clients', 's-client', 'clientCardOpen'])
    assert.ok(hidden.includes(`.demo-basic #${id}`), id);
  // Χωρίς το flag: κρυφά από την αρχή (το mountClients τα ανοίγει).
  for(const id of ['clientSug', 'clientMore', 'todayBox', 'clientsOpenRow']) assert.match(html, new RegExp(`id="${id}"[^>]*hidden`), id);
});

test('αυτόματη συμπλήρωση: ΜΟΝΟ οι πελάτες του ίδιου τεχνικού, στη μορφή «όνομα · διεύθυνση · τελευταία δουλειά»', () => {
  who = A;
  const mine = c.saveClient({name: 'Γ. Παπαδόπουλος', phone: '6900000001', address: 'Αγ. Παρασκευής 12', area: 'Χαλάνδρι'}, NOW);
  c.saveClient({name: 'Παπαδάκης Νίκος', area: 'Μαρούσι'}, NOW);
  h.saveQuote(quote(3, {client_id: mine.id, title: 'Αλλαγή θερμοσίφωνα', scheduled_date: '2026-12-03'}));
  h.saveQuote(quote(9, {client_id: mine.id, title: 'Παλιά δουλειά', scheduled_date: '2026-11-01'}));
  who = B;
  c.saveClient({name: 'Γεώργιος Παππάς', phone: '6900000002', address: 'Ερμού 1', area: 'Αθήνα'}, NOW);
  // Ο Β βλέπει μόνο τον δικό του, ακόμα και στην ίδια συσκευή.
  assert.deepEqual(c.suggest('παπ', [], '2026-12-18').map(x => x.client.name), ['Γεώργιος Παππάς']);
  who = A;
  const s = c.suggest('Παπ', h.listQuotes(), '2026-12-18');
  assert.deepEqual(s.map(x => x.client.name), ['Γ. Παπαδόπουλος', 'Παπαδάκης Νίκος']);
  assert.equal(s[0].text, 'Γ. Παπαδόπουλος · Αγ. Παρασκευής 12, Χαλάνδρι · τελευταία δουλειά: Αλλαγή θερμοσίφωνα, 3/12/2026');
  assert.equal(s[1].text, 'Παπαδάκης Νίκος · Μαρούσι');
  // Χωρίς τόνους/κεφαλαία, από οποιαδήποτε λέξη, με «, περιοχή» στο πεδίο, και με το τηλέφωνο.
  assert.equal(c.suggest('παπαδοπουλος', [], '2026-12-18')[0].client.name, 'Γ. Παπαδόπουλος');
  assert.equal(c.suggest('νικος', [], '2026-12-18')[0].client.name, 'Παπαδάκης Νίκος');
  assert.equal(c.suggest('Γ. Παπαδ, Χαλάνδρι', [], '2026-12-18')[0].client.name, 'Γ. Παπαδόπουλος');
  assert.equal(c.suggest('690000', [], '2026-12-18')[0].client.name, 'Γ. Παπαδόπουλος');
  assert.deepEqual(c.suggest('6900000002', [], '2026-12-18'), [], 'το τηλέφωνο του Β δεν βρίσκεται από τον Α');
  assert.deepEqual(c.suggest('π', [], '2026-12-18'), [], 'ένα γράμμα: καμία πρόταση');
  assert.equal(c.clientField(s[0].client), 'Γ. Παπαδόπουλος, Χαλάνδρι');
});

test('αποθήκευση προσφοράς: νέος πελάτης μόνο αν δεν υπάρχει· η επιλογή κρατά τον ίδιο· τα κενά δεν σβήνουν στοιχεία', () => {
  const first = c.commitClient({client: 'Μαρία Κ., Γλυφάδα', phone: '690 111 2222', address: 'Λαζαράκη 3'}, NOW);
  assert.equal(c.listClients().length, 1);
  assert.deepEqual([first.name, first.area, first.phone, first.address, first.last_job], ['Μαρία Κ.', 'Γλυφάδα', '690 111 2222', 'Λαζαράκη 3', NOW]);
  // Ίδιο όνομα (χωρίς τόνους), χωρίς επιλογή: ο ίδιος πελάτης, όχι διπλός.
  const again = c.commitClient({client: 'μαρια κ.', phone: '', address: ''}, NOW + 1000);
  assert.equal(again.id, first.id);
  assert.equal(again.phone, '690 111 2222');
  assert.equal(c.listClients().length, 1);
  // Ίδιο όνομα αλλά άλλο τηλέφωνο: άλλος άνθρωπος.
  c.commitClient({client: 'Μαρία Κ.', phone: '6999999999'}, NOW);
  assert.equal(c.listClients().length, 2);
  // Επιλογή από τις προτάσεις και μετά άλλο όνομα: δεν γράφει πάνω στον επιλεγμένο.
  const other = c.commitClient({client: 'Κώστας Λ.', picked: first.id}, NOW);
  assert.notEqual(other.id, first.id);
  assert.equal(c.getClient(first.id).name, 'Μαρία Κ.');
  assert.equal(c.commitClient({client: '  , Γλυφάδα'}), null, 'χωρίς όνομα δεν φτιάχνεται πελάτης');
  // Πελάτης άλλου τεχνικού δεν αλλάζει ποτέ, ούτε με το id του.
  who = B;
  assert.equal(c.saveClient({id: first.id, name: 'hack'}), null);
  assert.equal(c.commitClient({client: 'Νέος', picked: first.id}).name, 'Νέος');
  who = A;
  assert.equal(c.getClient(first.id).name, 'Μαρία Κ.');
});

test('προσφορά: κρατά client_id, τηλέφωνο, διεύθυνση· οι παλιές μένουν ακριβώς όπως ήταν', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.ok(h.saveQuote(quote(1, {client_id: id, client_phone: '6900000001', client_address: 'Αγ. Παρασκευής 12'})));
  const q = h.getQuote(1);
  assert.deepEqual([q.client_id, q.client_phone, q.client_address], [id, '6900000001', 'Αγ. Παρασκευής 12']);
  h.saveQuote(quote(2));
  const old = h.getQuote(2);
  for(const k of ['client_id', 'client_phone', 'client_address']) assert.ok(!(k in old), k);
  assert.ok(!('client_id' in h.clean(quote(3, {client_id: 'όχι-uuid'}))));
});

test('καρτέλα: οι προσφορές του πελάτη (ημερομηνία, τίτλος, σύνολο), η νεότερη πρώτη· διόρθωση και σβήσιμο', () => {
  const p = c.saveClient({name: 'Γ. Παπαδόπουλος'}, NOW);
  h.saveQuote(quote(1, {client_id: p.id, title: 'Α', scheduled_date: '2026-12-01'}));
  h.saveQuote(quote(2, {client_id: p.id, title: 'Β', scheduled_date: '2026-12-20', sum: {mat: 0, lab: 10000, net: 10000, vat: 2400, total: 12400}}));
  h.saveQuote(quote(3, {title: 'άλλου πελάτη'}));
  const list = c.quotesOf(p.id, h.listQuotes());
  assert.deepEqual(list.map(x => [x.date, x.title, x.total]), [['2026-12-20', 'Β', 12400], ['2026-12-01', 'Α', 21080]]);
  // «Τελευταία δουλειά» = η πιο πρόσφατη ως σήμερα (όχι η μελλοντική).
  assert.equal(c.lastJob(p.id, h.listQuotes(), '2026-12-18').title, 'Α');
  const fixed = c.saveClient({...p, phone: '210 1234567', notes: 'κουδούνι 2ος'}, NOW + 5);
  assert.deepEqual([fixed.phone, fixed.notes, fixed.created], ['210 1234567', 'κουδούνι 2ος', NOW]);
  assert.ok(c.deleteClient(p.id, NOW + 10));
  assert.equal(c.getClient(p.id), null);
  assert.equal(h.getQuote(1).client_id, p.id, 'οι προσφορές του μένουν');
  assert.deepEqual(c.listDeleted(A).map(x => x.id), [p.id]);
});

test('«Σήμερα»: η μέρα στην Ελλάδα (όχι στο κινητό), και οι πολυήμερες· όχι οι «Χάθηκε»', () => {
  const qs = [
    quote(1, {scheduled_date: '2026-12-18', scheduled_time: '09:00'}),
    quote(2, {scheduled_date: '2026-12-19'}),
    quote(3, {scheduled_date: '2026-12-16', duration_days: 3}),          // 16, 17, 18
    quote(4, {scheduled_date: '2026-12-18', status: 'lost'}),
    quote(5, {scheduled_date: null}),
    quote(6, {scheduled_date: '2026-12-17'}),
  ].map(h.clean);
  // 18/12 21:59 UTC = 23:59 Ελλάδας (χειμώνας, +2): ακόμα 18.
  assert.deepEqual(t.todayJobs(qs, Date.UTC(2026, 11, 18, 21, 59)).map(q => q.no), [1, 3]);
  // 18/12 22:30 UTC = 00:30 της 19ης στην Ελλάδα (ενώ σε UTC είναι ακόμα 18): οι δουλειές της 19ης.
  assert.deepEqual(t.todayJobs(qs, Date.UTC(2026, 11, 18, 22, 30)).map(q => q.no), [2]);
  // 17/12 22:00 UTC = 00:00 της 18ης.
  assert.deepEqual(t.todayJobs(qs, Date.UTC(2026, 11, 17, 22, 0)).map(q => q.no), [1, 3]);
  // Καλοκαίρι (+3): 30/6 21:30 UTC = 00:30 της 1/7.
  const summer = [quote(7, {scheduled_date: '2027-07-01'}), quote(8, {scheduled_date: '2027-06-30'})].map(h.clean);
  assert.deepEqual(t.todayJobs(summer, Date.UTC(2027, 5, 30, 21, 30)).map(q => q.no), [7]);
});

test('πλοήγηση: Google Maps και Waze με τη διεύθυνση URL-encoded, χωρίς κλειδί ή API· χωρίς διεύθυνση τίποτα', () => {
  const n = t.navLinks(' Αγ. Παρασκευής 12,  Χαλάνδρι & Co ');
  assert.equal(n.google, 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent('Αγ. Παρασκευής 12, Χαλάνδρι & Co'));
  assert.equal(n.waze, 'https://waze.com/ul?q=' + encodeURIComponent('Αγ. Παρασκευής 12, Χαλάνδρι & Co') + '&navigate=yes');
  assert.doesNotMatch(n.google + n.waze, /key=/);
  assert.equal(t.navLinks('   '), null);
  // Κανένα fetch/API στο κομμάτι της πλοήγησης.
  assert.doesNotMatch(read('src/today.js') + read('src/clients-ui.js'), /fetch\(|XMLHttpRequest|maps\/api|apiKey/i);
});

test('κοινή συσκευή: χωρίς σύνδεση οι πελάτες περνούν στον πρώτο που συνδέεται· αποσύνδεση σβήνει μόνο τους δικούς του', () => {
  who = null;
  c.saveClient({name: 'Χωρίς λογαριασμό'}, NOW);
  c.claimUnowned(A);
  who = A;
  assert.deepEqual(c.listClients().map(x => x.name), ['Χωρίς λογαριασμό']);
  who = B;
  c.saveClient({name: 'Του Β'}, NOW);
  assert.deepEqual(c.listClients().map(x => x.name), ['Του Β']);
  c.wipeClients(B);
  assert.deepEqual(c.listClients(), []);
  who = A;
  assert.deepEqual(c.listClients().map(x => x.name), ['Χωρίς λογαριασμό']);
});

// Ψεύτικη Supabase: ό,τι ζητιέται και ό,τι ανεβαίνει, ανά πίνακα.
function fakeDb(rows = {}){
  const log = {select: [], upsert: []};
  const q = table => {
    const chain = {select(cols){ log.select.push([table, cols]); return chain; }, eq(){ return chain; }, gte(){ return chain; }, order(){ return chain; },
      limit(){ return Promise.resolve({data: rows[table] || [], error: null}); },
      upsert(list){ log.upsert.push([table, list]); return Promise.resolve({error: null}); }};
    return chain;
  };
  return {log, client: {from: q}};
}

test('συγχρονισμός: οι πελάτες ανεβαίνουν στον πίνακα clients· η προσφορά στέλνει client_id στη στήλη (όχι στο data)', async () => {
  const p = c.saveClient({name: 'Γ. Παπαδόπουλος', phone: '6900000001'}, NOW);
  h.saveQuote(quote(1, {client_id: p.id}));
  const db = fakeDb({clients: [{id: '22222222-2222-4222-8222-222222222222', name: 'Από άλλη συσκευή', updated_at: new Date(NOW).toISOString(), synced_at: 'x'}]});
  const r = await cs.syncClients({client: db.client, userId: A});
  assert.deepEqual([r.pulled, r.pushed], [1, 1]);
  const [table, sent] = db.log.upsert[0];
  assert.equal(table, 'clients');
  assert.deepEqual(Object.keys(sent[0]).sort(), ['address', 'area', 'created_at', 'deleted_at', 'id', 'last_job_at', 'name', 'notes', 'phone', 'updated_at', 'user_id']);
  assert.equal(sent[0].user_id, A);
  assert.deepEqual(c.listClients().map(x => x.name), ['Από άλλη συσκευή', 'Γ. Παπαδόπουλος']);
  assert.equal(cs.pendingCount(A), 0);
  // σβήσιμο: ανεβαίνει ΧΩΡΙΣ στοιχεία
  c.deleteClient(p.id, NOW + 100);
  const db2 = fakeDb();
  await cs.syncClients({client: db2.client, userId: A});
  const tomb = db2.log.upsert[0][1][0];
  assert.ok(tomb.deleted_at && tomb.name === null && tomb.phone === null && tomb.address === null);
  // προσφορές: με το flag η στήλη client_id, χωρίς το flag ακριβώς όπως πριν
  const on = fakeDb();
  await qs.syncQuotes({client: on.client, userId: A}, {clientColumn: true});
  const row = on.log.upsert[0][1][0];
  assert.equal(row.client_id, p.id);
  assert.ok(!('client_id' in row.data));
  assert.match(on.log.select[0][1], /client_id/);
  env(); who = A;
  h.saveQuote(quote(1, {client_id: p.id}));
  const off = fakeDb();
  await qs.syncQuotes({client: off.client, userId: A});
  assert.ok(!('client_id' in off.log.upsert[0][1][0]), 'χωρίς το flag: καμία νέα στήλη');
  assert.doesNotMatch(off.log.select[0][1], /client_id/);
});

test('migration: πίνακας clients με RLS (μόνο user_id = auth.uid()), χωρίς delete, και έλεγχος στο run-local.sh', () => {
  const sql = read('supabase/migrations/20261218000000_clients.sql');
  assert.match(sql, /alter table public\.clients enable row level security/);
  for(const op of ['select', 'insert', 'update']) assert.match(sql, new RegExp(`for ${op} to authenticated[\\s\\S]{0,120}user_id = \\(select auth\\.uid\\(\\)\\)`), op);
  assert.doesNotMatch(sql, /for delete to authenticated|grant[^;]*delete[^;]*to authenticated/i);
  for(const col of ['id', 'user_id', 'name', 'phone', 'address', 'area', 'notes', 'created_at', 'last_job_at']) assert.match(sql, new RegExp(`\\n  ${col} +`), col);
  assert.match(sql, /alter table public\.quotes add column if not exists client_id uuid;/);
  assert.match(read('supabase/tests/run-local.sh'), /clients-rls\.sql/);
  assert.match(read('supabase/tests/clients-rls.sql'), /CLIENTS RLS OK/);
});
