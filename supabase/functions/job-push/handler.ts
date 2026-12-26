// Edge Function «job-push»: ειδοποιήσεις στο κινητό για τα αιτήματα (REQUEST_PUSH_ENABLED, REQUEST_UPDATES_ENABLED).
// - {}              → {key}: το δημόσιο κλειδί, για να γραφτεί η συσκευή. Έτσι dev και prod έχουν πάντα το δικό τους.
// - {request: <id>} → νέο αίτημα, στους τεχνικούς της ειδικότητας. Την καλεί η συσκευή του πελάτη μόλις καταχωρηθεί.
// - {reply: <id απάντησης>} → απάντησε τεχνικός, στον πελάτη. {pick: <id αιτήματος>} → διάλεξε τεχνικό, μόνο σε αυτόν.
//   {quote: <id αιτήματος>} → έστειλε ή άλλαξε προσφορά, στον πελάτη. {won: <id αιτήματος>} → ο πελάτης την αποδέχτηκε, στον τεχνικό
//   που την έστειλε. Την καλεί κάθε φορά η συσκευή εκείνου που το έκανε.
// - Το ποιος, σε ποιους και μία φορά το αποφασίζει η βάση (job_push_take, job_note_take), όχι όποιος καλεί: λάθος, ξένο ή παλιό id
//   δεν στέλνει τίποτα και δεν λέει γιατί.
// - Μόνο συνδεδεμένος χρήστης (JWT, επαλήθευση από τον auth server του Supabase).
// - Κανένα log ή μήνυμα λάθους δεν περιέχει διεύθυνση συσκευής, κλειδί, αίτημα ή χρήστη: μόνο πλήθη και κωδικούς.
import { corsHeaders } from '../delete-account/handler.ts';
import { encrypt, type Vapid } from './webpush.ts';

type Device = { id: string; endpoint: string; p256dh: string; auth: string };
type About = { trade: string; job: string; area: string; when: string };
/** Τι απαντά η βάση: το αίτημα (job_push_take) ή η προσωπική ειδοποίηση (job_note_take), και σε ποιες συσκευές. */
type Taken = { request?: About & { id: string }; note?: About & { id: string; kind: string; request: string; again?: boolean }; devices: Device[] };
/** Τι στέλνεται, και πώς λέμε στη βάση ότι τελείωσε. topic: δύο φορές το ίδιο πριν ανοίξει το κινητό = μένει ένα μήνυμα. */
type Job = { message: Record<string, unknown>; topic: string; devices: Device[]; done: [string, Record<string, unknown>]; kind?: string };
type Admin = {
  auth: { getUser(jwt: string): Promise<{ data: { user: { id: string } | null }; error: unknown }> };
  rpc(fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
};
export type Deps = {
  admin: Admin; fetch: typeof fetch; vapid: Vapid | null; now?: () => number; allowed?: string[];
  wait?: (ms: number) => Promise<unknown>;
  waitUntil?: (work: Promise<unknown>) => void;      // Supabase: συνέχισε κι αν ο πελάτης έκλεισε τη σελίδα
};

// Όπως στη βάση (job_push_ok). Δεύτερος έλεγχος εδώ, γιατί εδώ γίνεται η κλήση.
export const SERVICES = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)\/[A-Za-z0-9/_.:=?&%~+-]+$/;
export const TTL_S = 86400;            // κλειστό κινητό: η υπηρεσία το κρατά έως μία μέρα
export const AT_ONCE = 20, TIMEOUT_MS = 8000, RETRY_MS = 1000, TOTAL_MS = 90000;      // μετά από 90″ δεν ξεκινά άλλη αποστολή
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const KINDS = ['request', 'reply', 'pick', 'quote', 'won'];

const json = (status: number, body: unknown, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** Ρωτά τη βάση τι να σταλεί και σε ποιες συσκευές. null = τίποτα. */
async function take(kind: string, id: string, uid: string, admin: Admin): Promise<Job | null> {
  const { data, error } = kind === 'request' ? await admin.rpc('job_push_take', { p_user: uid, p_request: id })
    : await admin.rpc('job_note_take', { p_user: uid, p_kind: kind, p_id: id });
  if (error) throw new Error('take_failed');
  if (!data) return null;
  const { request, note, devices } = data as Taken;
  // Μόνο αυτά τα πεδία, ό,τι άλλο κι αν δώσει η βάση, και κομμένα: το μήνυμα χωρά πάντα.
  const about = (x: About) => ({ trade: x.trade.slice(0, 60), job: x.job.slice(0, 120), area: x.area.slice(0, 80), when: x.when.slice(0, 60) });
  if (request) return { message: { id: request.id, ...about(request) }, topic: request.id, devices, done: ['job_push_done', { p_request: request.id }] };
  const n = note!;
  return {
    kind: n.kind, message: { kind: n.kind, id: n.request, note: n.id, ...about(n), ...(n.again === true && { again: true }) },
    topic: n.kind === 'reply' ? n.id : n.request,      // κάθε απάντηση χωριστά· προσφορά που άλλαξε παίρνει τη θέση της παλιάς, και το «αποδέχτηκε» του «σε διάλεξε»
    devices, done: ['job_note_done', { p_note: n.id }],
  };
}

/** Μία συσκευή. 'ok' = το πήρε η υπηρεσία, 'gone' = η συσκευή δεν υπάρχει πια, αλλιώς ο κωδικός της αποτυχίας. */
async function send(d: Device, job: Job, deps: Deps): Promise<string> {
  if (!SERVICES.test(d.endpoint)) return 'bad_endpoint';
  let body: Uint8Array;
  try { body = await encrypt(JSON.stringify(job.message), d.p256dh, d.auth); } catch { return 'gone'; }      // άχρηστο κλειδί: δεν θα λάβει ποτέ
  const headers = {
    Authorization: await deps.vapid!.header(new URL(d.endpoint).origin, (deps.now ?? Date.now)()),
    'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
    TTL: String(TTL_S), Urgency: 'high',
    Topic: job.topic.replaceAll('-', ''),
  };
  for (let again = false; ; again = true) {
    let code = 'network';
    try {
      const res = await deps.fetch(d.endpoint, { method: 'POST', headers, body: body as BodyInit, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
      await res.body?.cancel().catch(() => {});
      if (res.status >= 200 && res.status < 300) return 'ok';
      if (res.status === 404 || res.status === 410) return 'gone';
      code = String(res.status);
    } catch { /* δίκτυο ή χρόνος */ }
    // Μία δεύτερη προσπάθεια, μόνο όταν το πρόβλημα είναι περαστικό.
    if (again || !(code === 'network' || code === '429' || code >= '500')) return code;
    await (deps.wait ?? (ms => new Promise(r => setTimeout(r, ms))))(RETRY_MS);
  }
}

async function deliver(job: Job, deps: Deps): Promise<void> {
  const now = deps.now ?? Date.now, end = now() + TOTAL_MS, queue = [...job.devices], gone: string[] = [], count: Record<string, number> = {};
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
    for (let d; (d = queue.shift());) {
      const r = now() > end ? 'late' : await send(d, job, deps).catch(() => 'failed');
      if (r === 'gone') gone.push(d.id);
      count[r] = (count[r] ?? 0) + 1;
    }
  }));
  const { error } = await deps.admin.rpc(job.done[0], { ...job.done[1], p_gone: gone });
  console.log(JSON.stringify({ event: 'job-push', ...(job.kind && { kind: job.kind }), devices: job.devices.length, ...count, ...(error ? { done: 'failed' } : {}) }));
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), deps.allowed);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' }, cors);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return json(401, { error: 'not_signed_in' }, cors);
  const { data, error } = await deps.admin.auth.getUser(jwt);
  const uid = data?.user?.id;
  // Ο έλεγχος λογαριασμού δεν απαντά: όχι «συνδέσου», η εφαρμογή ξαναδοκιμάζει.
  const e = error as { status?: number; name?: string } | null;
  if (e && (e.name === 'AuthRetryableFetchError' || !e.status || e.status >= 500)) return json(503, { error: 'auth_unavailable' }, cors);
  if (error || !uid) return json(401, { error: 'not_signed_in' }, cors);

  const body = await req.json().catch(() => null);
  const asked = body && typeof body === 'object' ? KINDS.filter(k => body[k] !== undefined) : null, id = asked?.length ? body[asked[0]] : null;
  if (!asked || asked.length > 1 || (asked.length && (typeof id !== 'string' || !UUID.test(id)))) return json(400, { error: 'bad_request' }, cors);
  if (!deps.vapid) return json(503, { error: 'not_configured' }, cors);
  if (!asked.length) return json(200, { key: deps.vapid.publicKey }, cors);

  try {
    const job = await take(asked[0], id, uid, deps.admin);
    if (job) {
      const work = deliver(job, deps);
      deps.waitUntil?.(work);
      await work;
    }
    return json(200, { ok: true }, cors);      // όχι σε πόσους πήγε, ούτε αν πήγε
  } catch (err) {
    console.error('job-push:', err instanceof Error && err.message === 'take_failed' ? 'take_failed' : 'failed');
    return json(502, { error: 'push_failed' }, cors);
  }
}
