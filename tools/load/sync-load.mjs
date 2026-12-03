#!/usr/bin/env node
// Δοκιμή φόρτου (στόχος 14) ΜΟΝΟ στο dev: N τεχνικοί (προεπιλογή 200) συνδέονται και συγχρονίζουν ταυτόχρονα, με τα
// ίδια αιτήματα που κάνει η εφαρμογή σε κάθε γύρο (syncAccount στο src/app.js):
//   προσφορές (src/sync.js): pull από το quotes, push (upsert ανά id), pull ξανά·
//   ρυθμίσεις (src/settings-sync.js): pull από το user_settings, push (upsert ανά user_id,key)·
//   στοιχεία επιχείρησης (src/account.js, refreshProfile): ανάγνωση του profiles.
// Οι ρυθμίσεις θέλουν τη migration 20261203000000_user_settings.sql στο dev· χωρίς αυτήν: --settings 0.
// Χωρίς εξαρτήσεις: σκέτο fetch. Βλ. docs/load-test.md.
//
// Χρήση:  node tools/load/sync-load.mjs [--users 200] [--rounds 3] [--quotes 20] [--settings 10]
// Το μυστικό κλειδί του dev (για να φτιαχτούν και να σβηστούν οι χρήστες δοκιμής) ζητείται κρυφά ή από το
// LOAD_SECRET_KEY· δεν γράφεται πουθενά. Οι χρήστες δοκιμής (load-<run>-<i>@example.com) σβήνονται ΠΑΝΤΑ στο τέλος,
// και μαζί τους οι προσφορές τους (on delete cascade).
import crypto from 'node:crypto';

export const DEV_REF = 'xykffuqjeruljtwpbrdf';
export const PROD_REF = 'myyecdraxrkkwojppglb';
const DEV_URL = `https://${DEV_REF}.supabase.co`;
const DEV_PUBLISHABLE = 'sb_publishable_F3PeBjJmJdY_ndF7pchEEA_nx5UJbbL';   // δημόσιο κλειδί του dev
export const TARGET_P95_MS = 1000;

/** Ποσοστημόριο (0–100) από πίνακα χρόνων σε ms. */
export function percentile(values, p){
  if(!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p / 100 * s.length) - 1))];
}

/** Σύνοψη ανά είδος αιτήματος: πλήθος, σφάλματα, p50/p95/p99/max. */
export function summarize(samples){
  const by = {};
  for(const x of samples) (by[x.op] ||= []).push(x);
  return Object.fromEntries(Object.entries(by).map(([op, xs]) => {
    const ok = xs.filter(x => x.ok).map(x => x.ms);
    const errors = {};
    for(const x of xs) if(!x.ok) errors[x.status] = (errors[x.status] || 0) + 1;
    return [op, {n: xs.length, errors, p50: percentile(ok, 50), p95: percentile(ok, 95), p99: percentile(ok, 99), max: ok.length ? Math.max(...ok) : null}];
  }));
}

/** Μόνο στο dev: άρνηση για το prod ή για άγνωστο project. */
export function assertDev(url){
  if(url.includes(PROD_REF)) throw new Error('ΑΡΝΗΣΗ: παραγωγή. Η δοκιμή φόρτου τρέχει μόνο στο ergolav-dev.');
  if(!url.includes(DEV_REF)) throw new Error(`ΑΡΝΗΣΗ: όχι το ergolav-dev (${DEV_REF}).`);
}

/** Προσφορά όπως την ανεβάζει η εφαρμογή (data = η προσφορά χωρίς id/updated). Ψεύτικα στοιχεία, κανένα πραγματικό. */
export function fakeQuote(no, at){
  return {no, at, title: 'ανακαίνιση μπάνιου', client: `Πελάτης δοκιμής ${no}`, vatRate: 24,
    rows: [{name: 'Λεκάνη κρεμαστή', qty: 1, unit: 'τεμ.', mat: 18000}, {name: 'Καζανάκι εντοιχισμού', qty: 1, unit: 'τεμ.', mat: 21000},
      {name: 'Χαλκοσωλήνας', qty: 2.5, unit: 'μ.', mat: 1200}],
    sum: {mat: 40200, lab: 15000, net: 55200, vat: 13248, total: 68448},
    profile: {name: 'Τεχνίτης δοκιμής', trade: 'Υδραυλικός', phone: '2100000000'},
    scheduled_date: '2026-12-10', scheduled_time: null, duration_days: 1, status: 'sent'};
}

/** Ρυθμίσεις όπως τις ανεβάζει η εφαρμογή (src/settings-sync.js): ΦΠΑ και μνήμη τιμών ανά είδος. Ψεύτικες τιμές. */
export function fakeSettings(n, at){
  const iso = new Date(at).toISOString();
  return [{key: 'vat', value: 24, updated_at: iso},
    ...Array.from({length: Math.max(0, n - 1)}, (_, i) => ({key: `price:load-${i}|K${i}`, value: [{c: 1000 + i * 10, at}], updated_at: iso}))];
}

/** Το κλειδί όπως επικολλήθηκε, χωρίς κρυφούς χαρακτήρες (bracketed paste «ESC[200~», κενά, αλλαγές γραμμής). */
export function cleanKey(k){
  return String(k ?? '').replace(/\x1b\[[0-9;]*[~A-Za-z]/g, '').replace(/[^A-Za-z0-9_.-]/g, '');
}

async function hidden(question){
  if(process.env.LOAD_SECRET_KEY) return process.env.LOAD_SECRET_KEY.trim();
  const stdin = process.stdin;
  if(!stdin.isTTY) throw new Error('Δώσε το κλειδί από τερματικό ή στο LOAD_SECRET_KEY');
  process.stdout.write(question);
  stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
  return new Promise(resolve => {
    let s = '';
    const on = chunk => {
      for(const ch of chunk){
        if(ch === '\r' || ch === '\n'){ stdin.setRawMode(false); stdin.pause(); stdin.off('data', on); process.stdout.write('\n'); return resolve(s.trim()); }
        if(ch === '\u0003') process.exit(130);
        if(ch === '\u007f') s = s.slice(0, -1); else s += ch;
      }
    };
    stdin.on('data', on);
  });
}

async function main(){
  const args = process.argv.slice(2), opt = (k, d) => args.includes(k) ? +args[args.indexOf(k) + 1] : d;
  const N = opt('--users', 200), ROUNDS = opt('--rounds', 3), PER = opt('--quotes', 20), SETTINGS = opt('--settings', 10);
  const url = process.env.LOAD_URL || DEV_URL;
  assertDev(url);
  const secret = cleanKey(await hidden(`Μυστικό κλειδί του ergolav-dev (sb_secret_…, δεν εμφανίζεται): `));
  if(!/^sb_secret_/.test(secret) && !secret.startsWith('eyJ')) throw new Error('Περιμένω sb_secret_… του dev');
  const pub = process.env.LOAD_PUBLISHABLE_KEY || DEV_PUBLISHABLE;
  const run = crypto.randomBytes(3).toString('hex'), samples = [];
  const timed = async (op, f) => {
    const t = performance.now();
    let status = 0;
    try { const r = await f(); status = r.status; const ok = r.ok; const body = ok ? await r.json().catch(() => null) : await r.text().catch(() => '');
      samples.push({op, ms: performance.now() - t, ok, status: ok ? status : `${status} ${String(body).slice(0, 80).replace(/\s+/g, ' ')}`}); return ok ? body : null; }
    catch(e){ samples.push({op, ms: performance.now() - t, ok: false, status: `δίκτυο: ${e.cause?.code || e.name}`}); return null; }
  };
  const admin = {apikey: secret, 'Content-Type': 'application/json', ...(secret.startsWith('eyJ') && {Authorization: `Bearer ${secret}`})};
  // Έλεγχος του κλειδιού με ΕΝΑ αίτημα πριν από οτιδήποτε άλλο: λάθος κλειδί (π.χ. του prod) → σταματά αμέσως.
  const probe = await fetch(`${url}/auth/v1/admin/users?per_page=1`, {headers: admin}).catch(e => ({ok: false, status: e.cause?.code || 'δίκτυο'}));
  if(!probe.ok) throw new Error(`Το κλειδί δεν δουλεύει στο ergolav-dev (${probe.status}). Είναι το supabase-dev/… και όχι του prod; ` +
    `(μήκος ${secret.length}, αρχή «${secret.slice(0, 10)}»)`);
  const pool = async (items, size, f) => { const out = []; let i = 0; await Promise.all(Array.from({length: size}, async () => { while(i < items.length){ const k = i++; out[k] = await f(items[k], k); } })); return out; };
  const users = [];
  console.log(`Δοκιμή φόρτου ${run} στο ${url}: ${N} χρήστες × ${ROUNDS} γύροι × ${PER} προσφορές + ${SETTINGS} ρυθμίσεις`);
  const t0 = performance.now();
  try {
    // 1. Χρήστες δοκιμής (όχι μέρος της μέτρησης· 10 παράλληλα).
    await pool(Array.from({length: N}, (_, i) => i), 10, async i => {
      const email = `load-${run}-${i}@example.com`, password = crypto.randomBytes(12).toString('base64url') + 'A1';
      const r = await fetch(`${url}/auth/v1/admin/users`, {method: 'POST', headers: admin, body: JSON.stringify({email, password, email_confirm: true})});
      const j = await r.json().catch(() => ({}));
      if(r.ok && j.id) users.push({id: j.id, email, password}); else console.log(`  ✗ χρήστης ${i}: ${r.status} ${String(j.msg || j.message || '').slice(0, 80)}`);
    });
    console.log(`  ${users.length}/${N} χρήστες δοκιμής έτοιμοι (${Math.round(performance.now() - t0)} ms)`);
    // 2. Όλοι μαζί: σύνδεση με email/κωδικό (όπως η εφαρμογή).
    await Promise.all(users.map(async u => {
      const j = await timed('σύνδεση', () => fetch(`${url}/auth/v1/token?grant_type=password`, {method: 'POST', headers: {apikey: pub, 'Content-Type': 'application/json'}, body: JSON.stringify({email: u.email, password: u.password})}));
      u.token = j?.access_token; u.cursor = u.settingsCursor = '1970-01-01T00:00:00+00:00';
    }));
    const live = users.filter(u => u.token);
    console.log(`  σύνδεση: ${live.length}/${users.length}`);
    // 3. Γύροι συγχρονισμού, όλοι ταυτόχρονα: pull → push → pull.
    for(let r = 0; r < ROUNDS; r++){
      await Promise.all(live.map(async (u, k) => {
        const h = {apikey: pub, Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json'};
        const pull = () => timed('pull', () => fetch(`${url}/rest/v1/quotes?select=id,data,updated_at,deleted_at,synced_at&user_id=eq.${u.id}&synced_at=gte.${encodeURIComponent(u.cursor)}&order=synced_at.asc&limit=500`, {headers: h}));
        const got = await pull();
        if(got?.length) u.cursor = got.at(-1).synced_at;
        const now = Date.now();
        const rows = Array.from({length: PER}, (_, q) => ({id: crypto.randomUUID(), user_id: u.id, data: fakeQuote(r * PER + q + 1, now), updated_at: new Date(now).toISOString(), deleted_at: null}));
        await timed('push', () => fetch(`${url}/rest/v1/quotes?on_conflict=id`, {method: 'POST', headers: {...h, Prefer: 'resolution=merge-duplicates,return=minimal'}, body: JSON.stringify(rows)}));
        await pull();
        if(SETTINGS > 0){
          const sp = await timed('pull ρυθμίσεων', () => fetch(`${url}/rest/v1/user_settings?select=key,value,updated_at,synced_at&user_id=eq.${u.id}&synced_at=gte.${encodeURIComponent(u.settingsCursor)}&order=synced_at.asc&limit=500`, {headers: h}));
          if(sp?.length) u.settingsCursor = sp.at(-1).synced_at;
          const rows = fakeSettings(SETTINGS, now + r).map(x => ({user_id: u.id, ...x}));
          await timed('push ρυθμίσεων', () => fetch(`${url}/rest/v1/user_settings?on_conflict=user_id,key`, {method: 'POST', headers: {...h, Prefer: 'resolution=merge-duplicates,return=minimal'}, body: JSON.stringify(rows)}));
        }
        await timed('στοιχεία επιχείρησης', () => fetch(`${url}/rest/v1/profiles?select=business_name,specialty,phone,logo_path&id=eq.${u.id}`, {headers: h}));
      }));
      console.log(`  γύρος ${r + 1}/${ROUNDS} (${Math.round(performance.now() - t0)} ms)`);
    }
  } finally {
    // 4. Καθάρισμα: σβήνονται ΟΛΟΙ οι χρήστες δοκιμής (και οι προσφορές, ρυθμίσεις, στοιχεία τους: cascade).
    let gone = 0;
    await pool(users, 10, async u => { const r = await fetch(`${url}/auth/v1/admin/users/${u.id}`, {method: 'DELETE', headers: admin}).catch(() => null); if(r?.ok) gone++; });
    console.log(`  καθάρισμα: ${gone}/${users.length} χρήστες δοκιμής σβήστηκαν`);
  }
  const sum = summarize(samples), total = samples.length, failed = samples.filter(x => !x.ok).length;
  console.log('\n| Αίτημα | Πλήθος | Σφάλματα | p50 | p95 | p99 | max |\n|---|---|---|---|---|---|---|');
  for(const [op, s] of Object.entries(sum)) console.log(`| ${op} | ${s.n} | ${Object.entries(s.errors).map(([k, v]) => `${v}× ${k}`).join(', ') || 0} | ${Math.round(s.p50 ?? 0)} | ${Math.round(s.p95 ?? 0)} | ${Math.round(s.p99 ?? 0)} | ${Math.round(s.max ?? 0)} |`);
  const syncP95 = percentile(samples.filter(x => x.ok && x.op !== 'σύνδεση').map(x => x.ms), 95);
  const pass = syncP95 != null && syncP95 < TARGET_P95_MS && failed / Math.max(1, total) < 0.01;
  console.log(`\nΣυγχρονισμός p95: ${Math.round(syncP95 ?? 0)} ms (στόχος < ${TARGET_P95_MS})· σφάλματα: ${failed}/${total} → ${pass ? '✓' : '✗'}`);
  process.exitCode = pass ? 0 : 1;
}

if(import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e.message); process.exit(1); });
