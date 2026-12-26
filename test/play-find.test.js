import test from 'node:test';
import assert from 'node:assert/strict';
import {TRADES, blank, missing, summary, hasPhone} from '../src/play-find.js';
import {tradeOf, tradesOf, SAMPLES, ago} from '../src/play-jobs.js';
import {priceText} from '../src/play-request.js';
import {keepRequest, readRequest, setReply, setPicked, contactIfPicked, syncQuote, acceptQuote, onRequest, clearRequest, ownTab, dropUnowned, createLive, jobError, JOB_MSG, quotePart, sameQuote, saveDraft, readDraft, leaveForGoogle} from '../src/play-request.js';

test('Ψάχνω τεχνικό: κάθε βήμα ζητά μόνο τα απαραίτητα', () => {
  const d = blank();
  assert.match(missing(0, d), /ειδικότητα/);
  d.trade = TRADES[0][0];
  assert.equal(missing(0, d), '');
  assert.ok(missing(1, d)); d.text = 'Στάζει'; assert.equal(missing(1, d), '');
  assert.match(missing(2, d), /περιοχή/); Object.assign(d, {area: 'Παγκράτι', place: 'Σπίτι'});
  assert.match(missing(2, d), /πότε/); d.when = 'Μόνο για τιμή'; assert.equal(missing(2, d), '');
  assert.equal(missing(3, d), '', 'οι προτιμήσεις είναι προαιρετικές');
  Object.assign(d, {name: 'Μαρία', phone: '690'}); assert.match(missing(4, d), /10 ψηφία/);
  d.phone = '690 000 0000'; assert.match(missing(4, d), /συγκατάθεσ/); d.ok = true; assert.equal(missing(4, d), '');
  assert.equal(summary(d, 2)[1][2], 'Στάζει · 2 φωτογραφίες');
  assert.equal(summary(d)[3][2], 'Χωρίς προτιμήσεις');
});

test('Δουλειές κοντά σου: ο τεχνικός δεν παίρνει ποτέ στοιχεία επικοινωνίας', () => {
  const m = new Map(), store = () => ({setItem: (k, v) => m.set(k, v), getItem: k => m.get(k) ?? null, removeItem: k => m.delete(k)});
  const d = Object.assign(blank(), {trade: 'Υδραυλικός', jobs: ['Διαρροή'], area: 'Παγκράτι', name: 'Μαρία', phone: '6900000000'});
  keepRequest(d, store);
  assert.doesNotMatch(JSON.stringify(readRequest(store)), /Μαρία|6900000000|phone|contact/);
  assert.equal(contactIfPicked(store), null);
  assert.equal(setPicked('me', store), false, 'χωρίς απάντηση δεν διαλέγεται');
  assert.ok(setReply({name: 'Γ', when: 'αύριο'}, store)); assert.equal(contactIfPicked(store), null);
  assert.ok(setPicked('me', store)); assert.equal(contactIfPicked(store).phone, '6900000000');
  assert.equal(setReply({name: 'Χ'}, store), false, 'μετά την επιλογή η απάντηση κλειδώνει');
  const at = readRequest(store).pickedAt;
  const q = (client, at, id) => ({client, at, id, sum: {total: 5000, lab: 1000}, rows: []});
  syncQuote([q('Μαρία', at - 1, 'a'), q('Άλλη', at + 1, 'b')], store); assert.equal(readRequest(store).quote, null, 'παλιά ή ξένη προσφορά δεν φεύγει');
  syncQuote([q('Μαρία', at + 1, 'c')], store); assert.equal(readRequest(store).quote.id, 'c');
  acceptQuote(store); assert.equal(readRequest(store).quote.status, 'won');
  assert.equal(readRequest(store).area, 'Παγκράτι');
  assert.equal(readRequest(() => ({getItem: () => '{"trade":"x"}'})), null);
  assert.equal(tradeOf('Υδραυλικές εργασίες'), 'Υδραυλικός'); assert.equal(tradeOf('ΗΛΕΚΤΡΟΛΟΓΟΣ'), 'Ηλεκτρολόγος'); assert.equal(tradeOf(''), '');
  assert.ok(SAMPLES.every(s => s.sample && TRADES.some(t => t[0] === s.trade)));
});

test('Άλλος λογαριασμός στην ίδια καρτέλα: τίποτα από τον προηγούμενο, ούτε μετά την αποσύνδεση', () => {
  const m = new Map(), store = () => ({setItem: (k, v) => m.set(k, v), getItem: k => m.get(k) ?? null, removeItem: k => m.delete(k)});
  const make = () => { keepRequest(Object.assign(blank(), {trade: 'Υδραυλικός', area: 'Παγκράτι', name: 'Μαρία', phone: '6900000000'}), store); setReply({name: 'Γ', when: 'αύριο'}, store); setPicked('me', store); };
  ownTab('', store); make();
  ownTab('A', store); assert.ok(readRequest(store), 'ό,τι έγραψε πριν συνδεθεί δεν χάνεται');
  ownTab('A', store); assert.ok(contactIfPicked(store));
  ownTab('', store); assert.equal(readRequest(store), null, 'αποσύνδεση'); assert.doesNotMatch(JSON.stringify([...m]), /Μαρία|690/);
  ownTab('A', store); make(); ownTab('B', store);
  assert.equal(readRequest(store), null, 'άλλος λογαριασμός'); assert.equal(contactIfPicked(store), null); assert.doesNotMatch(JSON.stringify([...m]), /Μαρία|690/);
  ownTab('', store); make(); dropUnowned(store); assert.doesNotMatch(JSON.stringify([...m]), /Μαρία|690/, 'χωρίς λογαριασμό: φεύγει με τη σελίδα');
  make(); ownTab('A', store); dropUnowned(store); assert.ok(readRequest(store), 'μόλις συνδέθηκε: μένει στο ξαναφόρτωμα');
  assert.doesNotThrow(() => ownTab('A', () => { throw new Error('ιδιωτική περιήγηση'); }));
});

test('Χαλασμένο αίτημα στην καρτέλα δεν ανοίγει', () => {
  const ok = {trade: 'Υδραυλικός', jobs: [], hours: [], want: [], picked: '', reply: null, quote: null}, at = d => readRequest(() => ({getItem: () => JSON.stringify(d)}));
  assert.ok(at(ok)); assert.ok(at({...ok, picked: 'ex1'}));
  for(const bad of [{picked: 'me'}, {quote: {total: 1}}, {picked: 'me', reply: {}, quote: {total: 1}}, {picked: 'me', reply: {}, quote: {rows: [], total: null}}, {picked: 'me', reply: {}, quote: {rows: [null], total: 1}}, {jobs: 'x'}])
    assert.equal(at({...ok, ...bad}), null, JSON.stringify(bad));
});

const mem = () => { const m = new Map(); return Object.assign(() => ({setItem: (k, v) => m.set(k, v), getItem: k => m.get(k) ?? null, removeItem: k => m.delete(k)}), {all: () => JSON.stringify([...m])}); };
const defer = () => { let ok; const p = new Promise(r => { ok = r; }); return {p, ok}; };

test('Με τη βάση: απάντηση που άργησε και ανήκει σε προηγούμενο λογαριασμό πετιέται', async () => {
  const first = defer(); let calls = 0, who = 'A';
  const live = createLive({getDb: async () => ({userId: who, client: {rpc: () => ++calls === 1 ? first.p : Promise.resolve({data: {member: true, mine: [], near: []}})}})});
  assert.equal(live.setUser('A'), true); assert.equal(live.setUser('A'), false);
  const slow = live.refresh();
  await new Promise(r => setTimeout(r, 5));
  who = 'B'; live.setUser('B');
  first.ok({data: {member: true, mine: [{id: 'του Α'}], near: []}});
  await slow; await live.refresh();
  assert.deepEqual(live.mine(), []);
  live.setUser(null); assert.equal(live.loaded(), false); assert.deepEqual(live.near(), []);
});

test('Με τη βάση: επιτυχία μόνο αν το πει η βάση, και τα σφάλματα δεν δείχνουν λεπτομέρειες', async () => {
  let reply = {data: null};
  const sent = [], live = createLive({timeoutMs: 20, getDb: async () => ({userId: 'A', client: {rpc: async (fn, a) => { sent.push([fn, a]); return fn === 'job_sync' ? {data: {member: true}} : reply; }}})});
  live.setUser('A');
  const d = Object.assign(blank(), {trade: 'Υδραυλικός', area: 'Α', name: ' Μαρία ', phone: '6900000000', ok: true});
  await live.create('id1', d);
  assert.deepEqual(Object.keys(sent[0][1].p_request).sort(), ['area', 'budget', 'floor', 'hours', 'jobs', 'offers', 'place', 'text', 'trade', 'want', 'when']);
  assert.doesNotMatch(JSON.stringify(sent[0][1].p_request), /Μαρία|690/, 'όνομα ή τηλέφωνο στο κομμάτι που βλέπουν όλοι'); assert.equal(sent[0][1].p_name, 'Μαρία');
  reply = {error: {message: 'job_limit_open'}};
  await assert.rejects(live.create('id2', d), e => jobError(e) === JOB_MSG.job_limit_open);
  assert.equal(jobError({message: 'duplicate key (6900000000)'}), JOB_MSG.other); assert.equal(jobError({message: 'TypeError: Failed to fetch'}), JOB_MSG.timeout);
  const off = createLive({getDb: async () => null}); off.setUser('A');
  await assert.rejects(off.create('x', d), e => jobError(e) === JOB_MSG.offline); await off.refresh(); assert.equal(off.failed(), 'offline'); assert.equal(off.loaded(), false);
  const hung = createLive({timeoutMs: 20, getDb: async () => ({userId: 'A', client: {rpc: () => new Promise(() => {})}})}); hung.setUser('A');
  await assert.rejects(hung.pick('x', 'y'), e => jobError(e) === JOB_MSG.timeout);
});

test('Ειδοποίηση για νέο αίτημα: μόλις το γράψει η βάση, και στο άνοιγμα μόνο για ανοιχτά της τελευταίας ώρας', async () => {
  const told = [], sync = defer(), at = min => new Date(Date.now() - min * 60e3).toISOString();
  let reply = {data: null};
  const make = data => { const l = createLive({announce: id => told.push(id), getDb: async () => ({userId: 'A', client: {rpc: async fn => fn === 'job_sync' ? data : reply}})}); l.setUser('A'); return l; };
  const live = make(sync.p), d = Object.assign(blank(), {trade: 'Ηλεκτρολόγος', area: 'Α', name: 'Μαρία', phone: '6900000000', ok: true}), sending = live.create('νέο', d);
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(told.splice(0), ['νέο'], 'χωρίς να περιμένει τίποτα άλλο: ο πελάτης μπορεί να κλείσει τη σελίδα');
  sync.ok({data: {member: true, mine: [], near: []}}); await sending;
  reply = {error: {message: 'job_limit_open'}};
  await assert.rejects(live.create('δεν μπήκε', d)); assert.deepEqual(told, []);
  await make({data: {member: true, near: [{id: 'ξένο', status: 'open', at: at(1)}], mine: [{id: 'κόπηκε η σύνδεση', status: 'open', at: at(20)}, {id: 'παλιό', status: 'open', at: at(70)},
    {id: 'διάλεξε', status: 'picked', at: at(5)}, {id: 'έληξε', status: 'open', expired: true, at: at(5)}]}}).refresh();
  assert.deepEqual(told, ['κόπηκε η σύνδεση']);
});

test('Ειδοποίηση για απάντηση, επιλογή, προσφορά, αποδοχή: μόλις τη γράψει η βάση, ποτέ αν δεν την έγραψε', async () => {
  const told = [], out = {job_sync: {data: {member: true, mine: [], near: []}}, job_reply: {data: 'R1'}, job_pick: {data: null}, job_send_quote: {data: 3}, job_accept: {data: null}, job_close: {data: null}};
  const l = createLive({announce: (...what) => told.push(what), getDb: async () => ({userId: 'A', client: {rpc: async fn => out[fn]}})}); l.setUser('A');
  const quote = {id: 'Q', sum: {total: 80, lab: 30}, rows: [{name: 'Ρελέ', mat: 50}]};
  await l.reply('X', {name: 'Νίκος', when: 'Σήμερα', price: '', note: ''});
  await l.pick('X', 'R1'); await l.quote('X', quote); await l.accept('X', 3);
  assert.deepEqual(told.splice(0), [['R1', 'reply'], ['X', 'pick'], ['X', 'quote', 3], ['X', 'won']], 'η απάντηση με το δικό της id, η προσφορά με την έκδοσή της');
  await l.close('X'); assert.deepEqual(told, [], 'το κλείσιμο δεν ειδοποιεί κανέναν');
  for(const fn of ['job_reply', 'job_pick', 'job_send_quote', 'job_accept']) out[fn] = {error: {message: 'job_not_open'}, status: 400};
  await assert.rejects(l.reply('X', {name: 'Νίκος'})); await assert.rejects(l.pick('X', 'R1')); await assert.rejects(l.quote('X', quote)); await assert.rejects(l.accept('X', 3));
  assert.deepEqual(told, []);
});

test('Ειδοποίηση που δεν πρόλαβε να φύγει: ξανά στο άνοιγμα, μόνο για δικές του πρόσφατες πράξεις που ισχύουν ακόμα', async () => {
  const ago = h => new Date(Date.now() - h * 3600e3).toISOString(), told = [];
  const see = async (mine, near) => {
    const l = createLive({announce: (...what) => told.push(what.join(' ').trim()), getDb: async () => ({userId: 'A', client: {rpc: async () => ({data: {member: true, mine, near}})}})});
    l.setUser('A'); await l.refresh(); return told.splice(0);
  };
  const r = (id, more) => ({id, status: 'open', expired: false, at: ago(200), replies: [], picked: null, quote: null, ...more});
  // Πελάτης: ποιον διάλεξε, όχι αν πέρασε ώρα ή αν ο τεχνικός έστειλε ήδη προσφορά· και ότι την αποδέχτηκε, όσο το δείχνει και η αρχική του τεχνικού.
  assert.deepEqual(await see([r('1', {status: 'picked', pickedAt: ago(.2)}), r('2', {status: 'picked', pickedAt: ago(2)}), r('3', {status: 'picked', pickedAt: ago(.2), quote: {version: 1}}),
    r('4', {status: 'won', pickedAt: ago(13 * 24), quote: {version: 1, status: 'won'}}), r('5', {replies: [{id: 'R', at: ago(.1)}]}), r('6', {status: 'won', pickedAt: ago(15 * 24), quote: {version: 1, status: 'won'}})], []), ['1 pick', '4 won']);
  // Τεχνικός: η απάντησή του, όσο το αίτημα είναι ανοιχτό· η προσφορά του, όσο την περιμένει ο πελάτης, με την έκδοσή της.
  const a = (id, more) => ({id, status: 'open', expired: false, at: ago(200), rel: 'replied', reply: {id: 'R' + id, at: ago(.2)}, ...more});
  assert.deepEqual(await see([], [a('1'), a('2', {reply: {id: 'R2', at: ago(2)}}), a('3', {expired: true}), a('4', {status: 'picked', rel: 'lost'}), a('5', {rel: null, reply: null})]), ['R1 reply']);
  const won = (id, more) => a(id, {status: 'picked', rel: 'picked', pickedAt: ago(5), ...more});
  assert.deepEqual(await see([], [won('1', {quote: {version: 2, status: 'sent'}}), won('2'), won('3', {pickedAt: ago(80), quote: {version: 1, status: 'sent'}}), won('4', {status: 'won', quote: {version: 1, status: 'won'}})]), ['1 quote 2']);
  // Χωρίς ημερομηνία, ή με χαλασμένη: τίποτα.
  assert.deepEqual(await see([r('1', {status: 'picked'}), r('2', {status: 'picked', pickedAt: 'χθες'}), r('4', {status: 'won'})], [a('3', {reply: {id: 'R3'}})]), []);
});

test('Πρόχειρο μέχρι τη σύνδεση: το παίρνει ο πρώτος, για μισή ώρα, και κανείς άλλος', () => {
  const s = mem(), d = Object.assign(blank(), {trade: 'Υδραυλικός', phone: '6900000000'}), t = 1e12;
  saveDraft('id1', d, '', s, t);
  assert.equal(readDraft('A', s, t + 1000).id, 'id1'); assert.equal(readDraft('A', s, t + 2000).d.phone, '6900000000', 'χάθηκε στο ξαναφόρτωμα');
  assert.equal(readDraft('B', s, t + 3000), null); assert.doesNotMatch(s.all(), /690/);
  saveDraft('id1', d, '', s, t); assert.equal(readDraft('A', s, t + 31 * 60e3), null); assert.doesNotMatch(s.all(), /690/);
  saveDraft('id1', d, '', s); dropUnowned(s); assert.doesNotMatch(s.all(), /690/, 'έφυγε από τη σελίδα χωρίς σύνδεση');
  saveDraft('id1', d, '', s); leaveForGoogle(s); dropUnowned(s); assert.match(s.all(), /690/, 'πάει στο Google');
});

test('Τηλέφωνο στην περιγραφή, «πριν…», και τι φεύγει από την προσφορά', () => {
  for(const t of ['690 000 0000', 'πάρε 6900000000 τώρα', '+30 690-000-0000', '(210) 000.0000']) assert.ok(hasPhone('', t), t);
  for(const t of ['μπάνιο 5 τ.μ., 3ος όροφος', '1.000 € έως 2.000 €', '12/12/2026 στις 10']) assert.ok(!hasPhone(t), t);
  const now = Date.parse('2026-12-23T12:00:00Z'), at = m => new Date(now - m * 60e3).toISOString();
  assert.deepEqual([0, 1, 12, 60, 180, 1440, 4320].map(m => ago(at(m), now)), ['μόλις τώρα', 'πριν 1 λεπτό', 'πριν 12 λεπτά', 'πριν 1 ώρα', 'πριν 3 ώρες', 'πριν 1 μέρα', 'πριν 3 μέρες']);
  const q = {id: 'q', client: 'Μαρία', client_phone: '690', sum: {total: 12400.4, lab: null}, rows: [{name: 'Μπαταρία', mat: 2000.6, id: 'mixer'}, {name: 'Χ', mat: null}]};
  assert.deepEqual(quotePart(q), {id: 'q', total: 12400, lab: 0, rows: [{name: 'Μπαταρία', mat: 2001}, {name: 'Χ', mat: 0}]});
  assert.ok(sameQuote(q, {...quotePart(q), version: 3, rows: [{mat: 2001, name: 'Μπαταρία'}, {mat: 0, name: 'Χ'}]})); assert.ok(!sameQuote({...q, sum: {total: 1}}, quotePart(q))); assert.ok(!sameQuote(q, null));
});

test('Προσφορά για αίτημα: μόνο προς τον ίδιο πελάτη', async () => {
  const {fitsClient, quoteLinks} = await import('../src/play-preview.js');
  const c = {name: 'Μαρία', phone: '690 000 0001'};
  assert.ok(fitsClient({client: 'Μαρία Παπαδοπούλου', client_phone: '+30 6900000001'}, c)); assert.ok(fitsClient({client: 'μαρια'}, c));
  assert.ok(!fitsClient({client: 'Γιώργος', client_phone: '6900000002'}, c)); assert.ok(!fitsClient({client: 'Μαρία', client_phone: '6977777777'}, c), 'άλλη Μαρία'); assert.ok(!fitsClient({client: ''}, {name: '', phone: ''})); assert.ok(!fitsClient({client: 'Μαρία'}, null));
  // Αποδέχτηκε την παλιά ενώ εδώ άλλαξε: γυρίζει το περιεχόμενο που στάλθηκε, μία φορά. Στη συσκευή δεν μένουν στοιχεία πελάτη.
  const s = mem(), near = [{id: 'r', rel: 'picked', contact: c, quote: null}], live = {user: () => 'A', near: () => near}, links = quoteLinks(live, s), got = [];
  const v1 = {id: 'q', client: 'Μαρία', client_phone: '6900000001', title: 'Τ', vatRate: 24, sum: {total: 100, lab: 50}, rows: [{name: 'Χ', mat: 50}]}, v2 = {...v1, sum: {total: 900, lab: 850}};
  links.next('r'); links.bind({...v1, id: 'άλλη', client: 'Γιώργος', client_phone: ''}); assert.equal(links.request('άλλη'), undefined);
  links.bind(v1); assert.equal(links.request('q'), 'r'); links.sent(v1); links.sent(v2); assert.doesNotMatch(s.all(), /Μαρία|690/);
  near[0].quote = {id: 'q', total: 100, lab: 50, rows: [{name: 'Χ', mat: 50}], status: 'won', version: 1};
  const accept = (id, back) => { got.push([id, back?.sum.total]); return true; };
  links.won(() => [{...v2, status: 'sent'}], accept); links.won(() => [{...v2, status: 'lost'}], accept);
  assert.deepEqual(got, [['q', 100]]); assert.ok(links.isWon('q'));
});

test('Για ποιο αίτημα είναι μια προσφορά: το κουμπί, η βάση, αλλιώς το τηλέφωνο και μόνο αν ταιριάζει ένα', async () => {
  const {quoteLinks} = await import('../src/play-preview.js');
  const T = Date.parse('2026-12-25T10:00:00Z'), ask = (id, more) => ({id, rel: 'picked', contact: {name: 'Μαρία', phone: '690 000 0001'}, quote: null, pickedAt: new Date(T).toISOString(), ...more});
  let near = [ask('r')];
  const s = mem(), links = quoteLinks({user: () => 'A', near: () => near}, s), of = (id, more) => links.of(q(id, more)), written = (...l) => [...links.written(() => l)].map(([r, x]) => r + ':' + x.id).join();
  const q = (id, more) => ({id, at: T + 5 * 36e5, client: 'Μαρία', client_phone: '+30 6900000001', status: 'draft', sum: {total: 100, lab: 50}, rows: [{name: 'Χ', mat: 50}], ...more}), sent = (id, more) => ({id, total: 100, lab: 50, rows: [{name: 'Χ', mat: 50}], status: 'sent', version: 1, ...more});
  // Γράφτηκε χωρίς το «Φτιάξε προσφορά», ή ώρες μετά από αυτό.
  assert.equal(links.request('α'), undefined); assert.equal(of('α'), 'r'); assert.equal(written(q('α')), 'r:α');
  for(const [why, more] of Object.entries({'άλλο τηλέφωνο': {client_phone: '6977777777'}, 'χωρίς τηλέφωνο': {client_phone: ''}, 'πριν τον διαλέξει': {at: T - 36e5}, 'χάθηκε': {status: 'lost'}, 'κλείστηκε': {status: 'won'}})){ assert.equal(of('α', more), undefined, why); assert.equal(written(q('α', more)), '', why); }
  // Δύο αιτήματα του ίδιου πελάτη περιμένουν: δεν μαντεύουμε. Με το κουμπί, ή όταν μείνει ένα, ναι.
  near = [ask('r'), ask('r2')]; assert.equal(of('α'), undefined); assert.equal(written(q('α')), '');
  links.next('r2'); links.bind(q('β')); assert.equal(of('β'), 'r2'); assert.equal(written(q('α'), q('β')), 'r2:β');
  near = [ask('r'), ask('r2', {quote: sent('β')})]; assert.equal(of('α'), 'r'); assert.equal(written(q('α'), q('β')), 'r:α', 'αυτή που στάλθηκε δεν περιμένει');
  // Την άλλαξε αφού στάλθηκε, ή έγραψε νεότερη: ο πελάτης βλέπει ακόμα την παλιά. Μετά την αποδοχή δεν μετράει πια.
  assert.equal(written(q('β', {sum: {total: 300, lab: 250}})), 'r2:β');
  links.next('r2'); links.bind(q('γ')); assert.equal(written(q('β'), q('γ', {at: T + 6 * 36e5})), 'r2:γ'); assert.equal(written(q('β', {at: T + 7 * 36e5}), q('γ')), '');
  near = [ask('r2', {quote: sent('β', {status: 'won'})})]; assert.equal(written(q('γ')), '');
  // Στάλθηκε από άλλο κινητό: το λέει η βάση. Η αποστολή κρατά τον δεσμό, χωρίς στοιχεία πελάτη.
  near = [ask('r3', {quote: sent('δ')})]; assert.equal(of('δ', {client_phone: ''}), 'r3'); links.sent(q('ε'), 'r9'); assert.equal(links.request('ε'), 'r9'); assert.doesNotMatch(s.all(), /Μαρία|690/);
  // Άλλαξε πελάτη στην προσφορά, ή ο πελάτης διάλεξε άλλον: δεν φαίνεται σε εκείνο το αίτημα.
  near = [ask('r2')]; assert.equal(written(q('γ', {client: 'Γιώργος', client_phone: '6977777777'})), ''); near = [ask('r2', {rel: 'replied', contact: null})]; assert.equal(written(q('γ')), '');
});

test('Φωτογραφίες: φεύγει ό,τι κρυφό γράφει η κάμερα, μένει η εικόνα, και το μέγεθος πέφτει κάτω από το όριο', async () => {
  const {stripMeta, shrink, MAX_BYTES, readUpload, saveUpload, src, isB64} = await import('../src/play-photos.js');
  const seg = (m, body) => { const b = Buffer.from(body, 'latin1'); return Buffer.concat([Buffer.from([0xff, m, (b.length + 2) >> 8, (b.length + 2) & 255]), b]); };
  const image = Buffer.concat([seg(0xda, 'scan'), Buffer.from([1, 0xff, 0, 0xff, 0xd0, 2, 0xff, 0xd9])]);
  const jpg = (...x) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...x, image]);
  const JF = 'JFIF\0' + 'x'.repeat(9);
  const out = Buffer.from(stripMeta(Buffer.from(jpg(seg(0xe0, JF), seg(0xe0, 'άλλο'), seg(0xe2, 'MPF\0'), seg(0xe1, 'Exif\0\0GPS'), seg(0xe1, 'http://ns.adobe.com/xap/1.0/'), seg(0xe2, 'ICC_PROFILE\0x'), seg(0xed, 'IPTC'), seg(0xfe, 'σχόλιο'), seg(0xdb, 'πίνακας')).toString('latin1') + '<script>', 'latin1')));
  assert.deepEqual(out, jpg(seg(0xe0, JF), seg(0xe2, 'ICC_PROFILE\0x'), seg(0xdb, 'πίνακας')));
  for(const bad of [Buffer.from('<svg>'), Buffer.from([0xff, 0xd8, 0xff]), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]), Buffer.from('x')]), null]) assert.equal(stripMeta(bad), null);
  const tried = [], fit = big => async (f, o) => { tried.push(o.max); return {url: src(jpg(seg(0xdb, 'a'), Buffer.alloc(0), seg(0xc4, 'b'.repeat(o.max > 1000 && big ? 60000 : 10))).toString('base64'))}; };
  assert.ok(isB64(await shrink({}, fit(false)))); assert.deepEqual(tried, [1280]);
  await assert.rejects(shrink({}, async () => ({url: src(jpg(...Array(4).fill(seg(0xc4, 'b'.repeat(60000)))).toString('base64'))})), /ετοιμάσω/);
  await assert.rejects(shrink({}, async () => ({url: 'data:image/png;base64,iVBORw0KGgo='})), /ετοιμάσω/);
  // Όσες περιμένουν να ανέβουν: μόνο ο ίδιος λογαριασμός, έως μισή ώρα
  const s = mem(), up = {id: 'r', uid: 'A', at: 1e12, total: 1, left: [{n: 1, b64: '/9j/AAAA'}]};
  saveUpload([up, {...up, id: 'r2'}], s); assert.equal(readUpload('A', s, 1e12 + 1).length, 2); assert.deepEqual(readUpload('B', s, 1e12 + 1), []); assert.doesNotMatch(s.all(), /9j/);
  saveUpload([up], s); assert.deepEqual(readUpload('A', s, 1e12 + 31 * 60e3), []); saveUpload([{...up, left: [{n: 1, b64: '"><img>'}]}], s); assert.deepEqual(readUpload('A', s, 1e12), []);
  saveDraft('id1', blank(), '', s, 1e12, {lost: true}); assert.equal(readDraft('', s, 1e12 + 1)?.lost ?? true, true);
});

test('Τιμή σε ελεύθερο κείμενο: ένα € και μόνο μετά από αριθμό', () => {
  for(const [v, out] of [['70', '70 €'], ['70€', '70 €'], ['60–80 ευρώ', '60–80 €'], ['60-80 ΕΥΡΩ', '60-80 €'], ['1.200 €', '1.200 €'], ['Δωρεάν', 'Δωρεάν'], ['από 50 και πάνω', 'από 50 και πάνω'], ['€', ''], ['', ''], [null, '']]) assert.equal(priceText(v), out, String(v));
});

test('Ειδικότητα προφίλ: περισσότερες από μία, και όπως τη γράφει ο κόσμος', () => {
  for(const [t, out] of [['Υδραυλικός - Ηλεκτρολόγος', ['Υδραυλικός', 'Ηλεκτρολόγος']], ['Θερμοϋδραυλικές εγκαταστάσεις', ['Υδραυλικός']], ['Ψυκτικός', ['Κλιματισμός']], ['Ελαιοχρωματιστής', ['Βαψίματα']], ['βαφέας', ['Βαψίματα']],
    ['Μαραγκός', ['Ξυλουργός']], ['Τοποθέτηση πλακιδίων', ['Πλακάς']], ['Αλουμινοκατασκευές', ['Κουφώματα']], ['Στεγανοποιήσεις', ['Μονώσεις']], ['Μόνωση ταράτσας', ['Μονώσεις']], ['Κηπουρός', []], ['', []]]) assert.deepEqual(tradesOf(t), out, t);
  for(const [n] of TRADES) assert.equal(tradeOf(n), n === 'Άλλο' ? '' : n);
});

test('Αποδοχή που είδε ο τεχνικός: μένει μόνο ο κωδικός, χωριστά ανά λογαριασμό', async () => {
  const {quoteLinks} = await import('../src/play-preview.js');
  let who = 'A';
  const s = mem(), links = quoteLinks({user: () => who, near: () => []}, s);
  assert.equal(links.told('r'), false); links.tell('r'); links.tell('r'); assert.equal(links.told('r'), true);
  who = 'B'; assert.equal(links.told('r'), false, 'άλλος λογαριασμός');
  who = null; links.tell('ζζζ'); assert.doesNotMatch(s.all(), /ζζζ/);
});
