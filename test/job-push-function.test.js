// Edge Function «job-push» με ψεύτικη βάση και ψεύτικες υπηρεσίες (χωρίς Supabase, χωρίς δίκτυο). Ελέγχει την κρυπτογράφηση με το
// παράδειγμα του προτύπου και με δική μας αποκρυπτογράφηση, την ταυτότητα του server, σε ποιους φεύγει και τι ΔΕΝ γράφεται πουθενά.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open, pair, raw } from './webpush-open.mjs';
const w = await import('../supabase/functions/job-push/webpush.ts');
const h = await import('../supabase/functions/job-push/handler.ts');

const {subtle} = crypto, bytes = s => new TextEncoder().encode(s);
const jwk = (pub, d) => { const b = Buffer.from(pub, 'base64url'); return {kty: 'EC', crv: 'P-256', x: b.subarray(1, 33).toString('base64url'), y: b.subarray(33).toString('base64url'), d}; };

test('κρυπτογράφηση: ίδια byte προς byte με το παράδειγμα του RFC 8291 (παράρτημα Α)', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const curve = {name: 'ECDH', namedCurve: 'P-256'};
  const keys = {publicKey: await subtle.importKey('raw', Buffer.from(pub, 'base64url'), curve, true, []), privateKey: await subtle.importKey('jwk', jwk(pub, 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), curve, false, ['deriveBits'])};
  const message = Buffer.from('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24', 'base64url').toString();
  assert.equal(message, 'When I grow up, I want to be a watermelon');
  const got = await w.encrypt(message, 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', {salt: w.unb64u('DGv6ra1nlYgDCS1FRnbzlw'), keys});
  const want = ['DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ'];
  assert.equal(Buffer.from(got).toString('hex'), Buffer.concat(want.map(x => Buffer.from(x, 'base64url'))).toString('hex'));
});

test('κρυπτογράφηση: τη διαβάζει μόνο η συσκευή, και κάθε μήνυμα έχει δικό του κλειδί', async () => {
  const d = await pair(), auth = w.b64u(crypto.getRandomValues(new Uint8Array(16))), text = 'Πέφτει το ρελέ · Κυψέλη ⚡ ' + 'α'.repeat(1500);
  const a = await w.encrypt(text, await raw(d), auth), b = await w.encrypt(text, await raw(d), auth);
  assert.equal(await open(a, d, auth), text);
  assert.notDeepEqual(a.slice(0, 86), b.slice(0, 86));
  await assert.rejects(open(a, await pair(), auth));                                   // άλλη συσκευή
  await assert.rejects(open(a, d, w.b64u(new Uint8Array(16))));                        // άλλο auth
  assert.ok((await w.encrypt('x'.repeat(w.MAX_TEXT), await raw(d), auth)).length === 4096);
  for(const [m, k, s] of [['x'.repeat(w.MAX_TEXT + 1), await raw(d), auth], ['x', 'B' + '_'.repeat(86), auth], ['x', '', auth], ['x', await raw(d), 'x'], ['x', '<>', auth]]) await assert.rejects(w.encrypt(m, k, s));
});

const server = await subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const j = await subtle.exportKey('jwk', server.privateKey), SECRET = `${j.x}.${j.y}.${j.d}`;
const NOW = Date.UTC(2026, 11, 25, 9);
async function claims(header, origin, now){
  const [, t, k] = /^vapid t=([^,]+), k=(\S+)$/.exec(header), [a, b, sig] = t.split('.'), read = x => JSON.parse(Buffer.from(x, 'base64url'));
  const key = await subtle.importKey('raw', Buffer.from(k, 'base64url'), {name: 'ECDSA', namedCurve: 'P-256'}, false, ['verify']);
  assert.ok(await subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, key, Buffer.from(sig, 'base64url'), bytes(a + '.' + b)), 'υπογραφή');
  assert.deepEqual(read(a), {typ: 'JWT', alg: 'ES256'});
  const c = read(b);
  assert.deepEqual(Object.keys(c), ['aud', 'exp', 'sub']);
  assert.equal(c.aud, origin); assert.equal(c.sub, 'https://ergolav.app');
  assert.ok(c.exp - now / 1000 > 3600 && c.exp - now / 1000 <= 24 * 3600, 'λήξη');
  return k;
}
test('ταυτότητα του server (RFC 8292): σωστή υπογραφή, ανά υπηρεσία, ίδια για ώρες, ποτέ ληγμένη', async () => {
  const v = await w.vapid(SECRET), apple = 'https://web.push.apple.com', fcm = 'https://fcm.googleapis.com';
  const one = await v.header(apple, NOW);
  assert.equal(await claims(one, apple, NOW), v.publicKey);
  assert.match(v.publicKey, /^B[\w-]{86}$/);
  assert.equal(await v.header(apple, NOW + 3600e3), one);
  const later = NOW + 11 * 3600e3;
  assert.notEqual(await v.header(apple, later), one);
  await claims(await v.header(apple, later), apple, later);
  await claims(await v.header(fcm, NOW), fcm, NOW);
  for(const bad of [undefined, '', 'x', '..', SECRET + '.x', SECRET.slice(0, -3), `${j.x}.${j.y}`, `${j.x}.${j.y}.<>`, `${j.d}.${j.x}.${j.y}`]) assert.equal(await w.vapid(bad), null, String(bad).slice(0, 5));
});

// ── Η function ──
const A = '00000000-0000-4000-8000-00000000000a', ORIGIN = 'https://ergolav.app', ID = '99999999-0000-4000-8000-000000000001';
const REQUEST = {id: ID, trade: 'Ηλεκτρολόγος', job: 'Πέφτει το ρελέ', area: 'Κυψέλη', when: 'Επείγον, σήμερα'};
async function device(n, url = `https://fcm.googleapis.com/fcm/send/${n}`){
  const keys = await pair(), auth = w.b64u(crypto.getRandomValues(new Uint8Array(16)));
  return {keys, row: {id: `dddddddd-0000-4000-8000-${String(n).padStart(12, '0')}`, endpoint: url, p256dh: await raw(keys), auth}};
}
async function fakes({take = null, takeError = null, answer = () => 201, ...over} = {}){
  const log = {rpc: [], sent: [], waits: [], kept: [], out: []};
  const deps = {
    admin: {
      auth: {getUser: async t => t === 'jwt-a' ? {data: {user: {id: A}}, error: null} : t === 'down' ? {data: {user: null}, error: {name: 'AuthRetryableFetchError'}} : {data: {user: null}, error: {status: 401}}},
      rpc: async (fn, args) => { log.rpc.push([fn, args]); return fn.endsWith('_take') ? {data: take, error: takeError} : {data: null, error: null}; },
    },
    fetch: async (url, o) => {
      log.sent.push({url, ...o});
      const r = await answer(url, log.sent.filter(s => s.url === url).length);
      if(r instanceof Error) throw r;
      return new Response(null, {status: r});
    },
    vapid: await w.vapid(SECRET), now: () => NOW, wait: async ms => { log.waits.push(ms); }, waitUntil: p => log.kept.push(p), ...over,
  };
  return {log, deps};
}
const req = (body, {jwt = 'jwt-a', method = 'POST'} = {}) => new Request('https://x.supabase.co/functions/v1/job-push', {method,
  headers: {Origin: ORIGIN, 'Content-Type': 'application/json', ...(jwt && {Authorization: `Bearer ${jwt}`})}, ...(method === 'POST' && {body: typeof body === 'string' ? body : JSON.stringify(body)})});
/** Τρέχει τη function και μαζεύει ό,τι έγραψε στα logs. */
async function run(body, f, opts){
  const real = {log: console.log, error: console.error};
  console.log = (...x) => f.log.out.push(x.join(' ')); console.error = console.log;
  try { return await h.handle(req(body, opts), f.deps); } finally { Object.assign(console, real); }
}

test('μόνο συνδεδεμένος, μόνο POST, μόνο γνωστό σχήμα· χωρίς κλειδί 503· το δημόσιο κλειδί, ποτέ το μυστικό', async () => {
  const f = await fakes();
  for(const [body, opts, status] of [[{}, {jwt: ''}, 401], [{}, {jwt: 'fake'}, 401], [{}, {jwt: 'down'}, 503], [null, {method: 'GET'}, 405], ['{', {}, 400], ['null', {}, 400], ['"x"', {}, 400],
    [{reply: 'x'}, {}, 400], [{pick: null}, {}, 400], [{quote: [ID]}, {}, 400], [{request: ID, reply: ID}, {}, 400], [{pick: ID, quote: ID}, {}, 400], [{won: true}, {}, 400], [{quote: ID, won: ID}, {}, 400],
    [{request: 'x'}, {}, 400], [{request: null}, {}, 400], [{request: [ID]}, {}, 400], [{request: ID + '\n'}, {}, 400], [{request: ID.replace('9', "'")}, {}, 400]]) assert.equal((await run(body, f, opts)).status, status, JSON.stringify([body, opts]));
  assert.deepEqual(f.log.sent, []);
  const key = await run({}, f), text = await key.text();
  assert.equal(key.status, 200); assert.deepEqual(JSON.parse(text), {key: f.deps.vapid.publicKey});
  assert.ok(!text.includes(j.d));
  const off = {...f, deps: {...f.deps, vapid: null}};
  assert.deepEqual([(await run({}, off)).status, (await run({request: ID}, off)).status], [503, 503]);
  const pre = await run(null, f, {method: 'OPTIONS'});
  assert.deepEqual([pre.status, pre.headers.get('Access-Control-Allow-Origin')], [204, ORIGIN]);
});

test('αποστολή: ρωτά τη βάση ΜΕ ΤΟΝ ΛΟΓΑΡΙΑΣΜΟ ΠΟΥ ΚΑΛΕΙ, στέλνει σε κάθε συσκευή το δικό της κρυπτογραφημένο μήνυμα', async () => {
  const ds = [await device(1), await device(2, 'https://web.push.apple.com/QGuQyavXutnMH-_'), await device(3, 'https://updates.push.services.mozilla.com/wpush/v2/gAAA='), await device(4, 'https://wns2-par02p.notify.windows.com/w/?token=BQY%2bA%3d')];
  const f = await fakes({take: {request: {...REQUEST, name: 'ΚΡΥΦΟ', phone: '6900000000'}, devices: ds.map(d => d.row)}});
  const res = await run({request: ID, user: 'άλλος', p_user: 'άλλος', trade: 'Υδραυλικός'}, f);
  assert.deepEqual([res.status, await res.json()], [200, {ok: true}]);
  assert.deepEqual(f.log.rpc, [['job_push_take', {p_user: A, p_request: ID}], ['job_push_done', {p_request: ID, p_gone: []}]]);
  assert.equal(f.log.kept.length, 1, 'κλειστή σελίδα: συνεχίζει');
  assert.deepEqual(f.log.sent.map(s => s.url).sort(), ds.map(d => d.row.endpoint).sort());
  for(const s of f.log.sent){
    const d = ds.find(d => d.row.endpoint === s.url);
    assert.deepEqual([s.method, s.redirect, s.signal instanceof AbortSignal], ['POST', 'manual', true]);
    const {Authorization, ...rest} = s.headers;
    assert.deepEqual(rest, {'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', Topic: '99999999000040008000000000000001'});
    await claims(Authorization, new URL(s.url).origin, NOW);
    assert.deepEqual(JSON.parse(await open(s.body, d.keys, d.row.auth)), REQUEST);      // μόνο αυτά τα πέντε πεδία
  }
  // Στα logs μόνο πλήθη.
  assert.deepEqual(f.log.out.map(x => JSON.parse(x)), [{event: 'job-push', devices: 4, ok: 4}]);
});

test('τίποτα να σταλεί (ξένο, παλιό, σταλμένο): ίδια απάντηση, καμία κλήση. Η βάση δεν απαντά: 502, για να ξαναδοκιμάσει', async () => {
  const f = await fakes();
  const res = await run({request: ID}, f);
  assert.deepEqual([res.status, await res.json(), f.log.sent.length, f.log.rpc.length], [200, {ok: true}, 0, 1]);
  const bad = await fakes({takeError: {message: 'relation "job_push_log" does not exist ' + ID}});
  assert.equal((await run({request: ID}, bad)).status, 502);
  assert.deepEqual(bad.log.out, ['job-push: take_failed']);
});

// ── Οι προσωπικές: απάντηση, επιλογή, προσφορά, αποδοχή ──
const NOTE = '77777777-0000-4000-8000-000000000001', {id: _, ...ABOUT} = REQUEST;
test('απάντηση, επιλογή, προσφορά, αποδοχή: η βάση βρίσκει σε ποιον, με τον λογαριασμό που καλεί. Στο μήνυμα ποτέ όνομα, τηλέφωνο, ποσό ή κείμενο', async () => {
  for(const [kind, id, topic, again] of [['reply', '66666666-0000-4000-8000-000000000001', NOTE, false], ['pick', ID, ID, false], ['quote', ID, ID, false], ['quote', ID, ID, true], ['won', ID, ID, false]]){
    const ds = [await device(1), await device(2)];
    const f = await fakes({take: {note: {id: NOTE, kind, request: ID, ...ABOUT, again, name: 'ΚΡΥΦΟ', phone: '6900000000', price: '70', total: 7000, note: 'ΚΡΥΦΟ'}, devices: ds.map(d => d.row)}, answer: url => url.endsWith('/2') ? 410 : 201});
    const res = await run({[kind]: id, user: 'άλλος', p_kind: 'request', kind: 'άλλο'}, f);
    assert.deepEqual([res.status, await res.json()], [200, {ok: true}]);
    assert.deepEqual(f.log.rpc, [['job_note_take', {p_user: A, p_kind: kind, p_id: id}], ['job_note_done', {p_note: NOTE, p_gone: [ds[1].row.id]}]]);
    const s = f.log.sent.find(s => s.url.endsWith('/1'));
    assert.deepEqual([s.headers.Topic, s.headers.TTL, s.headers.Urgency], [topic.replaceAll('-', ''), '86400', 'high']);
    assert.deepEqual(JSON.parse(await open(s.body, ds[0].keys, ds[0].row.auth)), {kind, id: ID, note: NOTE, ...ABOUT, ...(again && {again: true})});
    assert.deepEqual(f.log.out.map(x => JSON.parse(x)), [{event: 'job-push', kind, devices: 2, ok: 1, gone: 1}]);
    assert.equal(f.log.kept.length, 1, 'κλειστή σελίδα: συνεχίζει');
  }
});

test('προσωπικές: τίποτα να σταλεί → ίδια απάντηση. Βάση χωρίς τη migration τους → 502, και τα νέα αιτήματα φεύγουν όπως πριν', async () => {
  const f = await fakes();
  for(const kind of ['reply', 'pick', 'quote', 'won']){
    const res = await run({[kind]: ID}, f);
    assert.deepEqual([res.status, await res.json(), f.log.sent.length], [200, {ok: true}, 0]);
  }
  const old = await fakes(), d = await device(1);
  old.deps.admin.rpc = async (fn, args) => { old.log.rpc.push([fn, args]); return fn.startsWith('job_note') ? {data: null, error: {code: 'PGRST202', message: 'job_note_take ' + ID}} : {data: fn === 'job_push_take' ? {request: REQUEST, devices: [d.row]} : null, error: null}; };
  assert.equal((await run({reply: ID}, old)).status, 502);
  assert.deepEqual(old.log.out, ['job-push: take_failed']);
  assert.deepEqual([(await run({request: ID}, old)).status, old.log.sent.length], [200, 1]);
});

test('αποτυχίες: 404/410 και χαλασμένο κλειδί σβήνουν τη συσκευή· 429, 5xx και δίκτυο ξαναδοκιμάζουν μία φορά· τα υπόλοιπα ούτε σβήνουν ούτε επιμένουν', async () => {
  const ds = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => device(n))), id = n => ds[n - 1].row.id;
  ds[8].row.p256dh = 'B' + '_'.repeat(86);      // σωστό μήκος, αλλά όχι κλειδί
  const plan = {1: [410], 2: [404], 3: [503, 201], 4: [new TypeError('fetch failed https://fcm.googleapis.com/fcm/send/4'), new TypeError('x')], 5: [403], 6: [429, 429], 7: [301], 8: [400]};
  const f = await fakes({take: {request: REQUEST, devices: ds.map(d => d.row)}, answer: (url, n) => plan[url.split('/').pop()][n - 1]});
  assert.equal((await run({request: ID}, f)).status, 200);
  const times = n => f.log.sent.filter(s => s.url.endsWith('/' + n)).length;
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(times), [1, 1, 2, 2, 1, 2, 1, 1, 0]);
  assert.deepEqual(f.log.waits, [1000, 1000, 1000]);
  const [, done] = f.log.rpc;
  assert.deepEqual([done[0], done[1].p_gone.sort()], ['job_push_done', [id(1), id(2), id(9)]]);
  assert.deepEqual(f.log.out.map(x => JSON.parse(x)), [{event: 'job-push', devices: 9, gone: 3, ok: 1, network: 1, 403: 1, 429: 1, 301: 1, 400: 1}]);
});

test('ποτέ κλήση σε άλλη διεύθυνση, ακόμα κι αν τη δώσει η βάση', async () => {
  const urls = ['https://example.invalid/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com@example.invalid/x', 'https://fcm.googleapis.com.example.invalid/x', 'https://fcm.googleapis.com:444/x', 'https://evilpush.apple.com/x',
    'https://127.0.0.1/x', 'https://fcm.googleapis.com/x\n', 'file:///etc/passwd', ''];
  const ds = await Promise.all(urls.map((u, i) => device(i, u)));
  const f = await fakes({take: {request: REQUEST, devices: ds.map(d => d.row)}});
  await run({request: ID}, f);
  assert.deepEqual([f.log.sent.length, f.log.out], [0, [JSON.stringify({event: 'job-push', devices: urls.length, bad_endpoint: urls.length})]]);
});

test('πολλές συσκευές: έως 20 μαζί, και μετά από 90″ δεν ξεκινά άλλη', async () => {
  const ds = await Promise.all(Array.from({length: 70}, (_, n) => device(n)));
  let on = 0, most = 0, clock = NOW;
  const f = await fakes({take: {request: REQUEST, devices: ds.map(d => d.row)}, answer: async () => { most = Math.max(most, ++on); await new Promise(r => setTimeout(r, 5)); on--; return 201; }});
  await run({request: ID}, f);
  assert.deepEqual([most, f.log.sent.length, new Set(f.log.sent.map(s => s.url)).size], [h.AT_ONCE, 70, 70]);
  const slow = await fakes({take: {request: REQUEST, devices: ds.map(d => d.row)}, now: () => clock, answer: async () => { clock += 5000; return 201; }});
  await run({request: ID}, slow);
  assert.ok(slow.log.sent.length < 45, `${slow.log.sent.length} αποστολές`);
  assert.equal(slow.log.rpc.at(-1)[0], 'job_push_done');
});

test('μεγάλα ή παράξενα κείμενα χωρούν πάντα στο μήνυμα', async () => {
  const d = await device(1), f = await fakes({take: {request: {id: ID, trade: '\u0001'.repeat(60), job: '\u0001'.repeat(600), area: '😀'.repeat(80), when: '"'.repeat(60)}, devices: [d.row]}});
  await run({request: ID}, f);
  assert.equal(f.log.sent.length, 1);
  assert.equal(JSON.parse(await open(f.log.sent[0].body, d.keys, d.row.auth)).job.length, 120);
  const n = await fakes({take: {note: {id: NOTE, kind: 'quote', request: ID, trade: '\u0001'.repeat(60), job: '\u0001'.repeat(600), area: '😀'.repeat(80), when: '"'.repeat(60), again: true}, devices: [d.row]}});
  await run({quote: ID}, n);
  assert.equal(JSON.parse(await open(n.log.sent[0].body, d.keys, d.row.auth)).job.length, 120);
});

test('οι δεκτές υπηρεσίες είναι ίδιες στη βάση και στη function', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261225000000_job_push.sql', import.meta.url), 'utf8');
  assert.equal(h.SERVICES.source.replaceAll('\\/', '/'), /p_endpoint ~ '([^']+)'/.exec(sql)[1]);
});

test('index.ts: το κλειδί μόνο από τα secrets, και στα logs μόνο αν υπάρχει', () => {
  const s = fs.readFileSync(new URL('../supabase/functions/job-push/index.ts', import.meta.url), 'utf8');
  assert.match(s, /vapid\(Deno\.env\.get\('PUSH_KEY'\)\)/);
  assert.match(s, /push: pushKey \? 'set' : Deno\.env\.get\('PUSH_KEY'\) \? 'bad' : 'missing'/);
  assert.doesNotMatch(s, /console\.log\([^)]*pushKey\)/);
});
