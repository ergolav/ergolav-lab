// Αιτήματα ανάμεσα σε συσκευές (REQUESTS_ENABLED): τρία ξεχωριστά κινητά (πελάτης, τεχνικός, άλλος τεχνικός), ολόκληρη η
// διαδρομή, 360 και 320 px. Ψεύτικη βάση στη μνήμη του test, πλασματικά στοιχεία, κανένα εξωτερικό αίτημα. Από τη ρίζα.
// PLAY_ONLY=journey,accounts,edges,photos,daily,back,push,updates,signout,own,offers,sending,accepted,skipped,safe,approval,outside,google,opening,trial,trialfind,trialover,rolefirst,change → μόνο αυτά. PLAY_ALL=1 → το daily τυπώνει όλες τις αποτυχίες αντί να σταματά στην πρώτη. PLAY_WIDTH=360 ή 320 → μόνο το ένα μέγεθος. PLAY_PSQL='psql -h … -p … -U postgres' → αντί για την ψεύτικη, αληθινή τοπική PostgreSQL με τη migration. PLAY_SHOTS=φάκελος → στιγμιότυπα.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes, randomUUID} from 'node:crypto';
import {build} from '../tools/build-pages.mjs';
import {emailHash} from '../src/team.js';
import {trialHash, lastDay} from '../src/trial.js';
import {SUPABASE_URL} from '../src/config.js';
import {VERSION} from '../src/consent.js';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
// Αληθινός server μόνο για τα αρχεία του service worker (push)· όλα τα υπόλοιπα τα απαντά το phone().
const server = createServer((req, res) => { const [body, type] = file(new URL(req.url, 'http://x').pathname) || []; res.writeHead(body ? 200 : 404, {'Content-Type': type || 'text/plain'}).end(body); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const ORIGIN = 'http://localhost:' + server.address().port, PLAY = ORIGIN + '/max/?preview=play', ref = new URL(SUPABASE_URL).hostname.split('.')[0];
const out = build({out: fs.mkdtempSync(path.join(os.tmpdir(), 'live-')), version: 'abc1234'});
const shots = process.env.PLAY_SHOTS;
if(shots) fs.mkdirSync(shots, {recursive: true});
// stranger: της ομάδας, αλλά όχι στη δοκιμή των αιτημάτων (job_testers). guest: ούτε της ομάδας.
const USERS = Object.fromEntries(['client', 'tech', 'other', 'stranger', 'guest'].map((k, i) => [k, {id: `00000000-0000-4000-8000-0000000000a${i + 1}`, email: k + '@example.test'}]));
const hashes = await Promise.all(Object.values(USERS).filter(u => u !== USERS.guest).map(u => emailHash(u.email)));
// Πρόσκληση για τη δοκιμή (docs/pilot.md), μόνο του test.
const INVITE = 'abcdefghjk23456789mn', inviteHash = await trialHash(INVITE), INVITED = PLAY + '&dokimi=' + INVITE;
const MIME = {js: 'text/javascript', mjs: 'text/javascript', html: 'text/html', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', jpg: 'image/jpeg'};
// Ο service worker σημειώνει ποια ειδοποίηση εμφανίστηκε. Αν το ρωτούσαμε συνέχεια με getNotifications(), το Chromium θα «ξεχνούσε» όποια εμφανίζεται
// εκείνη τη στιγμή (24 στις 528), και το test θα αποτύγχανε στην τύχη.
const NOTED = `self.noted = []; { const s = ServiceWorkerRegistration.prototype.showNotification; ServiceWorkerRegistration.prototype.showNotification = async function(t, o){ await s.call(this, t, o); self.noted.push(o.tag); }; }\n`;
let noting = false;      // REQUEST_UPDATES_ENABLED: μόνο στο updates. Τα αρχεία του service worker έρχονται από τον server, που δεν ξέρει ποιο κινητό ρωτά.
/** Αρχείο της εφαρμογής, με την ομάδα και τους διακόπτες του test. */
let safety = true;       // REQUEST_SAFETY_ENABLED: ανοιχτό για την ομάδα από τις 28/12, άρα και σε όλα τα tests. Κλειστό μόνο στην αρχή του safe
function file(name, photos = true, push = true, over = false, closed = false){
  const f = path.join(out, name.endsWith('/') ? name + 'index.html' : name);
  if(!f.startsWith(out + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return null;
  const type = MIME[f.split('.').pop()] || 'application/octet-stream';
  if(f.endsWith('sw.js')) return [NOTED + fs.readFileSync(f), type];
  if(!f.endsWith('config.js')) return [fs.readFileSync(f), type];
  return [fs.readFileSync(f, 'utf8').replace('TEAM_EMAIL_HASHES = [', 'TEAM_EMAIL_HASHES = [' + hashes.map(h => `'${h}',`).join('')).replace(/, REQUEST\w*_ENABLED: true/g, '')
    .replace('TRIAL_HASHES = [', `TRIAL_HASHES = ['${inviteHash}',`).replace(/TRIAL_UNTIL = '[^']+'/, x => over ? "TRIAL_UNTIL = '2026-12-01T00:00:00+02:00'" : x)
    .replace('TRIAL_REQUESTS_ENABLED = true', x => closed ? 'TRIAL_REQUESTS_ENABLED = false' : x)
    .replace('MAX_FLAGS = {', `MAX_FLAGS = {REQUESTS_ENABLED: true, REQUEST_PHOTOS_ENABLED: ${photos}, REQUEST_PUSH_ENABLED: ${push}, REQUEST_UPDATES_ENABLED: ${noting}, REQUEST_SAFETY_ENABLED: ${safety}, `), type];
}

// ── Η βάση. Ίδιοι κανόνες με τη migration 20261223000000_job_requests, όσοι χρειάζονται εδώ ──
function fakeDb(){
  const R = new Map(), members = new Set([USERS.client.id, USERS.tech.id, USERS.other.id]), pending = new Set();      // pending: χωρίς έγκριση τεχνικού (job_testers.trades = '{}')
  const fail = m => { throw new Error(m); };
  const blocks = [], reports = [], apart = (a, b) => blocks.some(x => (x.user === a && x.blocked === b) || (x.user === b && x.blocked === a));
  const other = (me, a) => { const r = R.get(a.p_request), y = r?.replies.find(y => y.id === a.p_reply); return !r ? null : r.user === me ? y && {user: y.user, label: y.name} : (r.status === 'open' && !r.expired && !apart(me, r.user)) || r.replies.some(y => y.user === me) ? {user: r.user, label: [r.pub.jobs[0] || r.pub.trade, r.pub.area].join(', ')} : null; };
  const own = (id, me) => R.get(id)?.user === me ? R.get(id) : fail('job_not_yours');
  const pub = r => ({...r.pub, photos: Object.keys(r.photos).map(Number), id: r.id, status: r.status, expired: !!r.expired, picked: r.picked, pickedAt: r.pickedAt || null, at: r.at});
  const fns = {
    job_sync(me){
      if(!members.has(me)) return {member: false, mine: [], near: []};
      const all = [...R.values()].reverse();
      return {member: true, tech: !pending.has(me),
        mine: all.filter(r => r.user === me && r.status !== 'closed').map(r => ({...pub(r), contact: r.contact, replies: r.replies.map(({user, ...y}) => y), quote: r.quote})),
        near: all.filter(r => r.user !== me).map(r => ({r, y: r.replies.find(y => y.user === me)})).filter(({r, y}) => (r.status === 'open' && !r.expired && !apart(me, r.user) && !pending.has(me)) || y).map(({r, y}) => {
          const rel = !y ? null : y.id === r.picked ? 'picked' : 'replied';
          return {...pub(r), ...(r.status !== 'open' && rel !== 'picked' && {photos: []}), rel, reply: y ? {...y, user: undefined} : null, contact: rel === 'picked' ? r.contact : null, quote: rel === 'picked' ? r.quote : null};
        })};
    },
    // Όπως στην 20261231000000_trial_join. Την αποδοχή των όρων την ελέγχει το SQL test.
    job_join(me){ if(members.has(me)) return true; if(meta[me]?.trial !== INVITE) return false; members.add(me); pending.add(me); return true; },
    job_create(me, a){
      if(R.has(a.p_id)) return a.p_id;
      if([...R.values()].filter(r => r.user === me && r.status === 'open' && !r.expired).length >= 3) fail('job_limit_open');
      const {trade, jobs, text, area, place, floor, when, hours, want, budget, offers} = a.p_request;
      R.set(a.p_id, {id: a.p_id, user: me, at: new Date().toISOString(), status: 'open', picked: null, replies: [], quote: null, photos: {},
        pub: {trade, jobs, text, area, place, floor, when, hours, want, budget, offers}, contact: {name: a.p_name, phone: a.p_phone, contact: a.p_contact}});
      return a.p_id;
    },
    job_reply(me, a){
      const r = R.get(a.p_request) || fail('job_not_open'), y = r.replies.find(y => y.user === me);
      if(y) return y.id;
      if(r.status !== 'open' || apart(me, r.user)) fail('job_not_open');
      const id = randomUUID();
      r.replies.push({id, user: me, name: a.p_name, when: a.p_available, price: a.p_price, note: a.p_note, at: new Date().toISOString()});
      return id;
    },
    job_pick(me, a){ const r = own(a.p_request, me); if(r.picked === a.p_reply) return null; if(r.status !== 'open') fail('job_taken'); r.picked = a.p_reply; r.pickedAt = new Date().toISOString(); r.status = 'picked'; return null; },
    job_send_quote(me, a){
      const r = R.get(a.p_request); if(!r?.replies.some(y => y.user === me && y.id === r.picked)) fail('job_not_yours');
      if(r.status !== 'picked') fail('job_quote_locked');
      r.quote = {id: a.p_quote_id, total: a.p_total, lab: a.p_labor, rows: a.p_lines, version: (r.quote?.version || 0) + 1, status: 'sent'};
      return r.quote.version;
    },
    job_accept(me, a){ const r = own(a.p_request, me); if(r.quote?.version !== a.p_version) fail('job_quote_changed'); r.quote.status = r.status = 'won'; return null; },
    job_close(me, a){ const r = R.get(a.p_request); if(r?.user === me && r.status !== 'won') Object.assign(r, {status: 'closed', contact: null, quote: null, picked: null, photos: {}}); return null; },
    job_photo_add(me, a){
      const r = own(a.p_request, me), b = Buffer.from(a.p_image, 'base64');
      if(!(a.p_n >= 1 && a.p_n <= 4) || b.length < 100 || b.length > 300000 || b.readUIntBE(0, 3) !== 0xffd8ff || b.includes('Exif\0\0')) fail('job_invalid');
      if(!['open', 'picked'].includes(r.status)) fail('job_not_open');
      r.photos[a.p_n] = a.p_image; return null;
    },
    job_photo(me, a){ const r = R.get(a.p_request), y = r?.replies.find(y => y.user === me); return r && (r.user === me || r.status === 'open' || (y && y.id === r.picked)) ? r.photos[a.p_n] ?? null : null; },
    // Ειδοποιήσεις, όπως στην 20261225000000_job_push.
    job_push_on(me, a){ devices.set(a.p_endpoint, {id: randomUUID(), user: me, p256dh: a.p_p256dh, auth: a.p_auth, trades: a.p_trades}); return null; },
    // Προσωπικές, όπως στις 20261226000000_job_notes και 20261227000000_job_note_won.
    job_note_on(me, a){ if(!a.p_trades.length && !a.p_mine) fail('job_invalid'); fns.job_push_on(me, {...a, p_trades: a.p_trades.length ? a.p_trades : ['-']}); devices.get(a.p_endpoint).mine = a.p_mine; return null; },
    // Αναφορά και αποκλεισμός, όπως στην 20261228000000_job_safety.
    job_report(me, a){ const o = other(me, a); if(!o) fail('job_not_open'); if(!['fake', 'fraud', 'abuse', 'private', 'other'].includes(a.p_reason) || a.p_note.length > 300) fail('job_invalid'); reports.push([me, o.user, a.p_reason, a.p_note]); return null; },
    job_block(me, a){
      const o = other(me, a); if(!o) fail('job_not_open');
      if(!blocks.some(b => b.user === me && b.blocked === o.user)) blocks.push({id: randomUUID(), user: me, blocked: o.user, label: o.label, at: new Date().toISOString()});
      for(const r of R.values()) if(r.status !== 'won') for(const [owner, by] of [[me, o.user], [o.user, me]]) if(r.user === owner){
        const y = r.replies.find(y => y.user === by); r.replies = r.replies.filter(x => x !== y); if(y && r.picked === y.id) Object.assign(r, {picked: null, pickedAt: null, quote: null, status: 'open'}); }
      return null;
    },
    job_blocked: me => blocks.filter(b => b.user === me).map(({id, label, at}) => ({id, label, at})).reverse(),
    job_unblock(me, a){ const i = blocks.findIndex(b => b.id === a.p_id && b.user === me); if(i >= 0) blocks.splice(i, 1); return null; },
    job_push_off(me, a){ for(const [k, d] of devices) if(d.user === me && [null, k].includes(a.p_endpoint)) devices.delete(k); return null; }
  };
  const devices = new Map(), told = new Set();
  const service = {
    job_push_take(a){
      const r = R.get(a.p_request);
      if(!r || r.user !== a.p_user || r.status !== 'open' || told.has(r.id)) return null;
      told.add(r.id);
      return {request: {id: r.id, trade: r.pub.trade, job: r.pub.jobs[0] || '', area: r.pub.area, when: r.pub.when},
        devices: [...devices].filter(([, d]) => d.user !== r.user && d.trades.includes(r.pub.trade)).map(([endpoint, d]) => ({id: d.id, endpoint, p256dh: d.p256dh, auth: d.auth}))};
    },
    job_push_done(a){ for(const [k, d] of devices) if(a.p_gone.includes(d.id)) devices.delete(k); return null; },
    job_note_take({p_user: me, p_kind: kind, p_id: id}){
      const r = [...R.values()].find(r => kind === 'reply' ? r.replies.some(y => y.id === id) : r.id === id), y = r?.replies.find(y => y.id === (kind === 'reply' ? id : r.picked));
      const [by, to] = ['pick', 'won'].includes(kind) ? [r?.user, y?.user] : [y?.user, r?.user];
      if(!to || by !== me || r.status !== ({reply: 'open', won: 'won'}[kind] || 'picked') || (kind === 'pick' ? r.quote : kind === 'quote' && !r.quote)) return null;
      const head = `${r.id} ${kind} `, key = head + (['quote', 'won'].includes(kind) ? r.quote.version : y.id), again = kind === 'quote' && [...told].some(k => k.startsWith(head));
      if(told.has(key)) return null;
      told.add(key);
      return {note: {id: randomUUID(), kind, request: r.id, trade: r.pub.trade, job: r.pub.jobs[0] || '', area: r.pub.area, when: r.pub.when, again},
        devices: [...devices].filter(([, d]) => d.user === to && d.mine).map(([endpoint, d]) => ({id: d.id, endpoint, p256dh: d.p256dh, auth: d.auth}))};
    },
    job_note_done: a => service.job_push_done(a)
  };
  return {call: (me, fn, args) => { if(!['job_sync', 'job_join'].includes(fn) && !members.has(me)) fail('job_not_member'); return structuredClone(fns[fn](me, args)); }, service: (fn, a) => structuredClone(service[fn](a)), devices: me => [...devices.values()].filter(d => d.user === me).map(d => d.trades),
    notes: me => [...devices.values()].filter(d => d.user === me).map(d => [d.trades, !!d.mine]),
    approve: (me, on) => { if(on) pending.delete(me); else pending.add(me); }, count: () => [...R.values()].length, reports: () => reports.map(r => [...r]), reset: () => { R.clear(); devices.clear(); blocks.length = reports.length = 0; }, expire: id => { R.get(id).expired = true; }, age: (id, days) => { R.get(id).at = new Date(Date.now() - days * 864e5).toISOString(); }};
}
function realDb(cmd){
  const [bin, ...base] = cmd.split(' '), sql = q => execFileSync(bin, [...base, '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1'], {input: q, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe']}).trim();
  const list = v => `{${v.map(x => JSON.stringify(x)).join(',')}}`, args = a => Object.entries(a).map(([k, v]) => `${k} => ${lit(['p_trades', 'p_gone'].includes(k) ? list(v) : v)}`).join(', ');
  const lit = v => v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${(typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;
  sql(Object.entries(USERS).map(([k, u]) => `insert into auth.users (id, email) values ('${u.id}', '${u.email}') on conflict do nothing;` + (['stranger', 'guest'].includes(k) ? '' : `insert into public.job_testers (user_id, trades) values ('${u.id}', '{*}') on conflict do nothing;`)).join(''));
  return {
    call(me, fn, a){
      try {
        const v = sql(`set role authenticated; set request.jwt.claims='{"sub":"${me}","role":"authenticated"}'; select to_jsonb(x) from (select public.${fn}(${args(a)}) as x) t;`);
        return v ? JSON.parse(v) : null;
      } catch(e) { throw new Error(/ERROR:\s+(\S+)/.exec(e.stderr)?.[1] || 'db'); }
    },
    service: (fn, a) => { const v = sql(`set role service_role; select to_jsonb(x) from (select public.${fn}(${args(a)}) as x) t;`); return v ? JSON.parse(v) : null; },
    devices: me => JSON.parse(sql(`select coalesce(json_agg(trades), '[]') from public.job_push_devices where user_id = '${me}'`)),
    notes: me => JSON.parse(sql(`select coalesce(json_agg(json_build_array(trades, mine)), '[]') from public.job_push_devices where user_id = '${me}'`)),
    approve: (me, on) => sql(`update public.job_testers set trades = '${on ? '{*}' : '{}'}' where user_id = '${me}'`), count: () => +sql('select count(*) from public.job_requests'), expire: id => sql(`update public.job_requests set expires_at = now() - interval '1 minute' where id = '${id}'`), age: (id, days) => sql(`update public.job_requests set created_at = now() - interval '${+days} days' where id = '${id}'`), reports: () => JSON.parse(sql(`select coalesce(json_agg(json_build_array(user_id, reported, reason, note) order by created_at), '[]') from public.job_reports`)), reset: () => sql("delete from public.job_requests; delete from public.job_push_devices; do $$ begin if to_regclass('public.job_blocks') is not null then delete from public.job_blocks; delete from public.job_reports; end if; end $$")
  };
}
const db = process.env.PLAY_PSQL ? realDb(process.env.PLAY_PSQL) : fakeDb();

const jwt = u => 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({sub: u.id, email: u.email, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600})).toString('base64url') + '.x';
/** meta: ό,τι θυμάται ο λογαριασμός (user_metadata), ίδιο σε κάθε συσκευή. */
const meta = {};
const session = (u, via = 'email') => ({access_token: jwt(u), refresh_token: 'fixture-' + u.id, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: {id: u.id, email: u.email, aud: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {provider: via, providers: [via]}, user_metadata: {...meta[u.id]}, identities: []}});
const byToken = t => { try { return Object.values(USERS).find(u => u.id === JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).sub); } catch { return null; } };

const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined});
// ── Ειδοποιήσεις (docs/push.md). Αληθινά: service worker, Edge Function, κλειδιά, κρυπτογράφηση. Ψεύτικη μόνο η υπηρεσία του browser (Google) ──
let pushing = null;
// Ειδοποιήσεις δείχνει μόνο το πλήρες Chromium. Χωρίς το SystemNotifications δεν πετάγονται στην οθόνη του υπολογιστή που τρέχει το test.
const pushBrowser = () => pushing ??= chromium.launch({channel: 'chromium', args: ['--disable-features=SystemNotifications']});
const devices = new Set();
async function pushDevice(ctx, p, {answer = 'granted', none = false}){
  const {pair, raw} = await import('../test/webpush-open.mjs');
  p.push = {answer, asks: 0, sub: null, got: []};
  devices.add(p); ctx.once('close', () => devices.delete(p));
  await ctx.grantPermissions(['notifications'], {origin: ORIGIN});
  await ctx.exposeBinding('testPush', async (_, what, key) => {
    if(what === 'ask'){ p.push.asks++; return p.push.answer; }
    if(what === 'unsubscribe') p.push.sub = null;
    if(what === 'subscribe'){ const keys = await pair(); p.push.sub = {endpoint: 'https://fcm.googleapis.com/fcm/send/' + randomUUID(), key, keys, p256dh: await raw(keys), auth: randomBytes(16).toString('base64url')}; }
    const d = p.push.sub;
    return d && {endpoint: d.endpoint, key: d.key, keys: {p256dh: d.p256dh, auth: d.auth}};
  });
  await ctx.addInitScript(none => {
    if(none){ delete window.PushManager; delete window.Notification; return; }
    const bytes = k => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), x => x.charCodeAt(0)).buffer;
    const wrap = d => d && {endpoint: d.endpoint, options: {applicationServerKey: bytes(d.key)}, toJSON: () => ({endpoint: d.endpoint, keys: d.keys}), unsubscribe: async () => { await window.testPush('unsubscribe'); return true; }};
    PushManager.prototype.getSubscription = async () => wrap(await window.testPush('get'));
    PushManager.prototype.subscribe = async o => wrap(await window.testPush('subscribe', o.applicationServerKey));
    Object.defineProperty(Notification, 'permission', {configurable: true, get: () => localStorage['test.permission'] || 'default'});
    Notification.requestPermission = async () => localStorage['test.permission'] = await window.testPush('ask');
  }, none);
}
/** Η υπηρεσία του browser: διαβάζει ό,τι θα διάβαζε η συσκευή και το δίνει στον service worker της, κι ας είναι κλειστή η εφαρμογή. */
async function pushService(endpoint, {body}){
  const p = [...devices].find(p => p.push.sub?.endpoint === endpoint);
  if(!p) return new Response(null, {status: 410});
  const {open} = await import('../test/webpush-open.mjs'), data = await open(body, p.push.sub.keys, p.push.sub.auth), cdp = await p.context().newCDPSession(p);
  const m = JSON.parse(data), tag = {reply: 'mine-reply-' + m.note, quote: 'mine-quote-' + m.id, pick: 'job-pick-' + m.id, won: 'job-won-' + m.id}[m.kind] || 'job-' + m.id;
  const times = t => self.noted.filter(x => x === t).length, had = await p.context().serviceWorkers()[0]?.evaluate(times, tag).catch(() => 0) || 0;
  const registrationId = await new Promise(ok => { cdp.on('ServiceWorker.workerRegistrationUpdated', e => { const r = e.registrations.find(r => !r.isDeleted && r.scopeURL === ORIGIN + '/max/'); if(r) ok(r.registrationId); }); void cdp.send('ServiceWorker.enable'); });
  await cdp.send('ServiceWorker.deliverPushMessage', {origin: ORIGIN, registrationId, data});
  await cdp.detach();
  const w = await worker(p);
  for(let i = 0; i < 60 && await w.evaluate(times, tag) <= had; i++) await new Promise(r => setTimeout(r, 50));
  await new Promise(r => setTimeout(r, 250));
  p.push.got.push(data);
  return new Response(null, {status: 201});
}
let pushDeps = null;
async function pushFunction(req){
  const {handle} = await import('../supabase/functions/job-push/handler.ts');
  pushDeps ??= {fetch: pushService, allowed: [ORIGIN], vapid: await (await import('../supabase/functions/job-push/webpush.ts')).vapid(await (await import('../tools/push/make-key.mjs')).newKey()),
    admin: {auth: {getUser: async t => ({data: {user: byToken(t)}, error: null})}, rpc: async (fn, a) => { try { return {data: db.service(fn, a), error: null}; } catch(error) { return {data: null, error}; } }}};
  const r = await handle(new Request(req.url(), {method: req.method(), headers: await req.allHeaders(), body: req.postData()}), pushDeps);
  return {status: r.status, headers: Object.fromEntries(r.headers), body: await r.text()};
}
const worker = async p => p.context().serviceWorkers()[0] || p.context().waitForEvent('serviceworker');
/** Οι ειδοποιήσεις στην οθόνη του κινητού, χωρίς το δείγμα. */
const shown = async p => (await worker(p)).evaluate(async () => (await self.registration.getNotifications()).filter(n => !n.tag.endsWith('-hello')).map(n => [n.title, n.body]));
/** Πάτημα στην ειδοποίηση. Επιστρέφει τη σελίδα που θα άνοιγε, αν δεν ήταν ήδη ανοιχτή η εφαρμογή. */
const tap = async p => (await worker(p)).evaluate(async () => {
  let url = null, done;
  // Χωρίς αληθινό δάχτυλο ο browser δεν τα επιτρέπει.
  WindowClient.prototype.focus = async function(){ return this; };
  Clients.prototype.openWindow = async u => { url = new URL(u, self.registration.scope).href; };
  const [notification] = (await self.registration.getNotifications()).filter(n => !n.tag.endsWith('-hello')), e = new NotificationEvent('notificationclick', {notification});
  Object.defineProperty(e, 'waitUntil', {value: x => { done = x; }});
  self.dispatchEvent(e);
  await done;
  return url;
});

const asks = p => p.waitForSelector('.play-ask[open]'), quiet = async (p, ms = 1300) => { await p.waitForTimeout(ms); assert.equal(await p.locator('.play-ask').count(), 0, 'ξαναρώτησε'); };
const press = async (p, sel) => { await p.waitForTimeout(450); await p.click(sel); };      // η ερώτηση δεν ακούει πατήματα στα πρώτα 400 ms
const until = async (f, msg) => { for(let i = 0; !await f(); i++){ assert.ok(i < 100, msg); await new Promise(r => setTimeout(r, 100)); } };

/** Ένα «κινητό»: δικό του context, άρα δική του μνήμη. net: ok, down (χωρίς σήμα), lost (γράφεται, αλλά η απάντηση χάνεται). */
async function phone(who, width, {profile, photos = true, push = null, ...device} = {}){
  const ctx = await (push ? await pushBrowser() : browser).newContext({viewport: {width, height: width === 320 ? 680 : 780}, hasTouch: true, serviceWorkers: push ? 'allow' : 'block', deviceScaleFactor: shots ? 2 : 1, locale: 'el-GR', ...device});
  const p = await ctx.newPage();
  // logout: τι απαντά ο server στην αποσύνδεση (500, 403, 'cut' = κόβεται)· κενό = έγινε. google: με ποιον γυρίζει το Google. codes: πόσες φορές
  // ζητήθηκε η σύνδεση με τον κωδικό του· δεύτερη φορά με τον ίδιο, ο server αρνείται. via: 'google' = λογαριασμός χωρίς κωδικό πρόσβασης. asked: πού πήγε για το Google. rows: στοιχεία επιχείρησης κάθε λογαριασμού στη βάση. wait: πόσο αργούν η σελίδα και αυτά (ms).
  Object.assign(p, {who, net: 'ok', errors: [], sent: [], told: [], legal: [], metered: 0, logouts: [], google: 'client', via: 'email', codes: 0, used: new Set(), asked: [], rows: {}, wait: {page: 0, rows: 0}, w: width});
  p.setDefaultTimeout(8000);
  // Λίγο μετά από κάθε αλλαγή οθόνης κινείται και το ιστορικό (src/phone-back.js), και αυτό ακυρώνει ένα goto που μόλις ξεκίνησε.
  const goto = p.goto.bind(p); p.goto = url => goto(url).catch(e => { if(!/ERR_ABORTED/.test(e.message)) throw e; return goto(url); });
  p.on('pageerror', e => p.errors.push(e.message));
  const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'};
  await ctx.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), json = (status, body) => route.fulfill({status, headers: cors, contentType: 'application/json', body: JSON.stringify(body)});
    if(url.origin === ORIGIN){
      if(p.net === 'down' && req.method() === 'HEAD') return route.abort('internetdisconnected');
      if(p.wait.page && url.pathname === '/max/') await new Promise(r => setTimeout(r, p.wait.page));
      const [body, contentType] = file(url.pathname, photos, !!push, p.over, p.closed) || [];
      return body ? route.fulfill({body, contentType}) : route.abort();
    }
    if(req.method() === 'OPTIONS') return route.fulfill({status: 200, headers: cors});
    const fn = /\/rest\/v1\/rpc\/(job_\w+)$/.exec(url.pathname)?.[1];
    if(fn){
      if(p.net === 'down') return route.abort('internetdisconnected');
      const me = byToken((req.headers().authorization || '').replace('Bearer ', ''));
      if(!me) return json(401, {message: 'permission denied'});
      const args = req.postDataJSON() || {};
      p.sent.push(fn);
      if(fn === 'job_sync' && p.noSync) return route.abort('connectionreset');
      if(fn === 'job_photo_add' && p.noPhoto) return route.abort('connectionreset');
      if(p.slow) await new Promise(r => setTimeout(r, p.slow));
      try {
        const v = db.call(me.id, fn, args);
        if(p.net === 'lost' && fn !== 'job_sync') return route.abort('connectionreset');
        return json(200, v);
      } catch(e) { return json(400, {code: 'P0001', message: e.message, details: null, hint: null}); }
    }
    if(url.pathname.endsWith('/rest/v1/legal_acceptances')){ p.legal.push(req.postDataJSON()); return json(201, null); }
    if(url.pathname.endsWith('/rest/v1/bot_metrics')) p.metered++;
    if(url.pathname.endsWith('/rest/v1/profiles')){
      if(p.net === 'down') return route.abort('internetdisconnected');
      const me = byToken((req.headers().authorization || '').replace('Bearer ', ''));
      await p.wait.rows;
      if(req.method() !== 'POST') return json(200, me && p.rows[me.id] ? [p.rows[me.id]] : []);
      const {id, ...row} = req.postDataJSON(); p.rows[id] = row;
      return route.fulfill({status: 201, headers: cors});
    }
    // «Google»: γυρίζει αμέσως πίσω με ?code, όπως η Supabase.
    if(url.pathname.endsWith('/auth/v1/authorize')) p.asked.push(url.searchParams);
    if(url.pathname.endsWith('/auth/v1/authorize')) return p.abandon ? route.fulfill({contentType: 'text/html', body: 'Google'}) : route.fulfill({contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(url.searchParams.get('redirect_to') + '?code=fixture')})</script>`});
    if(url.pathname.endsWith('/auth/v1/token')){
      const b = req.postDataJSON() || {};
      if(b.auth_code){ p.codes++; if(p.used.has(b.code_verifier)) return json(404, {error_code: 'flow_state_not_found', msg: 'x'}); p.used.add(b.code_verifier); }
      const u = b.auth_code === 'fixture' ? USERS[p.google] : Object.values(USERS).find(u => u.email === b.email || 'fixture-' + u.id === b.refresh_token);
      return u ? json(200, session(u, p.via)) : json(400, {code: 'invalid_credentials', message: 'x'});
    }
    // erase: η διαγραφή γίνεται, και η απάντηση χάνεται.
    if(p.erase && url.pathname.endsWith('/functions/v1/delete-account')){ p.erased = true; return route.abort('connectionreset'); }
    if(p.erased && url.pathname.endsWith('/auth/v1/user')) return json(403, {error_code: 'user_not_found', msg: 'x'});
    if(req.method() === 'PUT' && url.pathname.endsWith('/auth/v1/user')){ const {data, ...rest} = req.postDataJSON(), u = byToken(req.headers().authorization.replace('Bearer ', '')); p.told.push({data, rest: Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null))}); Object.assign(meta[u.id] ??= {}, data); return json(200, session(u, p.via).user); }
    if(url.pathname.endsWith('/auth/v1/user')){ const u = byToken((req.headers().authorization || '').replace('Bearer ', '')); return u ? json(200, session(u, p.via).user) : json(401, {}); }
    if(p.via === 'google' && url.pathname.endsWith('/rpc/has_password')) return json(200, false);
    if(url.pathname.endsWith('/auth/v1/logout')){
      p.logouts.push(url.searchParams.get('scope'));
      return p.logout === 'cut' ? route.abort('connectionreset') : p.logout ? json(p.logout, {error_code: p.logout === 403 ? 'session_not_found' : 'unexpected_failure', msg: 'x'}) : route.fulfill({status: 204, headers: cors});
    }
    if(p.push && url.pathname.endsWith('/functions/v1/delete-account')){ db.call(byToken((req.headers().authorization || '').replace('Bearer ', '')).id, 'job_push_off', {p_endpoint: null}); return json(200, {deleted: true}); }      // στη βάση: on delete cascade
    if(p.push && url.pathname.endsWith('/functions/v1/job-push')) return p.net === 'down' ? route.abort('internetdisconnected') : route.fulfill(await pushFunction(req));
    return json(503, {});
  });
  if(push) await pushDevice(ctx, p, push);
  await ctx.addInitScript(({ref, s, profile}) => {
    window.SpeechRecognition = class {
      start(){ setTimeout(() => this.onresult?.({results: [Object.assign([{transcript: 'Μία μπαταρία νιπτήρα εργασία 80 ευρώ'}], {isFinal: true})]}), 50); }
      stop(){ setTimeout(() => this.onend?.(), 10); }
      abort(){ this.stop(); }
    };
    let o; window.turnstile = {ready: f => f(), render: (e, x) => { o = x; setTimeout(() => x.callback('tok'), 10); return 1; }, reset(){ setTimeout(() => o.callback('tok'), 10); }, remove(){}, getResponse: () => 'tok', execute(){}};
    if(localStorage['test.seeded']) return;
    localStorage['test.seeded'] = '1';
    if(s) localStorage['sb-' + ref + '-auth-token'] = JSON.stringify(s);
    if(profile) localStorage['ergolav.profile'] = JSON.stringify(profile);
  }, {ref, s: who && session(USERS[who]), profile});
  await p.goto(PLAY);
  await p.waitForSelector('.screen.on');
  return p;
}
const tech = (who, w, name) => phone(who, w, {profile: {name, trade: 'Υδραυλικός', phone: '6911111111'}});
let shot = 0;
/** Σε κάθε οθόνη: χωρίς οριζόντια κύλιση, χωρίς παραδείγματα, χωρίς κείμενα της κλειστής προεπισκόπησης. */
async function step(p, name){
  await p.waitForTimeout(120);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name + ' ' + p.w);
  assert.doesNotMatch(await p.evaluate(() => document.querySelector('#app').innerText), /Παράδειγμα|όπως ο (πελάτης|τεχνικός)|στέλνεται τίποτα|τίποτα δεν στέλνεται|μάστορ|\bMax\b|\bPro\b|undefined|\[object/i, name);
  if(shots && p.w === 360) await p.screenshot({path: path.join(shots, String(++shot).padStart(2, '0') + '-' + name + '.png')});
}
const wake = p => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));      // η σελίδα ξανάγινε ορατή
/** Γύρισε ό,τι είχε ζητήσει η οθόνη. Αλλιώς το wake που ακολουθεί ενώνεται με εκείνο το διάβασμα (refresh), που δεν ξέρει την αλλαγή: φαίνεται στα 10″. */
const calm = p => p.waitForTimeout(300);
const role = async (p, id) => { if(!await p.isVisible('#s-roles.on')){ await p.click('#roleChange'); } await p.click(id); if(await p.isVisible('#playBegin')) await p.click('#playBegin'); };
const next = p => p.click('#s-wait [data-next]');
async function form(p, {area = 'Παγκράτι', name = 'Μαρία Δοκιμαστική', tel = '6900000001', text = '<img src=x onerror=alert(1)> Στάζει', trade = 'Υδραυλικός', job = 'Διαρροή'} = {}){
  await p.click(`[data-trade="${trade}"]`); await p.click(`[data-v="${job}"]`); await p.fill('#fd-text', text); await next(p);
  await p.fill('#fd-area', area); await p.click('[data-v="Σπίτι"]'); await p.click('[data-v="Τις επόμενες μέρες"]'); await next(p); await next(p);
  await p.fill('#fd-name', name); await p.fill('#fd-phone', tel); await p.check('[data-ok]'); await next(p);
}
async function login(p, who){
  await p.waitForSelector('#s-login.on'); await p.click('#tabIn'); await p.fill('#inEmail', USERS[who].email); await p.fill('#inPw', 'Passw0rd!x');
  await p.waitForTimeout(100); await p.click('#lgSubmit');
}
const SECRET = /Μαρία Δοκιμαστική|6900000001/;
const everything = p => p.evaluate(() => document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + [...document.querySelectorAll('input,textarea')].map(i => i.value).join('|'));

async function journey(w){
  db.reset();
  const c = await phone(null, w, {photos: false}), t = await tech('tech', w, 'Τεχνικός Ένα'), o = await tech('other', w, 'Τεχνικός Δύο <b>x</b>');
  // 1. Ο πελάτης γράφει χωρίς λογαριασμό. Σύνδεση ζητείται μόνο στην αποστολή, και ό,τι έγραψε μένει.
  await role(c, '#playFind');
  await c.click('[data-trade="Υδραυλικός"]'); await c.fill('#fd-text', 'Πάρε με 690 000 0001'); await next(c);
  assert.match(await c.innerText('#s-wait [role=alert]'), /Μη γράφεις τηλέφωνο/);
  await c.setInputFiles('[data-photo]', {name: 'a.png', mimeType: 'image/png', buffer: fs.readFileSync('icons/icon-192.png')});
  await c.waitForSelector('.fd-photos img');
  assert.match(await c.innerText('.fd-hint'), /δεν στέλνονται ακόμα/);
  await step(c, 'form');
  await c.click('#navBack');
  await form(c);
  assert.match(await c.innerText('.fd-sum'), /1 φωτογραφία \(δεν στέλνεται\)/);
  await step(c, 'summary');
  assert.deepEqual(c.sent, []);
  await next(c);
  await login(c, 'client');
  await c.waitForSelector('.fd-sum');                     // πίσω στη σύνοψη, συμπληρωμένη
  assert.match(await c.innerText('.fd-sum'), SECRET);
  assert.equal(db.count(), 0, 'στάλθηκε χωρίς να το πατήσει');
  await c.waitForFunction(() => window.supabase);
  // 2. Χωρίς σήμα: καθαρό μήνυμα, ποτέ «Στάλθηκε». Χαμένη απάντηση και ξανά: ένα αίτημα. Διπλό πάτημα: ένα αίτημα.
  c.net = 'down'; await next(c);
  await c.waitForFunction(() => document.querySelector('#s-wait [data-next]')?.textContent === 'Δοκίμασε ξανά');
  assert.match(await c.innerText('#s-wait [role=alert]'), /Δεν (υπάρχει σύνδεση|πήραμε απάντηση)/);
  assert.equal(await c.locator('.fd-track').count(), 0);
  await step(c, 'offline');
  c.net = 'lost'; await next(c);
  await c.waitForFunction(() => /Δεν ξέρουμε αν στάλθηκε/.test(document.querySelector('#s-wait [role=alert]')?.textContent));
  assert.equal(db.count(), 1);
  c.net = 'ok'; c.slow = 300;
  await c.evaluate(() => { const b = document.querySelector('#s-wait [data-next]'); b.click(); b.click(); document.querySelector('#s-wait [data-next]').click(); });
  await c.waitForSelector('.fd-track'); c.slow = 0;
  assert.equal(db.count(), 1, 'διπλό αίτημα');
  await step(c, 'sent');
  assert.match(await c.innerText('#s-wait'), /Απαντήσεις \(0\)/);
  assert.doesNotMatch(await c.evaluate(() => JSON.stringify(sessionStorage) + JSON.stringify(localStorage)), /6900000001/, 'τα στοιχεία έμειναν στη συσκευή');
  // 3. Δύο τεχνικοί το βλέπουν σε άλλα κινητά, χωρίς όνομα ή τηλέφωνο, και απαντούν.
  for(const p of [t, o]){
    await role(p, '#playTech'); await wake(p);
    await p.waitForSelector('#adsOpen.hot');
    assert.match(await p.innerText('#adsOpen'), /Νέο αίτημα: Διαρροή, Παγκράτι/);
    await p.click('#adsOpen'); await p.waitForSelector('#s-ads [data-open]');
    await step(p, 'ads');
    await p.click('#s-ads [data-open]');
    assert.equal(await p.locator('#s-ads img').count(), 0);
    assert.doesNotMatch(await everything(p), SECRET);
    await step(p, 'ad');
  }
  // Γράφει την ώρα που έρχεται ενημέρωση: τίποτα δεν σβήνει.
  await t.fill('#pjWhen', 'Αύριο στις 6'); await t.fill('#pjNote', 'Έχω <i>υλικά</i>');
  await role2(o, 'Σήμερα', '70');
  await wake(t); await t.waitForTimeout(300);
  assert.equal(await t.inputValue('#pjNote'), 'Έχω <i>υλικά</i>');
  t.net = 'down'; await t.click('#s-ads [type=submit]');
  await t.waitForFunction(() => /Δεν (υπάρχει σύνδεση|πήραμε)/.test(document.querySelector('form [role=alert]')?.textContent));
  assert.equal(await t.inputValue('#pjWhen'), 'Αύριο στις 6');
  t.net = 'ok'; await t.click('#s-ads [type=submit]');
  await t.waitForFunction(() => /Απάντησες/.test(document.querySelector('#s-ads').innerText));
  await step(t, 'replied');
  assert.doesNotMatch(await everything(t), SECRET);
  // 4. Ο πελάτης τους βλέπει και τους δύο, χωρίς να πατήσει κάτι, και διαλέγει τον πρώτο.
  await c.waitForFunction(() => /Απαντήσεις \(2\)/.test(document.querySelector('#s-wait').innerText), null, {timeout: 15000});
  assert.equal(await c.locator('#s-wait i, #s-wait .fd-card b b').count(), 0, 'HTML από άλλον χρήστη');
  // Πότε απάντησε ο καθένας: απλό κείμενο δίπλα στην ειδικότητα, όχι με το στυλ του εικονιδίου.
  assert.match(await c.innerText('.fd-card .fd-who p'), /^Υδραυλικός · μόλις τώρα$/);
  assert.equal(await c.locator('.fd-who [data-ago]').first().evaluate(e => getComputedStyle(e).display), 'inline');
  await step(c, 'replies');
  await c.locator('.fd-card', {hasText: 'Τεχνικός Ένα'}).locator('[data-choose]').click();
  await c.waitForFunction(() => /Έχει τώρα το όνομα/.test(document.querySelector('#s-wait').innerText));
  await step(c, 'picked');
  // 5. Μόνο ο ένας παίρνει τα στοιχεία.
  await wake(o); await o.waitForFunction(() => /Διάλεξε άλλον τεχνικό/.test(document.querySelector('#s-ads').innerText));
  assert.doesNotMatch(await everything(o), SECRET);
  await step(o, 'lost');
  await wake(t); await t.waitForSelector('.pj-won');
  assert.match(await t.innerText('.pj-won'), /Μαρία Δοκιμαστική[^]*6900000001/);
  await step(t, 'won-client');
  // 6. Προσφορά με τη φωνή. Φεύγει μόνο όταν πατήσει αποστολή, ακόμα κι αν άλλαξε το όνομα του πελάτη.
  await t.click('[data-quote]'); await t.waitForSelector('#s-start.on');
  assert.deepEqual([await t.inputValue('#client'), await t.inputValue('#clientPhone')], ['Μαρία Δοκιμαστική', '6900000001']);
  await t.fill('#client', 'Μαρία Αλλαγμένη');
  await t.click('#mic'); await t.waitForFunction(() => document.querySelector('#transcript').textContent.includes('μπαταρία'));
  await t.click('#ctaBtn'); await t.waitForFunction(() => document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές'); await t.click('#ctaBtn');
  await t.waitForSelector('#s-lines.on'); await t.click('#ctaBtn'); await t.waitForSelector('#playSend:not([hidden])');
  await wake(c); await c.waitForTimeout(300);
  assert.equal(await c.locator('.fd-total').count(), 0, 'η προσφορά έφυγε χωρίς αποστολή');
  await step(t, 'pdf');
  t.net = 'down'; await t.click('#playSend button');
  await t.waitForFunction(() => document.querySelector('#playSend button').textContent === 'Δοκίμασε ξανά');
  assert.doesNotMatch(await t.innerText('#playSend'), /Στάλθηκε/);
  await t.waitForTimeout(200); assert.equal(await t.isVisible('#s-pdf.on'), true, 'έφυγε από το PDF χωρίς να σταλεί');
  t.net = 'ok'; await sendHome(t);
  await step(t, 'quote-sent');
  const status = () => t.evaluate(() => JSON.parse(localStorage['ergolav.quotes'])[0].status);
  assert.equal(await status(), 'sent');
  // 7. Αποδοχή: γυρίζει την προσφορά σε won μία φορά.
  await wake(c); await c.waitForSelector('.fd-total'); await step(c, 'quote');
  await c.click('[data-yes]'); await c.waitForSelector('.pj-ok'); await step(c, 'accepted');
  await wake(t); await t.waitForFunction(() => JSON.parse(localStorage['ergolav.quotes'])[0].status === 'won');
  await t.evaluate(() => { const q = JSON.parse(localStorage['ergolav.quotes']); q[0].status = 'lost'; localStorage['ergolav.quotes'] = JSON.stringify(q); });
  await wake(t); await t.waitForTimeout(300);
  assert.equal(await status(), 'lost', 'ξαναγύρισε σε won');
  await t.evaluate(() => { const q = JSON.parse(localStorage['ergolav.quotes']); q[0].status = 'won'; localStorage['ergolav.quotes'] = JSON.stringify(q); });
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); assert.equal(await t.locator('#jobsOpen').count(), 0); await t.click('#quotesOpen'); await t.waitForSelector('#s-history.on');
  assert.match(await t.innerText('#s-history'), /Μαρία Αλλαγμένη[^]*Κλείστηκε/);
  await step(t, 'quotes');
  // Η αποδεκτή δεν ξαναστέλνεται, και δεν βρίσκεται άλλη φορά «Στείλε».
  await t.goto(PLAY); await says(t, '#s-start.on #adsOpen', /αποδέχτηκε/); await t.click('#adsOpen'); await t.waitForSelector('#s-ads [data-open]'); await t.click('#s-ads [data-open]');
  assert.match(await t.innerText('.pj-won'), /Αποδέχτηκε την προσφορά\. Είναι στις Προσφορές/);
  assert.equal(await t.locator('[data-quote]').count(), 0);
  // 8. Δεύτερο αίτημα δίπλα στο πρώτο, και κλείσιμο.
  await c.click('[data-new]'); await form(c, {area: 'Κυψέλη'}); await next(c); await c.waitForSelector('.fd-chip[data-sel]');
  assert.equal(await c.locator('.fd-chip[data-sel]').count(), 2);
  await step(c, 'two');
  await c.click('[data-ask]'); await step(c, 'close'); await c.click('[data-end]');
  await c.waitForFunction(() => !document.querySelector('.fd-chip[data-sel]') && document.querySelector('.pj-ok'));
  // 9. Αποσύνδεση στο ίδιο κινητό: τίποτα από τον πελάτη δεν μένει.
  await c.goto(PLAY); await c.waitForSelector('.screen.on'); await c.waitForTimeout(300);
  await c.click('#acctBtn'); await c.click('#acctSignOut');
  await c.waitForSelector('#s-roles.on, #s-login.on'); await c.waitForTimeout(500);
  assert.doesNotMatch(await everything(c), SECRET);
  for(const p of [c, t, o]){ assert.deepEqual(p.errors, []); await p.context().close(); }
  console.log('live', w, 'OK');
}
async function role2(p, when, price){ await p.fill('#pjWhen', when); await p.fill('#pjPrice', price); await p.click('#s-ads [type=submit]'); await p.waitForFunction(() => /Απάντησες/.test(document.querySelector('#s-ads').innerText)); }

/** Λογαριασμοί και σήμα, σε χωριστά κινητά. */
async function accounts(w){
  db.reset();
  // Google: φεύγει από τη σελίδα και γυρίζει στο /max/ χωρίς ?preview. Η φόρμα είναι εκεί.
  const g = await phone(null, w);
  await role(g, '#playFind'); await form(g); await next(g); await g.waitForSelector('#s-login.on');
  await g.click('#lgGoogle');
  await g.waitForSelector('.fd-sum');
  assert.match(g.url(), /preview=play/); assert.match(await g.innerText('.fd-sum'), SECRET);
  // Άλλη καρτέλα αλλάζει λογαριασμό: τίποτα από τον προηγούμενο.
  await next(g); await g.waitForSelector('.fd-track');
  await g.evaluate(([ref, s]) => { localStorage['sb-' + ref + '-auth-token'] = JSON.stringify(s); }, [ref, session(USERS.other)]);
  await g.evaluate(() => { window.before = true; });
  await wake(g).catch(() => {});
  assert.equal(await g.evaluate(() => !window.before || document.body.hidden).catch(() => true), true, 'η οθόνη του προηγούμενου φαίνεται ακόμα');
  await g.waitForTimeout(1500); await g.waitForSelector('.screen.on');
  assert.doesNotMatch(await everything(g), SECRET);
  // Άφησε το Google στη μέση, και στην ίδια καρτέλα συνδέθηκε άλλος από το /app/ ή το /max/.
  for(const dir of ['/app/', '/max/', '/max/?preview=play']){
    const x = await phone(null, w); x.abandon = true;
    await role(x, '#playFind'); await form(x); await next(x); await x.click('#lgGoogle'); await x.waitForURL(/authorize/);
    await x.goto(ORIGIN + dir); await x.waitForSelector('.screen.on');
    await x.evaluate(([ref, s]) => { localStorage['sb-' + ref + '-auth-token'] = JSON.stringify(s); }, [ref, session(USERS.other)]);
    await x.goto(PLAY); await x.waitForSelector('.screen.on'); await x.waitForTimeout(400);
    assert.doesNotMatch(await everything(x), SECRET, 'Google στη μέση, μετά ' + dir); await x.context().close();
  }
  // Γύρισε από το Google με «πίσω», χωρίς να συνδεθεί κανείς: ό,τι έγραψε είναι εκεί.
  const y = await phone(null, w); y.abandon = true;
  await role(y, '#playFind'); await form(y); await next(y); await y.click('#lgGoogle'); await y.waitForURL(/authorize/); await y.goBack(); await y.waitForSelector('.screen.on');
  if(!await y.isVisible('.fd-sum')){ if(await y.isVisible('#s-login.on')) await y.click('#navBack'); await y.click('#playFind'); }
  assert.match(await y.innerText('.fd-sum'), SECRET);
  // Πίσω από τη σύνδεση και ξανά «Στείλε»: η οθόνη σύνδεσης ξανανοίγει.
  await next(y); await y.waitForSelector('#s-login.on'); await y.click('#navBack'); await y.click('#playFind'); await y.waitForSelector('.fd-sum');
  await next(y); await y.waitForSelector('#s-login.on');
  // Αντί γι' αυτό διαλέγει «τεχνικός» και συνδέεται άλλος: δεν παίρνει τη φόρμα.
  await y.click('#navBack'); await y.click('#playTech'); if(await y.isVisible('#playBegin')) await y.click('#playBegin');
  await login(y, 'other'); await y.waitForFunction(() => !document.querySelector('#s-login.on') && document.querySelector('#acctBtn'), null, {timeout: 8000}); await y.waitForTimeout(1500);
  assert.doesNotMatch(await everything(y), SECRET, 'άλλος πήρε τη φόρμα από το «Είμαι τεχνικός»'); await y.context().close();
  // Η φόρμα περιμένει σύνδεση εδώ, και σε ΑΛΛΗ καρτέλα συνδέεται άλλος: δεν την παίρνει, ούτε αν δεν είχε πατηθεί «Στείλε».
  for(const sent of [true, false]){
    const z = await phone(null, w); await role(z, '#playFind'); await form(z);
    if(sent){ await next(z); await z.waitForSelector('#s-login.on'); }
    const z2 = await z.context().newPage(); await z2.goto(ORIGIN + '/app/'); await z2.waitForSelector('.screen.on');
    await z2.evaluate(([ref, s]) => { localStorage['sb-' + ref + '-auth-token'] = JSON.stringify(s); }, [ref, session(USERS.other)]);
    await z.waitForTimeout(1500); await z.waitForSelector('.screen.on');
    assert.doesNotMatch(await everything(z), SECRET, 'σύνδεση από άλλη καρτέλα');
    await z.reload(); await z.waitForSelector('.screen.on'); await z.waitForTimeout(300); assert.doesNotMatch(await everything(z), SECRET);
    await z.context().close();
  }
  // Φόρμα χωρίς σύνδεση που εγκαταλείφθηκε: δεν τη βρίσκει ο επόμενος.
  const a = await phone(null, w);
  await role(a, '#playFind'); await form(a); await next(a); await a.waitForSelector('#s-login.on');
  await a.goto(ORIGIN + '/app/'); await a.goto(PLAY); await a.waitForSelector('#s-roles.on');
  assert.doesNotMatch(await everything(a), SECRET);
  // Εκτός δοκιμής: το λέει, δεν στέλνει.
  const s = await tech('stranger', w, 'Ξένος');
  await role(s, '#playTech'); await s.click('#adsOpen'); await s.waitForFunction(() => /δεν συμμετέχει ακόμα/.test(document.querySelector('#s-ads').innerText));
  await step(s, 'stranger');
  // Χωρίς σήμα στο άνοιγμα: μήνυμα και «Δοκίμασε ξανά».
  const n = await tech('tech', w, 'Τεχνικός');
  await role(n, '#playTech'); n.net = 'down'; await n.goto(PLAY); await n.waitForSelector('#s-start.on'); await n.click('#adsOpen');
  await n.waitForSelector('#s-ads [data-retry]'); await step(n, 'ads-offline');
  n.net = 'ok'; await n.click('#s-ads [data-retry]'); await n.waitForSelector('#s-ads [data-open]');
  // Η δουλειά φεύγει ενώ γράφει: το λέει, και το κείμενό του μένει.
  await n.click('#s-ads [data-open]'); await n.fill('#pjWhen', 'Σε μία ώρα');
  const id = db.call(USERS.client.id, 'job_sync', {}).mine[0].id;
  db.call(USERS.client.id, 'job_close', {p_request: id});
  await wake(n); await n.waitForFunction(() => /δεν είναι πια διαθέσιμη/.test(document.querySelector('form [role=alert]')?.textContent));
  assert.equal(await n.inputValue('#pjWhen'), 'Σε μία ώρα');
  for(const p of [g, a, s, n]){ assert.deepEqual(p.errors, []); await p.context().close(); }
  console.log('accounts', w, 'OK');
}

/** Χαμένες απαντήσεις, διορθώσεις και αλλαγές που έρχονται από την άλλη πλευρά. */
async function edges(w){
  db.reset();
  const me = USERS.client.id, sync = () => db.call(me, 'job_sync', {}), T = USERS.tech.id;
  const c = await phone('client', w); await c.waitForFunction(() => window.supabase);
  await role(c, '#playFind'); await c.waitForSelector('#s-wait [data-trade]');
  // Χάθηκε η απάντηση, ξαναφόρτωσε, διόρθωσε το τηλέφωνο: στη βάση μένει ένα, το σωστό.
  await form(c, {tel: '6911111111'}); c.net = 'lost'; await next(c);
  await c.waitForFunction(() => /Δεν ξέρουμε αν στάλθηκε/.test(document.querySelector('#s-wait [role=alert]')?.textContent));
  c.net = 'ok'; await c.goto(PLAY); await c.waitForSelector('.fd-sum');
  await c.locator('.fd-sum [data-go="4"]').click(); await c.fill('#fd-phone', '6922222222'); await next(c); await next(c); await c.waitForSelector('.fd-track');
  await c.waitForTimeout(500);
  assert.deepEqual(sync().mine.map(r => r.contact.phone), ['6922222222']);
  // Στάλθηκε, αλλά η οθόνη δεν μπόρεσε να ξαναδιαβάσει: δείχνει το νέο, όχι «δεν έχεις αίτημα» ούτε το παλιό.
  await c.click('[data-new]'); await form(c, {area: 'Κυψέλη'}); c.noSync = true; await next(c); await c.waitForSelector('.fd-track');
  assert.match(await c.innerText('#s-wait .lede'), /Κυψέλη/); c.noSync = false; await c.click('#s-wait [data-retry]'); await c.waitForSelector('#s-wait [data-retry]', {state: 'detached'});
  // «Να κλείσει;» στο ένα, και εκείνο κλείνει από αλλού: η ερώτηση δεν περνά στο άλλο.
  await c.click('[data-ask]'); db.call(me, 'job_close', {p_request: sync().mine.find(r => r.area === 'Κυψέλη').id});
  await wake(c); await c.waitForFunction(() => /Παγκράτι/.test(document.querySelector('#s-wait .lede').innerText));
  assert.equal(await c.locator('#s-wait [data-end]').count(), 0);
  // Ο τεχνικός απαντά· η απάντηση γράφτηκε αλλά το διάβασμα απέτυχε: δεν ξαναβγαίνει άδεια φόρμα.
  const t = await tech('tech', w, 'Τεχνικός Ένα'); await role(t, '#playTech'); await t.click('#adsOpen'); await t.click('#s-ads [data-open]');
  await t.fill('#pjWhen', 'Τώρα'); t.noSync = true; await t.click('#s-ads [type=submit]'); await t.waitForFunction(() => /Απάντησες/.test(document.querySelector('#s-ads').innerText));
  t.noSync = false;
  const id = sync().mine[0].id; db.call(me, 'job_pick', {p_request: id, p_reply: sync().mine[0].replies[0].id});
  await wake(t); await t.waitForSelector('[data-quote]'); await t.click('[data-quote]'); await t.waitForSelector('#s-start.on');
  // Η προσφορά για άλλον πελάτη δεν προτείνεται για αυτό το αίτημα.
  await t.click('#mic'); await t.waitForFunction(() => document.querySelector('#transcript').textContent.includes('μπαταρία'));
  await t.click('#ctaBtn'); await t.waitForFunction(() => document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές'); await t.click('#ctaBtn'); await t.waitForSelector('#s-lines.on');
  await t.evaluate(() => { document.querySelector('#client').value = 'Γιώργος Άλλος'; document.querySelector('#clientPhone').value = '6933333333'; });
  await t.click('#ctaBtn'); await t.waitForSelector('#s-pdf.on'); await t.waitForTimeout(200); assert.equal(await t.isVisible('#playSend'), false, 'προσφορά άλλου πελάτη');
  await t.click('#navBack'); await t.waitForSelector('#s-lines.on');
  await t.evaluate(() => { document.querySelector('#client').value = 'Μαρία Δοκιμαστική'; document.querySelector('#clientPhone').value = '6922222222'; });
  await t.click('#ctaBtn'); await t.waitForSelector('#playSend:not([hidden])'); await sendStay(t);
  const total = () => t.evaluate(() => { const q = JSON.parse(localStorage['ergolav.quotes'])[0]; return [q.sum.total, q.status, q.no]; });
  const first = (await total())[0];
  await wake(c); await c.waitForSelector('[data-yes]');
  // Ο τεχνικός την αλλάζει εδώ χωρίς να τη στείλει, και ο πελάτης αποδέχεται αυτήν που έχει: ισχύει εκείνη.
  const labor = async v => { await t.click('#navBack'); await t.waitForSelector('#s-lines.on'); await t.evaluate(v => { const i = document.querySelector('#laborBox input'); i.value = v; i.dispatchEvent(new Event('input', {bubbles: true})); i.dispatchEvent(new Event('change', {bubbles: true})); }, v); await t.click('#ctaBtn'); await t.waitForSelector('#s-pdf.on'); };
  await labor('200'); assert.notEqual((await total())[0], first);
  assert.match(await t.innerText('#playSend'), /Τώρα βλέπει την προηγούμενη/);
  // Τη στέλνει: ο πελάτης βλέπει ότι άλλαξε, και το κουμπί περιμένει.
  await sendStay(t); const second = (await total())[0];
  await wake(c); await c.waitForFunction(() => /Ο τεχνικός άλλαξε την προσφορά/.test(document.querySelector('#s-wait').innerText)); assert.equal(await c.isDisabled('[data-yes]'), true); await step(c, 'quote-changed');
  await c.goto(PLAY); await c.waitForSelector('.screen.on'); if(await c.isVisible('#s-start.on')) await c.click('#roleChange'); if(await c.isVisible('#s-roles.on')) await c.click('#playFind');
  await c.waitForFunction(() => /Ο τεχνικός άλλαξε την προσφορά/.test(document.querySelector('#s-wait').innerText));
  await labor('300'); assert.notEqual((await total())[0], second);
  await c.waitForSelector('[data-yes]:not([disabled])'); await c.click('[data-yes]'); await c.waitForSelector('.pj-ok');
  await wake(t); await t.waitForFunction(() => JSON.parse(localStorage['ergolav.quotes'])[0].status === 'won');
  assert.equal((await total())[0], second, 'οι εργασίες έχουν άλλο ποσό από αυτό που αποδέχτηκε ο πελάτης');
  assert.match(await t.innerText('#playSend'), /Ο πελάτης αποδέχτηκε την προσφορά/); await step(t, 'won-pdf');
  for(const p of [c, t]){ assert.deepEqual(p.errors, []); await p.context().close(); }
  console.log('edges', w, 'OK');
}

/** Φωτογραφίες: χωρίς κρυφά στοιχεία, αντέχουν σύνδεση και κομμένο δίκτυο, και μετά την επιλογή τις βλέπει μόνο ο ένας. */
async function photos(w){
  db.reset();
  const c = await phone(null, w), me = USERS.client.id, row = () => db.call(me, 'job_sync', {}).mine[0];
  // Μεγάλη φωτογραφία κινητού με τοποθεσία μέσα της (Exif), και ένα αρχείο που δεν είναι εικόνα.
  const raw = Buffer.from(await c.evaluate(() => { const k = document.createElement('canvas'); k.width = 3000; k.height = 2200; const x = k.getContext('2d');
    for(let i = 0; i < 6000; i++){ x.fillStyle = `hsl(${i * 37 % 360} 60% ${20 + i % 60}%)`; x.fillRect(i * 97 % 3000, i * 53 % 2200, 90, 60); } return k.toDataURL('image/jpeg', .95).split(',')[1]; }), 'base64');
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), Buffer.from('GPS 37.9838 23.7275 ΚΡΥΦΟ')]), head = Buffer.from([0xff, 0xe1, 0, exif.length + 2]);
  const shot = Buffer.concat([raw.subarray(0, 2), head, exif, raw.subarray(2)]);
  await role(c, '#playFind');
  await c.click('[data-trade="Υδραυλικός"]'); await c.click('[data-v="Διαρροή"]');
  await c.setInputFiles('[data-photo]', {name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('όχι εικόνα')});
  await c.waitForFunction(() => /δεν άνοιξε/.test(document.querySelector('#s-wait [role=alert]')?.textContent));
  await c.setInputFiles('[data-photo]', [{name: 'a.jpg', mimeType: 'image/jpeg', buffer: shot}, {name: 'b.png', mimeType: 'image/png', buffer: fs.readFileSync('icons/icon-512.png')}, {name: 'c.jpg', mimeType: 'image/jpeg', buffer: shot}]);
  await c.waitForFunction(() => document.querySelectorAll('.fd-photos img').length === 3);
  assert.match(await c.innerText('#s-wait'), /τις βλέπουν οι τεχνικοί, και μετά μόνο όποιος διαλέξεις/); await step(c, 'photos-form');
  // Γράφει την ώρα που ετοιμάζονται, και διαλέγει περισσότερες από όσες χωράνε.
  await c.focus('#fd-text'); await c.setInputFiles('[data-photo]', [1, 2].map(i => ({name: i + '.jpg', mimeType: 'image/jpeg', buffer: shot}))); await c.focus('#fd-text');
  await c.waitForFunction(() => /Χωράνε έως 4/.test(document.querySelector('#s-wait [role=alert]')?.textContent)); assert.equal(await c.evaluate(() => document.activeElement.id), 'fd-text', 'έκλεισε το πληκτρολόγιο');
  await c.keyboard.type('Στάζει');
  assert.equal(await c.locator('.fd-photos img').count(), 4); await c.click('[data-del="3"]');
  await c.click('[data-del="2"]'); assert.equal(await c.locator('.fd-photos img').count(), 2);
  await next(c); await c.fill('#fd-area', 'Παγκράτι'); await c.click('[data-v="Σπίτι"]'); await c.click('[data-v="Τις επόμενες μέρες"]'); await next(c); await next(c);
  assert.match(await c.innerText('.play-check'), /και τις φωτογραφίες μου/);
  await c.fill('#fd-name', 'Μαρία Δοκιμαστική'); await c.fill('#fd-phone', '6900000001'); await c.check('[data-ok]'); await next(c);
  assert.match(await c.innerText('.fd-sum'), /2 φωτογραφίες(?! \()/);
  await next(c); await login(c, 'client'); await c.waitForSelector('.fd-sum');
  assert.equal(await c.locator('#s-wait .fd-photos img').count(), 2, 'οι φωτογραφίες χάθηκαν στη σύνδεση');
  // Το αίτημα φεύγει, οι φωτογραφίες όχι: το λέει, και συνεχίζει μόνο του μετά από ξαναφόρτωμα.
  c.noPhoto = true; await next(c); await c.waitForSelector('[data-up]'); await step(c, 'photos-failed');
  assert.match(await c.innerText('#s-wait'), /Δεν ανέβηκαν 2 φωτογραφίες[^]*Το αίτημα στάλθηκε κανονικά/); assert.deepEqual(row().photos, []);
  c.noPhoto = false; await c.goto(PLAY); await c.waitForFunction(() => !sessionStorage['ergolav.play.upload']);
  assert.deepEqual(row().photos, [1, 2]);
  for(const n of [1, 2]){ const b = Buffer.from(db.call(me, 'job_photo', {p_request: row().id, p_n: n}), 'base64'); assert.ok(b.length <= 220000, 'μέγεθος ' + b.length); assert.ok(!b.includes('Exif') && !b.includes('GPS') && !b.includes('ΚΡΥΦΟ')); }
  if(await c.isVisible('#s-start.on')) await c.click('#roleChange'); if(await c.isVisible('#s-roles.on')) await c.click('#playFind');
  await c.waitForFunction(() => document.querySelectorAll('#s-wait .pj-photos img').length === 2); await step(c, 'photos-client');
  // Νέο αίτημα όσο ανεβαίνουν του προηγούμενου: κανένα δεν χάνει φωτογραφίες, καμία δεν πάει σε λάθος αίτημα.
  const both = () => db.call(me, 'job_sync', {}).mine;
  for(const [area, count] of [['Αργό', 3], ['Νέο', 1]]){
    await c.click('[data-new]'); await c.click('[data-trade="Υδραυλικός"]'); await c.click('[data-v="Διαρροή"]');
    await c.setInputFiles('[data-photo]', Array.from({length: count}, () => ({name: 'a.jpg', mimeType: 'image/jpeg', buffer: shot}))); await c.waitForFunction(n => document.querySelectorAll('.fd-photos img').length === n, count);
    await next(c); await c.fill('#fd-area', area); await c.click('[data-v="Σπίτι"]'); await c.click('[data-v="Τις επόμενες μέρες"]'); await next(c); await next(c);
    await c.fill('#fd-name', 'Μαρία Δοκιμαστική'); await c.fill('#fd-phone', '6900000001'); await c.check('[data-ok]'); await next(c); if(area === 'Αργό') c.slow = 500; await next(c); await c.waitForSelector('.fd-track');
  }
  await c.waitForFunction(() => !sessionStorage['ergolav.play.upload'], null, {timeout: 15000}); c.slow = 0;
  assert.deepEqual(both().map(r => [r.area, r.photos.length]).sort(), [['Αργό', 3], ['Νέο', 1], ['Παγκράτι', 2]]);
  for(const r of both()) if(r.area !== 'Παγκράτι') db.call(me, 'job_close', {p_request: r.id});
  // Του ενός απέτυχαν και στάλθηκε άλλο: το λέει, και το κουμπί πάει στο σωστό.
  for(const area of ['Χωρίς', 'Μετά']){
    await c.click('[data-new]'); await c.click('[data-trade="Υδραυλικός"]'); await c.click('[data-v="Διαρροή"]'); c.noPhoto = area === 'Χωρίς';
    if(c.noPhoto){ await c.setInputFiles('[data-photo]', {name: 'a.jpg', mimeType: 'image/jpeg', buffer: shot}); await c.waitForSelector('.fd-photos img'); }
    await next(c); await c.fill('#fd-area', area); await c.click('[data-v="Σπίτι"]'); await c.click('[data-v="Τις επόμενες μέρες"]'); await next(c); await next(c);
    await c.fill('#fd-name', 'Μαρία Δοκιμαστική'); await c.fill('#fd-phone', '6900000001'); await c.check('[data-ok]'); await next(c); await next(c); await c.waitForSelector('.fd-track'); if(c.noPhoto) await c.waitForSelector('[data-up]');
  }
  assert.match(await c.innerText('#s-wait'), /Σε άλλο αίτημά σου δεν ανέβηκαν/); await step(c, 'photos-other'); await c.click('.fd-hint [data-sel]'); await c.click('[data-up]');
  await c.waitForFunction(() => !sessionStorage['ergolav.play.upload']); assert.equal(both().find(r => r.area === 'Χωρίς').photos.length, 1);
  for(const r of both()) if(r.area !== 'Παγκράτι') db.call(me, 'job_close', {p_request: r.id});
  // Έμεινε ανέβασμα στη μέση και άνοιξε το /app/: οι φωτογραφίες δεν μένουν στην καρτέλα.
  await c.evaluate(() => { sessionStorage['ergolav.play.upload'] = '[{"left":[{"b64":"/9j/x"}]}]'; sessionStorage['ergolav.play.draft'] = '{"d":{"phone":"6900000001"}}'; });
  await c.goto(ORIGIN + '/app/'); await c.waitForSelector('.screen.on'); assert.doesNotMatch(await c.evaluate(() => JSON.stringify(sessionStorage)), /9j|690/);
  await c.goto(PLAY); await c.waitForSelector('.screen.on');
  // Δύο τεχνικοί τις βλέπουν. Πάτημα: μεγάλη.
  const t = await tech('tech', w, 'Τεχνικός Ένα'), o = await tech('other', w, 'Τεχνικός Δύο');
  for(const p of [t, o]){
    await role(p, '#playTech'); await p.click('#adsOpen'); await p.waitForSelector('#s-ads [data-open]'); assert.match(await p.innerText('.pj-meta'), /2 φωτογραφίες/);
    if(p === t) p.net = 'down';
    await p.click('#s-ads [data-open]');
    if(p === t){ await p.waitForFunction(() => /Ξανά/.test(document.querySelector('.pj-photos')?.innerText)); p.net = 'ok'; for(const n of [1, 2]) await p.click(`[data-photo="${n}"]`); }
    await p.waitForFunction(() => [...document.querySelectorAll('.pj-photos img')].filter(i => i.naturalWidth > 100).length === 2);
  }
  await step(t, 'photos-ad'); await t.click('[data-photo="1"]'); await t.waitForSelector('dialog.pj-view[open] img'); await t.waitForTimeout(150);
  assert.equal(await t.evaluate(() => { const r = document.querySelector('.pj-view').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }), true);
  await step(t, 'photos-big'); await t.click('.pj-view button'); await t.waitForSelector('dialog.pj-view', {state: 'detached'});
  await role2(t, 'Τώρα', '50'); await role2(o, 'Αύριο', '60'); await o.click('[data-photo="1"]'); await o.waitForSelector('dialog.pj-view[open]');
  db.call(me, 'job_pick', {p_request: row().id, p_reply: row().replies.find(y => y.name === 'Τεχνικός Ένα').id});
  await wake(o); await o.waitForSelector('dialog.pj-view', {state: 'detached'}); await o.waitForFunction(() => /Διάλεξε άλλον/.test(document.querySelector('#s-ads').innerText)); assert.equal(await o.locator('.pj-photos').count(), 0);
  await o.goto(PLAY); await o.waitForSelector('#adsOpen'); assert.doesNotMatch(await everything(o), /data:image\/jpeg/);
  await wake(t); await t.waitForSelector('.pj-won'); await t.waitForFunction(() => document.querySelectorAll('.pj-photos img').length === 2);
  // Κλείσιμο: φεύγουν από τη βάση. Και τίποτα δεν μένει στην καρτέλα.
  db.call(me, 'job_close', {p_request: row().id}); assert.equal(db.call(USERS.tech.id, 'job_photo', {p_request: '00000000-0000-4000-8000-000000000000', p_n: 1}), null);
  await wake(t); await t.waitForFunction(() => !document.querySelector('.pj-photos'));
  assert.doesNotMatch(await c.evaluate(() => JSON.stringify(sessionStorage) + JSON.stringify(localStorage)), /\/9j\//);
  for(const p of [c, t, o]){ assert.deepEqual(p.errors, []); await p.context().close(); }
  console.log('photos', w, 'OK');
}

/** Μικρά που κοστίζουν χρόνο κάθε μέρα: λιγότερα πατήματα, τίποτα δεν χάνεται στην ανανέωση, κανένα αδιέξοδο. */
async function daily(w){
  db.reset();
  const me = USERS.client.id, T = USERS.tech.id, mine = () => db.call(me, 'job_sync', {}).mine;
  const make = (area, contact = 'Τηλέφωνο', who = me) => { const id = randomUUID();
    db.call(who, 'job_create', {p_id: id, p_request: {trade: 'Υδραυλικός', jobs: ['Διαρροή'], text: 'Στάζει ο σωλήνας', area, place: 'Σπίτι', floor: '', when: 'Τις επόμενες μέρες', hours: [], want: [], budget: '', offers: ''}, p_name: 'Μαρία Δοκιμαστική', p_phone: '690 000 0001', p_contact: contact}); return id; };
  const focus = p => p.evaluate(() => { const a = document.activeElement; return a.id || a.getAttributeNames().filter(n => n.startsWith('data-')).map(n => n + '=' + a.getAttribute(n)).join() || a.tagName; });
  const check = async (name, f) => { try { await f(); } catch(e) { if(!process.env.PLAY_ALL) throw e; console.log('  ΑΠΟΤΥΧΙΑ', name, '·', e.message.split('\n')[0]); } };
  // ── Πελάτης ──
  const c = await phone('client', w); await c.waitForFunction(() => window.supabase);
  await check('χωρίς αιτήματα ανοίγει κατευθείαν η φόρμα', async () => {
    c.slow = 700; await role(c, '#playFind'); assert.doesNotMatch(await c.innerText('#s-wait'), /Δεν έχεις ανοιχτό αίτημα/); });
  c.slow = 0; await c.waitForSelector('#s-wait [data-trade]');
  await check('ό,τι λείπει παίρνει την εστίαση', async () => {
    await c.click('[data-trade="Υδραυλικός"]'); await c.click('[data-v="Διαρροή"]'); await next(c); await next(c);
    assert.match(await c.innerText('#s-wait [role=alert]'), /Γράψε την περιοχή/); assert.equal(await focus(c), 'fd-area'); });
  if(await c.isVisible('[data-v="Διαρροή"]')) await next(c);
  await c.fill('#fd-area', 'Παγκράτι'); await c.click('[data-v="Σπίτι"]'); await c.click('[data-v="Τις επόμενες μέρες"]'); await next(c); await next(c);
  await check('το κινητό προτείνει όνομα και τηλέφωνο', async () => { assert.deepEqual([await c.getAttribute('#fd-name', 'autocomplete'), await c.getAttribute('#fd-phone', 'autocomplete')], ['name', 'tel']); });
  await c.fill('#fd-name', 'Μαρία Δοκιμαστική');
  await check('Enter πάει στο επόμενο πεδίο', async () => { await c.press('#fd-name', 'Enter'); assert.equal(await focus(c), 'fd-phone'); });
  await c.fill('#fd-phone', '6900000001'); await c.check('[data-ok]'); await next(c); await c.waitForSelector('.fd-sum');
  await check('«Άλλαξε» γυρίζει κατευθείαν στη σύνοψη', async () => {
    await c.click('.fd-sum [data-go="2"]'); await c.fill('#fd-area', 'Κυψέλη'); await next(c); await c.waitForSelector('.fd-sum', {timeout: 1500}); assert.match(await c.innerText('.fd-sum'), /Κυψέλη/); });
  await check('άλλη ειδικότητα από τη σύνοψη: ζητά τη δουλειά και γυρίζει', async () => {
    await c.click('.fd-sum [data-go="0"]', {timeout: 1500}); await c.click('[data-trade="Ηλεκτρολόγος"]'); await next(c); assert.match(await c.innerText('#s-wait [role=alert]'), /Διάλεξε μία δουλειά/);
    await c.click('#navBack'); await next(c); assert.match(await c.innerText('#s-wait [role=alert]'), /Διάλεξε μία δουλειά/, 'στάλθηκε μισό');
    await c.click('[data-v="Πέφτει το ρελέ"]'); await next(c); await c.waitForSelector('.fd-sum', {timeout: 1500}); });
  assert.equal(db.count(), 0);
  await c.goto(PLAY); await c.waitForSelector('.screen.on');
  // Τρία ανοιχτά: το μαθαίνει πριν γράψει, όχι στο τέλος.
  const ids = ['Παγκράτι', 'Κυψέλη', 'Νέα Σμύρνη'].map(a => make(a));
  db.call(T, 'job_reply', {p_request: ids[0], p_name: 'Τεχνικός Ένα', p_available: 'Αύριο', p_price: '70€', p_note: ''});
  await check('η επιλογή ρόλου λέει ότι υπάρχει απάντηση', async () => {
    await wake(c); await c.waitForFunction(() => /1 απάντηση/.test(document.querySelector('#playFind').innerText), null, {timeout: 1500}); await step(c, 'role-news'); });
  await role(c, '#playFind'); await c.waitForSelector('.fd-chip[data-sel]');
  await check('ανοίγει αυτό που έχει απάντηση', async () => { assert.match(await c.innerText('#s-wait .lede'), /Παγκράτι/); });
  await c.click(`[data-sel="${ids[0]}"]`);
  await check('«70€» δεν γίνεται «70€ €»', async () => { assert.match(await c.innerText('.fd-offer'), /70 €$/m); assert.doesNotMatch(await c.innerText('.fd-offer'), /€\s*€/); });
  await step(c, 'three');
  await check('έως 3 ανοιχτά: το λέει στο «Νέο αίτημα», αμέσως και με αργό δίκτυο', async () => {
    c.slow = 1500; await c.click('[data-new]'); await c.waitForFunction(() => /Έχεις ήδη 3 ανοιχτά αιτήματα/.test(document.querySelector('#s-wait').innerText), null, {timeout: 600}); });
  await c.waitForTimeout(c.slow + 100); c.slow = 0;
  if(await c.isVisible('#s-wait [data-trade]')) await c.click('#navBack');
  await check('η ανανέωση δεν παίρνει την εστίαση', async () => {
    await c.focus(`[data-sel="${ids[0]}"]`); db.call(USERS.other.id, 'job_reply', {p_request: ids[0], p_name: 'Τεχνικός Δύο', p_available: 'Σήμερα', p_price: 'Δωρεάν', p_note: ''});
    await wake(c); await c.waitForFunction(() => /Απαντήσεις \(2\)/.test(document.querySelector('#s-wait').innerText)); assert.equal(await focus(c), 'data-sel=' + ids[0]);
    assert.doesNotMatch(await c.innerText('#s-wait'), /Δωρεάν €/); });
  await check('έληξε: στέλνεται ξανά χωρίς να τα ξαναγράψει, και το παλιό κλείνει', async () => {
    db.expire(ids[1]); await wake(c); await c.click(`[data-sel="${ids[1]}"]`); await c.waitForFunction(() => /Το αίτημα έληξε/.test(document.querySelector('#s-wait').innerText)); await step(c, 'expired');
    const third = make('Βύρωνας'); await wake(c); await c.waitForFunction(() => document.querySelectorAll('.fd-chip[data-sel]').length === 4); await c.click('[data-again]'); await c.waitForFunction(() => /Έχεις ήδη 3 ανοιχτά αιτήματα/.test(document.querySelector('#s-wait').innerText));
    db.call(me, 'job_close', {p_request: third});      // κλείνει από άλλο κινητό: ρωτά ξανά τη βάση και συνεχίζει μόνο του
    await c.click('[data-again]', {timeout: 1500}); assert.equal(await c.inputValue('#fd-phone'), '690 000 0001'); assert.equal(await c.isChecked('[data-ok]'), false, 'συγκατάθεση χωρίς να τη δώσει');
    await c.check('[data-ok]'); await next(c); assert.match(await c.innerText('.fd-sum'), /Στάζει ο σωλήνας[^]*Κυψέλη/); await next(c); await c.waitForSelector('.fd-track'); await c.waitForTimeout(300);
    assert.equal(mine().length, 3); assert.ok(!mine().some(r => r.id === ids[1])); });
  // Τώρα: Παγκράτι με 2 απαντήσεις, Νέα Σμύρνη και Κυψέλη χωρίς.
  const lede = () => c.innerText('#s-wait .lede'), // Μια ανανέωση που τρέχει ήδη μπορεί να διάβασε τη βάση πριν από την αλλαγή: ξαναρωτά μέχρι να το δείξει.
    says = async text => { for(let i = 0; !(await c.innerText('#s-wait')).includes(text); i++){ assert.ok(i < 12, 'δεν έγραψε: ' + text); await wake(c); await c.waitForTimeout(120); } };
  await check('η κάρτα «απαντήσεις» ανοίγει το αίτημα που απαντήθηκε, όχι το τελευταίο που είδε', async () => {
    await c.click(`[data-sel="${ids[2]}"]`); assert.match(await lede(), /Νέα Σμύρνη/); await c.click('#navBack'); await c.waitForSelector('#s-roles.on');
    assert.match(await c.innerText('#playFind'), /2 απαντήσεις στο αίτημά σου/); await c.click('#playFind'); assert.match(await lede(), /Παγκράτι/); });
  await check('απαντήσεις σε δύο αιτήματα: «στα αιτήματά σου»', async () => {
    db.call(T, 'job_reply', {p_request: ids[2], p_name: 'Τεχνικός Ένα', p_available: 'Αύριο', p_price: '', p_note: ''}); await c.click('#navBack'); await c.waitForSelector('#s-roles.on');
    await c.waitForFunction(() => /3 απαντήσεις στα αιτήματά σου/.test(document.querySelector('#playFind').innerText), null, {timeout: 1500}); });
  if(await c.isVisible('#s-roles.on')) await c.click('#playFind');
  await check('«πίσω» μετά το «Στείλ’ το ξανά» γυρίζει στα αιτήματα', async () => {
    db.expire(ids[2]); await wake(c); await c.click(`[data-sel="${ids[2]}"]`); await says('Το αίτημα έληξε');
    await c.click('[data-again]'); await c.waitForSelector('#fd-phone'); await c.click('#navBack'); await says('Το αίτημα έληξε'); assert.match(await lede(), /Νέα Σμύρνη/);
    await c.click('[data-again]'); await c.check('[data-ok]'); await next(c); await c.waitForSelector('.fd-sum'); await c.click('#navBack'); await c.waitForSelector('#fd-phone'); await c.click('#navBack'); await says('Το αίτημα έληξε');
    assert.equal(mine().length, 3, 'έκλεισε κάτι χωρίς να σταλεί νέο'); });
  if(!await c.isVisible('.fd-chip[data-sel]')){ await c.goto(PLAY); await c.waitForSelector('.screen.on'); await role(c, '#playFind'); await c.waitForSelector('.fd-chip[data-sel]'); }
  // Έκλεισε από άλλο κινητό όσο το κοιτούσε: το «Στείλ’ το ξανά» δεν πιάνει στη θέση του ένα άλλο, ανοιχτό αίτημα.
  await check('το «Στείλ’ το ξανά» δεν αγγίζει άλλο αίτημα', async () => {
    const extra = make('Βύρωνας'); await wake(c); await c.waitForFunction(() => document.querySelectorAll('.fd-chip[data-sel]').length === 4); await c.click(`[data-sel="${ids[2]}"]`); await says('Το αίτημα έληξε');
    for(const x of [extra, ids[2]]) db.call(me, 'job_close', {p_request: x});
    await c.click('[data-again]'); await c.waitForFunction(() => document.querySelectorAll('.fd-chip[data-sel]').length === 2 || document.querySelector('#fd-phone'), null, {timeout: 1500});
    assert.equal(await c.locator('#fd-phone').count(), 0, 'άνοιξε φόρμα με στοιχεία άλλου αιτήματος'); assert.equal(mine().length, 2);
    assert.doesNotMatch(await c.innerText('#s-wait'), /Έχεις ήδη 3/, 'το μήνυμα έμεινε ενώ χωράει'); });
  if(!await c.isVisible('.fd-chip[data-sel]')){ await c.goto(PLAY); await c.waitForSelector('.screen.on'); await role(c, '#playFind'); await c.waitForSelector('.fd-chip[data-sel]'); }
  // Η λίστα λέει 3, η βάση 2: το «Νέο αίτημα» ανοίγει τη φόρμα χωρίς δεύτερο πάτημα. Όχι όμως αν άργησε, ή αν πάτησε κάτι άλλο.
  const stale = async () => { const x = make('Γκύζη'); for(let i = 0; await c.locator('.fd-chip[data-sel]').count() !== 3; i++){ assert.ok(i < 12); await wake(c); await c.waitForTimeout(120); } db.call(me, 'job_close', {p_request: x}); };
  await check('έκλεισε ένα από άλλο κινητό: το «Νέο αίτημα» ανοίγει με ένα πάτημα', async () => { await stale(); await c.click('[data-new]'); await c.waitForSelector('#s-wait [data-trade]', {timeout: 1500}); await c.click('#navBack'); await c.waitForSelector('.fd-chip[data-sel]'); });
  await check('πάτησε κάτι άλλο στο μεταξύ: η φόρμα δεν πετάγεται', async () => { await stale(); c.slow = 500; await c.click('[data-new]'); await c.click('[data-ask]'); await c.waitForTimeout(800); c.slow = 0;
    assert.equal(await c.locator('#s-wait [data-trade]').count(), 0); assert.match(await c.innerText('#s-wait'), /Να κλείσει το αίτημα;/); await c.click('[data-keep]'); });
  await check('η βάση άργησε: η φόρμα δεν πετάγεται, το μήνυμα φεύγει', async () => { await stale(); c.slow = 2200; await c.click('[data-new]'); assert.match(await c.innerText('#s-wait'), /Έχεις ήδη 3/); await c.waitForTimeout(2500); c.slow = 0;
    assert.equal(await c.locator('#s-wait [data-trade]').count(), 0); assert.doesNotMatch(await c.innerText('#s-wait'), /Έχεις ήδη 3/); });
  // ── Τεχνικός ──
  db.reset();
  const many = Array.from({length: 6}, (_, i) => make('Περιοχή ' + i, 'Τηλέφωνο', i < 3 ? me : USERS.other.id));      // έως 3 ανοιχτά ο καθένας
  const t = await tech('tech', w, 'Τεχνικός Ένα'); await role(t, '#playTech'); await wake(t); await t.click('#adsOpen'); await t.waitForSelector('#s-ads [data-open]');
  await check('φίλτρο: η εστίαση μένει στο κουμπί', async () => { await t.click('[data-f=all]'); assert.equal(await focus(t), 'data-f=all'); });
  await check('«πίσω» γυρίζει στο ίδιο σημείο της λίστας', async () => {
    await t.locator(`[data-open="${many[2]}"]`).scrollIntoViewIfNeeded(); const y = await t.evaluate(() => scrollY); assert.ok(y > 500);
    await t.click(`[data-open="${many[2]}"]`); await t.waitForSelector('#pjWhen'); await t.click('#navBack'); assert.ok(Math.abs(await t.evaluate(() => scrollY) - y) < 40, 'από την αρχή'); assert.equal(await focus(t), 'data-open=' + many[2]); });
  if(!await t.isVisible('#s-ads [data-open]')) await t.click('#navBack');
  await t.click(`[data-open="${many[0]}"]`);
  await check('τιμή: το πληκτρολόγιο του iPhone έχει παύλα', async () => { assert.notEqual(await t.getAttribute('#pjPrice', 'inputmode'), 'numeric'); });
  await check('«Πότε» με ένα πάτημα', async () => { await t.locator('[data-when]').first().click({timeout: 1500}); assert.equal(await t.inputValue('#pjWhen'), 'Σήμερα'); });
  // Απάντησε από άλλο κινητό: η φόρμα δεν κολλάει στο «Έχεις ήδη απαντήσει».
  await t.fill('#pjWhen', 'Αύριο'); db.call(T, 'job_reply', {p_request: many[0], p_name: 'Τεχνικός Ένα', p_available: 'Από το άλλο κινητό', p_price: '', p_note: ''});
  await check('απάντησε από άλλο κινητό', async () => { await wake(t); await t.waitForFunction(() => /Από το άλλο κινητό/.test(document.querySelector('#s-ads').innerText), null, {timeout: 1500}); assert.equal(await t.locator('#pjWhen').count(), 0); });
  await step(t, 'replied-elsewhere');
  db.call(me, 'job_pick', {p_request: many[0], p_reply: mine().find(r => r.id === many[0]).replies[0].id});
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await t.click('#adsOpen'); await t.waitForSelector('#s-ads [data-open]');
  await check('όποιος τον διάλεξε είναι πρώτος στη λίστα', async () => { assert.equal(await t.getAttribute('#s-ads [data-open]', 'data-open'), many[0]); assert.match(await t.innerText('#s-ads article'), /γράψε του προσφορά/); });
  await t.click(`[data-open="${many[0]}"]`); await t.waitForSelector('.pj-won');
  await check('κλήση με ένα πάτημα', async () => { assert.equal(await t.getAttribute('.pj-won a[href^="tel:"]', 'href', {timeout: 1500}), 'tel:6900000001'); });
  await step(t, 'call');
  // Αποδοχή: το λέει μία φορά, και μετά φαίνονται ξανά τα νέα αιτήματα.
  const version = db.call(T, 'job_send_quote', {p_request: many[0], p_quote_id: 'q-daily', p_total: 9000, p_labor: 9000, p_lines: []}); db.call(me, 'job_accept', {p_request: many[0], p_version: version});
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await t.waitForFunction(() => /αποδέχτηκε/.test(document.querySelector('#adsOpen').innerText));
  await t.click('#adsOpen'); await t.waitForFunction(() => /[Αα]ποδέχτηκε/.test(document.querySelector('#s-ads').innerText), null, {timeout: 1500}).catch(() => {});
  await check('μετά την αποδοχή φαίνονται ξανά τα νέα αιτήματα', async () => { await t.click('#navBack'); assert.match(await t.innerText('#adsOpen'), /Νέο αίτημα/); await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await t.waitForFunction(() => /Νέο αίτημα/.test(document.querySelector('#adsOpen').innerText), null, {timeout: 1500}); });
  // Viber: ανοίγει τη συνομιλία. Άδεια λίστα: δεν στέλνει στο «Όλες» όποιον είναι ήδη εκεί.
  for(const id of [me, USERS.other.id]) for(const r of db.call(id, 'job_sync', {}).mine) db.call(id, 'job_close', {p_request: r.id});
  // Αποδοχή σε αίτημα που είχε γίνει πριν 20 μέρες: μετράει από πότε τον διάλεξε.
  const old = make('Καλλιθέα'); db.call(T, 'job_reply', {p_request: old, p_name: 'Τεχνικός Ένα', p_available: 'Τώρα', p_price: '', p_note: ''}); db.call(me, 'job_pick', {p_request: old, p_reply: mine().find(r => r.id === old).replies[0].id}); db.age(old, 20);
  db.call(me, 'job_accept', {p_request: old, p_version: db.call(T, 'job_send_quote', {p_request: old, p_quote_id: 'q-old', p_total: 5000, p_labor: 5000, p_lines: []})});
  await check('αποδοχή σε παλιό αίτημα φαίνεται στην αρχική', async () => { await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await t.waitForFunction(() => /αποδέχτηκε/.test(document.querySelector('#adsOpen').innerText), null, {timeout: 2500}); });
  const v = make('Βύρωνας', 'Viber'); db.call(T, 'job_reply', {p_request: v, p_name: 'Τεχνικός Ένα', p_available: 'Τώρα', p_price: '', p_note: ''}); db.call(me, 'job_pick', {p_request: v, p_reply: mine().find(r => r.id === v).replies[0].id});
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await t.click('#adsOpen'); await t.click(`[data-open="${v}"]`);
  await check('Viber', async () => { assert.equal(await t.getAttribute('.pj-won a[href^="viber:"]', 'href', {timeout: 1500}), 'viber://chat?number=%2B306900000001'); });
  const o = await tech('other', w, 'Τεχνικός Δύο'); await role(o, '#playTech'); await o.click('#adsOpen'); await o.waitForFunction(() => /Καμία δουλειά/.test(document.querySelector('#s-ads').innerText));
  await o.click('[data-f=all]'); await check('άδεια λίστα στο «Όλες»', async () => { assert.doesNotMatch(await o.innerText('#s-ads .card'), /Δες «Όλες»/); }); await step(o, 'empty');
  const s = await tech('stranger', w, 'Ξένος'); await role(s, '#playTech'); await s.click('#adsOpen'); await s.waitForFunction(() => /δεν συμμετέχει ακόμα/.test(document.querySelector('#s-ads').innerText));
  await check('εκτός δοκιμής: όχι και «Καμία δουλειά»', async () => { assert.doesNotMatch(await s.innerText('#s-ads'), /Καμία δουλειά/); });
  for(const p of [c, t, o, s]){ assert.deepEqual(p.errors, []); await p.context().close(); }
  console.log('daily', w, 'OK');
}

/** Το «πίσω» του κινητού (Android, σύρσιμο στο iPhone, βελάκι του browser): ένα βήμα πίσω, χωρίς να χάνεται τίποτα. Από την πρώτη οθόνη βγαίνει κανονικά. */
async function back(w){
  db.reset();
  const at = p => p.evaluate(() => [document.querySelector('.screen.on')?.id, document.querySelector('.screen.on h1')?.textContent, document.querySelector('dialog[open],.sheet.on')?.className ?? ''].join('|')).catch(() => 'έξω');
  const press = async p => { await p.goBack().catch(() => {}); await p.waitForTimeout(200); return p.url().startsWith(ORIGIN) ? at(p) : 'έξω'; };
  const same = (got, want, msg) => assert.equal(got, want, msg + ' ' + w), done = async p => { assert.deepEqual(p.errors.filter(e => !/localStorage.*denied/.test(e)), []); await p.context().close(); };      // το «denied» είναι της κενής σελίδας πριν από την εφαρμογή
  const ROLES = 's-roles|Τι θες να κάνεις;|', F = ['Τι τεχνικό ψάχνεις;', 'Τι πρέπει να γίνει;', 'Πού και πότε;', 'Πώς τον θέλεις;', 'Πώς σε βρίσκει;', 'Έλεγξε το αίτημα'].map(t => 's-wait|' + t + '|');
  await Promise.all([
    // Η φόρμα, βήμα βήμα: πίσω περνά από τα ίδια βήματα με ό,τι γράφτηκε στη θέση του, μετά η επιλογή, και μετά βγαίνει.
    (async () => {
      const c = await phone(null, w); same(await at(c), ROLES, 'αρχή'); await role(c, '#playFind'); await form(c); same(await at(c), F[5], 'σύνοψη');
      for(const [i, field, text] of [[4, '#fd-phone', '6900000001'], [3], [2, '#fd-area', 'Παγκράτι'], [1, '#fd-text', '<img src=x onerror=alert(1)> Στάζει'], [0]]){
        same(await press(c), F[i], 'πίσω στο βήμα ' + i); if(field) same(await c.inputValue(field), text, 'χάθηκε ό,τι έγραψε');
      }
      same(await press(c), ROLES, 'πίσω στην επιλογή'); same(await press(c), 'έξω', 'από την πρώτη οθόνη βγαίνει'); await done(c);
    })(),
    // Μικτά: το ‹ της εφαρμογής και μετά το κινητό, ξανά μπροστά, το «μπροστά» του browser, και δύο γρήγορα πατήματα.
    (async () => {
      const c = await phone(null, w); await role(c, '#playFind'); await form(c); await c.click('#navBack'); await c.click('#navBack'); same(await at(c), F[3], 'δύο ‹');
      same(await press(c), F[2], 'μετά από δύο ‹'); await next(c); await next(c); await next(c); same(await at(c), F[5], 'ξανά μπροστά'); assert.match(await c.innerText('.fd-sum'), SECRET);
      same(await press(c), F[4], 'από τη σύνοψη'); await c.goForward().catch(() => {}); await c.waitForTimeout(200); same(await at(c), F[4], 'το «μπροστά» δεν αλλάζει οθόνη'); same(await press(c), F[3], 'μετά το «μπροστά»');
      await next(c); await next(c); await c.evaluate(() => { history.back(); setTimeout(() => history.back(), 60); }); await c.waitForTimeout(500); same(await at(c), F[3], 'δύο γρήγορα');
      // Από τη σύνδεση γυρίζει στην επιλογή, όπως το ‹, και η φόρμα περιμένει συμπληρωμένη. Το ίδιο μετά τους Όρους και το Απόρρητο.
      await next(c); await next(c); await next(c); await c.waitForSelector('#s-login.on'); const login = await at(c);
      for(const n of [0, 1]){ await c.locator('#s-login p.legal:visible a').nth(n).click(); await c.waitForTimeout(400); same(await press(c), login, 'από τους Όρους και το Απόρρητο'); }
      same(await press(c), ROLES, 'από τη σύνδεση'); await c.click('#playFind'); assert.match(await c.innerText('#s-wait'), SECRET, 'χάθηκε η φόρμα'); await done(c);
    })(),
    // Google: γυρίζει με το αίτημα συμπληρωμένο, και το «πίσω» πάει στο προηγούμενο βήμα. Μετά την αποστολή, στην επιλογή.
    (async () => {
      const g = await phone(null, w); await role(g, '#playFind'); await form(g); await next(g); await g.waitForSelector('#s-login.on'); await g.click('#lgGoogle'); await g.waitForSelector('.fd-sum'); await g.waitForTimeout(300);
      await g.click('.fd-sum', {position: {x: 4, y: 4}}); same(await press(g), F[4], 'μετά το Google'); same(await g.inputValue('#fd-phone'), '6900000001', 'μετά το Google');
      await next(g); await next(g); await g.waitForSelector('.fd-track'); same(await press(g), ROLES, 'από το σταλμένο αίτημα');
      // Τεχνικός: η φωτογραφία κλείνει μόνη της, μετά το αίτημα, η λίστα, η αρχική. Η απάντηση που γράφει μένει.
      const jpg = await g.evaluate(() => { const k = document.createElement('canvas'); k.width = k.height = 400; const x = k.getContext('2d'); for(let i = 0; i < 400; i++){ x.fillStyle = `hsl(${i} 60% 50%)`; x.fillRect(i, 0, 1, 400); } return k.toDataURL('image/jpeg', .9).split(',')[1]; });
      db.call(USERS.client.id, 'job_photo_add', {p_request: db.call(USERS.client.id, 'job_sync', {}).mine[0].id, p_n: 1, p_image: jpg}); await done(g);
      const t = await tech('tech', w, 'Τεχνικός Ένα'); await role(t, '#playTech'); await t.waitForSelector('#s-start.on'); const home = await at(t);
      await t.click('#adsOpen'); await t.waitForSelector('#s-ads [data-open]'); const list = await at(t);
      await t.click('#s-ads [data-open]'); await t.waitForFunction(() => document.querySelector('.pj-photos img')?.naturalWidth > 100); const ad = await at(t); assert.equal(new Set([home, list, ad]).size, 3);
      await t.fill('#pjNote', 'Έχω υλικά'); await t.click('[data-photo="1"]'); await t.waitForSelector('dialog.pj-view[open]');
      same(await press(t), ad, 'η φωτογραφία κλείνει'); same(await t.inputValue('#pjNote'), 'Έχω υλικά', 'η απάντηση μένει'); same(await press(t), list, 'από το αίτημα στη λίστα'); same(await press(t), home, 'από τη λίστα στην αρχική'); await done(t);
    })(),
    // Προσφορά: «Άκυρο» στην ερώτηση κρατά το κείμενο, όσες φορές κι αν πατηθεί. Η αποστολή κλείνει πρώτη. Μετά το ξαναφόρτωμα, επιλογή και έξω.
    (async () => {
      const t = await tech('other', w, 'Τεχνικός Δύο'); await t.evaluate(() => Object.defineProperty(navigator, 'canShare', {configurable: true, value: () => false})); let asked = 0, yes = false; t.on('dialog', d => { asked++; void (yes ? d.accept() : d.dismiss()); });
      await role(t, '#playTech'); await t.waitForSelector('#s-start.on'); await t.fill('#client', 'Νίκος Δοκιμαστικός'); await t.click('#mic'); await t.waitForFunction(() => document.querySelector('#transcript').textContent.includes('μπαταρία'));
      for(const n of [1, 2, 3, 4]){ assert.match(await press(t), /^s-listen/, 'έφυγε από το κείμενο'); same(asked, n, 'δεν ρώτησε'); assert.match(await t.innerText('#transcript'), /μπαταρία/); }
      const text = await at(t); await t.click('#ctaBtn'); await t.waitForSelector('#s-lines.on'); const lines = await at(t);
      await t.click('#ctaBtn'); await t.waitForSelector('#s-pdf.on'); await t.waitForFunction(() => /^Στείλε/.test(document.querySelector('#ctaBtn').textContent), null, {timeout: 30000}); const pdf = await at(t); await t.waitForTimeout(800);      // αγνοεί πάτημα < 0,7″ μετά την προεπισκόπηση
      await t.click('#ctaBtn'); await t.waitForSelector('#sheet.on'); same(await press(t), pdf, 'η αποστολή κλείνει'); same(await press(t), lines, 'από το PDF στον έλεγχο'); same(await press(t), text, 'από τον έλεγχο στο κείμενο');
      yes = true; await t.evaluate(() => { window.old = true; }); await press(t); await t.waitForFunction(() => !window.old && document.querySelector('#s-start.on')); await t.waitForTimeout(400);
      same(await press(t), ROLES, 'από την αρχική στην επιλογή ρόλου'); same(await press(t), 'έξω', 'και μετά βγαίνει'); await done(t);
    })()
  ]);
  console.log('back', w, 'OK');
}

/** Ειδοποιήσεις: ερώτηση στην αρχή, διακόπτης, ποιος λαμβάνει, και πού πάει το πάτημα. */
async function push(w){
  db.reset();
  const T = USERS.tech.id, C = USERS.client.id, me = {name: 'Τεχνικός Ένα', trade: 'Ηλεκτρολόγος', phone: '6911111111'}, on = {push: {}}, title = 'Νέο αίτημα: Ηλεκτρολόγος';
  const text = (p, sel, re, timeout = 15000) => p.waitForFunction(([sel, src]) => new RegExp(src).test(document.querySelector(sel)?.innerText), [sel, re.source], {timeout});
  const make = (area, trade = 'Ηλεκτρολόγος', job = 'Πέφτει το ρελέ') => { const id = randomUUID(); db.call(C, 'job_create', {p_id: id, p_request: {trade, jobs: [job], text: 'Μυστικό κείμενο', area, place: 'Σπίτι', floor: '', when: 'Σήμερα', hours: [], want: [], budget: 'Δεν ξέρω', offers: '1'}, p_name: 'Μαρία Δοκιμαστική', p_phone: '6900000001', p_contact: 'Τηλέφωνο'}); return id; };
  const drop = id => db.call(C, 'job_close', {p_request: id});
  // Το αίτημα μπήκε από άλλη συσκευή του πελάτη: το ίδιο που κάνει η εφαρμογή του μόλις καταχωρηθεί.
  const send = id => c.evaluate(async ([url, id, t]) => (await fetch(url, {method: 'POST', headers: {Authorization: 'Bearer ' + t, 'Content-Type': 'application/json'}, body: JSON.stringify({request: id})})).status, [SUPABASE_URL + '/functions/v1/job-push', id, jwt(USERS.client)]);
  const [c, t, o] = await Promise.all([phone('client', w, on), phone('tech', w, {...on, profile: me}), phone('other', w, {...on, profile: {...me, name: 'Τεχνικός Δύο', trade: 'Υδραυλικός'}})]);

  // 1. Ρωτά στην αρχική, μία φορά, και το κινητό ρωτιέται μόνο μετά το «ναι».
  await Promise.all([t, o].map(async p => {
    await role(p, '#playTech'); await asks(p);
    assert.match(await p.innerText('.play-ask'), p === t ? /Θέλεις ειδοποιήσεις για νέες δουλειές;[^]*Ηλεκτρολόγος/ : /Υδραυλικός/);
    assert.equal(p.push.asks, 0, 'ρώτησε το κινητό πριν πατήσει');
    if(p === t) await step(p, 'push-ask');
    await press(p, '.play-ask [data-push=yes]');
    await text(p, '.play-ask h2', /^Έτοιμο$/);
    if(p === t) await step(p, 'push-ready');
    await p.click('.play-ask [data-no]'); await p.waitForSelector('.play-ask', {state: 'detached'});
    assert.equal(p.push.asks, 1);
  }));
  assert.deepEqual([db.devices(T), db.devices(USERS.other.id)], [[['Ηλεκτρολόγος']], [['Υδραυλικός']]]);
  await t.waitForTimeout(250); assert.deepEqual(await (await worker(t)).evaluate(async () => (await self.registration.getNotifications()).map(n => n.title)), ['Οι ειδοποιήσεις είναι ανοιχτές']);
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await quiet(t);

  // 2. Ο πελάτης στέλνει αίτημα για ηλεκτρολόγο: χτυπάει μόνο ο ηλεκτρολόγος, μία φορά, χωρίς όνομα, τηλέφωνο ή το κείμενο.
  await role(c, '#playFind'); await form(c, {trade: 'Ηλεκτρολόγος', job: 'Πέφτει το ρελέ', text: 'Μυστικό κείμενο'}); await next(c); await c.waitForSelector('.fd-track');
  await until(() => t.push.got.length, 'δεν ήρθε ειδοποίηση');
  assert.deepEqual(await shown(t), [[title, 'Πέφτει το ρελέ · Παγκράτι · Τις επόμενες μέρες']]);
  await c.goto(PLAY); await c.waitForSelector('.screen.on'); await role(c, '#playFind'); await c.waitForSelector('.fd-track'); await quiet(c);      // ξανανοίγει: δεν χτυπάει δεύτερη φορά
  assert.equal(await c.locator('.play-push:not(#pushBox)').count(), 0, 'οι προσωπικές είναι κλειστές (REQUEST_UPDATES_ENABLED)');
  assert.deepEqual([t.push.got.length, o.push.got.length, c.push.got.length], [1, 0, 0]);
  assert.doesNotMatch(t.push.got[0], /Μαρία|69000|Μυστικό/);

  // 3. Πάτημα ενώ γράφει προσφορά: ανοίγει το αίτημα χωρίς ξαναφόρτωμα, και το «Πίσω» τον γυρίζει σε ό,τι έγραφε.
  await t.evaluate(() => { window.before = true; });
  await t.click('#mic'); await text(t, '#transcript', /μπαταρία/);
  assert.equal(await tap(t), null, 'άνοιξε δεύτερο παράθυρο');
  await text(t, '#s-ads', /Πέφτει το ρελέ[^]*Πότε μπορείς;/);
  assert.equal(await t.locator('.screen.on').getAttribute('id'), 's-ads');
  assert.deepEqual(await shown(t), []);
  await step(t, 'push-open');
  // Γράφει απάντηση και πατά ειδοποίηση για άλλο αίτημα: ανοίγει εκείνο, και η μισή απάντηση τον περιμένει.
  await t.fill('#pjWhen', 'Αύριο στις 6'); await t.fill('#pjNote', 'Έχω <i>υλικά</i>');
  const second = make('Κυψέλη'); assert.equal(await send(second), 200); assert.equal((await shown(t)).length, 1, 'δεν ήρθε η δεύτερη');
  await tap(t); await text(t, '#s-ads', /Κυψέλη[^]*Πότε μπορείς;/);
  assert.equal(await t.inputValue('#pjWhen'), '');
  await t.click('#navBack'); await t.waitForSelector('#s-listen.on');
  assert.match(await t.innerText('#transcript'), /μπαταρία/); assert.equal(await t.evaluate(() => window.before), true, 'η σελίδα ξαναφόρτωσε');
  const third = make('Βύρωνας'); await send(third); assert.equal((await shown(t)).length, 1, 'δεν ήρθε η τρίτη'); drop(third);
  // Έκλεισε στο μεταξύ: το λέει, και η λίστα δουλεύει. Ό,τι ανοίγει από τη λίστα, γυρίζει πρώτα στη λίστα.
  await tap(t); await text(t, '#s-ads', /Αυτό το αίτημα δεν είναι πια διαθέσιμο/); await step(t, 'push-gone');
  await t.locator('#s-ads article', {hasText: 'Παγκράτι'}).locator('[data-open]').click();
  assert.deepEqual([await t.inputValue('#pjWhen'), await t.inputValue('#pjNote')], ['Αύριο στις 6', 'Έχω <i>υλικά</i>'], 'χάθηκε η μισή απάντηση');
  await t.click('#navBack'); await t.waitForSelector('#s-ads.on [data-open]'); assert.doesNotMatch(await t.innerText('#s-ads'), /δεν είναι πια διαθέσιμο/);
  await step(t, 'push-list');
  await t.click('#navBack'); await t.waitForSelector('#s-listen.on');
  // Τον διάλεξε πελάτης, και η μισή προσφορά είναι ακόμα ανοιχτή: ρωτά πριν τη σβήσει.
  db.call(C, 'job_pick', {p_request: second, p_reply: db.call(T, 'job_reply', {p_request: second, p_name: 'Τεχνικός Ένα', p_available: 'Τώρα', p_price: '', p_note: ''})});
  let asked = 0, yes = false; t.on('dialog', d => { asked++; void (yes ? d.accept() : d.dismiss()); });
  const more = make('Νέα Σμύρνη'); await send(more); assert.equal((await shown(t)).length, 1, 'δεν ήρθε η τέταρτη'); await tap(t); await text(t, '#s-ads', /Νέα Σμύρνη[^]*Πότε μπορείς;/); drop(more);
  await t.evaluate(id => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {data: {job: id}})), second); await t.waitForSelector('#s-ads [data-quote]');
  await t.click('#s-ads [data-quote]'); assert.deepEqual([asked, await t.isVisible('#s-ads.on')], [1, true]);
  yes = true; await t.click('#s-ads [data-quote]'); await t.waitForSelector('#s-start.on'); assert.deepEqual([asked, await t.inputValue('#client')], [2, 'Μαρία Δοκιμαστική']);
  t.removeAllListeners('dialog'); drop(second);

  // 4. Κλειστή εφαρμογή: η ειδοποίηση έρχεται, το πάτημα ανοίγει κατευθείαν το αίτημα, και το ξαναφόρτωμα δεν τον ξαναπηγαίνει.
  await t.goto('about:blank'); const closed = make('Καλλιθέα'); await send(closed); assert.equal((await shown(t)).length, 1, 'δεν ήρθε με κλειστή εφαρμογή');
  const url = await tap(t); assert.equal(url, PLAY + '&job=' + closed);
  await t.goto(url); await text(t, '#s-ads', /Καλλιθέα[^]*Πότε μπορείς;/); assert.equal(t.url(), PLAY);
  await t.click('#navBack'); await t.waitForSelector('#s-ads.on [data-open]'); await t.click('#navBack'); await t.waitForSelector('#s-start.on');
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await quiet(t); assert.ok(await t.isVisible('#s-start.on'));

  // 5. Ο διακόπτης: ίδιος στον λογαριασμό και στις δουλειές. Κλειστός: δεν φεύγει τίποτα.
  const flip = '#pushBox [role=switch]', state = (p, sel = flip) => p.getAttribute(sel, 'aria-checked');
  await t.click('#acctBtn'); await t.waitForSelector(flip); assert.equal(await state(t), 'true'); await text(t, '#pushBox', /Ανοιχτές σε αυτή τη συσκευή\. Για: Ηλεκτρολόγος, όπως στα στοιχεία σου/);
  await t.locator('#pushBox').scrollIntoViewIfNeeded(); await step(t, 'push-switch-on');
  await t.click(flip); await text(t, '#pushBox', /Κλειστές/); assert.equal(await state(t), 'false'); await until(() => !db.devices(T).length, 'έμεινε στη βάση'); assert.equal(t.push.sub, null);
  assert.equal(await t.evaluate(() => document.activeElement?.getAttribute('role')), 'switch', 'χάθηκε η εστίαση'); await step(t, 'push-switch-off');
  drop(closed); const off = make('Γκύζη'), before = t.push.got.length; assert.equal(await send(off), 200); await t.waitForTimeout(300); assert.equal(t.push.got.length, before); drop(off);
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await quiet(t); await t.click('#adsOpen'); await t.waitForSelector('#s-ads [role=switch]'); assert.equal(await state(t, '#s-ads [role=switch]'), 'false');
  await text(t, '#s-ads .play-push', /Κλειστές/);
  await t.click('#s-ads [role=switch]'); await until(() => db.devices(T).length, 'δεν άνοιξε από τις δουλειές'); await t.waitForFunction(() => document.querySelector('#s-ads .play-push [role=status]').textContent === ''); assert.deepEqual(db.devices(T), [['Ηλεκτρολόγος']]); assert.equal(await state(t, '#s-ads [role=switch]'), 'true'); await step(t, 'push-list-on');

  // 6. Αποσύνδεση: η συσκευή δεν λαμβάνει. Πάτημα σε παλιά ειδοποίηση: πρώτα σύνδεση, μετά το αίτημα, και οι ειδοποιήσεις ξανά ανοιχτές χωρίς ερώτηση.
  await t.click('#acctBtn'); await t.click('#acctSignOut'); await t.waitForSelector('#s-roles.on, #s-login.on');
  await until(() => !db.devices(T).length && !t.push.sub, 'λαμβάνει μετά την αποσύνδεση');
  const late = make('Πετράλωνα'); await send(late); await t.waitForTimeout(300); assert.equal(t.push.got.length, before);
  await t.goto(PLAY + '&job=' + late); await t.waitForSelector('#s-roles.on'); await role(t, '#playTech'); await login(t, 'tech');
  await text(t, '#s-ads', /Πετράλωνα[^]*Πότε μπορείς;/); await until(() => db.devices(T).length, 'δεν ξανάνοιξαν'); await t.click('#navBack'); await t.click('#navBack'); await t.waitForSelector('#s-start.on'); await quiet(t); drop(late);

  // 7. «Όχι» στο κινητό. «Πίσω» του κινητού στην ερώτηση: άλλη μία φορά και τέλος. Άγνωστη ειδικότητα: διαλέγει. iPhone: τα βήματα.
  await Promise.all([
    (async () => {
      const p = await phone('tech', w, {push: {answer: 'denied'}, profile: me}); await role(p, '#playTech'); await asks(p); await press(p, '.play-ask [data-push=yes]'); await text(p, '.play-ask h2', /Δεν δόθηκε άδεια/); await step(p, 'push-blocked');
      await p.click('.play-ask [data-no]'); await p.click('#acctBtn'); await text(p, '#pushBox', /είναι κλειστές στη συσκευή/); assert.equal(await p.locator(flip).count(), 0); assert.deepEqual(p.errors, []); await p.context().close();
    })(),
    (async () => {
      const p = await phone('tech', w, {...on, profile: me}); await role(p, '#playTech');
      for(const n of [1, 2]){ await asks(p); await p.waitForTimeout(300); await p.goBack(); await p.waitForTimeout(300); assert.equal(await p.locator('.play-ask').count(), 0); assert.ok(await p.isVisible('#s-start.on'), 'το «πίσω» έκανε και κάτι άλλο'); if(n === 1){ await p.goto(PLAY); await p.waitForSelector('#s-start.on'); } }
      await p.goto(PLAY); await p.waitForSelector('#s-start.on'); await quiet(p); assert.equal(p.push.asks, 0); assert.deepEqual(p.errors, []); await p.context().close();
    })(),
    (async () => {
      const p = await phone('tech', w, {...on, profile: {...me, trade: 'Μερεμέτια'}}); await role(p, '#playTech'); await asks(p); await step(p, 'push-pick'); await press(p, '.play-ask [data-push=yes]'); await text(p, '.play-ask [role=alert]', /Διάλεξε πρώτα/); assert.equal(p.push.asks, 0);
      await p.goBack(); await p.waitForSelector('.play-ask', {state: 'detached'}); await p.goto(PLAY); await asks(p); await p.waitForTimeout(450);      // «ναι» χωρίς ειδικότητα δεν είναι απάντηση: ξαναρωτά
      await p.click('.play-ask [data-for="Πλακάς"]'); await p.click('.play-ask [data-for="Βαψίματα"]'); assert.equal(await p.getAttribute('.play-ask [data-for="Πλακάς"]', 'aria-pressed'), 'true'); await p.click('.play-ask [data-push=yes]'); await text(p, '.play-ask h2', /^Έτοιμο$/);
      assert.ok(db.devices(T).some(x => [...x].sort().join() === 'Βαψίματα,Πλακάς')); assert.deepEqual(p.errors, []); await p.context().close();
    })(),
    (async () => {
      const p = await phone('tech', w, {push: {none: true}, profile: me, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'}); await role(p, '#playTech'); await asks(p); assert.match(await p.innerText('.play-ask'), /οθόνη Αφετηρίας/); await step(p, 'push-iphone');
      assert.match(await p.getAttribute('link[rel=manifest]', 'href'), /manifest-play/); await press(p, '.play-ask [data-no]'); await p.click('#acctBtn'); await text(p, '#pushBox', /Στο iPhone[^]*Κοινοποίηση/); assert.equal(await p.locator(flip).count(), 0); assert.deepEqual(p.errors, []); await p.context().close();
    })()
  ]);

  // 8. «Από όλες τις συσκευές»: και οι δύο παύουν. Διαγραφή λογαριασμού: δεν μένει τίποτα στη συσκευή.
  const O = USERS.other.id, o2 = await phone('other', w, {...on, profile: {...me, trade: 'Υδραυλικός'}}), kept = p => p.evaluate(() => Object.keys(JSON.parse(localStorage['ergolav.push'] || '{}')).length);
  await role(o2, '#playTech'); await asks(o2); await press(o2, '.play-ask [data-push=yes]'); await text(o2, '.play-ask h2', /^Έτοιμο$/); assert.equal(db.devices(O).length, 2);
  await o.goto(PLAY); await o.waitForSelector('#s-start.on'); await o.click('#acctBtn');
  o.logout = 500; await o.click('#acctSignOutAll'); await text(o, '#acctError', /ακόμα συνδεδεμένη/); await until(() => db.devices(O).length === 1 && o.push.sub, 'η αποσύνδεση δεν έγινε, και έμεινε χωρίς ειδοποιήσεις');
  o.logout = null; await o.evaluate(() => { window.before = 1; }); await o.click('#acctSignOutAll'); await o.waitForFunction(() => !window.before && /από όλες/.test(document.querySelector('#s-login.on #lgStatus')?.innerText)); await until(() => !db.devices(O).length && !o.push.sub, 'λαμβάνει μετά την αποσύνδεση από παντού');
  await o.goto(PLAY); await o.waitForSelector('#s-roles.on'); await role(o, '#playTech'); await login(o, 'other'); await until(() => db.devices(O).length === 1, 'δεν ξανάνοιξαν'); assert.equal(await kept(o), 1);
  await o.click('#acctBtn'); await o.click('#acctDelete'); await o.fill('#acctDelPw', 'fixture'); await o.click('#acctDelYes'); await o.waitForSelector('#s-roles.on, #s-login.on');
  await until(async () => !db.devices(O).length && !o.push.sub && !await kept(o), 'έμεινε κάτι μετά τη διαγραφή');
  await o2.context().close();
  assert.ok(![c, t, o].some(p => p.sent.includes('job_note_on')));
  for(const p of [c, t, o]){ assert.deepEqual(p.errors.filter(e => !/localStorage.*denied/.test(e)), []); await p.context().close(); }      // το «denied» είναι της κενής σελίδας
  console.log('push', w, 'OK');
}

/** Προσωπικές ειδοποιήσεις (REQUEST_UPDATES_ENABLED): στον πελάτη κάθε απάντηση και η προσφορά, στον τεχνικό το «σε διάλεξε» και το «δέχτηκε την προσφορά». Όλα από τις οθόνες τους. */
async function updates(w){
  db.reset(); noting = true;
  const C = USERS.client.id, T = USERS.tech.id, O = USERS.other.id, W = '#s-wait', A = '#s-ads', on = {push: {}}, me = {name: 'Τεχνικός Ένα', trade: 'Υδραυλικός', phone: '6911111111'}, YES = '.play-ask [data-push=yes]', NO = '.play-ask [data-no]';
  const got = p => p.push.got.map(d => { const {note, ...m} = JSON.parse(d); return m; }), kinds = p => got(p).map(m => m.kind || 'request'), checked = (p, sel) => p.getAttribute(sel, 'aria-checked'), gone = p => p.goto('about:blank');
  const home = async p => { await p.goto(PLAY); await p.waitForSelector('.screen.on'); }, dialog = p => p.waitForSelector('.play-ask', {state: 'detached'}), cleared = p => until(async () => !(await shown(p)).length, 'έμεινε ειδοποίηση για κάτι που βλέπει ήδη');
  // Ό,τι κάνει η εφαρμογή μόλις καταχωρηθεί, για πράξεις που στο test γράφονται κατευθείαν στη βάση.
  const tell = (p, kind, id) => p.evaluate(async ([url, body, t]) => (await fetch(url, {method: 'POST', headers: {Authorization: 'Bearer ' + t, 'Content-Type': 'application/json'}, body})).status, [SUPABASE_URL + '/functions/v1/job-push', JSON.stringify({[kind]: id}), jwt(USERS[p.who])]);
  /** Διώχνει ό,τι έχει μείνει στην οθόνη του κινητού. */
  const wipe = async p => (await worker(p)).evaluate(async () => { for(const n of await self.registration.getNotifications()) n.close(); });
  /** Πάτημα σε ειδοποίηση για δικό του αίτημα, με ανοιχτή εφαρμογή. */
  const notice = (p, id) => p.evaluate(id => { navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {data: {mine: id}})); }, id);
  const reply = (who, id) => db.call(who, 'job_reply', {p_request: id, p_name: who === T ? 'Τεχνικός Ένα' : 'Τεχνικός Δύο', p_available: 'Αύριο', p_price: '', p_note: ''}), pick = (id, y, who = C) => db.call(who, 'job_pick', {p_request: id, p_reply: y});
  const [c, t, o] = await Promise.all([phone('client', w, on), phone('tech', w, {...on, profile: me}), phone('other', w, {...on, profile: {...me, name: 'Τεχνικός Δύο'}})]);

  // 1. Ο πελάτης δεν έχει στοιχεία επιχείρησης. Ρωτά αφού στείλει το αίτημα, και αφού ανέβει η φωτογραφία του («μην κλείσεις τη σελίδα»).
  await role(c, '#playFind'); await c.click('[data-trade="Υδραυλικός"]'); await c.setInputFiles('[data-photo]', {name: 'a.png', mimeType: 'image/png', buffer: fs.readFileSync('icons/icon-192.png')}); await c.waitForSelector('.fd-photos img'); await c.click('#navBack');
  await form(c); await quiet(c);
  await c.evaluate(() => { window.clash = window.up = 0; let first; setInterval(() => { if(!document.querySelector('[data-uploading]')) return; first ??= Date.now(); window.up = Date.now() - first; if(document.querySelector('.play-ask')) window.clash = 1; }, 50); });
  c.slow = 1300; await next(c); await c.waitForSelector('.play-ask[open]', {timeout: 20000}); c.slow = 0; const id = db.call(C, 'job_sync', {}).mine[0].id;
  assert.deepEqual(await c.evaluate(() => [window.up > 800, window.clash]), [true, 0], 'ρώτησε όσο ανέβαινε η φωτογραφία');
  assert.match(await c.innerText('.play-ask'), /Θέλεις ειδοποίηση μόλις απαντήσει τεχνικός;[^]*για κάθε απάντηση[^]*στείλει την προσφορά/); assert.equal(c.push.asks, 0, 'ρώτησε το κινητό πριν πατήσει'); await step(c, 'updates-ask');
  await press(c, YES); await says(c, '.play-ask h2', /^Έτοιμο$/); await step(c, 'updates-ready'); await c.click(NO); await dialog(c);
  assert.deepEqual([db.notes(C), c.push.asks], [[[['-'], true]], 1]); assert.equal(await checked(c, W + ' [role=switch]'), 'true'); await step(c, 'updates-request');
  await c.waitForTimeout(250); assert.deepEqual(await (await worker(c)).evaluate(async () => (await self.registration.getNotifications()).map(n => [n.title, n.body, n.data?.url])), [['Οι ειδοποιήσεις είναι ανοιχτές', 'Έτσι θα το μαθαίνεις μόλις απαντήσει τεχνικός ή έρθει η προσφορά.', './?preview=play&mine=']]);

  // 2. Ο ένας τεχνικός λέει «ναι» τώρα, και για τα δύο μαζί. Ο άλλος το είχε πει πριν υπάρξουν οι προσωπικές: τις παίρνει χωρίς να ξαναρωτηθεί.
  await Promise.all([(async () => {
    await role(t, '#playTech'); await asks(t); assert.match(await t.innerText('.play-ask'), /νέες δουλειές;[^]*\(Υδραυλικός\), σε διαλέξει πελάτης ή δεχτεί την προσφορά σου\./); await step(t, 'updates-ask-tech');
    await press(t, YES); await says(t, '.play-ask', /^Έτοιμο[^]*Υδραυλικός\. Και μόλις σε διαλέξει πελάτης ή δεχτεί την προσφορά σου\./); await t.click(NO); await dialog(t);
  })(), (async () => {
    await o.evaluate(k => { localStorage['ergolav.push'] = JSON.stringify({[k]: {on: true, ok: true, asked: 9}}); localStorage['test.permission'] = 'granted'; }, O + '@/max/');
    await home(o); await role(o, '#playTech'); await until(() => db.notes(O).length, 'δεν γράφτηκε η συσκευή'); await quiet(o); assert.equal(o.push.asks, 0);
  })()]);
  assert.deepEqual([db.notes(T), db.notes(O)], [[[['Υδραυλικός'], true]], [[['Υδραυλικός'], true]]]);

  // 3. Κλειστή εφαρμογή. Δύο απαντήσεις, δύο ειδοποιήσεις, χωρίς όνομα, ποσό ή σημείωση. Το πάτημα ανοίγει το αίτημά του, και φεύγουν και οι δύο.
  await gone(c); const about = {trade: 'Υδραυλικός', job: 'Διαρροή', area: 'Παγκράτι', when: 'Τις επόμενες μέρες'}, LINE = 'Διαρροή · Παγκράτι';
  for(const [p, when, price] of [[t, 'Αύριο', '50'], [o, 'Σήμερα', '70']]){ await p.click('#adsOpen'); await p.click(`[data-open="${id}"]`); await p.fill('#pjNote', 'Κρυφή σημείωση'); await role2(p, when, price); }
  await until(() => c.push.got.length === 2, 'δεν ήρθαν δύο ειδοποιήσεις'); assert.deepEqual(got(c), Array(2).fill({kind: 'reply', id, ...about})); assert.deepEqual(await shown(c), Array(2).fill(['Σου απάντησε τεχνικός', LINE]));
  assert.equal(await checked(t, A + ' .play-push [data-side=tech]'), 'true'); await step(t, 'updates-replied');
  const url = await tap(c); assert.equal(url, PLAY + '&mine=' + id); await c.goto(url); await says(c, W, /Απαντήσεις \(2\)/); assert.equal(c.url(), PLAY); await cleared(c); await quiet(c);
  await c.click('#navBack'); await c.waitForSelector('#s-roles.on'); await c.goto(PLAY); await c.waitForSelector('.screen.on'); assert.equal(await c.isVisible(W + '.on'), false, 'το ξαναφόρτωμα τον ξαναπήγε'); await role(c, '#playFind');

  // 4. Διαλέγει τον έναν: το μαθαίνει μόνο αυτός, με κλειστή εφαρμογή, και το πάτημα τού δείχνει τα στοιχεία του πελάτη.
  await gone(t); await c.locator('.fd-card', {hasText: 'Τεχνικός Ένα'}).locator('[data-choose]').click(); await says(c, W, /Έχει τώρα το όνομα/); await until(() => t.push.got.length, 'δεν το έμαθε ότι τον διάλεξαν');
  assert.deepEqual([got(t), await shown(t)], [[{kind: 'pick', id, ...about}], [['Σε διάλεξε πελάτης', LINE + ' · Τις επόμενες μέρες']]]);
  const job = await tap(t); assert.equal(job, PLAY + '&job=' + id); await t.goto(job); await says(t, '.pj-won', /Μαρία Δοκιμαστική/); assert.equal(o.push.got.length, 0, 'χτύπησε και σε αυτόν που δεν διάλεξε');

  // 5. Η προσφορά, με κλειστή εφαρμογή. Μετά ο πελάτης γράφει άλλο αίτημα, και ο τεχνικός την αλλάζει: ανοίγει χωρίς ξαναφόρτωμα, και η φόρμα τον περιμένει.
  await gone(c); await t.click('[data-quote]'); await t.waitForSelector('#s-start.on'); await writeQuote(t); await sendStay(t);
  await until(() => c.push.got.length === 3, 'δεν ήρθε η προσφορά'); assert.deepEqual([got(c)[2], await shown(c)], [{kind: 'quote', id, ...about}, [['Ήρθε η προσφορά του τεχνικού', LINE]]]);
  await home(c); await role(c, '#playFind'); await c.waitForSelector('.fd-total'); await cleared(c); await step(c, 'updates-quote');
  await c.click('[data-new]'); await c.click('[data-trade="Πλακάς"]'); await c.fill('#fd-text', 'Τρία πλακάκια'); await next(c); await c.fill('#fd-area', 'Κυψέλη'); await c.evaluate(() => { window.before = 1; });
  await t.click('#navBack'); await t.waitForSelector('#s-lines.on'); await t.evaluate(() => { const i = document.querySelector('#laborBox input'); i.value = '200'; for(const e of ['input', 'change']) i.dispatchEvent(new Event(e, {bubbles: true})); }); await t.click('#ctaBtn'); await t.waitForSelector('#s-pdf.on'); await sendHome(t);
  await until(() => c.push.got.length === 4, 'δεν έμαθε ότι άλλαξε'); assert.deepEqual([got(c)[3], await shown(c)], [{kind: 'quote', id, ...about, again: true}, [['Ο τεχνικός άλλαξε την προσφορά', LINE]]]);
  assert.equal(await tap(c), null, 'άνοιξε δεύτερο παράθυρο'); await says(c, W, /327,36/); assert.equal(await c.evaluate(() => window.before), 1, 'η σελίδα ξαναφόρτωσε'); await quiet(c);
  await c.click('[data-new]'); assert.equal(await c.inputValue('#fd-area'), 'Κυψέλη', 'χάθηκε η μισή φόρμα');
  // Όσο περιμένει τον πελάτη, ο τεχνικός έχει τον διακόπτη και εδώ.
  await t.goto(PLAY + '&job=' + id); await says(t, '.pj-won', /Έστειλες προσφορά 327,36[^]*Περιμένεις τον πελάτη/); assert.deepEqual([await t.locator(A + ' [role=switch]').count(), await checked(t, A + ' [role=switch][data-side=tech]')], [1, 'true']); await t.locator(A + ' .play-push').scrollIntoViewIfNeeded(); await step(t, 'updates-sent');

  // 6. Οι διακόπτες. Πελάτης: στο αίτημά του, ο ίδιος και στον λογαριασμό. Κλειστός: δεν φεύγει τίποτα.
  const b = ask('Κυψέλη'), S = W + ' [role=switch]'; await home(c); await role(c, '#playFind'); await c.click(`[data-sel="${b}"]`); await c.click(S); await until(() => !db.notes(C).length && !c.push.sub, 'έμεινε στη βάση');
  assert.equal(await checked(c, S), 'false'); await says(c, W + ' .play-push', /Κλειστές\. Άνοιξέ τες/); await step(c, 'updates-off'); const y = reply(T, b); assert.equal(await tell(t, 'reply', y), 200); await t.waitForTimeout(300); assert.equal(c.push.got.length, 4);
  await home(c); await role(c, '#playFind'); await quiet(c); await c.click('#acctBtn'); await c.waitForSelector('#pushBox [role=switch]'); assert.equal(await c.locator('#pushBox [role=switch]').count(), 1); assert.match(await c.innerText('#pushBox'), /^Ειδοποιήσεις για το αίτημά σου/);
  await c.click('#pushBox [role=switch]'); await until(() => db.notes(C).length, 'δεν ξανάνοιξαν'); await says(c, '#pushBox', /Ανοιχτές σε αυτή τη συσκευή/); await step(c, 'updates-account-client');
  // Τεχνικός: δύο διακόπτες, ο καθένας μόνο το δικό του. Χωρίς σήμα λέει ότι δεν έκλεισε ακόμα, και κλείνει μόλις γυρίσει.
  const J = '#pushBox [role=switch]:not([data-side])', P = '#pushBox [data-side=tech]', box = async (jobs, mine) => { await until(() => JSON.stringify(db.notes(T)) === JSON.stringify([[jobs, mine]]), 'η βάση δεν συμφωνεί: ' + JSON.stringify(db.notes(T))); assert.deepEqual([await checked(t, J), await checked(t, P)], [String(jobs[0] !== '-'), String(mine)]); };
  const hears = async () => { const n = t.push.got.length, x = ask('Βύρωνας'), z = ask('Γκύζη', {who: O, trade: 'Ηλεκτρολόγος', job: 'Πέφτει το ρελέ'}); assert.equal(await tell(c, 'request', x), 200); pick(z, reply(T, z), O); assert.equal(await tell(o, 'pick', z), 200); await t.waitForTimeout(300); for(const [who, q] of [[C, x], [O, z]]) db.call(who, 'job_close', {p_request: q}); return kinds(t).slice(n); };
  await home(t); await t.click('#acctBtn'); await t.waitForSelector(P); await t.locator('#pushBox').scrollIntoViewIfNeeded(); await step(t, 'updates-account'); assert.deepEqual(await hears(), ['request', 'pick']);
  t.net = 'down'; await t.click(J); await says(t, '#pushBox', /Χωρίς σύνδεση στο internet\. Θα ξαναδοκιμάσει μόνο του\. Ως τότε μπορεί να έρθει ακόμα κάποια/); assert.equal(await checked(t, J), 'false'); await step(t, 'updates-closing'); assert.deepEqual(db.notes(T), [[['Υδραυλικός'], true]]);
  const back = () => { t.net = 'ok'; return t.evaluate(() => { dispatchEvent(new Event('offline')); dispatchEvent(new Event('online')); }); }; await back(); await box(['-'], true); await says(t, '#pushBox', /Κλειστές\. Άνοιξέ τες, και θα το μαθαίνεις μόλις μπει αίτημα/); assert.deepEqual(await hears(), ['pick']);
  await t.click(J); await box(['Υδραυλικός'], true); t.net = 'down'; await t.click(P); await says(t, '#pushBox', /Ανοιχτές σε αυτή τη συσκευή[^]*για δουλειές που απάντησες\s+Χωρίς σύνδεση στο internet\.[^]*Ως τότε/); await back(); await box(['Υδραυλικός'], false); assert.deepEqual(await hears(), ['request']);
  await t.click(J); await until(() => !db.notes(T).length && !t.push.sub, 'έμεινε στη βάση'); assert.deepEqual(await hears(), []);
  await t.click(P); await box(['-'], true); await t.click(J); await box(['Υδραυλικός'], true);

  // 7. Τεχνικός που ζητά και ο ίδιος τεχνικό: η απάντηση ανοίγει την πλευρά του πελάτη, και το «Πίσω» τον γυρίζει σε ό,τι έγραφε.
  const own = ask('Νίκαια', {who: T, trade: 'Ηλεκτρολόγος', job: 'Πέφτει το ρελέ'}); await home(t); await t.waitForSelector('#s-start.on'); await wipe(t);
  await t.evaluate(() => { window.before = 1; }); await t.click('#mic'); await says(t, '#transcript', /μπαταρία/); assert.equal(await tell(o, 'reply', reply(O, own)), 200); assert.deepEqual(await shown(t), [['Σου απάντησε τεχνικός', 'Πέφτει το ρελέ · Νίκαια']]);
  assert.equal(await tap(t), null); await says(t, W, /Πέφτει το ρελέ · Νίκαια[^]*Απαντήσεις \(1\)/); await step(t, 'updates-own');
  // Κι άλλη, για δεύτερο δικό του αίτημα, ενώ βλέπει το πρώτο: το «Πίσω» τον γυρίζει πάλι σε ό,τι έγραφε, και το μικρόφωνο δεν έμεινε ανοιχτό.
  const own2 = ask('Χαλάνδρι', {who: T, trade: 'Ηλεκτρολόγος', job: 'Πέφτει το ρελέ'}); await notice(t, own2); await says(t, W, /Πέφτει το ρελέ · Χαλάνδρι/);
  await t.click('#navBack'); await t.waitForSelector('#s-listen.on'); assert.match(await t.innerText('#transcript'), /μπαταρία/); assert.equal(await t.innerText('#ctaBtn'), 'Βγάλε τιμές', 'το μικρόφωνο άκουγε ακόμα'); assert.equal(await t.evaluate(() => window.before), 1, 'η σελίδα ξαναφόρτωσε');
  // Με κλειστή εφαρμογή ανοίγει κατευθείαν, χωρίς να περάσει από την αρχική του τεχνικού.
  await t.goto(PLAY + '&mine=' + own); await says(t, W, /Πέφτει το ρελέ · Νίκαια/); await t.click('#navBack'); await t.waitForSelector('#s-start.on');

  // 8. Αποσυνδεμένος: δεν λαμβάνει. Πάτημα σε παλιά ειδοποίηση: μένει στη σύνδεση και λέει γιατί, μετά ανοίγει το αίτημα, και οι ειδοποιήσεις ξανά ανοιχτές.
  await c.click('#acctBtn').catch(() => {}); await c.click('#acctSignOut'); await c.waitForSelector('#s-roles.on, #s-login.on'); await until(() => !db.notes(C).length && !c.push.sub, 'λαμβάνει μετά την αποσύνδεση');
  await c.goto(PLAY + '&mine=' + b); await says(c, '#s-login.on #lgStatus', /^Συνδέσου για να δεις το αίτημά σου\.$/); await step(c, 'updates-login'); await login(c, 'client'); await says(c, W, /Διαρροή · Κυψέλη[^]*Απαντήσεις \(1\)/); await until(() => db.notes(C).length, 'δεν ξανάνοιξαν'); await quiet(c);
  // Έκλεισε από άλλο κινητό: το λέει, δείχνει τα υπόλοιπα, και το μήνυμα φεύγει με το πρώτο πάτημα.
  db.call(C, 'job_close', {p_request: b}); ask('Πετράλωνα'); await c.goto(PLAY + '&mine=' + b); await says(c, W, /Αυτό το αίτημα δεν υπάρχει πια\.[^]*Παγκράτι/); await step(c, 'updates-gone'); await c.locator(W + ' [data-sel]').first().click(); assert.doesNotMatch(await c.innerText(W), /δεν υπάρχει πια/);
  // Αργή ή κομμένη σύνδεση: περιμένει, δεν λέει ποτέ «δεν υπάρχει» πριν το μάθει, και ανοίγει μόλις γυρίσει.
  c.noSync = true; await c.goto(PLAY + '&mine=' + id); await says(c, W, /Δεν φορτώθηκαν τα αιτήματά σου/); c.noSync = false; await c.click(W + ' [data-retry]'); await says(c, W, /Διαρροή · Παγκράτι[^]*327,36/); assert.doesNotMatch(await c.innerText(W), /δεν υπάρχει πια/);
  // Ό,τι έχει ήδη, ανοίγει αμέσως. Ό,τι μπήκε από άλλο κινητό: «Φόρτωση…», ποτέ άλλο αίτημα στη θέση του.
  const far = ask('Ζωγράφου'), now = () => c.innerText(W + ' .lede'); c.slow = 1500; await c.click(W + ' [data-sel]:not([aria-pressed=true])'); assert.doesNotMatch(await now(), /Παγκράτι/);
  await notice(c, id); await c.waitForTimeout(250); assert.match(await now(), /Παγκράτι/, 'περίμενε τη σύνδεση για κάτι που είχε'); await c.waitForTimeout(1600);
  const old = ask('Ίλιον'); db.expire(old); await notice(c, old); await c.waitForTimeout(250); assert.equal(await now(), 'Φόρτωση…'); c.slow = 0;
  // Έληξε, ή το αποδέχτηκε: δεν έχει τι άλλο να του έρθει, άρα ούτε διακόπτη.
  await says(c, W, /Ίλιον/); assert.equal(await c.locator(W + ' .play-push').count(), 0, 'διακόπτης σε αίτημα που έληξε'); await notice(c, far); await says(c, W, /Διαρροή · Ζωγράφου/); assert.equal(await c.locator(W + ' .play-push').count(), 1);
  const lost = ask('Παιανία', {pick: true}); db.call(T, 'job_send_quote', {p_request: lost, p_quote_id: 'q-lost', p_total: 9000, p_labor: 9000, p_lines: []});
  await notice(c, id); await says(c, W, /327,36/); await gone(t); await wipe(t); const had = [t, o].map(p => p.push.got.length); await c.click('[data-yes]'); await c.waitForSelector('.pj-ok'); assert.equal(await c.locator(W + ' .play-push').count(), 0, 'διακόπτης μετά την αποδοχή'); for(const x of [far, old]) db.call(C, 'job_close', {p_request: x});
  // Το τελευταίο κομμάτι: με κλειστή εφαρμογή το μαθαίνει μόνο αυτός που την έστειλε, και το πάτημα του δείχνει ότι η δουλειά έκλεισε.
  const WON = 'Ο πελάτης δέχτηκε την προσφορά', wins = () => got(t).filter(m => m.kind === 'won').map(m => m.id); await until(() => wins().length, 'δεν έμαθε ότι δέχτηκαν την προσφορά');
  assert.deepEqual([got(t).slice(had[0]), await shown(t)], [[{kind: 'won', id, ...about}], [[WON, LINE + ' · Τις επόμενες μέρες']]]);
  const deal = await tap(t); assert.equal(deal, PLAY + '&job=' + id); await t.goto(deal); await says(t, '.pj-won', /Αποδέχτηκε την προσφορά\./); await cleared(t); assert.equal(await t.locator(A + ' .play-push').count(), 0, 'διακόπτης σε δουλειά που έκλεισε'); await step(t, 'updates-won');
  // Μία φορά: ούτε με ξαναφόρτωμα του πελάτη, ούτε με δεύτερη κλήση. Και όποιος δεν είναι ο πελάτης δεν στέλνει τίποτα.
  await home(c); await role(c, '#playFind'); await quiet(c); for(const p of [c, t, o]) assert.equal(await tell(p, 'won', id), 200); assert.deepEqual(wins(), [id]);
  // Η αποδοχή γράφτηκε, αλλά η απάντηση χάθηκε στον δρόμο: το λέει μόλις ξαναδιαβάσει το αίτημά του.
  await notice(c, lost); await says(c, W, /Παιανία[^]*90,00/); c.net = 'lost'; await c.click('[data-yes]'); await until(() => wins().length === 2, 'χάθηκε μαζί με τη σύνδεση'); c.net = 'ok'; assert.deepEqual([wins(), o.push.got.length], [[id, lost], had[1]]); await says(c, W, /Παιανία[^]*Την αποδέχτηκες/);
  // Με ανοιχτή εφαρμογή: ανοίγει εκεί που είναι, χωρίς ξαναφόρτωμα.
  await t.click('#navBack'); await t.evaluate(() => { window.before = 1; }); assert.equal(await tap(t), null, 'άνοιξε δεύτερο παράθυρο'); await says(t, A, /Παιανία[^]*Αποδέχτηκε την προσφορά\./); assert.equal(await t.evaluate(() => window.before), 1, 'η σελίδα ξαναφόρτωσε');

  // 9. «Όχι» στο κινητό· «Όχι τώρα»· iPhone στο Safari: τα βήματα, και ένα κουμπί που τα ξαναδείχνει.
  await Promise.all([['denied', {push: {answer: 'denied'}}], ['later', on], ['iphone', {push: {none: true}, userAgent: IPHONE}]].map(async ([how, o]) => {
    const p = await phone('client', w, o), N = W + ' .play-push'; await role(p, '#playFind'); await p.waitForSelector('.fd-track'); await p.locator(W + ' [data-sel]', {hasText: 'Πετράλωνα'}).click(); await home(p); await role(p, '#playFind'); await p.locator(W + ' [data-sel]', {hasText: 'Πετράλωνα'}).click(); await wake(p);
    if(how !== 'iphone') await asks(p);
    if(how === 'denied'){ await press(p, YES); await says(p, '.play-ask h2', /Δεν δόθηκε άδεια/); await p.click(NO); await dialog(p); assert.equal(await p.isVisible(N), false, 'διακόπτης που δεν κάνει τίποτα'); await p.click('#acctBtn'); await says(p, '#pushBox', /Ειδοποιήσεις για το αίτημά σου[^]*είναι κλειστές στη συσκευή/); }
    if(how === 'later'){ await press(p, NO); await dialog(p); await home(p); await role(p, '#playFind'); await p.locator(W + ' [data-sel]', {hasText: 'Πετράλωνα'}).click(); await wake(p); await quiet(p); assert.equal(p.push.asks, 0); }
    if(how === 'iphone'){ await asks(p); assert.match(await p.innerText('.play-ask'), /μόλις απαντήσει τεχνικός;[^]*οθόνη Αφετηρίας/); await step(p, 'updates-iphone'); await press(p, NO); await dialog(p); assert.equal(await p.innerText(N), 'Ειδοποιήσεις στο iPhone: δες πώς'); await step(p, 'updates-iphone-button'); await p.click(N + ' button'); await asks(p); assert.match(await p.innerText('.play-ask'), /οθόνη Αφετηρίας/); }
    assert.deepEqual(p.errors, []); await p.context().close();
  }).concat((async () => {
    // Τις είχε κλείσει ως πελάτης, και τώρα λέει «ναι» ως τεχνικός: η ερώτηση γράφει και τα δύο, άρα ανοίγουν και τα δύο.
    const p = await phone('other', w, {...on, profile: me}); await p.evaluate(k => { localStorage['ergolav.push'] = JSON.stringify({[k]: {mine: false, askedMine: 9}}); }, O + '@/max/'); await home(p); await role(p, '#playTech'); await asks(p);
    assert.match(await p.innerText('.play-ask'), /σε διαλέξει πελάτης ή δεχτεί την προσφορά σου/); await press(p, YES); await says(p, '.play-ask h2', /^Έτοιμο$/); assert.deepEqual(db.notes(O), Array(2).fill([['Υδραυλικός'], true])); assert.deepEqual(p.errors, []); await p.context().close();
  })()));

  assert.ok(![c, t, o].some(p => p.sent.includes('job_push_on')), 'γράφτηκε χωρίς τις προσωπικές');
  for(const p of [c, t, o]){ assert.deepEqual(p.errors.filter(e => !/localStorage.*denied/.test(e)), []); await p.context().close(); }
  noting = false;
  console.log('updates', w, 'OK');
}

/** «Αποσύνδεση από όλες τις συσκευές» με την αληθινή βιβλιοθήκη, όταν ο server αποτυγχάνει ή αρνείται: ποτέ «έγινε», και το μήνυμα μένει μετά το ξαναφόρτωμα. Και διαγραφή λογαριασμού που η απάντησή της χάθηκε. */
async function signout(w){
  const has = p => p.evaluate(k => !!localStorage[k], 'sb-' + ref + '-auth-token'), said = (p, id, re) => p.waitForFunction(([id, src]) => !window.before && new RegExp(src).test(document.querySelector('#s-login.on ' + id)?.innerText), [id, re.source]);
  const all = async p => { await p.evaluate(() => { window.before = 1; }); await p.click('#acctSignOutAll'); };
  await Promise.all([PLAY, ORIGIN + '/max/'].map(async url => {
    const p = await tech('tech', w, 'Τεχνικός Ένα'), open = async () => { await p.goto(url); await p.waitForSelector('.screen.on'); await p.waitForFunction(() => window.supabase); await p.click('#acctBtn'); await p.waitForSelector('#s-account.on'); };
    await open();
    for(const [n, how] of [500, 'cut'].entries()){
      p.logout = how; await p.waitForFunction(() => !document.querySelector('#acctSignOutAll').disabled); await all(p);
      await p.waitForFunction(() => /ακόμα συνδεδεμένη/.test(document.querySelector('#acctError').innerText) && !document.querySelector('#acctSignOutAll').hasAttribute('aria-busy'));
      await p.waitForTimeout(400); await wake(p); await p.waitForTimeout(200);
      assert.deepEqual([p.logouts, await has(p), await p.isVisible('#s-account.on'), await p.evaluate(() => window.before)], [Array(n + 1).fill('others'), true, true, 1], how + ': έφυγε από την οθόνη ή δεν ρώτησε τον server');
    }
    if(url === PLAY) await step(p, 'signout-failed');
    p.logout = null; await p.waitForFunction(() => !document.querySelector('#acctSignOutAll').disabled); await all(p); await said(p, '#lgStatus', /^Αποσυνδέθηκες από όλες τις συσκευές/);
    assert.deepEqual([p.logouts, await has(p)], [['others', 'others', 'others', 'local'], false]);
    // Ο λογαριασμός διαγράφηκε και η απάντηση χάθηκε: λέει «διαγράφηκε», και μετά το ξαναφόρτωμα.
    await login(p, 'tech'); await p.waitForFunction(() => !document.querySelector('#s-login.on')); await p.waitForTimeout(500);
    p.erase = true; await open(); await p.click('#acctDelete'); await p.fill('#acctDelPw', 'fixture'); await p.evaluate(() => { window.before = 1; }); await p.click('#acctDelYes');
    await said(p, '#lgStatus', /^Ο λογαριασμός διαγράφηκε\. Οι προσφορές σου έμειναν/); assert.deepEqual([await has(p), await p.isVisible('#lgError')], [false, false]); p.erase = p.erased = false;
    // Ο server δεν δέχεται πια τη συνεδρία: αποσύνδεση μόνο εδώ, και το λέει.
    await login(p, 'tech'); await p.waitForFunction(() => !document.querySelector('#s-login.on')); await p.waitForTimeout(500);
    p.logout = 403; await open(); await all(p); await said(p, '#lgError', /^Αποσυνδέθηκες μόνο από αυτή τη συσκευή/);
    assert.deepEqual([await has(p), await p.isVisible('#lgStatus')], [false, false]);
    if(url === PLAY){ await step(p, 'signout-only-here'); await p.click('#navBack'); await p.waitForSelector('#s-roles.on'); }
    await p.goto(url); await p.waitForSelector(url === PLAY ? '#s-roles.on' : '#s-login.on'); await p.waitForTimeout(300); assert.equal(await p.isVisible('#lgError'), false, 'το μήνυμα ξαναβγήκε');
    assert.deepEqual(p.errors, []); await p.context().close();
  }));
  console.log('signout', w, 'OK');
}

/** Αίτημα από τη βάση, χωρίς τη φόρμα. pick: ο τεχνικός απάντησε και ο πελάτης τον διάλεξε. */
function ask(area, {who = USERS.client.id, trade = 'Υδραυλικός', job = 'Διαρροή', pick = false} = {}){
  const id = randomUUID(), T = USERS.tech.id;
  db.call(who, 'job_create', {p_id: id, p_request: {trade, jobs: [job], text: 'Στάζει ο σωλήνας', area, place: 'Σπίτι', floor: '', when: 'Τις επόμενες μέρες', hours: [], want: [], budget: '', offers: ''}, p_name: 'Μαρία Δοκιμαστική', p_phone: '690 000 0001', p_contact: 'Τηλέφωνο'});
  if(pick){ db.call(T, 'job_reply', {p_request: id, p_name: 'Τεχνικός Ένα', p_available: 'Αύριο', p_price: '', p_note: ''}); db.call(who, 'job_pick', {p_request: id, p_reply: db.call(who, 'job_sync', {}).mine.find(r => r.id === id).replies[0].id}); }
  return id;
}
/** Από την αρχική μέχρι το PDF, με τη φωνή. Δεν στέλνεται τίποτα. */
async function writeQuote(t){
  await t.click('#mic'); await t.waitForFunction(() => document.querySelector('#transcript').textContent.includes('μπαταρία')); await t.click('#ctaBtn');
  await t.waitForFunction(() => document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές'); await t.click('#ctaBtn'); await t.waitForSelector('#s-lines.on'); await t.click('#ctaBtn'); await t.waitForSelector('#s-pdf.on'); await t.waitForTimeout(200);
}
/** Στέλνει, και η εφαρμογή γυρίζει μόνη της στην αρχική, καθαρή και με το μήνυμα. */
async function sendHome(t){
  await t.evaluate(() => { window.sending = 1; }); await t.click('#playSend button'); await t.waitForFunction(() => !window.sending && document.querySelector('#s-start.on #playSent'));
  assert.equal(await t.innerText('#playSent'), 'Η προσφορά στάλθηκε. Μόλις απαντήσει ο πελάτης, θα το δεις εδώ.');
  assert.deepEqual(await t.evaluate(() => [...document.querySelectorAll('#client,#clientPhone,#clientAddress')].map(i => i.value).join('') + document.querySelector('#transcript').textContent.trim()), '', 'έμεινε κάτι από την προηγούμενη');
  assert.equal(await t.isVisible('#cta'), false);
}
/** Στέλνει, και όσο φεύγει ανοίγει την υπογραφή: μένει εκεί που είναι, στο PDF. */
async function sendStay(t){
  t.slow = 300; await t.click('#playSend button'); await t.click('#signOpen'); await says(t, '#playSend', /Στάλθηκε στον πελάτη/); t.slow = 0;
  await t.waitForTimeout(200); assert.deepEqual([await t.isVisible('#signPad'), await t.isVisible('#s-pdf.on'), await t.locator('#playSent').count()], [true, true, 0], 'τον διέκοψε');
  await t.click('#signCancel'); await t.waitForSelector('#signPad', {state: 'hidden'}); assert.equal(await t.isVisible('#s-pdf.on'), true);
}
/** Περιμένει να το γράψει αυτή η οθόνη. */
const says = (p, sel, re) => p.waitForFunction(([s, r]) => new RegExp(r).test(document.querySelector(s)?.innerText), [sel, re.source]);

/** Ο ίδιος λογαριασμός ζητά τεχνικό και είναι τεχνικός: το αίτημά του φαίνεται στις «Δουλειές κοντά σου», και λέει γιατί δεν απαντιέται. */
async function own(w){
  db.reset();
  const T = USERS.tech.id, S = '#s-ads', t = await phone('tech', w, {profile: {name: 'Τεχνικός Ένα', trade: 'Υδραυλικός', phone: '6911111111'}, push: {answer: 'denied'}});
  // Το ζητά ο ίδιος, για ειδικότητα που δεν είναι η δική του, και το ψάχνει ως τεχνικός.
  await role(t, '#playFind'); await form(t, {trade: 'Ηλεκτρολόγος', job: 'Πέφτει το ρελέ', name: 'Τεχνικός Ένα', tel: '6911111111'}); await next(t); await t.waitForSelector('.fd-track');
  await t.click('#navBack'); await role(t, '#playTech'); await t.waitForSelector('#s-start.on'); assert.doesNotMatch(await t.innerText('#adsOpen'), /Νέο αίτημα/, 'το δικό του δεν είναι νέα δουλειά');
  await t.click('#adsOpen'); await says(t, S, /Δικό σου αίτημα[^]*Πέφτει το ρελέ[^]*Το βλέπουν οι άλλοι τεχνικοί[^]*Καμία άλλη δουλειά εδώ τώρα/); assert.match(await t.innerText('[data-f=all]'), /\(1\)/); await step(t, 'own-list');
  await t.click('[data-f=sent]'); await says(t, S, /Δεν έχεις απαντήσει ακόμα/); assert.equal(await t.locator(S + ' [data-open]').count(), 0); await t.click('[data-f=mine]');
  // Μετρά μόνο τις ξένες δουλειές σε άλλη ειδικότητα. Στη δική του, η νεότερη πρώτη.
  ask('Κυψέλη', {trade: 'Πλακάς', job: 'Πλακάκια'}); await wake(t); await says(t, S, /Καμία άλλη δουλειά στην ειδικότητά σου τώρα[^]*Υπάρχει 1 σε άλλη ειδικότητα/); ask('Βύρωνας'); await wake(t); await says(t, S, /Διαρροή[^]*Βύρωνας[^]*Δικό σου αίτημα/); assert.doesNotMatch(await t.innerText(S), /Καμία/);
  // Μέσα: ό,τι βλέπουν οι άλλοι, χωρίς φόρμα απάντησης και χωρίς τα στοιχεία του.
  const first = db.call(T, 'job_sync', {}).mine[0].id; await t.click(`[data-open="${first}"]`); await says(t, S, /Είναι δικό σου αίτημα/);
  assert.equal(await t.locator(S + ' form').count(), 0, 'φόρμα που θα απαντούσε job_own'); assert.doesNotMatch(await t.innerText(S), /6911111111/); await step(t, 'own-ad');
  // Απάντησε άλλος: το λέει, και ανοίγει αυτό το αίτημα στην πλευρά του πελάτη. «Πίσω»: στο ίδιο αίτημα.
  db.call(USERS.other.id, 'job_reply', {p_request: first, p_name: 'Τεχνικός Δύο', p_available: 'Αύριο', p_price: '', p_note: ''}); const second = ask('Καλλιθέα', {who: T}); await wake(t); await says(t, S, /Δες τις απαντήσεις/);
  await t.click('#navBack'); await says(t, S, /Έχεις 1 απάντηση/); await t.click(`[data-open="${second}"]`); await t.click(S + ' [data-client]'); await t.waitForSelector('#s-wait.on'); assert.match(await t.innerText('#s-wait .lede'), /Καλλιθέα/, 'άνοιξε άλλο αίτημα'); await step(t, 'own-client');
  await t.click('#navBack'); await t.waitForSelector(S + '.on'); assert.match(await t.innerText(S), /Καλλιθέα[^]*Είναι δικό σου αίτημα/); await t.click('#navBack'); await t.click('#navBack'); await t.waitForSelector('#s-start.on');
  // Μισογραμμένο νέο αίτημα, ειδοποίηση που δεν ισχύει πια, και από τη λίστα το δικό του: ανοίγει το αίτημα, και η φόρμα περιμένει.
  await role(t, '#playFind'); await t.click('[data-new]'); await t.click('[data-trade="Πλακάς"]'); await t.fill('#fd-text', 'Μισό κείμενο');
  await t.evaluate(id => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {data: {job: id}})), randomUUID()); await says(t, S, /δεν είναι πια διαθέσιμο/);
  await t.click(`[data-open="${second}"]`); await t.click(S + ' [data-client]'); await t.waitForSelector('#s-wait .fd-track'); assert.match(await t.innerText('#s-wait .lede'), /Καλλιθέα/);
  await t.click('[data-new]'); await t.waitForSelector('#fd-text'); assert.equal(await t.inputValue('#fd-text'), 'Μισό κείμενο', 'χάθηκε η μισογραμμένη φόρμα');
  // Έκλεισε ή διάλεξε τεχνικό: δεν το βλέπει πια κανείς, άρα ούτε εδώ.
  db.call(T, 'job_close', {p_request: second}); db.call(T, 'job_pick', {p_request: first, p_reply: db.call(T, 'job_sync', {}).mine.find(r => r.id === first).replies[0].id});
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await t.click('#adsOpen'); await says(t, S, /Βύρωνας/); assert.doesNotMatch(await t.innerText(S), /Δικό σου/);
  // Η αρχική μένει ανοιχτή: το νέο αίτημα φαίνεται μόνο του, χωρίς να φύγει και να ξαναγυρίσει.
  for(const r of db.call(USERS.client.id, 'job_sync', {}).mine) db.call(USERS.client.id, 'job_close', {p_request: r.id});
  await t.clock.install(); await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await t.clock.runFor(1000); assert.doesNotMatch(await t.innerText('#adsOpen'), /Νέο αίτημα/); ask('Νέα Σμύρνη'); await t.clock.runFor(31000); await says(t, '#adsOpen', /Νέο αίτημα: Διαρροή, Νέα Σμύρνη/);
  assert.deepEqual(t.errors, []); await t.context().close();
  console.log('own', w, 'OK');
}

/** Η προσφορά μέσα στο αίτημά της: γραμμένη που δεν στάλθηκε, σταλμένη, αλλαγμένη, αποδεκτή. Και όσες γράφτηκαν χωρίς το «Φτιάξε προσφορά». */
async function offers(w){
  db.reset();
  const C = USERS.client.id, T = USERS.tech.id, S = '#s-ads', send = '#playSend button', near = id => db.call(T, 'job_sync', {}).near.find(r => r.id === id);
  const t = await tech('tech', w, 'Τεχνικός Ένα');
  const pdf = () => writeQuote(t);
  const home = async () => { await t.goto(PLAY); await t.waitForSelector('#s-start.on'); }, open = async id => { await t.click('#adsOpen'); await t.click(`[data-open="${id}"]`); await t.waitForSelector('.pj-won'); };
  const plain = async () => { await home(); await t.fill('#client', 'Μαρία Δοκιμαστική'); await t.click('#playClient summary'); await t.fill('#clientPhone', '6900000001'); await pdf(); };
  // Γράφτηκε και δεν στάλθηκε: το λένε η αρχική, η λίστα και το αίτημα. Από εκεί ανοίγει, γυρίζει στο ίδιο αίτημα, και στέλνεται.
  const a = ask('Παγκράτι', {pick: true}); await role(t, '#playTech'); await open(a); await t.click('[data-quote]'); await t.waitForSelector('#s-start.on'); await pdf(); await t.waitForSelector(send);
  await home(); await says(t, '#adsOpen', /Έγραψες προσφορά: στείλε τη από το ergolav/); await t.click('#adsOpen'); await says(t, S, /Έγραψες προσφορά · στείλε τη/); assert.doesNotMatch(await t.innerText(S), /γράψε του/); await step(t, 'offer-list');
  await t.click(`[data-open="${a}"]`); await says(t, '.pj-won', /Έγραψες προσφορά 178,56.€\. Ο πελάτης δεν τη βλέπει ακόμα στο ergolav\./); assert.equal(await t.innerText('[data-quote]'), 'Γράψε νέα προσφορά στη θέση της'); assert.equal(near(a).quote, null, 'έφυγε χωρίς αποστολή'); await step(t, 'offer-written');
  await t.click(S + ' .primary[data-show]'); await t.waitForSelector('#s-pdf.on'); assert.equal(await t.innerText('#histBack'), '← Αίτημα'); await t.click('#navBack'); await t.waitForSelector(S + '.on'); assert.match(await t.innerText(S), /Παγκράτι[^]*Σε διάλεξε ο πελάτης/);
  await t.click(S + ' .primary[data-show]'); await t.waitForSelector(send); await sendStay(t); assert.equal(near(a).quote.total, 17856);
  // Στάλθηκε: μέσα στο αίτημα φαίνεται ό,τι βλέπει ο πελάτης, και σε άλλο κινητό του ίδιου τεχνικού.
  const sent = /Έστειλες προσφορά 178,56.€\. Περιμένεις τον πελάτη\.[^]*Τι βλέπει ο πελάτης[^]*178,56[^]*Μπαταρία νιπτήρα[^]*64,00[^]*Εργασία[^]*80,00/;
  await t.click('#histBack'); await says(t, S, sent); assert.equal(await t.locator(S + ' .ghost[data-show]').count(), 1); assert.equal(await t.locator(S + ' .primary').count(), 0); await step(t, 'offer-sent');
  const t2 = await tech('tech', w, 'Τεχνικός Ένα'); await role(t2, '#playTech'); await t2.click('#adsOpen'); await t2.click(`[data-open="${a}"]`); await says(t2, S, sent); assert.equal(await t2.locator(S + ' [data-show]').count(), 0, 'δεν είναι σε αυτό το κινητό'); await step(t2, 'offer-elsewhere');
  // Την αλλάζει χωρίς να τη στείλει: φαίνονται και τα δύο ποσά. Μετά την αποδοχή, μόνο αυτό που αποδέχτηκε.
  await t.click('[data-quote]'); await t.waitForSelector('#s-start.on'); await pdf(); await t.click('#navBack'); await t.waitForSelector('#s-lines.on');
  await t.evaluate(() => { const i = document.querySelector('#laborBox input'); i.value = '200'; for(const e of ['input', 'change']) i.dispatchEvent(new Event(e, {bubbles: true})); }); await t.click('#ctaBtn'); await t.waitForSelector('#s-pdf.on'); await home(); await open(a);
  await says(t, S, /Έστειλες προσφορά 178,56[^]*Έγραψες και άλλη, 327,36.€\. Ο πελάτης δεν τη βλέπει ακόμα στο ergolav\.[^]*Τι βλέπει ο πελάτης[^]*178,56/); await step(t, 'offer-second');
  db.call(C, 'job_accept', {p_request: a, p_version: near(a).quote.version}); await wake(t); await says(t, S, /Αποδέχτηκε την προσφορά\. Είναι στις Προσφορές[^]*Η προσφορά που αποδέχτηκε[^]*178,56/);
  assert.doesNotMatch(await t.innerText(S), /327,36|δεν τη βλέπει/); assert.deepEqual([await t.locator(S + ' [data-quote]').count(), await t.locator(S + ' [data-show]').count()], [0, 1]); await step(t, 'offer-won');
  // Χωρίς το «Φτιάξε προσφορά»: το ίδιο τηλέφωνο αρκεί, και λέει για ποιο αίτημα είναι.
  const b = ask('Κυψέλη', {pick: true}); await plain(); await says(t, '#playSend', /Για το αίτημα «Διαρροή, Κυψέλη»/); await step(t, 'offer-found'); await home(); await open(b); await t.click(S + ' .primary[data-show]'); await t.waitForSelector(send); await sendHome(t); assert.equal(near(b).quote.total, 17856);
  // Το πάτησε, και την έγραψε ώρες μετά, από την αρχή.
  const c = ask('Βύρωνας', {pick: true}); await home(); await open(c); await t.click('[data-quote]'); await t.waitForSelector('#s-start.on');
  await t.evaluate(() => { const v = JSON.parse(localStorage['ergolav.play.links']); for(const x of Object.values(v)) if(x.next) x.next.at -= 3 * 36e5; localStorage['ergolav.play.links'] = JSON.stringify(v); }); await plain(); await says(t, '#playSend', /Βύρωνας/);
  // Δύο αιτήματα του ίδιου πελάτη περιμένουν προσφορά: δεν μαντεύει σε ποιο πάει.
  ask('Καλλιθέα', {pick: true}); await plain(); assert.equal(await t.isVisible('#playSend'), false, 'μάντεψε'); await home(); await says(t, '#adsOpen', /Σε διάλεξε πελάτης: γράψε του προσφορά/);
  for(const p of [t, t2]){ assert.deepEqual(p.errors, []); await p.context().close(); }
  console.log('offers', w, 'OK');
}

/** Μετά την αποστολή: πού γυρίζει, τι δεν πειράζεται, και πότε δεν τον διακόπτει. */
async function sending(w){
  db.reset();
  const T = USERS.tech.id, S = '#s-ads', near = id => db.call(T, 'job_sync', {}).near.find(r => r.id === id), quotes = p => p.evaluate(() => JSON.parse(localStorage['ergolav.quotes']).map(q => [q.id, q.no, q.status, q.sum.total]));
  const notified = (p, id) => p.evaluate(id => { navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {data: {job: id}})); }, id);
  const t = await phone('tech', w, {push: {}, profile: {name: 'Τεχνικός Ένα', trade: 'Υδραυλικός', phone: '6911111111'}}), calm = async () => { if(await t.locator('.play-ask').count()) await press(t, '.play-ask [data-no]'); };
  // Από ειδοποίηση, χωρίς επιλογή ρόλου: γυρίζει στην αρχική του τεχνικού.
  const a = ask('Παγκράτι', {pick: true}); await t.goto(PLAY + '&job=' + a); await t.click(S + ' [data-quote]'); await t.waitForSelector('#s-start.on'); await writeQuote(t);
  assert.equal(await t.evaluate(() => sessionStorage['ergolav.play.seen']), undefined); await sendHome(t); const [first] = await quotes(t); assert.deepEqual([first[2], near(a).quote.id], ['sent', first[0]]); await step(t, 'sent-home');
  // Το μήνυμα φεύγει με την επόμενη οθόνη. Η επόμενη προσφορά: νέος αριθμός, και αυτή που στάλθηκε μένει όπως ήταν.
  await calm(); await writeQuote(t); assert.equal(await t.locator('#playSent').count(), 0, 'έμεινε το μήνυμα');
  const two = await quotes(t); assert.equal(two.length, 2); assert.deepEqual(two.find(q => q[0] === first[0]), first); assert.equal(new Set(two.map(q => q[1])).size, 2, 'ίδιος αριθμός');
  await t.goto(PLAY); await t.waitForSelector('.screen.on'); assert.equal(await t.locator('#playSent').count(), 0, 'το ξαναείπε'); await role(t, '#playTech');
  // Άφησε άλλη προσφορά στη μέση, και ήρθε από ειδοποίηση: μένει στο PDF, και εκείνη τον περιμένει.
  const b = ask('Κυψέλη', {pick: true}); await wake(t); await t.click('#adsOpen'); await t.click(`[data-open="${b}"]`); await t.click(S + ' [data-quote]'); await t.waitForSelector('#s-start.on'); await writeQuote(t); await t.goto(PLAY); await t.waitForSelector('#s-start.on');
  await t.fill('#client', 'Άλλος Πελάτης'); await t.click('#mic'); await t.waitForFunction(() => document.querySelector('#transcript').textContent.includes('μπαταρία')); await t.click('#ctaBtn'); await t.waitForFunction(() => document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές'); await t.click('#ctaBtn'); await t.waitForSelector('#s-lines.on');
  await notified(t, b); await t.click(S + ' .primary[data-show]'); await t.evaluate(() => { window.before = 1; }); await t.click('#playSend button'); await says(t, '#playSend', /Στάλθηκε στον πελάτη/); await t.waitForTimeout(300);
  assert.deepEqual([await t.isVisible('#s-pdf.on'), await t.evaluate(() => window.before)], [true, 1], 'χάθηκε η μισή προσφορά'); await t.click('#navBack'); await t.waitForSelector(S + '.on'); await t.click('#navBack'); await t.waitForSelector('#s-lines.on'); assert.equal(await t.inputValue('#client'), 'Άλλος Πελάτης');
  // Όσο έφευγε, άνοιξε άλλη οθόνη: μένει εκεί. (Η υπογραφή: sendStay.)
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); const c = ask('Βύρωνας', {pick: true}); await wake(t); await t.click('#adsOpen'); await t.click(`[data-open="${c}"]`); await t.click(S + ' [data-quote]'); await t.waitForSelector('#s-start.on'); await writeQuote(t);
  await t.evaluate(() => { window.before = 1; }); t.slow = 300; await t.click('#playSend button'); await t.click('#navBack'); await t.waitForSelector('#s-lines.on'); await until(() => near(c).quote, 'δεν έφυγε'); await t.waitForTimeout(700); t.slow = 0;
  assert.deepEqual([await t.isVisible('#s-lines.on'), await t.evaluate(() => window.before)], [true, 1], 'τον πήγε στην αρχική');
  // Άφησε μισή απάντηση σε άλλο αίτημα, για να δει ειδοποίηση: μένει στο PDF, και η απάντηση τον περιμένει.
  await t.goto(PLAY); await t.waitForSelector('#s-start.on'); db.call(USERS.client.id, 'job_accept', {p_request: a, p_version: near(a).quote.version}); const d = ask('Γκύζη', {who: USERS.other.id}), e = ask('Μαρούσι', {who: USERS.other.id, pick: true});
  await wake(t); await t.click('#adsOpen'); await t.click(`[data-open="${e}"]`); await t.click(S + ' [data-quote]'); await t.waitForSelector('#s-start.on'); await writeQuote(t); await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await t.click('#adsOpen'); await t.click(`[data-open="${d}"]`); await t.fill('#pjNote', 'Μισή απάντηση');
  await notified(t, e); await t.click(S + ' .primary[data-show]'); await t.click('#playSend button'); await says(t, '#playSend', /Στάλθηκε στον πελάτη/); await t.waitForTimeout(300); assert.equal(await t.isVisible('#s-pdf.on'), true);
  await t.click('#navBack'); await t.waitForSelector(S + '.on'); await t.click('#navBack'); await t.click(`[data-open="${d}"]`); assert.equal(await t.inputValue('#pjNote'), 'Μισή απάντηση', 'χάθηκε η απάντηση');
  assert.deepEqual(t.errors, []); await t.context().close();
  console.log('sending', w, 'OK');
}

/** Η δουλειά που έκλεισε φεύγει από τις προτάσεις: μένει μόνο στο «Απάντησα», ως «Κλειστή». */
async function accepted(w){
  db.reset();
  const C = USERS.client.id, T = USERS.tech.id, O = USERS.other.id, S = '#s-ads', near = (id, who = T) => db.call(who, 'job_sync', {}).near.find(r => r.id === id);
  const [t, o] = await Promise.all([tech('tech', w, 'Τεχνικός Ένα'), tech('other', w, 'Τεχνικός Δύο')]);
  const home = async p => { await p.goto(PLAY); await p.waitForSelector('#s-start.on'); }, tab = (p, f) => p.click(`[data-f=${f}]`), has = (p, id) => p.locator(`${S} [data-open="${id}"]`).count();
  const chips = p => p.evaluate(() => ['all', 'sent'].map(f => +/\d+/.exec(document.querySelector(`[data-f=${f}]`).textContent)[0])), card = (p, id) => p.locator(S + ' article', {has: p.locator(`[data-open="${id}"]`)}).innerText();
  const nowhere = async (p, id, why) => { for(const f of ['mine', 'urgent', 'all']){ await tab(p, f); assert.equal(await has(p, id), 0, why + ': ' + f); } };
  // Απαντούν και οι δύο στο πρώτο, και ο πελάτης διαλέγει τον έναν. Στο δεύτερο ο άλλος δεν απαντά ποτέ.
  const a = ask('Παγκράτι'), b = ask('Κυψέλη', {pick: true}); for(const [who, name] of [[T, 'Τεχνικός Ένα'], [O, 'Τεχνικός Δύο']]) db.call(who, 'job_reply', {p_request: a, p_name: name, p_available: 'Αύριο', p_price: '', p_note: ''});
  await role(o, '#playTech'); await wake(o); await o.click('#adsOpen'); await o.waitForSelector(`[data-open="${a}"]`); assert.deepEqual(await chips(o), [1, 1]); assert.equal(near(b, O), undefined, 'το δίνει η βάση σε όποιον δεν απάντησε');
  await calm(o); db.call(C, 'job_pick', {p_request: a, p_reply: db.call(C, 'job_sync', {}).mine.find(r => r.id === a).replies[0].id}); await wake(o); await says(o, S, /Καμία δουλειά/);
  await nowhere(o, a, 'δεν διαλέχτηκε'); assert.deepEqual(await chips(o), [0, 1]); await tab(o, 'sent'); assert.match(await card(o, a), /Κλειστή[^]*Διάλεξε άλλον τεχνικό/); assert.equal(await has(o, b), 0); await step(o, 'closed-other');
  // Αποδοχή όσο έχει ανοιχτή τη λίστα: φεύγει, και το λέει η αρχική. Από εκεί τη βλέπει μία τελευταία φορά.
  for(const id of [a, b]) db.call(T, 'job_send_quote', {p_request: id, p_quote_id: 'q-' + id, p_total: 9000, p_labor: 9000, p_lines: []});
  await role(t, '#playTech'); await wake(t); await t.click('#adsOpen'); await t.waitForSelector(`[data-open="${a}"]`); assert.deepEqual(await chips(t), [2, 2]);
  await calm(t); db.call(C, 'job_accept', {p_request: a, p_version: near(a).quote.version}); await wake(t); await t.waitForSelector(`[data-open="${a}"]`, {state: 'detached'}); await nowhere(t, a, 'αποδεκτή'); assert.equal(await has(t, b), 1); assert.deepEqual(await chips(t), [1, 2]);
  await t.click('#navBack'); await says(t, '#adsOpen', /Ο πελάτης αποδέχτηκε την προσφορά σου/); await t.click('#adsOpen'); assert.equal(await t.getAttribute(S + ' [data-open]', 'data-open'), a, 'όχι πρώτη'); assert.match(await card(t, a), /Κλειστή[^]*Αποδέχτηκε την προσφορά/); assert.deepEqual(await chips(t), [1, 2]); await step(t, 'closed-last');
  await tab(t, 'all'); assert.equal(await has(t, a), 0); await tab(t, 'mine'); await t.click(`[data-open="${a}"]`); await t.waitForSelector('.pj-won'); await t.click('#navBack'); assert.equal(await has(t, a), 1);
  await t.click('#navBack'); await t.waitForSelector('#s-start.on'); assert.doesNotMatch(await t.innerText('#adsOpen'), /αποδέχτηκε/); await t.click('#adsOpen'); await nowhere(t, a, 'δεύτερη φορά'); await home(t); await t.click('#adsOpen'); await t.waitForSelector(`[data-open="${b}"]`); await nowhere(t, a, 'μετά από ξαναφόρτωμα');
  await tab(t, 'sent'); assert.match(await card(t, a), /Κλειστή[^]*Αποδέχτηκε την προσφορά/); assert.doesNotMatch(await card(t, b), /Κλειστή/); await step(t, 'closed-sent');
  // Η αρχική έγραφε κάτι άλλο, πιο βιαστικό: η αποδοχή δεν μπαίνει στη λίστα και δεν ξεχνιέται.
  const c = ask('Βύρωνας', {pick: true}); db.call(C, 'job_accept', {p_request: b, p_version: near(b).quote.version}); await home(t); await says(t, '#adsOpen', /Σε διάλεξε πελάτης/); await t.click('#adsOpen'); await t.waitForSelector(`[data-open="${c}"]`); assert.equal(await has(t, b), 0);
  db.call(T, 'job_send_quote', {p_request: c, p_quote_id: 'q-' + c, p_total: 9000, p_labor: 9000, p_lines: []}); await home(t); await says(t, '#adsOpen', /αποδέχτηκε/);
  // Το είδε μέσα στο ίδιο το αίτημα: δεν ξαναβγαίνει στη λίστα.
  await t.click('#adsOpen'); await t.click(`[data-open="${c}"]`); await calm(t); db.call(C, 'job_accept', {p_request: c, p_version: near(c).quote.version}); await wake(t); await says(t, S, /Αποδέχτηκε την προσφορά\./); await t.click('#navBack'); assert.equal(await has(t, c), 0); await t.click('#navBack'); assert.doesNotMatch(await t.innerText('#adsOpen'), /αποδέχτηκε/);
  for(const p of [t, o]){ assert.deepEqual(p.errors, []); await p.context().close(); }
  console.log('accepted', w, 'OK');
}

/** «Δεν με ενδιαφέρει»: δεν ξαναβγαίνει πουθενά, εκτός αν το αναιρέσει ή αν τελικά απαντήσει. */
async function skipped(w){
  db.reset();
  const T = USERS.tech.id, S = '#s-ads', a = ask('Παγκράτι'), b = ask('Κυψέλη'), won = ask('Βύρωνας', {pick: true}), own = ask('Γκύζη', {who: T});
  const t = await tech('tech', w, 'Τεχνικός Ένα'), has = id => t.locator(`${S} [data-open="${id}"]`).count(), all = async () => +/\d+/.exec(await t.innerText('[data-f=all]'))[0], skip = id => t.click(`[data-skip="${id}"]`);
  const home = async () => { await t.goto(PLAY); await t.waitForSelector('#s-start.on'); }, list = async () => { await t.click('#adsOpen'); await t.waitForSelector(S + ' [data-open]'); };
  await role(t, '#playTech'); await t.locator('#roleChange').scrollIntoViewIfNeeded(); assert.match(await t.innerText('#roleChange'), /Αλλαγή ρόλου\s*Τεχνικός ή ψάχνω τεχνικό/); await step(t, 'role-button');
  await wake(t); await list(); assert.deepEqual([await all(), await t.locator('[data-skip]').count()], [4, 2], 'κουμπί σε δικό του αίτημα, ή σε πελάτη που τον διάλεξε'); assert.equal(await t.locator(`[data-skip="${won}"],[data-skip="${own}"]`).count(), 0);
  assert.ok((await t.locator(`[data-skip="${a}"]`).boundingBox()).height >= 48); await t.locator(`[data-skip="${b}"]`).scrollIntoViewIfNeeded(); await step(t, 'skip');
  // Κατά λάθος: στη θέση του η «Αναίρεση».
  await skip(a); await says(t, '.pj-dropped', /Δεν θα το ξαναδείς/); assert.deepEqual([await has(a), await all(), await t.evaluate(() => 'undo' in document.activeElement.dataset)], [0, 3, true]); await step(t, 'skip-undo');
  await t.click('[data-undo]'); assert.deepEqual([await has(a), await all(), await t.evaluate(() => document.activeElement.dataset.open)], [1, 4, a]);
  // Σε κανένα φίλτρο, ούτε μετά από ξαναφόρτωμα. Δεν φεύγει τίποτα προς τη βάση.
  await skip(a); const sent = t.sent.filter(x => x !== 'job_sync').length; for(const f of ['urgent', 'all', 'mine', 'sent']){ await t.click(`[data-f=${f}]`); assert.deepEqual([await has(a), await t.locator('.pj-dropped').count()], [0, 0], f); }
  await wake(t); await t.click('[data-f=mine]'); assert.equal(await has(a), 0); await home(); await list(); assert.deepEqual([await has(a), await has(b), await all()], [0, 1, 3]); assert.equal(sent, 0);
  // Η αρχική δεν το ξαναλέει για νέο.
  db.call(T, 'job_send_quote', {p_request: won, p_quote_id: 'q', p_total: 9000, p_labor: 9000, p_lines: []}); await home(); await says(t, '#adsOpen', /Νέο αίτημα: Διαρροή, Κυψέλη/); await list(); await skip(b); await t.click('#navBack'); await says(t, '#adsOpen', /Δες ποιοι ψάχνουν τεχνικό τώρα/);
  // Απάντησε από άλλο κινητό: τον αφορά πάλι. Άλλος λογαριασμός στο ίδιο κινητό: τα βλέπει.
  db.call(T, 'job_reply', {p_request: a, p_name: 'Τεχνικός Ένα', p_available: 'Αύριο', p_price: '', p_note: ''}); await wake(t); await list(); await t.waitForSelector(`[data-open="${a}"]`); assert.deepEqual([await has(b), await t.locator('[data-skip]').count()], [0, 0]);
  assert.deepEqual(await t.evaluate(() => Object.entries(JSON.parse(localStorage['ergolav.play.links'])).map(([k, v]) => [k, v.hid])), [[T, [b, a]]]);
  const o = await tech('other', w, 'Τεχνικός Δύο'); await role(o, '#playTech'); await wake(o); await o.click('#adsOpen'); await o.waitForSelector(`[data-open="${b}"]`); assert.equal(await o.locator(`[data-open="${a}"]`).count(), 1);
  for(const p of [t, o]){ assert.deepEqual(p.errors, []); await p.context().close(); }
  console.log('skipped', w, 'OK');
}

/** Αναφορά και αποκλεισμός: και από τις δύο πλευρές, τι σταματά, τι μένει, και η άρση από τον λογαριασμό. Κλειστός διακόπτης: κανένα κουμπί. */
async function safe(w){
  db.reset();
  const C = USERS.client.id, T = USERS.tech.id, O = USERS.other.id, S = '#s-ads', W = '#s-wait', B = '[data-safe]', D = '.play-safe', near = (who, id) => db.call(who, 'job_sync', {}).near.find(r => r.id === id), reply = (who, id, name) => db.call(who, 'job_reply', {p_request: id, p_name: name, p_available: 'Αύριο', p_price: '', p_note: ''});
  const fits = async (p, n) => { const b = await p.locator(D).boundingBox(); assert.ok(b.x >= 0 && b.x + b.width <= p.w, n); for(const x of await p.locator(D + ' :is(button,.safe-row)').all()) assert.ok((await x.boundingBox()).height >= 47.5, await x.innerText()); };
  safety = false;
  const a = ask('Παγκράτι'), off = await tech('tech', w, 'Τεχνικός Ένα'); await role(off, '#playTech'); await wake(off); await off.click('#adsOpen'); await off.click(`[data-open="${a}"]`); await off.waitForSelector('#pjWhen'); assert.equal(await off.locator(B).count(), 0, 'κουμπί με κλειστό διακόπτη'); await off.context().close();
  safety = true;
  try {
    const [t, c] = await Promise.all([tech('tech', w, 'Τεχνικός Ένα'), phone('client', w)]);
    // Τεχνικός: μόνο αναφορά. Χωρίς λόγο δεν φεύγει, και η δουλειά μένει.
    await role(t, '#playTech'); await wake(t); await t.click('#adsOpen'); await t.click(`[data-open="${a}"]`); await t.click(S + ' ' + B); await fits(t, 'τεχνικός'); await t.click(D + ' .primary'); await says(t, D + ' [role=alert]', /Διάλεξε τι πρόβλημα έχει/); await step(t, 'safe-ask');
    await t.check('[value=fake]'); await t.fill('#safeNote', '<img src=x onerror=alert(1)> ψεύτικο'); t.net = 'down'; await t.click(D + ' .primary'); await t.waitForFunction(() => document.querySelector('.play-safe [role=alert]').textContent && !document.querySelector('.play-safe .primary').disabled); assert.deepEqual(db.reports(), []); assert.doesNotMatch(await t.innerText(D), /Το λάβαμε/);
    t.net = 'ok'; await t.click(D + ' .primary'); await says(t, D, /Το λάβαμε[^]*Θα το κοιτάξει η ομάδα/); await step(t, 'safe-sent'); assert.deepEqual(db.reports(), [[T, C, 'fake', '<img src=x onerror=alert(1)> ψεύτικο']]); await t.click(D + ' [data-close]'); assert.ok(near(T, a)); assert.equal(await t.isVisible('#pjWhen'), true);
    // Πελάτης: αποκλείει αυτόν που είχε διαλέξει. Το αίτημα ξανανοίγει, η απάντηση του άλλου μένει, και εκείνος δεν μαθαίνει τίποτα.
    const mine = reply(T, a, 'Τεχνικός Ένα'); reply(O, a, 'Τεχνικός Δύο'); db.call(C, 'job_pick', {p_request: a, p_reply: mine}); db.call(T, 'job_send_quote', {p_request: a, p_quote_id: 'q', p_total: 9000, p_labor: 9000, p_lines: []}); await wake(t); await says(t, S, /Σε διάλεξε ο πελάτης/);
    await role(c, '#playFind'); await says(c, W, /Η προσφορά του/); await c.click(W + ' ' + B); await says(c, D, /Τι πρόβλημα έχει αυτός ο τεχνικός;[^]*Τεχνικός Ένα[^]*Η δουλειά σας σταματά και το αίτημα ξανανοίγει/); await fits(c, 'πελάτης'); await c.check('#safeBlock'); assert.equal(await c.innerText(D + ' .primary'), 'Απόκλεισε'); await step(c, 'safe-block'); await c.click(D + ' .primary'); await says(c, D, /Έγινε[^]*Δεν θα βλέπετε πια/); await c.click(D + ' [data-close]');
    await says(c, W, /Απαντήσεις \(1\)[^]*Τεχνικός Δύο/); assert.doesNotMatch(await c.innerText(W), /Τεχνικός Ένα|90,00/); assert.equal(db.reports().length, 1, 'αναφορά χωρίς να τη ζητήσει');
    await wake(t); await t.waitForFunction(() => !/Παγκράτι/.test(document.querySelector('#s-ads').innerText)); assert.doesNotMatch(await t.innerText('#app'), /αποκλ|μπλοκ/i); const b = ask('Κυψέλη'); await wake(t); await t.waitForTimeout(300); assert.equal(near(T, b), undefined); assert.ok(near(O, b));
    // Άρση από τον λογαριασμό.
    await c.click('#acctBtn'); await says(c, '#blockBox', /Αποκλεισμένοι[^]*Τεχνικός Ένα/); await c.locator('#blockBox').scrollIntoViewIfNeeded(); await step(c, 'safe-list'); await c.click('[data-unblock]'); await says(c, '#blockBox', /Ο αποκλεισμός σου έφυγε/); assert.ok(near(T, b)); await t.click('#acctBtn'); await t.waitForTimeout(300); assert.equal(await t.isVisible('#blockBox'), false, 'άδεια λίστα');
    // Τεχνικός: αναφορά και αποκλεισμός μαζί. Η δουλειά που έχει κλείσει μένει.
    const y = reply(T, b, 'Τεχνικός Ένα'); db.call(C, 'job_pick', {p_request: b, p_reply: y}); db.call(C, 'job_accept', {p_request: b, p_version: db.call(T, 'job_send_quote', {p_request: b, p_quote_id: 'q2', p_total: 9000, p_labor: 9000, p_lines: []})});
    await t.goto(PLAY); await t.waitForSelector('#s-start.on'); await says(t, '#adsOpen', /αποδέχτηκε/); await t.click('#adsOpen'); await t.click(`[data-open="${b}"]`); await t.click(S + ' ' + B); assert.doesNotMatch(await t.innerText(D), /σταματά/); await t.check('[value=fraud]'); await t.check('#safeBlock'); await t.click(D + ' .primary'); await says(t, D, /Το λάβαμε[^]*Δεν θα βλέπετε πια/); await t.goBack(); await t.waitForSelector(D, {state: 'detached'});
    assert.deepEqual([db.reports().at(-1).slice(0, 3), near(T, b).quote.status, near(T, a)], [[T, C, 'fraud'], 'won', undefined]); assert.equal(await t.isVisible(S + '.on'), true);
    for(const p of [t, c]){ assert.deepEqual(p.errors, []); await p.context().close(); }
  } finally { safety = true; }
  console.log('safe', w, 'OK');
}

// ── Ποια έκδοση ανοίγει μετά τη σύνδεση. Η παλιά έχει την ίδια πρώτη οθόνη, άρα κοιτάμε τι ζωγραφίζεται σε κάθε καρέ, και μετά από ξαναφόρτωμα ──
/** Οι οθόνες που φάνηκαν, με τη σειρά, σε κάθε καρτέλα αυτού του κινητού. «παλιά» μπροστά: δεν είναι της νέας έκδοσης. */
async function screens(p, mark = 'adsOpen'){
  const seen = [];
  await p.context().exposeFunction('sawScreen', s => { seen.push(s); });
  await p.context().addInitScript(mark => {
    let last = '';
    const look = () => {
      const id = document.querySelector('.screen.on')?.id, has = x => !!document.getElementById(x);
      if(id && !document.body.hidden){
        const old = !document.documentElement.classList.contains('play') || has('roleTech') || (['s-start', 's-profile'].includes(id) && !has(mark)), now = (old ? 'παλιά ' : '') + id;
        if(now !== last) window.sawScreen(last = now);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, mark);
  return seen;
}
const visit = async (p, url = PLAY) => { await p.goto(url); await p.waitForSelector('.screen.on'); };
const never = (seen, name) => assert.deepEqual(seen.filter(s => /^παλιά/.test(s)), [], name + ': φάνηκε η παλιά έκδοση: ' + seen.join(', '));
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const DETAILS = {business_name: 'Υδραυλικά Δοκιμή', specialty: 'Υδραυλικός', phone: '6911111111', logo_path: null};
const kept = p => p.evaluate(() => JSON.parse(localStorage['ergolav.profile'] || 'null')?.name ?? null);
const isNew = p => p.waitForFunction(() => document.documentElement.classList.contains('play') && document.getElementById('adsOpen') && document.querySelector('.screen.on'));
const swap = (p, who) => p.evaluate(([ref, s]) => { localStorage['sb-' + ref + '-auth-token'] = JSON.stringify(s); }, [ref, session(USERS[who])]);      // σύνδεση από άλλη καρτέλα

/** Λογαριασμός εκτός δοκιμής: η σελίδα το λέει, αντί να δείξει την παλιά έκδοση στην ίδια διεύθυνση. Από εκεί αλλάζει λογαριασμό, και τίποτα δεν σβήνεται. */
/** Λογαριασμός στη δοκιμή, χωρίς έγκριση τεχνικού (20261229000000_job_trades): ούτε αιτήματα ούτε φίλτρα, και το λέει. Μόλις εγκριθεί, τα βλέπει. */
async function approval(w){
  const C = USERS.client.id, T = USERS.tech.id, S = '#s-ads', id = randomUUID();
  db.reset(); db.approve(T, false);
  const make = (who, k) => db.call(who, 'job_create', {p_id: k, p_request: {trade: 'Υδραυλικός', jobs: ['Διαρροή'], text: '', area: 'Παγκράτι', place: 'Σπίτι', floor: '', when: '', hours: [], want: [], budget: '', offers: ''}, p_name: 'Μ', p_phone: '6900000001', p_contact: 'Viber'});
  make(C, id);
  const t = await phone('tech', w, {profile: {name: 'Τεχνικός Ένα', trade: 'Υδραυλικός', phone: '6911111111'}}); await visit(t); await role(t, '#playTech'); await t.click('#adsOpen');
  await says(t, S, /Δεν έχεις εγκριθεί ακόμα ως τεχνικός[^]*myergolav@gmail\.com/); assert.doesNotMatch(await t.innerText(S), /Παγκράτι|Επείγοντα|Καμία δουλειά/); await step(t, 'approval');
  const own = randomUUID(); make(T, own); await wake(t);
  await says(t, S, /Δικό σου αίτημα/); assert.doesNotMatch(await t.innerText(S), /Δεν έχεις εγκριθεί/); db.call(T, 'job_close', {p_request: own});
  db.approve(T, true); await wake(t); await says(t, S, /Διαρροή/); assert.deepEqual(t.errors, []); await t.context().close(); db.reset(); console.log('approval', w, 'OK');
}
async function outside(w){
  const O = '#s-outside', on = p => p.waitForSelector(O + '.on'), QUOTE = JSON.stringify([{id: 'q1', no: 7, status: 'draft'}]);
  delete meta[USERS.guest.id];      // το trial, αν έτρεξε πριν, άφησε την πρόσκληση στον λογαριασμό
  const p = await phone(null, w), seen = await screens(p);
  await visit(p); await p.evaluate(q => { localStorage['ergolav.quotes'] = q; }, QUOTE);
  await role(p, '#playTech'); await login(p, 'guest'); await on(p);
  assert.match(await p.innerText(O), /Αυτός ο λογαριασμός δεν είναι στη δοκιμή[^]*guest@example\.test[^]*Έχεις πρόσκληση; Άνοιξε ξανά τον σύνδεσμο[^]*Μπες με άλλον λογαριασμό[^]*Άνοιξε το σημερινό ergolav/);
  assert.deepEqual([await p.isVisible(O + ' .notice'), await p.isVisible('#navBack'), await p.isVisible('#cta'), await p.isVisible('.disclaimer'), await p.innerText('#demoBar')], [false, false, false, false, 'Προεπισκόπηση']);
  await step(p, 'outside');
  // Κεφαλίδα, λογαριασμός, ‹ και «πίσω» του κινητού: πάντα εδώ.
  await p.click('#brand'); assert.deepEqual([await p.isVisible(O + '.on'), await p.isVisible('#cta')], [true, false], 'κεφαλίδα');
  for(const back of [() => p.click('#navBack'), () => p.goBack()]){ await p.click('#acctBtn'); await p.waitForSelector('#s-account.on'); await p.waitForTimeout(200); await back(); await on(p); await p.waitForTimeout(200); }
  // Προσφορά που γραφόταν όταν ξαναφόρτωσε η σελίδα: περιμένει το /app/, δεν χάνεται εδώ.
  await p.evaluate(() => { sessionStorage['ergolav.draft'] = '{"text":"μπαταρία νιπτήρα"}'; });
  await p.reload(); await on(p); never(seen, 'εκτός δοκιμής'); assert.match(await p.evaluate(() => sessionStorage['ergolav.draft'] || ''), /μπαταρία/);
  // Ο άλλος δρόμος: το σημερινό ergolav, συνδεδεμένος. Εκεί (/app/) η παλιά έκδοση είναι η σωστή.
  await p.click(O + ' a.ghost'); await p.waitForURL(ORIGIN + '/app/'); await p.waitForSelector('.screen.on:not(#s-login)');
  await p.goto(PLAY); await on(p); seen.length = 0;
  // Άλλος λογαριασμός: αποσύνδεση μόνο εδώ, το Google ρωτά ποιον, και ανοίγει η νέα έκδοση.
  await p.click(O + ' .primary'); await says(p, '#s-login.on #lgStatus', /^Αποσυνδέθηκες\. Μπες με τον άλλον λογαριασμό σου\.$/);
  await p.waitForSelector('#navBack');      // το μήνυμα φαίνεται και πριν από το ξαναφόρτωμα· το ‹, προς την επιλογή ρόλου, μόνο μετά
  await says(p, '#s-login.on #lgStatus', /^Αποσυνδέθηκες\. Μπες με τον άλλον λογαριασμό σου\.$/); await step(p, 'outside-other');
  assert.deepEqual(p.logouts, ['local']); p.google = 'tech'; await p.click('#lgGoogle'); await isNew(p);
  assert.equal(p.asked.at(-1).get('prompt'), 'select_account'); assert.equal(await p.evaluate(() => localStorage['ergolav.quotes'] && JSON.parse(localStorage['ergolav.quotes'])[0].no), 7, 'σβήστηκε προσφορά');
  never(seen, 'άλλος λογαριασμός'); assert.deepEqual(p.errors, []); await p.context().close();
  // Αίτημα που περίμενε τη σύνδεση: δεν στέλνεται, δεν μένει στην καρτέλα, και το λέει. Άλλος λογαριασμός από άλλη καρτέλα: ανοίγει η νέα έκδοση.
  const q = await phone(null, w, {userAgent: IPHONE}), was = db.count(), saw = await screens(q); q.google = 'guest';
  await visit(q); await role(q, '#playFind'); await form(q); await next(q); await q.waitForSelector('#s-login.on'); await q.click('#lgGoogle'); await on(q);
  assert.match(await q.innerText(O + ' .notice'), /^Το αίτημα που έγραψες δεν στάλθηκε και δεν κρατήθηκε\.$/); await step(q, 'outside-request');
  assert.equal(q.asked.at(-1).get('prompt'), null, 'το Google ρωτά ποιον λογαριασμό μόνο όταν θέλει άλλον');
  assert.doesNotMatch(await everything(q), SECRET); assert.equal(db.count(), was); assert.deepEqual(q.sent.filter(f => f !== 'job_sync'), []);
  assert.equal(await q.isVisible('#iosBar'), false, 'η οδηγία «στην αρχική οθόνη» φαίνεται μία φορά: όχι εδώ');
  await swap(q, 'tech'); await wake(q); await isNew(q); await q.waitForSelector('#iosBar'); never(saw, 'αίτημα'); assert.deepEqual(q.errors, []); await q.context().close();
  console.log('outside', w, 'OK');
}

/** Το Google δεν γυρίζει πάντα εκεί από όπου έφυγε: σε άλλο παράθυρο (εικονίδιο του κινητού), ή στο /app/ και στη ρίζα (βασική διεύθυνση της Supabase). */
async function google(w){
  const away = async (url, open) => { const p = await phone(null, w), seen = await screens(p); p.google = 'tech'; p.abandon = true; await visit(p, ORIGIN + url); await open(p); await p.click('#lgGoogle'); await p.waitForURL(/authorize/); p.abandon = false; seen.length = 0; return [p, seen]; };
  const fresh = p => role(p, '#playTech'), old = p => p.waitForSelector('#s-login.on');
  await Promise.all(['/max/', '/app/', '/'].map(async back => {
    const [p, seen] = await away('/max/?preview=play', fresh), q = await p.context().newPage(); q.setDefaultTimeout(8000);
    await q.goto(ORIGIN + back + '?code=fixture'); await isNew(q);
    assert.equal(q.url(), PLAY, back); assert.equal(p.codes, 1, back + ': ο κωδικός του Google ισχύει μία φορά'); never(seen, 'Google → ' + back);
    // Το σημάδι ισχύει για μία επιστροφή.
    await visit(q, ORIGIN + '/app/'); assert.equal(new URL(q.url()).pathname, '/app/'); assert.deepEqual(p.errors, []); await p.context().close();
  }));
  // Το ακύρωσε στο Google: η σύνδεση της νέας έκδοσης, με το μήνυμα.
  const [c, saw] = await away('/max/?preview=play', fresh); await c.goto(ORIGIN + '/app/?error=access_denied&error_description=x'); await c.waitForSelector('#s-login.on #lgError:not([hidden])'); assert.equal(c.url(), PLAY); never(saw, 'ακύρωση'); await c.context().close();
  // Όποιος έφυγε από το απλό /max/ ή το /app/ γυρίζει εκεί, και ας είχε αφήσει στη μέση μια σύνδεση στη νέα έκδοση.
  const [m] = await away('/max/', old); await m.goto(ORIGIN + '/max/?code=fixture'); await m.waitForSelector('#roleTech'); assert.equal(m.url(), ORIGIN + '/max/');
  await m.context().close();
  const [a] = await away('/max/?preview=play', fresh); await visit(a, ORIGIN + '/app/'); await a.click('#lgGoogle'); await a.waitForSelector('.screen.on:not(#s-login)'); assert.equal(a.url(), ORIGIN + '/app/'); assert.deepEqual(a.errors, []); await a.context().close();
  // Διαγραφή λογαριασμού που μπαίνει μόνο με Google: το Google τον ξαναρωτά, και γυρίζει στη νέα έκδοση, στην ερώτηση της διαγραφής.
  const d = await phone(null, w), shown = await screens(d); Object.assign(d, {google: 'tech', via: 'google', rows: {[USERS.tech.id]: DETAILS}});
  await visit(d); await fresh(d); await d.click('#lgGoogle'); await isNew(d); await d.waitForSelector('#s-start.on'); await d.click('#acctBtn'); await d.click('#acctDelete');
  await says(d, '#s-account.on #acctDelYes', /^Σύνδεση με Google και διαγραφή$/); await d.click('#acctDelYes'); await says(d, '#s-account.on #acctDelYes', /^Ναι, σβήσε τον λογαριασμό$/);
  assert.deepEqual([d.url(), d.codes], [PLAY, 2], 'δύο συνδέσεις, δύο κωδικοί'); never(shown, 'διαγραφή με Google'); assert.deepEqual(d.errors, []); await d.context().close();
  console.log('google', w, 'OK');
}

/** Ανάμεσα στη σύνδεση και στο ξαναφόρτωμα: ένα μήνυμα, ποτέ η αρχική ή η φόρμα της παλιάς έκδοσης, και τα στοιχεία του λογαριασμού δεν ξαναζητούνται. */
async function opening(w){
  const start = async (opts, rows = {}, find = false) => {
    const p = await phone(null, w, opts), seen = await screens(p); p.rows = rows; await visit(p);
    if(find){ await role(p, '#playFind'); await form(p); await next(p); } else await role(p, '#playTech');
    await p.waitForSelector('#s-login.on'); return [p, seen];
  };
  const T = USERS.tech.id, done = async (p, seen, name) => { never(seen, name); assert.deepEqual(p.errors, []); await p.context().close(); };
  await Promise.all([
    // Νέος λογαριασμός, αργό δίκτυο: η κεφαλίδα και το «πίσω» του κινητού δεν φεύγουν από το μήνυμα, και το αίτημα που περίμενε τη σύνδεση μένει.
    // (Όσο η σελίδα ξαναφορτώνει, το Playwright περιμένει την επόμενη: το μήνυμα το διαβάζουμε πριν, όσο έρχονται τα στοιχεία.)
    ...[['tech', '#s-profile.on'], ['client', '.fd-sum']].map(async ([who, first]) => {
      const [p, seen] = await start({}, {}, who === 'client'); let come; p.wait = {page: 1200, rows: new Promise(ok => { come = ok; })};
      await login(p, who); await says(p, '#lgStatus', /^Ανοίγει το ergolav…$/); await p.click('#brand');
      for(let i = 0; i < 2; i++){ await p.goBack(); await p.waitForTimeout(200); assert.deepEqual([p.url(), await p.isVisible('#s-login.on'), await p.innerText('#lgTitle')], [PLAY, true, 'Μπήκες'], '«πίσω» του κινητού'); }
      for(const id of ['#lgMain', '#lgSubmit', '#lgLede', '#navBack', '#cta']) assert.equal(await p.isVisible(id), false, id);
      if(who === 'tech') await step(p, 'opening');
      come(); await p.waitForSelector(first); await isNew(p); await done(p, seen, who);
    }),
    // Ο browser σταμάτησε το ξαναφόρτωμα (✕): σε λίγο βγαίνει κουμπί.
    (async () => {
      const [p, seen] = await start(); await p.clock.install(); await visit(p); await role(p, '#playTech'); p.wait.page = 4000;
      await p.evaluate(() => { const t = setInterval(() => { if(document.querySelector('.entering')){ clearInterval(t); setTimeout(() => window.stop(), 700); } }, 50); }); await login(p, 'tech'); await says(p, '#lgStatus', /^Ανοίγει/); await p.waitForTimeout(1000);
      assert.equal(await p.isVisible('#lgSubmit'), false); await p.clock.fastForward(8000); await p.waitForSelector('#lgSubmit'); assert.equal(await p.innerText('#lgSubmit'), 'Άνοιξέ το'); await step(p, 'opening-late');
      p.wait.page = 0; await p.click('#lgSubmit'); await isNew(p); await done(p, seen, 'σταμάτησε');
    })(),
    // Λογαριασμός με στοιχεία, νέο κινητό: έρχονται πριν από το ξαναφόρτωμα. Αλλιώς θα τα ξαναζητούσε, και ό,τι έγραφε θα έμπαινε στη θέση τους.
    (async () => {
      const [p, seen] = await start({}, {[T]: DETAILS}); await login(p, 'tech'); await p.waitForSelector('#s-start.on'); assert.equal(await kept(p), DETAILS.business_name);
      assert.equal(seen.includes('s-profile'), false, 'ξαναζήτησε τα στοιχεία'); await done(p, seen, 'με στοιχεία');
    })(),
    // Το κινητό έχει στοιχεία άλλου λογαριασμού: ρωτά ποια κρατά, και μετά ανοίγει. Σε λογαριασμό χωρίς στοιχεία ανεβαίνουν αυτά του κινητού.
    ...['account', 'device', ''].map(async keep => {
      const [p, seen] = await start({profile: {name: 'Παλιός', trade: 'Ηλεκτρολόγος', phone: '6922222222'}}, keep ? {[T]: DETAILS} : {}); await login(p, 'tech');
      if(keep){ await p.waitForSelector('#s-pchoice.on'); assert.equal(await p.isVisible('#navBack'), false, '‹ που δεν κάνει τίποτα'); if(keep === 'account') await step(p, 'opening-choice'); await p.click(`[data-keep="${keep}"]`); }
      await p.waitForSelector('#s-start.on'); const name = keep === 'account' ? DETAILS.business_name : 'Παλιός'; assert.deepEqual([await kept(p), p.rows[T].business_name], [name, name]); await done(p, seen, 'άλλα στοιχεία, ' + keep);
    }),
    // Η οδηγία του iPhone φαίνεται μία φορά: στη σελίδα που μένει, όχι σε αυτήν που φεύγει.
    (async () => {
      const [p, seen] = await start({userAgent: IPHONE}); await login(p, 'tech'); await isNew(p); await p.waitForSelector('#iosBar'); await done(p, seen, 'iPhone');
    })(),
    // Απλό /max/ (εσωτερική έκδοση, ίδια πρώτη οθόνη): η μπάρα λέει ποια είναι, και από εκεί ανοίγει η νέα. Εκτός ομάδας και στη νέα δεν υπάρχει τέτοιος σύνδεσμος.
    (async () => {
      const [p] = await start(); await p.goto(ORIGIN + '/max/'); await login(p, 'guest'); await p.waitForSelector('#s-profile.on'); assert.equal(await p.locator('#demoBar a').count(), 0); await p.context().close();
      const [m] = await start(); await m.goto(ORIGIN + '/max/'); await login(m, 'tech'); await m.waitForSelector('#roleTech'); assert.match(await m.innerText('#demoBar'), /^🔧 Εσωτερική έκδοση \(max\): μόνο για την ομάδα\s*Άνοιξε τη νέα έκδοση$/);
      assert.equal(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); if(shots && w === 360) await m.screenshot({path: path.join(shots, 'plain-bar.png')});
      await m.click('#demoBar a'); await isNew(m); assert.deepEqual([m.url(), await m.innerText('#demoBar')], [PLAY, 'Προεπισκόπηση']); assert.deepEqual(m.errors, []); await m.context().close();
    })()
  ]);
  console.log('opening', w, 'OK');
}

/** Αποσύνδεση με προσφορές στη συσκευή: ρωτά αν θα σβηστούν (όχι). */
const signOut = async p => { await p.click('#acctBtn'); await p.click('#acctSignOut'); await p.click('#acctOutYes'); await p.waitForSelector('#s-roles.on, #s-welcome.on, #s-login.on'); await p.waitForTimeout(400); };
/** Δοκιμή με πρόσκληση (src/trial.js, src/play-trial.js): λογαριασμός εκτός ομάδας στη νέα έκδοση, με επιλογή ρόλου, χωρίς αιτήματα. */
async function trial(w){
  delete meta[USERS.guest.id]; const day = lastDay(), W = '#s-welcome', G = USERS.guest.id;
  const wide = async (p, name) => { await step(p, name); for(const b of await p.locator('.screen.on :is(button,a.ghost,a.primary):visible').all()){ const r = await b.boundingBox(); assert.ok(r.height >= 44 && r.x >= 0 && r.x + r.width <= p.w + .5, name + ': ' + await b.innerText()); } };
  const about = p => p.evaluate(() => ({ids: ['roleChange', 'adsOpen', 's-roles', 's-wait', 's-ads', 'pushBox', 'roleTech'].filter(id => document.getElementById(id)), map: [...document.querySelectorAll('#startGrid button')].filter(b => b.offsetParent).map(b => b.innerText.trim())}));
  const ROLES = ['roleChange', 's-roles', 's-wait'];
  // Από τον σύνδεσμο: πρώτα ο ρόλος, μετά καλωσόρισμα, Όροι και Απόρρητο χωρίς να φύγει, λογαριασμός, στοιχεία (χωρίς πόλη), αρχική.
  const p = await phone(null, w), seen = await screens(p, 'playClient'); await visit(p, INVITED); await p.waitForSelector('#s-roles.on'); p.closed = true; await visit(p); await p.waitForSelector('#s-roles.on'); await wide(p, 'trial-roles'); assert.equal(await p.isVisible('#navBack'), false);
  // Με κλειστό το TRIAL_REQUESTS_ENABLED το «Ψάχνω τεχνικό» λέει ότι δεν έχει ανοίξει, δεν ζητά τίποτα, και γυρίζει.
  await p.click('#playFind'); await says(p, '#s-wait.on', /Δεν έχει ανοίξει ακόμα/); assert.equal(await p.locator('#s-wait :is(input,textarea)').count(), 0); await wide(p, 'trial-soon'); await p.click('#navBack'); await p.waitForSelector('#s-roles.on'); await p.click('#playFind'); await p.click('#soonBack'); await p.waitForSelector('#s-roles.on');
  await p.click('#playTech'); await p.waitForSelector(W + '.on'); await p.click('#navBack'); await p.waitForSelector('#s-roles.on'); await p.click('#playTech');
  assert.equal(await p.innerText('#demoBar'), 'Δοκιμή ως ' + day); assert.match(await p.innerText(W), new RegExp(`Είναι δοκιμή, δωρεάν, ως τις ${day}[^]*μόνο σε αυτό το κινητό[^]*ότι είσαι στη δοκιμή[^]*myergolav@gmail\\.com`));
  assert.equal(await p.locator(W + ' .play-where').count(), 0, 'Android Chrome: τίποτα να κάνει'); await wide(p, 'trial-welcome'); await p.locator('#playBegin').scrollIntoViewIfNeeded(); await step(p, 'trial-welcome-2');
  await p.click(W + ' a[href$="privacy.html"]'); await p.waitForSelector('.play-legal[open] h1'); await p.click('.play-legal .primary'); assert.equal(await p.isVisible(W + '.on'), true);
  assert.equal(await p.isChecked('#trialOk'), false, 'προτσεκαρισμένο'); await p.click('#playBegin'); await says(p, '#trialOkErr', /τσέκαρε ότι δέχεσαι/); assert.equal(await p.isVisible(W + '.on'), true, 'μπήκε χωρίς να δεχτεί'); await step(p, 'trial-must-accept');
  await p.check('#trialOk'); assert.equal(await p.innerText('#trialOkErr'), ''); await p.click('#playBegin'); await p.waitForSelector('#s-login.on'); assert.equal(await p.innerText('#lgTitle'), 'Νέος λογαριασμός'); await p.click('#navBack'); await p.waitForSelector('#s-roles.on'); assert.equal(await p.isVisible('#navBack'), false);
  await p.click('#playTech'); await login(p, 'guest'); await p.waitForSelector('#s-profile.on'); await wide(p, 'trial-profile');
  // Διάλεξε κατά λάθος τεχνικό: από τα στοιχεία γυρίζει στον ρόλο, και στο επόμενο άνοιγμα δεν τα ξαναβρίσκει μπροστά του.
  await p.click('#navBack'); await p.waitForSelector('#s-roles.on'); await p.click('#playFind'); await p.waitForSelector('#s-wait.on'); await visit(p); await p.waitForSelector('#s-roles.on'); await p.click('#playTech'); await p.waitForSelector('#s-profile.on');
  await p.fill('#pfName', 'Υδραυλικά Δοκιμή'); await p.fill('#pfTrade', 'Υδραυλικός'); await p.fill('#pfPhone', '6911111111'); await p.click('#pfSave'); await p.waitForSelector('#s-start.on'); await wide(p, 'trial-home');
  const a = await about(p); assert.deepEqual(a.ids, ROLES);
  // Η εναλλαγή ρόλου από την αρχική, και πίσω χωρίς να ξαναζητηθεί τίποτα.
  await p.click('#roleChange'); await p.waitForSelector('#s-roles.on'); await p.click('#playFind'); await p.waitForSelector('#s-wait.on'); await p.click('#soonBack'); await p.click('#playTech'); await p.waitForSelector('#s-start.on');
  assert.ok(a.map.length >= 2 && !a.map.some(t => /Χάρτης|Κάρτα|Κατάλογος/.test(t)), a.map.join(' | ')); assert.equal(await p.innerText('#demoBar'), 'Δοκιμή ως ' + day);
  // Ο λογαριασμός θυμάται την πρόσκληση: μία εγγραφή, μόνο αυτή, και όχι ξανά σε κάθε άνοιγμα.
  await until(() => p.told.length, 'ο λογαριασμός δεν έμαθε την πρόσκληση'); assert.deepEqual(p.told, [{data: {trial: INVITE}, rest: {}}]); await p.waitForTimeout(300); await visit(p); await p.waitForSelector('#s-start.on'); await p.waitForTimeout(600); assert.equal(p.told.length, 1);
  // Η αποδοχή των όρων γράφεται μία φορά, χωρίς χρήστη και ώρα (τα βάζει η βάση), και καμία μέτρηση χρήσης δεν φεύγει.
  assert.deepEqual(p.legal, [{document: 'trial', version: VERSION}]); assert.equal(p.metered, 0);
  // Προσφορά ως το PDF και τη σταλμένη, με πελάτη και υπογραφή· ο μετρητής για τη συνέντευξη.
  await p.fill('#client', 'Μαρία Δοκιμή'); await writeQuote(p); assert.equal(await p.isVisible('#signOpen'), true); assert.doesNotMatch(await p.innerText('#pdf'), /Δοκιμαστική έκδοση|ενδεικτικ/i); await step(p, 'trial-pdf');
  await p.evaluate(() => { Object.assign(navigator, {canShare: () => true, share: async x => { window.shared = x.files.length; }}); }); await says(p, '#ctaBtn', /^Στείλε στον πελάτη$/); await p.click('#ctaBtn'); await p.click('#s-done.on #pilotConfirm'); await says(p, '#s-done', /Μπήκε στις σταλμένες/); assert.equal(await p.evaluate(() => window.shared), 1); await step(p, 'trial-sent'); await p.click('#acctBtn'); await p.waitForSelector('#s-account.on');
  await p.click('#s-account details summary'); await says(p, '#s-account details', /Πόσες προσφορές έστειλα[^]*Στη δοκιμή, 5–18 Ιανουαρίου: \d+ · Αυτόν τον μήνα: 1/); await wide(p, 'trial-account');
  assert.match(decodeURIComponent(await p.evaluate(() => { const a = document.getElementById('helpMail'); a.addEventListener('click', e => e.preventDefault()); a.click(); return a.href; })), /^mailto:myergolav@gmail\.com\?[^]*Έκδοση: abc1234 · \/max\/ · δοκιμή\n[^]*Σφάλματα: κανένα$/);
  assert.equal(p.metered, 0);
  // Απλό /max/ και αποσύνδεση: ίδια έκδοση. Κανένα αίτημα στη βάση των αιτημάτων.
  await visit(p, ORIGIN + '/max/'); await p.waitForSelector('#s-start.on #playClient'); await signOut(p);
  assert.equal(await p.innerText('#demoBar'), 'Δοκιμή ως ' + day); assert.deepEqual([p.sent, p.errors], [[], []]); never(seen, 'πρόσκληση');
  // Η ρίζα και το /app/ δείχνουν τον δρόμο.
  await p.goto(ORIGIN + '/'); await p.waitForURL(PLAY); await visit(p, ORIGIN + '/app/'); assert.match(await p.innerText('#demoBar'), /Δοκιμαστική έκδοση[^]*Άνοιξε τη νέα έκδοση/); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); await p.click('#demoBar a'); await p.waitForURL(PLAY); await p.context().close();
  await Promise.all([
    // Άλλο κινητό, χωρίς τον σύνδεσμο: αρκεί ο λογαριασμός. Το καλωσόρισμα φαίνεται, γιατί και εδώ όλα ξεκινούν άδεια.
    (async () => {
      const q = await phone(null, w); q.rows = {[G]: DETAILS}; await role(q, '#playTech'); await login(q, 'guest'); await q.waitForSelector('#s-roles.on'); await q.click('#playTech'); await q.waitForSelector(W + '.on'); await q.check('#trialOk'); await q.click('#playBegin'); await q.waitForSelector('#s-start.on #playClient');
      assert.deepEqual([(await about(q)).ids, q.told, q.errors], [ROLES, [], []]); await visit(q); await q.waitForSelector('#s-start.on'); await q.context().close();
    })(),
    // Η ομάδα από τον ίδιο σύνδεσμο: η δική της έκδοση, και το κινητό ξεχνά την πρόσκληση.
    (async () => {
      const t = await phone(null, w, {profile: {name: 'Τεχνικός Ένα', trade: 'Υδραυλικός', phone: '6911111111'}}); await visit(t, INVITED); await t.click('#playTech'); await t.check('#trialOk'); await t.click('#playBegin'); await login(t, 'tech'); await isNew(t);
      assert.deepEqual([await t.evaluate(() => localStorage['ergolav.trial'] ?? null), t.told, await t.innerText('#demoBar'), t.errors], [null, [], 'Προεπισκόπηση', []]); await t.context().close();
    })(),
    // Λάθος κωδικός: σαν να μην υπάρχει. Εκτός δοκιμής μαθαίνει πώς μπαίνει.
    (async () => {
      const x = await phone(null, w); await visit(x, PLAY + '&dokimi=zzzzzzzzzz2222222222'); await x.waitForSelector('#s-roles.on'); assert.equal(await x.evaluate(() => localStorage['ergolav.trial'] ?? null), null); await x.context().close();
    })(),
    // iPhone στο Safari: πρώτα στην αρχική οθόνη. Το εικονίδιο έχει άδεια μνήμη, άρα η διεύθυνση κρατά την πρόσκληση, και το manifest δεν γράφει άλλη.
    (async () => {
      const i = await phone(null, w, {userAgent: IPHONE}); await visit(i, INVITED); await i.click('#playTech'); await says(i, W + ' .play-where', /Πρώτα στην αρχική οθόνη/); await step(i, 'trial-iphone');
      await visit(i, PLAY); assert.equal(i.url(), INVITED); const m = await i.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json()); assert.deepEqual([m.start_url, m.display], [undefined, 'standalone']);
      const icon = await phone(null, w, {userAgent: IPHONE}); await icon.context().addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true})); await visit(icon, i.url()); await icon.click('#playTech'); await icon.waitForSelector(W + '.on'); assert.equal(await icon.locator('.play-where').count(), 0); assert.match(await icon.getAttribute('link[rel=manifest]', 'href'), /manifest-play/);
      for(const y of [i, icon]){ assert.deepEqual(y.errors, []); await y.context().close(); }
    })(),
    // Μέσα από άλλη εφαρμογή: αντιγραφή του συνδέσμου, και χωρίς άδεια για το πρόχειρο τον δείχνει.
    (async () => {
      const v = await phone(null, w, {userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A546B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0 Mobile Safari/537.36'}); await visit(v, INVITED); await v.click('#playTech'); await says(v, '.play-where', /Άνοιξέ το στο Chrome/);
      await v.evaluate(() => { document.execCommand = () => { window.copied = document.activeElement.value; return true; }; Object.defineProperty(navigator, 'clipboard', {value: undefined}); }); await v.click('.play-where button'); await says(v, '.play-where', /Αντιγράφηκε/); assert.equal(await v.evaluate(() => window.copied), INVITED); await step(v, 'trial-inapp');
      await v.evaluate(() => { document.execCommand = () => false; }); await v.click('.play-where button'); await says(v, '.play-where', /Δεν αντιγράφηκε/); assert.equal(await v.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); assert.ok((await v.innerText('.play-where')).includes(INVITE)); await v.context().close();
    })()
  ]);
  console.log('trial', w, 'OK');
}

/** Προσκεκλημένος που ψάχνει τεχνικό: όροι, αίτημα, λογαριασμός, απάντηση, επιλογή. Ποτέ στοιχεία επιχείρησης, ποτέ αιτήματα άλλων. */
async function trialfind(w){
  db.reset(); delete meta[USERS.guest.id]; const G = USERS.guest.id, t = await tech('tech', w, 'Τεχνικός Ένα');
  const p = await phone(null, w), seen = await screens(p, 'playClient'); await visit(p, INVITED); await p.waitForSelector('#s-roles.on'); await step(p, 'find-roles');
  assert.equal(await p.innerText('#demoBar'), 'Δοκιμή ως ' + lastDay()); assert.doesNotMatch(await p.innerText('#playFind'), /Δεν έχει ανοίξει/);
  await p.click('#playFind'); await says(p, '#s-welcome.on', /Γράψε τι χρειάζεσαι[^]*τεχνικοί που έχουμε εγκρίνει[^]*Δεν στέλνουμε ειδοποίηση/); await step(p, 'find-terms'); assert.doesNotMatch(await p.innerText('#s-welcome'), /υπογραφές/);
  await p.click('#s-welcome a[href$="trial.html"]'); await says(p, '.play-legal[open]', /Αν ψάχνεις τεχνικό/); await p.click('.play-legal .primary');
  await p.click('#playBegin'); await says(p, '#trialOkErr', /τσέκαρε/); await p.check('#trialOk'); await p.click('#playBegin'); await p.waitForSelector('#s-wait.on'); await step(p, 'find-form');
  assert.deepEqual(p.sent, []); await form(p); await next(p); await login(p, 'guest'); await p.waitForSelector('#s-wait.on .fd-sum'); await next(p); await says(p, '#s-wait', /Δεν έχει απαντήσει κανείς ακόμα/); await step(p, 'find-sent');
  assert.ok(p.sent.includes('job_join')); assert.deepEqual([p.legal, meta[G]], [[{document: 'trial', version: VERSION}], {trial: INVITE}]); assert.equal(await p.locator('.play-push').count(), 0, 'ειδοποιήσεις στη δοκιμή');
  // Ο εγκεκριμένος τεχνικός το βλέπει χωρίς όνομα, απαντά, και ο πελάτης τον διαλέγει.
  await role(t, '#playTech'); await t.click('#adsOpen'); await says(t, '#s-ads', /Διαρροή/); assert.doesNotMatch(await t.innerText('#s-ads'), /Μαρία|6900000001/);
  const id = db.call(USERS.tech.id, 'job_sync', {}).near[0].id; db.call(USERS.tech.id, 'job_reply', {p_request: id, p_name: 'Τεχνικός Ένα', p_available: 'Αύριο', p_price: '70', p_note: ''});
  await visit(p); await p.waitForSelector('#s-roles.on'); await says(p, '#playFind', /1 απάντηση/); await p.click('#playFind'); await p.click('[data-choose]'); await says(p, '#s-wait', /Διάλεξες/); await step(p, 'find-picked');
  // Αιτήματα άλλων δεν έρχονται ποτέ, ούτε στον ρόλο του τεχνικού.
  db.call(USERS.client.id, 'job_create', {p_id: randomUUID(), p_request: {trade: 'Υδραυλικός', jobs: ['Ξένο'], text: '', area: 'Αλλού'}, p_name: 'Άλλος', p_phone: '6900000002', p_contact: 'Viber'}); assert.deepEqual(db.call(G, 'job_sync', {}).near, []);
  await p.click('#navBack'); await p.click('#playTech'); await p.waitForSelector('#s-profile.on'); assert.equal(await p.locator('#adsOpen').count(), 0);
  // Κλείνει ο διακόπτης: η κάρτα το λέει, και τίποτα δεν ρωτά τη βάση. Τελειώνει η δοκιμή: δεν υπάρχει επιλογή.
  p.closed = true; p.sent = []; await visit(p); await p.waitForSelector('#s-profile.on'); await p.click('#navBack'); await p.click('#playFind'); await says(p, '#s-wait.on', /Δεν έχει ανοίξει ακόμα/); assert.deepEqual(p.sent, []);
  never(seen, 'προσκεκλημένος πελάτης'); assert.deepEqual([p.errors, t.errors], [[], []]); await p.context().close(); await t.context().close(); console.log('trialfind', w, 'OK');
}

/** Μετά την τελευταία μέρα: ό,τι έφτιαξε μένει και στέλνεται, νέα προσφορά δεν φτιάχνεται από πουθενά. */
async function trialover(w){
  const p = await phone('guest', w, {profile: {name: 'Υδραυλικά Δοκιμή', trade: 'Υδραυλικός', phone: '6911111111'}}); await visit(p, INVITED); await p.click('#playTech'); await p.check('#trialOk'); await p.click('#playBegin'); await p.waitForSelector('#s-start.on'); await p.fill('#client', 'Μαρία Δοκιμή'); await writeQuote(p);
  // Μισή προσφορά (src/unfinished.js): όσο κρατά η δοκιμή τη συνεχίζει, μετά όχι.
  await visit(p); await p.waitForSelector('#s-start.on'); await p.click('#pilotType'); await p.locator('#transcript').fill('τρεις πρίζες'); await visit(p); await p.waitForSelector('#workBox:not([hidden])'); await says(p, '#workBox', /στη μέση[^]*τρεις πρίζες/); await step(p, 'over-before');
  await p.evaluate(() => { sessionStorage['ergolav.draft'] = '{"screen":"s-listen","text":"δύο βρύσες","client":""}'; }); p.over = true; await visit(p); await p.waitForSelector('#s-start.on'); await says(p, '#s-start', /Η δοκιμή τελείωσε[^]*30 Νοεμβρίου/); assert.equal(await p.isVisible('#workBox'), false, 'μισή προσφορά μετά το τέλος'); assert.deepEqual([await p.innerText('#demoBar'), await p.innerText('#step')], ['Η δοκιμή τελείωσε', 'Αρχική']);
  for(const id of ['#mic', '#pilotType', '#client', '#playClient', '#cta', '.play-voice']) assert.equal(await p.locator(id + ':visible').count(), 0, id); await step(p, 'over-home');
  // Από τις προσφορές ανοίγει το PDF και στέλνεται· από πουθενά νέα.
  await p.locator('#startGrid button:visible').filter({hasText: 'Προσφορές'}).click(); await p.waitForSelector('#s-history.on'); await step(p, 'over-list'); assert.equal(await p.locator('#histNew:visible').count(), 0); assert.equal(await p.locator('#s-history [data-a=edit],#s-history [data-a=pdf]').count(), 0); await p.locator('#s-history').getByText('Μαρία Δοκιμή').first().click(); await p.waitForSelector('#s-pdf.on');
  await says(p, '#ctaBtn', /Στείλε/); await step(p, 'over-pdf'); assert.equal(await p.getByRole('button', {name: 'Νέα προσφορά'}).count(), 0); assert.deepEqual([p.told.length, p.errors], [p.told.length, []]);
  // Και από την καρτέλα του πελάτη: τη βλέπει, χωρίς δρόμο για νέα προσφορά.
  await p.click('#histBack').catch(() => {}); await visit(p); await p.waitForSelector('#s-start.on'); await p.locator('#startGrid button:visible').filter({hasText: 'Πελάτες'}).click(); await p.waitForSelector('#s-clients.on'); await p.locator('#s-clients').getByText('Μαρία Δοκιμή').first().click(); await p.waitForTimeout(300); await step(p, 'over-client');
  assert.equal(await p.getByRole('button', {name: /[Νν]έα προσφορά/}).count(), 0);
  // Χωρίς σύνδεση: το λέει πρώτα, και ανοίγει τη σύνδεση (όχι νέο λογαριασμό).
  await visit(p); await signOut(p); await visit(p); await p.waitForSelector('#s-welcome.on'); await says(p, '#s-welcome', /Η δοκιμή τελείωσε[^]*δεν σβήστηκε/); await step(p, 'over-welcome');
  await p.click('#playBegin'); await p.waitForSelector('#s-login.on'); assert.equal(await p.isVisible('#inEmail'), true); await login(p, 'guest'); await p.waitForSelector('#s-start.on'); await says(p, '#s-start', /Η δοκιμή τελείωσε/); assert.deepEqual([p.sent.filter(x => x !== 'job_sync'), p.errors], [[], []]); await p.context().close();
  console.log('trialover', w, 'OK');
}

/** Ομάδα, λογαριασμός χωρίς στοιχεία επιχείρησης: πρώτα ο ρόλος, τα στοιχεία μόνο στον τεχνικό, και πάντα δρόμος πίσω. */
async function rolefirst(w){
  const p = await phone(null, w); await role(p, '#playTech'); await login(p, 'stranger'); await isNew(p); await p.waitForSelector('#s-profile.on');
  assert.equal(await p.isVisible('#navBack'), true, 'κλεισμένος στα στοιχεία'); await step(p, 'role-profile'); await p.click('#navBack'); await p.waitForSelector('#s-roles.on'); await p.click('#playFind'); await p.waitForSelector('#s-wait.on');
  await p.click('#brand'); assert.equal(await p.isVisible('#s-wait.on'), true, 'η κεφαλίδα άνοιξε στοιχεία επιχείρησης σε πελάτη');
  await visit(p); await p.waitForSelector('#s-roles.on'); await p.click('#playTech'); await p.waitForSelector('#s-profile.on'); await visit(p); await p.waitForSelector('#s-profile.on');
  await p.fill('#pfName', 'Τεχνικός Ένα'); await p.fill('#pfTrade', 'Υδραυλικός'); await p.fill('#pfPhone', '6911111111'); await p.click('#pfSave'); await p.waitForSelector('#s-start.on'); await p.click('#roleChange'); await p.click('#playFind'); await p.waitForSelector('#s-wait.on');
  assert.deepEqual(p.errors, []); await p.context().close(); console.log('rolefirst', w, 'OK');
}

/** Διόρθωση, αντιγραφή και «Οι όροι μου» (src/play-quotes.js): όλη η διαδρομή, από τη λίστα και από το PDF. */
async function change(w){
  db.reset(); const t = await tech('tech', w, 'Τεχνικός Ένα'); await role(t, '#playTech'); await t.waitForSelector('#s-start.on');
  const all = () => t.evaluate(() => JSON.parse(localStorage['ergolav.quotes'] || '[]')), E = '#s-qedit', money = async (sel, c) => says(t, sel, new RegExp((c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '\\.')));
  const list = async () => { await visit(t); await t.locator('#startGrid button:visible').filter({hasText: 'Προσφορές'}).click(); await t.waitForSelector('#s-history.on'); await t.click('[data-view="list"]'); };
  const big = async name => { for(const b of await t.locator('.screen.on :is(button,input,textarea):visible').all()){ const r = await b.boundingBox(); assert.ok(r.x >= 0 && r.x + r.width <= t.w + .5 && (r.height >= 44 || /INPUT|TEXTAREA/.test(await b.evaluate(e => e.tagName))), name + ': ' + await b.evaluate(e => e.outerHTML.slice(0, 120))); } };
  // Όροι πρώτα: δείγμα χωρίς καμία προσφορά, αποθήκευση, και ερώτηση αν φύγει χωρίς να αποθηκεύσει.
  await t.locator('#termsOpen').scrollIntoViewIfNeeded(); await step(t, 'change-home'); await t.click('#termsOpen'); await t.waitForSelector('#s-terms.on'); await says(t, '#s-terms .foot', /15 ημέρες/); assert.equal(await t.locator('#s-terms .dep').count(), 0);
  await t.click('[data-set=days][data-v="30"]'); await t.click('[data-set=dep][data-v="30"]'); await t.fill('#termsNote', 'Δεν περιλαμβάνονται μερεμέτια.'); await says(t, '#s-terms .foot', /30 ημέρες[^]*μερεμέτια/); await says(t, '#s-terms .dep', /Προκαταβολή 30%[^]*53,57/); await big('όροι'); await step(t, 'change-terms');
  t.once('dialog', d => d.dismiss()); await t.click('#navBack'); assert.equal(await t.isVisible('#s-terms.on'), true, 'χάθηκαν οι όροι'); await t.click('#ctaBtn'); await says(t, '#playMsg', /σε κάθε νέα προσφορά/); await t.click('#navBack'); await t.waitForSelector('#s-start.on');
  await t.fill('#client', 'Μαρία Δοκιμή'); await writeQuote(t); await says(t, '#pdf .foot', /30 ημέρες[^]*μερεμέτια/); assert.equal(await t.isVisible('#pdfActs'), false, 'στη φρέσκια η διόρθωση είναι το «Πίσω»');
  const [q] = await all(); assert.deepEqual(q.terms, {days: 30, dep: 30, note: 'Δεν περιλαμβάνονται μερεμέτια.'}); await money('#pdf .dep', Math.round(q.sum.total * .3));
  // Διόρθωση από τη λίστα: ποσότητα, εργασία, λάθος αριθμός, ίδιος αριθμός προσφοράς.
  await list(); await big('λίστα'); await step(t, 'change-list'); await t.click('[data-a=edit]:visible'); await t.waitForSelector(E + '.on'); await t.click(E + ' [data-i="0"] [data-a=more]'); assert.equal(await t.evaluate(() => document.activeElement.dataset.a), 'more');
  await t.fill('#qeLab', '1.5'); assert.equal(await t.isDisabled('#ctaBtn'), true); await step(t, 'change-bad'); await t.fill('#qeLab', '90'); assert.equal(await t.isDisabled('#ctaBtn'), false); await big('διόρθωση'); await step(t, 'change-edit');
  t.once('dialog', d => d.dismiss()); await t.click('#navBack'); assert.equal(await t.isVisible(E + '.on'), true, 'χάθηκε η διόρθωση');
  const r = q.rows[0], mat = q.sum.mat - r.mat + Math.round(r.mat * (r.qty + 1) / r.qty), total = mat + 9000 + Math.round((mat + 9000) * q.vatRate / 100);
  await money(E + ' .t.big', total); await t.click('#ctaBtn'); await t.waitForSelector('#s-pdf.on'); await says(t, '#playMsg', /Αρ\. 1 άλλαξε/); await money('#pdf .g', total); await says(t, '#ctaBtn', /^Στείλε ξανά/); await step(t, 'change-pdf'); await big('PDF');
  const [e, ...no] = await all(); assert.equal(no.length, 0); assert.deepEqual([e.id, e.no, e.sum.total, e.status, e.client_id, e.terms.days], [q.id, 1, total, 'draft', q.client_id, 30]);
  // «Κατέβασε PDF»: κατεβαίνει αμέσως, από το PDF και από τη λίστα, χωρίς να αλλάξει οθόνη ή κατάσταση.
  const grab = async sel => { const [d] = await Promise.all([t.waitForEvent('download'), t.click(sel)]); assert.equal(d.suggestedFilename(), 'Prosfora-1-Maria-Dokimi.pdf'); assert.ok(fs.readFileSync(await d.path(), 'latin1').startsWith('%PDF-')); await says(t, '#playMsg', /Κατέβηκε το Prosfora-1/); };
  await grab('#pdfActs [data-a=pdf]'); assert.equal(await t.isVisible('#s-pdf.on'), true); await list(); await grab('[data-a=pdf]:visible'); await says(t, '#s-history.on', /Κατέβασε PDF/); await step(t, 'change-saved'); assert.equal((await all())[0].status, 'draft');
  await t.locator('#s-history').getByText('Μαρία Δοκιμή').locator('visible=true').first().click(); await t.waitForSelector('#s-pdf.on'); await t.locator('#pdfCopy').scrollIntoViewIfNeeded(); await step(t, 'change-copylink');
  // Ίδια για νέο πελάτη: θέλει όνομα, και ρωτά για πελάτη με το ίδιο όνομα.
  await t.click('#pdfCopy'); await t.waitForSelector(E + '.on'); await says(t, E, /νέα προσφορά με Αρ\. 2/); await t.click('#ctaBtn'); await says(t, '#playMsg', /Γράψε πρώτα τον νέο πελάτη/); assert.equal((await all()).length, 1);
  await t.fill('#qeClient', 'Μαρία Δοκιμή'); await t.click('#ctaBtn'); await t.waitForSelector('#sameAsk[open]'); await step(t, 'change-same'); await t.click('#sameNo'); await t.waitForSelector('#s-pdf.on'); await says(t, '#pdfTitle', /Αρ\. 2/); await money('#pdf .g', total);
  const two = await all(), c = two.find(x => x.no === 2); assert.equal(two.length, 2); assert.ok(c.client_id && c.client_id !== q.client_id, 'ενώθηκε με άλλον πελάτη'); assert.deepEqual([c.sum.total, c.status, c.scheduled_date, c.terms.dep], [total, 'draft', null, 30]);
  // Αφαίρεση και αναίρεση. Άδεια προσφορά δεν αποθηκεύεται.
  await t.click('#histBack'); await t.waitForSelector('#s-history.on'); await t.locator('[data-a=edit]:visible').first().click(); await t.fill('#qeLab', '0'); const rows = await t.locator(E + ' .ln').count();
  for(let i = 0; i < rows; i++){ await t.fill(E + ' .ln input', '1'); await t.click('h1:visible'); await t.click(E + ' [data-a=rm]'); } assert.equal(await t.isDisabled('#ctaBtn'), true); await t.click('#playMsg button'); assert.equal(await t.locator(E + ' .ln').count(), 1); assert.equal(await t.isDisabled('#ctaBtn'), false);
  t.once('dialog', d => d.accept()); await t.click('#navBack'); await t.waitForSelector('#s-history.on'); assert.deepEqual(await all(), two, 'άλλαξε χωρίς αποθήκευση');
  // Αποδεκτή από τον πελάτη: μόνο αντιγραφή.
  await t.evaluate(([uid, id]) => { const k = 'ergolav.play.links', v = JSON.parse(localStorage[k] || '{}'); v[uid] = {q: {}, sent: {}, next: null, ...v[uid], won: [id]}; localStorage[k] = JSON.stringify(v); }, [USERS.tech.id, q.id]);
  await list(); assert.deepEqual([await t.locator('[data-a=edit]:visible').count(), await t.locator('[data-a=pdf]:visible').count()], [1, 2]);
  // Στο /app/ τίποτα από αυτά.
  await visit(t, ORIGIN + '/app/'); assert.equal(await t.locator('#termsOpen,#s-qedit,#pdfActs,#pdfCopy,[data-a=edit]').count(), 0); assert.deepEqual(t.errors, []); await t.context().close();
  console.log('change', w, 'OK');
}

const parts = {journey, accounts, edges, photos, daily, back, push, updates, signout, own, offers, sending, accepted, skipped, safe, approval, outside, google, opening, trial, trialfind, trialover, rolefirst, change}, only = process.env.PLAY_ONLY?.split(',') || Object.keys(parts);
try {
  for(const w of [360, 320]) if(!process.env.PLAY_WIDTH || +process.env.PLAY_WIDTH === w)for(const k of only) await parts[k](w);
} finally { await browser.close(); await (await pushing)?.close(); server.close(); }
