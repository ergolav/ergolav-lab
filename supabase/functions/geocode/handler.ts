// Edge Function «geocode»: αναζήτηση διεύθυνσης για την καρτέλα πελάτη και τον χάρτη (MAP_ENABLED).
// - Μόνο συνδεδεμένος χρήστης (JWT, επαλήθευση από τον auth server του Supabase). Όριο ανά χρήστη (geocode_take).
// - Πάροχος: Geoapify Address Autocomplete (δεδομένα OpenStreetMap, επιτρέπει ρητά αναζήτηση την ώρα που γράφει).
//   ΟΧΙ το δημόσιο Nominatim (οι όροι του απαγορεύουν autocomplete). Το κλειδί ΜΟΝΟ στα secrets της function
//   (GEOAPIFY_API_KEY), ποτέ στην εφαρμογή ή στο git.
// - Στον πάροχο φεύγει ΜΟΝΟ το κείμενο της διεύθυνσης και, προαιρετικά, ένα στρογγυλεμένο κέντρο (~1 χλμ.). Ποτέ όνομα,
//   τηλέφωνο, σημειώσεις πρόσβασης ή user id. Cache στη βάση (geocode_cache) χωρίς user_id, με λήξη 30 ημερών.
// - Κανένα log ή μήνυμα λάθους δεν περιέχει αναζήτηση, διεύθυνση, συντεταγμένες, email ή token: μόνο κωδικούς.
import { variants, cleanBias, cacheKey, fromProvider, dedupe, type Bias, type Result } from './address.ts';

export const ALLOWED_ORIGINS = [
  'https://aggelosemiris.github.io',
  'https://ergolav.github.io',
  'https://ergolav.app',
  'http://localhost:8087',
  'http://127.0.0.1:8087',
];
export const PER_DAY = 300;          // αναζητήσεις ανά χρήστη τη μέρα (ώρα Ελλάδας)
export const PER_MINUTE = 40;        // και ανά λεπτό (με 400 ms καθυστέρηση στο πληκτρολόγημα, άνετο)
export const CACHE_DAYS = 30, EMPTY_CACHE_DAYS = 1;      // «δεν βρέθηκε»: ξαναρωτάμε την επόμενη μέρα
export const TIMEOUT_MS = 6000;      // συνολικά για μία αναζήτηση: μετά, η εφαρμογή συνεχίζει χωρίς προτάσεις
export const MIN_CHARS = 3, MAX_CHARS = 200, LIMIT = 5;
export const PROVIDER_URL = 'https://api.geoapify.com/v1/geocode/autocomplete';
// Ταυτότητα προς τον πάροχο (κανένα στοιχείο χρήστη).
export const USER_AGENT = 'ergolav-geocode/1.0 (+https://ergolav.app)';

type Admin = {
  auth: { getUser(jwt: string): Promise<{ data: { user: { id: string } | null }; error: unknown }> };
  rpc(fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
  from(table: string): any;
};
export type Deps = { admin: Admin; fetch: typeof fetch; apiKey: string; now?: () => number; allowed?: string[]; timeoutMs?: number };

export function corsHeaders(origin: string | null, allowed: string[] = ALLOWED_ORIGINS): Record<string, string> {
  const h: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
const json = (status: number, body: unknown, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** Η διεύθυνση του παρόχου για μία παραλλαγή (μόνο Ελλάδα, ελληνικά, έως 5, προτίμηση κοντά στο κέντρο). */
export function providerUrl(text: string, bias: Bias | null, apiKey: string): string {
  const p = new URLSearchParams({ text, filter: 'countrycode:gr', lang: 'el', limit: String(LIMIT), format: 'json', apiKey });
  if (bias) p.set('bias', `proximity:${bias.lng},${bias.lat}`);
  return `${PROVIDER_URL}?${p}`;
}

async function search(text: string, bias: Bias | null, deps: Deps): Promise<{ results: Result[]; approx: boolean }> {
  const list = variants(text), signal = AbortSignal.timeout(deps.timeoutMs ?? TIMEOUT_MS);
  for (let i = 0; i < list.length; i++) {
    // Δικοί μας κωδικοί: το μήνυμα του δικτύου μπορεί να γράφει όλο το URL.
    const failed = () => { throw new Error(signal.aborted ? 'provider_timeout' : 'provider_down'); };
    const res: Response = await deps.fetch(providerUrl(list[i], bias, deps.apiKey), { signal, headers: { Accept: 'application/json', 'User-Agent': USER_AGENT } }).catch(failed);
    if (!res.ok) throw new Error(`provider_${res.status}`);
    const body = await res.json().catch(() => signal.aborted ? failed() : null);
    if (!Array.isArray(body?.results)) throw new Error('provider_bad');      // χαλασμένη απάντηση: όχι «δεν βρέθηκε», και όχι στην cache
    const rows = body.results;
    const results = dedupe(rows.map((r: Record<string, unknown>) => fromProvider(r)), LIMIT);
    // «approx»: βρέθηκε μόνο χωρίς αριθμό ή μόνο η περιοχή — η εφαρμογή το δείχνει και δεν το κάνει ποτέ 'confirmed' μόνο του.
    if (results.length) return { results, approx: i > 0 };
  }
  return { results: [], approx: false };
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  const now = deps.now ?? Date.now;
  const cors = corsHeaders(req.headers.get('Origin'), deps.allowed);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' }, cors);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return json(401, { error: 'not_signed_in' }, cors);
  const { data, error } = await deps.admin.auth.getUser(jwt);
  const uid = data?.user?.id;
  // Ο έλεγχος λογαριασμού δεν απαντά: δεν λέμε «συνδέσου» σε κάποιον που είναι συνδεδεμένος.
  const e = error as { status?: number; name?: string } | null;
  if (e && (e.name === 'AuthRetryableFetchError' || !e.status || e.status >= 500)) return json(503, { error: 'auth_unavailable' }, cors);
  if (error || !uid) return json(401, { error: 'not_signed_in' }, cors);

  const body = await req.json().catch(() => null);
  const q = typeof body?.q === 'string' ? body.q.replace(/\s+/g, ' ').trim() : '';
  if (q.length < MIN_CHARS || q.length > MAX_CHARS) return json(400, { error: 'bad_query' }, cors);
  const bias = cleanBias(body?.bias);
  if (!deps.apiKey) return json(503, { error: 'not_configured' }, cors);

  try {
    const { data: ok, error: limitError } = await deps.admin.rpc('geocode_take', { p_user: uid, p_per_day: PER_DAY, p_per_minute: PER_MINUTE });
    if (limitError) throw new Error('limit_failed');
    if (ok !== true) return json(429, { error: 'too_many' }, cors);

    const key = cacheKey(q, bias), nowIso = new Date(now()).toISOString();
    const { data: hit } = await deps.admin.from('geocode_cache').select('results').eq('key', key).gt('expires_at', nowIso).maybeSingle();
    if (hit && Array.isArray(hit.results)) return json(200, { results: hit.results.slice(0, LIMIT), approx: false, cached: true }, cors);

    const out = await search(q, bias, deps);
    if (!out.approx) {
      const expires = new Date(now() + (out.results.length ? CACHE_DAYS : EMPTY_CACHE_DAYS) * 86400e3).toISOString();
      await deps.admin.from('geocode_cache').upsert({ key, results: out.results, created_at: nowIso, expires_at: expires }, { onConflict: 'key' });
    }
    return json(200, { results: out.results, approx: out.approx, cached: false }, cors);
  } catch (e) {
    // Μόνο ο κωδικός του βήματος· ποτέ η αναζήτηση ή στοιχεία χρήστη.
    console.error('geocode:', e instanceof Error ? e.message.replace(/[^a-z0-9_]/gi, '').slice(0, 40) : 'failed');
    return json(502, { error: 'geocode_failed' }, cors);
  }
}
