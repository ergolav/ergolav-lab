// Edge Function «job-push»: ειδοποίηση στα κινητά των τεχνικών όταν μπαίνει νέο αίτημα στην ειδικότητά τους (REQUEST_PUSH_ENABLED).
// - {}              → {key}: το δημόσιο κλειδί, για να γραφτεί η συσκευή. Έτσι dev και prod έχουν πάντα το δικό τους.
// - {request: <id>} → στέλνει. Την καλεί η συσκευή του πελάτη μόλις καταχωρηθεί το αίτημά του. Το ποιος, σε ποιους και μία φορά το
//   αποφασίζει η βάση (job_push_take), όχι όποιος καλεί: λάθος, ξένο ή παλιό id δεν στέλνει τίποτα και δεν λέει γιατί.
// - Μόνο συνδεδεμένος χρήστης (JWT, επαλήθευση από τον auth server του Supabase).
// - Κανένα log ή μήνυμα λάθους δεν περιέχει διεύθυνση συσκευής, κλειδί, αίτημα ή χρήστη: μόνο πλήθη και κωδικούς.
import { corsHeaders } from '../delete-account/handler.ts';
import { encrypt, type Vapid } from './webpush.ts';

type Device = { id: string; endpoint: string; p256dh: string; auth: string };
type Job = { request: { id: string; trade: string; job: string; area: string; when: string }; devices: Device[] };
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

const json = (status: number, body: unknown, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** Μία συσκευή. 'ok' = το πήρε η υπηρεσία, 'gone' = η συσκευή δεν υπάρχει πια, αλλιώς ο κωδικός της αποτυχίας. */
async function send(d: Device, job: Job['request'], deps: Deps): Promise<string> {
  if (!SERVICES.test(d.endpoint)) return 'bad_endpoint';
  // Μόνο αυτά τα πέντε, και κομμένα: το μήνυμα χωρά πάντα.
  const message = JSON.stringify({ id: job.id, trade: job.trade.slice(0, 60), job: job.job.slice(0, 120), area: job.area.slice(0, 80), when: job.when.slice(0, 60) });
  let body: Uint8Array;
  try { body = await encrypt(message, d.p256dh, d.auth); } catch { return 'gone'; }      // άχρηστο κλειδί: δεν θα λάβει ποτέ
  const headers = {
    Authorization: await deps.vapid!.header(new URL(d.endpoint).origin, (deps.now ?? Date.now)()),
    'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
    TTL: String(TTL_S), Urgency: 'high',
    Topic: job.id.replaceAll('-', ''),      // ίδιο αίτημα δύο φορές πριν ανοίξει το κινητό: μένει ένα μήνυμα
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
      const r = now() > end ? 'late' : await send(d, job.request, deps).catch(() => 'failed');
      if (r === 'gone') gone.push(d.id);
      count[r] = (count[r] ?? 0) + 1;
    }
  }));
  const { error } = await deps.admin.rpc('job_push_done', { p_request: job.request.id, p_gone: gone });
  console.log(JSON.stringify({ event: 'job-push', devices: job.devices.length, ...count, ...(error ? { done: 'failed' } : {}) }));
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
  if (!body || typeof body !== 'object' || (body.request !== undefined && (typeof body.request !== 'string' || !UUID.test(body.request)))) return json(400, { error: 'bad_request' }, cors);
  if (!deps.vapid) return json(503, { error: 'not_configured' }, cors);
  if (body.request === undefined) return json(200, { key: deps.vapid.publicKey }, cors);

  try {
    const { data: job, error: takeError } = await deps.admin.rpc('job_push_take', { p_user: uid, p_request: body.request });
    if (takeError) throw new Error('take_failed');
    if (job) {
      const work = deliver(job as Job, deps);
      deps.waitUntil?.(work);
      await work;
    }
    return json(200, { ok: true }, cors);      // όχι σε πόσους πήγε, ούτε αν πήγε
  } catch (err) {
    console.error('job-push:', err instanceof Error && err.message === 'take_failed' ? 'take_failed' : 'failed');
    return json(502, { error: 'push_failed' }, cors);
  }
}
