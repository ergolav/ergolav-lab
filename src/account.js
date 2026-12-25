// Λογαριασμός (Supabase): σύνδεση με Google ή με email και κωδικό πρόσβασης (επιβεβαίωση email και επαναφορά κωδικού
// με κωδικό 6 ψηφίων), αποσύνδεση, διαγραφή, μεταφορά προφίλ.
// Χωρίς DOM: η οθόνη είναι στο account-ui.js. Ο client του Supabase δίνεται απ' έξω (στα τεστ, ψεύτικος).
//
// Κανόνες:
// - Σύνδεση/αποσύνδεση ΔΕΝ σβήνουν ποτέ προσφορές, ημερολόγιο, τιμές ή τον αριθμό προσφοράς (ergolav.quoteNo).
// - Πριν γραφτεί στη συσκευή προφίλ από τον λογαριασμό: αντίγραφο ασφαλείας (profile.js · backupProfile).
// - Κανένα μήνυμα ή log δεν περιέχει email, τηλέφωνο, όνομα ή token: τα λάθη γίνονται σταθερά ελληνικά μηνύματα.
// Ρυθμίσεις ως namespace: αν λείπουν (π.χ. παλιό ή δοκιμαστικό config.js), ο λογαριασμός μένει κλειστός —
// ποτέ σφάλμα φόρτωσης που θα σταματούσε όλη την εφαρμογή.
import * as CONFIG from './config.js';
import { loadProfile, saveProfile, getLogo, backupProfile } from './profile.js';
import { online as netOnline, onNet } from './net.js';

export const LIB_URL = 'vendor/supabase-2.118.0.js';
export const BUCKET = 'logos';
// Λήξη του κωδικού email: ίδια με το «Email OTP Expiration» του Supabase (docs/AUTH_SETUP.md: 600 δευτ.).
export const OTP_TTL_S = 600;
export const PENDING = 'ergolav.account.pendingUpload';   // στοιχεία που άλλαξαν χωρίς ίντερνετ: ανεβαίνουν μετά
// Ο λογαριασμός (id) για τον οποίο η συσκευή έχει ήδη ταιριάξει τα στοιχεία επιχείρησης (μετά την πρώτη σύνδεση ή την
// ερώτηση «Σε αυτή τη συσκευή / Στον λογαριασμό σου»). Μόνο τότε κατεβαίνουν αλλαγές άλλων συσκευών χωρίς ερώτηση.
export const PROFILE_SYNCED = 'ergolav.account.profileSynced';
// Ζητήθηκε διαγραφή και δεν ξέρουμε ακόμα αν έγινε: {id, at, wipe, ended}. Μπαίνει ΠΡΙΝ ζητηθεί, φεύγει με τη βέβαιη απάντηση: έτσι ο έλεγχος
// γίνεται και αν κοπεί η σύνδεση ή κλείσει η εφαρμογή (settleDelete). ended: η function απάντησε με σφάλμα, άρα δεν σβήνει ακόμα.
export const DELETING = 'ergolav.account.deleting';
// run: τόσο μπορεί να σβήνει ακόμα ο server αφού κοπεί η σύνδεση, άρα ως τότε «ο λογαριασμός υπάρχει» δεν σημαίνει «δεν σβήστηκε».
// ask, retry: πότε ξαναρωτάμε, μέχρι τότε και μετά.
export const DELETE_MS = {run: 30000, ask: 3000, retry: 20000};
// Παράμετροι που αφήνει η σύνδεση Google στη διεύθυνση (PKCE): σβήνονται μόλις διαβαστούν.
const AUTH_PARAMS = ['code', 'state', 'error', 'error_code', 'error_description'];
// Έφυγε για το Google από το /max/: {at, play}. Η επιστροφή έρχεται σε σκέτη διεύθυνση, και όχι πάντα εκεί που ήταν: ίσως σε άλλο παράθυρο
// (το εικονίδιο του κινητού), ίσως στο /app/ (η βασική διεύθυνση της Supabase, αν στη λίστα της λείπει το /max/). Μία χρήση, έως FROM_MS.
export const FROM = 'ergolav.account.from', FROM_MS = 30 * 60e3;

export const MSG = {
  offline: 'Δεν υπάρχει σύνδεση στο ίντερνετ. Η εφαρμογή δουλεύει κανονικά· δοκίμασε τη σύνδεση στον λογαριασμό αργότερα.',
  wrong: 'Λάθος κωδικός. Έλεγξε τα 6 ψηφία στο email και ξαναδοκίμασε.',
  expired: 'Ο κωδικός έληξε. Πάτα «Στείλε ξανά» για νέο κωδικό.',
  tooMany: 'Πολλές προσπάθειες. Περίμενε λίγα λεπτά και ξαναδοκίμασε.',
  // Το ενσωματωμένο email του Supabase στέλνει ελάχιστα email την ώρα: το Google δεν έχει αυτό το όριο.
  tooManySends: 'Πολλές αποστολές αυτή τη στιγμή. Συνέχισε με Google ή δοκίμασε σε λίγο.',
  captcha: 'Ο έλεγχος ασφαλείας δεν ολοκληρώθηκε. Ξαναδοκίμασε ή συνέχισε με Google.',
  captchaLoad: 'Ο έλεγχος ασφαλείας δεν φόρτωσε. Συνέχισε με Google ή δοκίμασε ξανά σε λίγο.',
  badEmail: 'Το email δεν φαίνεται σωστό. Έλεγξέ το (π.χ. onoma@gmail.com).',
  badCode: 'Ο κωδικός έχει 6 ψηφία.',
  google: 'Η σύνδεση με Google δεν ολοκληρώθηκε. Ξαναδοκίμασε.',
  session: 'Η σύνδεση έληξε. Συνδέσου ξανά και ξαναδοκίμασε.',
  noBackup: 'Η συσκευή δεν έχει χώρο για αντίγραφο ασφαλείας· τα στοιχεία της δεν άλλαξαν.',
  notConfigured: 'Ο λογαριασμός δεν έχει ρυθμιστεί ακόμα.',
  generic: 'Κάτι πήγε στραβά. Ξαναδοκίμασε σε λίγο.',
  // ── email + κωδικός πρόσβασης ──
  // Ποτέ «λάθος email» ή «λάθος κωδικός» χωριστά: δεν λέμε σε κανέναν αν ένα email έχει λογαριασμό.
  badLogin: 'Λάθος email ή κωδικός. Αν έφτιαξες τον λογαριασμό με Google, πάτα «Συνέχεια με Google» ή «Ξέχασα τον κωδικό» για να ορίσεις κωδικό.',
  exists: 'Αυτό το email έχει ήδη λογαριασμό. Πάτα «Σύνδεση». Αν τον έφτιαξες με Google, πάτα «Συνέχεια με Google» ή «Ξέχασα τον κωδικό» για να ορίσεις κωδικό.',
  weak: 'Ο κωδικός θέλει τουλάχιστον 8 χαρακτήρες, με τουλάχιστον 1 λατινικό γράμμα (a–z) και 1 αριθμό (0–9).',
  latin: 'Τα ελληνικά γράμματα δεν μετράνε· βάλε κι ένα λατινικό (a–z).',
  mismatch: 'Οι δύο κωδικοί δεν είναι ίδιοι.',
  samePassword: 'Ο νέος κωδικός είναι ίδιος με τον παλιό.',
  wrongCurrent: 'Ο τωρινός κωδικός δεν είναι σωστός.',
  notConfirmed: 'Το email δεν έχει επιβεβαιωθεί ακόμα. Πάτα «Στείλε κωδικό επιβεβαίωσης».',
  noPassword: 'Γράψε τον κωδικό σου.',
  terms: 'Για να φτιάξεις λογαριασμό, αποδέξου τους Όρους και το Απόρρητο.',
  reauth: 'Για ασφάλεια, επιβεβαίωσε ξανά ότι είσαι εσύ (κωδικός ή Google) και ξαναδοκίμασε.',
  sameEmail: 'Αυτό είναι ήδη το email του λογαριασμού σου.',
  needCurrent: 'Γράψε τον τωρινό κωδικό σου.',
  relogin: 'Η σύνδεση έληξε. Συνδέσου ξανά για να συνεχίσεις — ό,τι έγραφες δεν χάθηκε.',
  // «Αποσύνδεση από όλες τις συσκευές» που δεν την επιβεβαίωσε ο server: τι ισχύει εδώ, τι για τις άλλες, και τι κάνει.
  allFailed: 'Η αποσύνδεση δεν ολοκληρώθηκε. Αυτή η συσκευή είναι ακόμα συνδεδεμένη, και μπορεί να είναι και οι άλλες. Ξαναδοκίμασε σε λίγο.',
  onlyHere: 'Αποσυνδέθηκες μόνο από αυτή τη συσκευή. Οι άλλες μπορεί να είναι ακόμα συνδεδεμένες: συνδέσου ξανά και πάτα πάλι «Αποσύνδεση από όλες τις συσκευές».',
  // Διαγραφή λογαριασμού χωρίς απάντηση: ούτε «έγινε» ούτε «δεν έγινε» πριν το πει ο server.
  delUnknown: 'Δεν ήρθε απάντηση, και δεν ξέρουμε ακόμα αν διαγράφηκε ο λογαριασμός. Θα το ελέγξουμε μόλις υπάρξει σήμα και θα σου πούμε.',
  delWipes: 'Αν διαγράφηκε, θα σβηστούν και τα δεδομένα αυτής της συσκευής, όπως ζήτησες.',
  delFailed: 'Η διαγραφή δεν ολοκληρώθηκε. Ο λογαριασμός υπάρχει ακόμα, αλλά κάποια στοιχεία του μπορεί να σβήστηκαν. Ξαναδοκίμασε σε λίγο.',
  delMaybe: 'Ζήτησες διαγραφή του λογαριασμού και δεν ήρθε ποτέ απάντηση. Μάλλον διαγράφηκε: αν δεν μπορείς να συνδεθείς, δεν υπάρχει πια. Οι προσφορές σου έμειναν σε αυτή τη συσκευή.',
};
/** Μετά από 5 λάθος κωδικούς: αναμονή (30″, 60″, … έως 5′) — ποτέ κλείδωμα για πάντα. */
export const throttleText = sec => `Πολλές λάθος προσπάθειες. Ξαναδοκίμασε σε ${sec >= 60 ? `${Math.ceil(sec / 60)}′` : `${sec}″`}.`;
export const THROTTLE_AFTER = 5, THROTTLE_BASE_S = 30, THROTTLE_MAX_S = 300;

// ── Κανόνες κωδικού: ΙΔΙΟΙ με του Supabase (password_min_length 8, γράμματα και αριθμοί) ──
export const PASSWORD_MIN = 8;
export const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());
/** {rules: {len, letter, digit, match}, ok, strength: 'weak' | 'good' | 'strong'} */
export function passwordCheck(pw = '', repeat = null){
  const rules = {len: pw.length >= PASSWORD_MIN, letter: /[A-Za-z]/.test(pw), digit: /\d/.test(pw)};
  if(repeat !== null) rules.match = pw.length > 0 && pw === repeat;
  const base = rules.len && rules.letter && rules.digit;
  const extra = [pw.length >= 12, /[a-z]/.test(pw) && /[A-Z]/.test(pw), /[^A-Za-z0-9]/.test(pw)].filter(Boolean).length;
  const strength = !base ? 'weak' : extra >= 2 ? 'strong' : 'good';
  return {rules, ok: Object.values(rules).every(Boolean), strength};
}

/** Ελληνικά γράμματα χωρίς κανένα λατινικό: ο κανόνας «γράμμα» δεν περνά (το Supabase μετρά μόνο a–z)· η οθόνη
 * το λέει ρητά (MSG.latin), αλλιώς ο τεχνίτης βλέπει γράμματα στον κωδικό του και δεν καταλαβαίνει γιατί δεν περνά. */
export const needsLatin = (pw = '') => /\p{Script=Greek}/u.test(pw) && !/[A-Za-z]/.test(pw);

export const configured = (c = CONFIG) =>
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c.SUPABASE_URL || '') && !!c.SUPABASE_ANON_KEY && c.SUPABASE_ANON_KEY !== 'your-anon-key';

// Σήμα: ο browser (navigator.onLine) ΚΑΙ ό,τι έμαθε το net.js από αιτήματα που απέτυχαν.
const isOnline = win => !(win?.navigator && win.navigator.onLine === false) && netOnline();
// Χωρίς απάντηση σε τόσο χρόνο (κακό σήμα): μήνυμα «χωρίς ίντερνετ» αντί για κουμπί που περιμένει για πάντα.
export const TIMEOUT_MS = 15000;
function timeout(p, ms = TIMEOUT_MS){
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new TypeError('timeout')), ms); })]).finally(() => clearTimeout(t));
}

/** Σφάλμα του Supabase → ένα από τα MSG. Ποτέ το κείμενο του σφάλματος (μπορεί να περιέχει το email). */
export function errorText(err, {sentAt = 0, now = Date.now(), online = true, send = false} = {}){
  if(!err) return '';
  const code = String(err.code || err.error_code || ''), status = Number(err.status || err.context?.status || 0);
  const name = String(err.name || ''), text = String(err.message || '');
  if(!online || name === 'AuthRetryableFetchError' || name === 'FunctionsFetchError' || err instanceof TypeError
    || /failed to fetch|networkerror|load failed/i.test(text)) return MSG.offline;
  if(/captcha/.test(code) || /captcha/i.test(text)) return MSG.captcha;
  if(code === 'invalid_credentials' || /invalid login credentials/i.test(text)) return MSG.badLogin;
  if(code === 'email_not_confirmed' || /email not confirmed/i.test(text)) return MSG.notConfirmed;
  if(/user_already_exists|email_exists|identity_already_exists/.test(code) || /already registered/i.test(text)) return MSG.exists;
  if(code === 'weak_password' || err.name === 'AuthWeakPasswordError') return MSG.weak;
  if(code === 'same_password') return MSG.samePassword;
  if(code === 'current_password_required') return MSG.needCurrent;
  if(/current_password|invalid_current_password/.test(code) || /current password/i.test(text)) return MSG.wrongCurrent;
  if(code === 'reauthentication_needed' || code === 'reauth_required' || /reauthenticat/i.test(text)) return MSG.reauth;
  if(/over_email_send_rate_limit/.test(code) || (send && (status === 429 || /rate_limit|too_many/.test(code)))) return MSG.tooManySends;
  if(status === 429 || /rate_limit|too_many/.test(code)) return MSG.tooMany;
  if(code === 'otp_expired' || /token has expired or is invalid|invalid otp|otp has expired/i.test(text))
    return sentAt && now - sentAt > OTP_TTL_S * 1000 ? MSG.expired : MSG.wrong;
  if(/email_address_invalid|validation_failed/.test(code) || /invalid.*email|email.*invalid/i.test(text)) return MSG.badEmail;
  // AuthSessionMissingError: έτσι δίνει η βιβλιοθήκη το session_not_found του server, χωρίς κωδικό.
  if(status === 401 || name === 'AuthSessionMissingError' || /session_not_found|bad_jwt|no_authorization/.test(code)) return MSG.session;
  return MSG.generic;
}

/** Ό,τι χρειάζεται η οθόνη από τον χρήστη: id, email, όνομα για την κεφαλίδα, τρόπος σύνδεσης. */
export function summarize(u){
  if(!u?.id) return null;
  const meta = u.user_metadata || {};
  const full = String(meta.full_name || meta.name || meta.given_name || '').trim();
  const name = (full.split(/\s+/)[0] || String(u.email || '').split('@')[0] || 'Λογαριασμός').slice(0, 16);
  const providers = [...new Set([...(u.identities || []).map(i => i.provider), ...(u.app_metadata?.providers || [])].filter(Boolean))];
  return {id: u.id, email: u.email || '', name, provider: u.app_metadata?.provider || 'email',
    providers: providers.length ? providers : [u.app_metadata?.provider || 'email'], confirmed: !!(u.email_confirmed_at || u.confirmed_at)};
}

const refOf = cfg => { try { return new URL(cfg.SUPABASE_URL).hostname.split('.')[0]; } catch { return ''; } };
/**
 * Η συνεδρία που κράτησε η βιβλιοθήκη στη συσκευή (sb-<project>-auth-token), ΧΩΡΙΣ δίκτυο. Ακόμα και ληγμένη μετράει:
 * ο τεχνίτης στο εργοτάξιο δεν κλειδώνεται έξω επειδή δεν έχει σήμα· ανανεώνεται μόνη της όταν βρει.
 */
export function storedSession(cfg = CONFIG, win = globalThis){
  try {
    const raw = win.localStorage?.getItem(`sb-${refOf(cfg)}-auth-token`);
    const s = raw ? JSON.parse(raw) : null;
    const sess = s?.currentSession || s;           // παλιές και νέες μορφές της βιβλιοθήκης
    return sess?.refresh_token && sess?.user?.id ? sess : null;
  } catch { return null; }
}
/** Υποχρεωτικός λογαριασμός: required = ανοιχτό και ρυθμισμένο· locked = χωρίς αποθηκευμένη συνεδρία. */
export function authGate(cfg = CONFIG, win = globalThis){
  const required = !!cfg.AUTH_ENABLED && configured(cfg);
  return {required, locked: required && !storedSession(cfg, win)};
}

/** Γύρισε από το Google (?code, ?error): η διεύθυνση της έκδοσης από την οποία έφυγε, ή '' αν είναι ήδη εκεί ή δεν το ξέρουμε. Διαβάζεται μία φορά. */
export function cameBack(cfg = CONFIG, win = globalThis, now = Date.now()){
  const {pathname, search, hash} = win.location;
  if(!/[?&](code|error)=/.test(search)) return '';
  let from = null;
  try { from = JSON.parse(win.localStorage.getItem(FROM)); win.localStorage.removeItem(FROM); } catch { /* χωρίς μνήμη συσκευής */ }
  if(!(now - from?.at < FROM_MS)) return '';
  const max = cfg.INTERNAL_BUILD === true, play = from.play === true && !/[?&]preview=/.test(search);
  return max && !play ? '' : (max ? pathname : '../max/') + (play ? '?preview=play&' : '?') + search.slice(1) + hash;
}

// ── εικόνα ↔ data URL χωρίς FileReader (δουλεύει και στα τεστ) ──
export function dataUrlToBlob(url){
  const m = /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(url || '');
  if(!m) return null;
  const bin = atob(m[2]), bytes = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], {type: m[1]});
}
export async function blobToDataUrl(blob){
  const type = /^image\/(png|jpeg)$/.test(blob?.type) ? blob.type : null;
  if(!type) return '';
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for(let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}

/** Το id του λογοτύπου μέσα στη διαδρομή του bucket: <user_id>/<id>.<png|jpg>. */
const logoIdOf = path => /\/([0-9a-f]{8})\.(?:png|jpe?g)$/.exec(path || '')?.[1] || '';
const norm = v => String(v ?? '').trim();

/** Ίδια στοιχεία; (όνομα, ειδικότητα, τηλέφωνο, λογότυπο) */
export function sameProfile(local, remote){
  return norm(local?.name) === norm(remote?.business_name) && norm(local?.trade) === norm(remote?.specialty)
    && norm(local?.phone) === norm(remote?.phone) && norm(local?.logo) === logoIdOf(remote?.logo_path);
}
/** Ο λογαριασμός έχει στοιχεία επιχείρησης; (η γραμμή φτιάχνεται άδεια με την εγγραφή) */
export const remoteHasProfile = r => !!norm(r?.business_name);

/**
 * fetch για τη βιβλιοθήκη: απάντηση του /auth/v1/ που ΔΕΝ είναι JSON (σελίδα Wi-Fi ξενοδοχείου, «captive portal»)
 * γίνεται σφάλμα δικτύου. Αλλιώς η βιβλιοθήκη θα τη θεωρούσε απόρριψη του token και θα έσβηνε τη συνεδρία: ο τεχνίτης
 * θα αποσυνδεόταν χωρίς να έχει πραγματικά σήμα.
 */
export function authFetch(cfg, win = globalThis){
  const auth = `${cfg.SUPABASE_URL}/auth/v1/`;
  return async (input, init) => {
    const r = await win.fetch(input, init);
    const url = typeof input === 'string' ? input : input?.url || '';
    if(url.startsWith(auth) && r.status !== 204 && !/json/i.test(r.headers.get('content-type') || '')) throw new TypeError('Failed to fetch (όχι JSON)');
    return r;
  };
}

/** Φορτώνει τη βιβλιοθήκη από το vendor/ (ίδιο site, όπως ζητά η CSP) μόνο όταν χρειαστεί. */
export function loadClient(cfg, win = globalThis){
  return new Promise((ok, fail) => {
    const make = () => win.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: {flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true},
      global: {fetch: authFetch(cfg, win)},
    });
    if(win.supabase?.createClient) return ok(make());
    const s = win.document.createElement('script');
    s.src = LIB_URL; s.async = true;
    s.onload = () => win.supabase?.createClient ? ok(make()) : fail(new TypeError('load failed'));
    s.onerror = () => fail(new TypeError('load failed'));
    win.document.head.appendChild(s);
  });
}

/**
 * config: {AUTH_ENABLED, SUPABASE_URL, SUPABASE_ANON_KEY}. getClient(config) → client του Supabase.
 * win: window (location, history, localStorage, navigator). now(): η ώρα (για τα τεστ).
 */
export function createAccount({config = CONFIG, getClient = c => loadClient(c), win = globalThis, now = Date.now, timeoutMs = TIMEOUT_MS, deleteMs = DELETE_MS} = {}){
  let client = null, sentAt = 0, expectSignOut = false, pwKnown = null;
  const listeners = new Set(), lockListeners = new Set();
  const emit = () => listeners.forEach(f => { try { f(user); } catch {} });
  const enabled = !!config.AUTH_ENABLED && configured(config);
  // Από την αποθηκευμένη συνεδρία, χωρίς δίκτυο: η εφαρμογή ανοίγει αμέσως, και χωρίς σήμα.
  let user = enabled ? summarize(storedSession(config, win)?.user) : null;
  // Λάθος κωδικοί στη σύνδεση: μετά από THROTTLE_AFTER, αναμονή που διπλασιάζεται (μένει στη συνεδρία της καρτέλας).
  const ss = () => { try { return win.sessionStorage ?? null; } catch { return null; } };
  const THR = 'ergolav.account.throttle';
  const thr = () => { try { return JSON.parse(ss()?.getItem(THR) || '{}'); } catch { return {}; } };
  const setThr = v => { try { ss()?.setItem(THR, JSON.stringify(v)); } catch {} };
  const waitLeft = () => Math.max(0, Math.ceil(((thr().until || 0) - now()) / 1000));
  const fail = field => e => ({error: err(e), field});
  // Μόλις συνδέθηκε ή άλλαξε κάτι στον λογαριασμό: υπάρχει, άρα δεν εκκρεμεί διαγραφή.
  const setUser = u => { user = summarize(u); markDelete(null); emit(); return user; };
  const knowPw = v => { pwKnown = user ? {id: user.id, v} : null; };
  const err = e => errorText(e, {sentAt, now: now(), online: isOnline(win)});
  const store = () => { try { return win.localStorage ?? null; } catch { return null; } };
  const ref = enabled ? new URL(config.SUPABASE_URL).hostname.split('.')[0] : '';
  const markProfileSynced = () => { try { if(user) store()?.setItem(PROFILE_SYNCED, user.id); } catch {} };
  // Μία βιβλιοθήκη, και όταν τη ζητήσουν δύο μαζί: η δεύτερη θα ζητούσε κι αυτή σύνδεση με τον ίδιο κωδικό του Google, που ισχύει μία φορά.
  // Αν δεν φορτώσει (χωρίς σήμα), η επόμενη κλήση ξαναδοκιμάζει.
  function c(){
    if(!client){ client = (async () => getClient(config))(); client.catch(() => { client = null; }); }
    return client;
  }
  // Κλήση προς το Supabase: χωρίς ίντερνετ απαντά αμέσως, αλλιώς το πολύ σε TIMEOUT_MS.
  const call = async f => { if(!isOnline(win)) throw new TypeError('offline'); return timeout(f(await c()), timeoutMs); };

  /** Σβήνει τις παραμέτρους της σύνδεσης Google από τη διεύθυνση: όχι στο ιστορικό, όχι ξανά σε ανανέωση. */
  function cleanUrl(){
    try {
      const url = new URL(win.location.href);
      if(!AUTH_PARAMS.some(k => url.searchParams.has(k))) return false;
      AUTH_PARAMS.forEach(k => url.searchParams.delete(k));
      const q = url.searchParams.toString();
      win.history.replaceState(win.history.state, '', url.pathname + (q ? `?${q}` : '') + url.hash);
      return true;
    } catch { return false; }
  }
  // Η συνεδρία του Supabase στη συσκευή (sb-<project>-…): μόνο αυτή σβήνεται στην αποσύνδεση.
  function dropLocalSession(){
    const s = store(); if(!s || !ref) return;
    const keys = [];
    for(let i = 0; i < s.length; i++){ const k = s.key(i); if(k?.startsWith(`sb-${ref}-`)) keys.push(k); }
    keys.forEach(k => { try { s.removeItem(k); } catch {} });
  }
  /**
   * Ο server κλείνει τις ΑΛΛΕΣ συνεδρίες του χρήστη ('others') ή αυτήν ('local'). null μόνο αν απάντησε «έγινε», αλλιώς το σφάλμα.
   * Όχι με το auth.signOut της βιβλιοθήκης: όταν ο server αποτύχει σβήνει τη συνεδρία εδώ, και λέει «έγινε» χωρίς να έχει γίνει, αν δεν
   * υπάρχει συνεδρία ή αν ο server την αρνήθηκε (401, 403, 404). Το admin.signOut είναι η σκέτη κλήση, με το token του ίδιου του χρήστη.
   */
  async function revoke(scope){
    try {
      const {data, error} = await call(cl => cl.auth.getSession());
      if(!data?.session) return error || {name: 'AuthSessionMissingError'};
      return (await call(cl => cl.auth.admin.signOut(data.session.access_token, scope))).error;
    } catch(e) { return e; }
  }
  /** Η συνεδρία φεύγει από αυτή τη συσκευή, ό,τι κι αν απάντησε ο server. */
  async function forget(){
    user = null;
    dropLocalSession();
    // Το μαθαίνουν και οι άλλες καρτέλες, από τη βιβλιοθήκη: χωρίς συνεδρία δεν ρωτά τον server. Αν στο μεταξύ συνδέθηκε κάποιος, δεν τον αγγίζει.
    const tell = async () => { const {auth} = await c(); if(!(await auth.getSession()).data?.session) await auth.signOut({scope: 'local'}); };
    await timeout(tell(), Math.min(timeoutMs, 1000)).catch(() => {});
  }
  let unsaved = null;                              // γεμάτη μνήμη: το DELETING ζει όσο η σελίδα
  function pendingDelete(){ try { const d = JSON.parse(store()?.getItem(DELETING) || 'null'); return d?.id ? d : unsaved; } catch { return unsaved; } }
  function markDelete(d){
    unsaved = null;
    try { if(d) store().setItem(DELETING, JSON.stringify(d)); else store().removeItem(DELETING); } catch { unsaved = d; }
  }
  /**
   * Υπάρχει ακόμα ο λογαριασμός; 'exists' ή 'gone' μόνο αν το είπε ο server γι' αυτόν τον χρήστη, με το δικό του token. 'out': δεν υπάρχει
   * συνεδρία για να ρωτήσουμε. 'other': στη συσκευή συνδέθηκε άλλος. '': δεν απάντησε.
   */
  async function fate(id){
    const left = () => storedSession(config, win) ? '' : 'out';
    if(left()) return 'out';
    try {
      const {data: {session}} = await call(cl => cl.auth.getSession());
      if(!session) return left();
      if(session.user?.id !== id) return 'other';
      const {data, error} = await call(cl => cl.auth.getUser(session.access_token));
      if(error?.code === 'user_not_found') return 'gone';
      // AuthSessionMissingError: ο server βρήκε τον χρήστη, και μετά είδε ότι έκλεισε η συνεδρία του.
      if(data?.user || error?.name === 'AuthSessionMissingError') return 'exists';
      if(error?.code !== 'bad_jwt') return '';
      // Δεν δέχεται πια το token (π.χ. λάθος ώρα στο κινητό): αν δώσει καινούργιο, ο λογαριασμός υπάρχει· αν το αρνηθεί, η συνεδρία τελείωσε.
      const r = await call(cl => cl.auth.refreshSession());
      return r.data?.session ? 'exists' : r.error?.status === 400 ? 'out' : '';
    } catch { return ''; }
  }
  /** Ο λογαριασμός δεν υπάρχει πια: φεύγει η συνεδρία, και αν το ζήτησε, όλα τα δεδομένα της συσκευής (ergolav.*). */
  async function erased(wipeLocal){
    markDelete(null);
    await forget();
    if(wipeLocal){
      const s = store(), keys = [];
      for(let i = 0; s && i < s.length; i++){ const k = s.key(i); if(k?.startsWith('ergolav.')) keys.push(k); }
      keys.forEach(k => { try { s.removeItem(k); } catch {} });
    }
    emit();
    return {error: '', wiped: wipeLocal};
  }
  const unknown = d => d.wipe ? `${MSG.delUnknown} ${MSG.delWipes}` : MSG.delUnknown;
  /** Έγινε η διαγραφή d; Τι δίνει, και free: βλ. settleDelete. Χωρίς free (μόλις ζητήθηκε εδώ) δίνει πάντα απάντηση, και αν το έμαθε πρώτη άλλη καρτέλα. */
  async function settle(d, free){
    const over = d.ended || Math.abs(now() - d.at) >= deleteMs.run, f = await fate(d.id);
    if(free && (pendingDelete()?.at !== d.at || !free())) return null;
    if(f === 'gone') return erased(d.wipe);
    if(!f || f === 'exists' && !over){ markDelete(d); return {error: unknown(d), wait: over ? deleteMs.retry : deleteMs.ask}; }
    markDelete(null);
    if(f === 'exists') return {error: MSG.delFailed};
    if(f === 'other') return free ? null : {error: MSG.delMaybe};
    await forget();
    emit();
    return {error: MSG.delMaybe, out: true};
  }
  /** Η συνεδρία έληξε ή ανακλήθηκε (π.χ. «Αποσύνδεση από όλες τις συσκευές» αλλού) ΧΩΡΙΣ να το ζητήσει εδώ. */
  function expire(){ user = null; emit(); lockListeners.forEach(f => { try { f('expired'); } catch {} }); }

  return {
    enabled,
    user: () => user,
    onChange(f){ listeners.add(f); return () => listeners.delete(f); },

    /** Στο άνοιγμα: συνεδρία που έμεινε ανοιχτή, ή επιστροφή από το Google. {user, fresh, error}. Δεν ρίχνει ποτέ. */
    async init(){
      if(!enabled) return {user: null};
      let fresh = false, error = '';
      try {
        const url = new URL(win.location.href);
        const fromGoogle = url.searchParams.has('code'), denied = url.searchParams.has('error');
        const cl = await c();
        // Το getSession περιμένει να ολοκληρωθεί η ανταλλαγή του ?code= (PKCE) από τη βιβλιοθήκη.
        const {data, error: e} = await cl.auth.getSession();
        user = summarize(data?.session?.user);
        if(fromGoogle && user){ fresh = true; markDelete(null); }
        if(denied) error = MSG.google;
        else if(fromGoogle && !user) error = !isOnline(win) ? MSG.offline : (e ? err(e) : MSG.google);
        // Χωρίς σήμα η βιβλιοθήκη δεν ανανεώνει τη συνεδρία· η αποθηκευμένη ισχύει μέχρι να βρει σήμα.
        if(!user && !fromGoogle) user = summarize(storedSession(config, win)?.user);
        let ended = false;
        cl.auth.onAuthStateChange((ev, session) => {
          const u = summarize(session?.user);
          // Χωρίς σήμα ΠΟΤΕ κλείδωμα: ο τεχνίτης δεν αποσυνδέεται επειδή δεν βρήκε τον server. Αν όμως η συνεδρία έφυγε στ' αλήθεια
          // (π.χ. αποσύνδεση από άλλη καρτέλα), κλειδώνει μόλις γυρίσει το σήμα: αλλιώς θα έμενε «μέσα» χωρίς συνεδρία.
          if(ev === 'SIGNED_OUT' && !expectSignOut && user){ if(isOnline(win)) expire(); else ended = true; return; }
          if(u && (u.id !== user?.id || u.email !== user?.email || u.confirmed !== user?.confirmed)){ user = u; emit(); }
        });
        onNet(on => { if(on && ended && user && !storedSession(config, win)) expire(); });
      } catch(e) { error = err(e); }
      cleanUrl();
      emit();
      return {user, fresh, error};
    },

    /** choose: το Google ρωτά ποιον λογαριασμό θέλει. Αλλιώς, με έναν μόνο ανοιχτό, γυρίζει κατευθείαν με αυτόν. */
    async signInGoogle({choose = false} = {}){
      if(!enabled) return {error: MSG.notConfigured};
      try {
        if(config.INTERNAL_BUILD === true) store()?.setItem(FROM, JSON.stringify({at: now(), play: /[?&]preview=play(&|$)/.test(win.location.search)}));
        else store()?.removeItem(FROM);
      } catch { /* γεμάτη ή κλειστή μνήμη: γυρίζει όπου το στείλει η Supabase */ }
      try {
        const {error} = await call(cl => cl.auth.signInWithOAuth({provider: 'google',
          options: {redirectTo: win.location.origin + win.location.pathname, ...(choose && {queryParams: {prompt: 'select_account'}})}}));
        return {error: error ? err(error) : ''};
      } catch(e) { return {error: err(e)}; }
    },

    // ── Εγγραφή: email + κωδικός → κωδικός 6 ψηφίων στο email (επιβεβαίωση) ──
    /** {error, field} ή {needsConfirm: true} (στάλθηκε κωδικός) ή {user} (το project δεν ζητά επιβεβαίωση). */
    async signUp(email, password, {captchaToken = '', repeat = null, terms = true} = {}){
      email = norm(email).toLowerCase();
      if(!validEmail(email)) return {error: MSG.badEmail, field: 'email'};
      const chk = passwordCheck(password || '', repeat);
      if(!chk.rules.len || !chk.rules.letter || !chk.rules.digit) return {error: MSG.weak, field: 'password'};
      if(repeat !== null && !chk.rules.match) return {error: MSG.mismatch, field: 'repeat'};
      if(!terms) return {error: MSG.terms, field: 'terms'};
      if(!enabled) return {error: MSG.notConfigured};
      try {
        const {data, error} = await call(cl => cl.auth.signUp({email, password, options: {...(captchaToken && {captchaToken})}}));
        if(error) return {error: errorText(error, {online: isOnline(win), send: true}), field: /exists|registered/.test(String(error.code || error.message)) ? 'email' : (error.code === 'weak_password' ? 'password' : undefined)};
        // Υπάρχον email: το Supabase δεν το λέει ρητά (προστασία) — επιστρέφει χρήστη χωρίς ταυτότητες.
        if(data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return {error: MSG.exists, field: 'email'};
        sentAt = now();
        if(data?.session) return {user: setUser(data.session.user)};
        return {needsConfirm: true};
      } catch(e) { return fail()(e); }
    },
    /** Ο κωδικός 6 ψηφίων της επιβεβαίωσης email. */
    async confirmSignup(email, code){
      code = norm(code).replace(/\s/g, '');
      if(!/^\d{6}$/.test(code)) return {error: MSG.badCode, field: 'code'};
      try {
        const {data, error} = await call(cl => cl.auth.verifyOtp({email: norm(email).toLowerCase(), token: code, type: 'signup'}));
        if(error || !data?.user) return {error: err(error || {code: 'otp_expired'}), field: 'code'};
        return {user: setUser(data.user)};
      } catch(e) { return fail('code')(e); }
    },
    async resendConfirm(email, {captchaToken = ''} = {}){
      email = norm(email).toLowerCase();
      if(!validEmail(email)) return {error: MSG.badEmail, field: 'email'};
      try {
        const {error} = await call(cl => cl.auth.resend({type: 'signup', email, options: {...(captchaToken && {captchaToken})}}));
        if(error) return {error: errorText(error, {online: isOnline(win), send: true})};
        sentAt = now();
        return {error: ''};
      } catch(e) { return fail()(e); }
    },

    // ── Σύνδεση: email + κωδικός ──
    /** Μετά από THROTTLE_AFTER λάθος κωδικούς: {error, wait} χωρίς κλήση, μέχρι να περάσει η αναμονή. */
    async signIn(email, password, {captchaToken = ''} = {}){
      email = norm(email).toLowerCase();
      const left = waitLeft();
      if(left) return {error: throttleText(left), wait: left};
      if(!validEmail(email)) return {error: MSG.badEmail, field: 'email'};
      if(!password) return {error: MSG.noPassword, field: 'password'};
      try {
        const {data, error} = await call(cl => cl.auth.signInWithPassword({email, password, options: {...(captchaToken && {captchaToken})}}));
        if(error){
          const msg = err(error);
          if(msg === MSG.badLogin){
            const t = thr(), n = (t.n || 0) + 1, over = n - THROTTLE_AFTER;
            const wait = over >= 0 ? Math.min(THROTTLE_MAX_S, THROTTLE_BASE_S * 2 ** over) : 0;
            setThr({n, until: wait ? now() + wait * 1000 : 0});
            if(wait) return {error: throttleText(wait), wait, field: 'password'};
          }
          return {error: msg, field: msg === MSG.badLogin ? 'password' : undefined, notConfirmed: msg === MSG.notConfirmed};
        }
        setThr({});
        return {user: setUser(data.user)};
      } catch(e) { return fail()(e); }
    },
    throttleLeft: waitLeft,

    // ── Ξέχασα τον κωδικό: κωδικός 6 ψηφίων στο email → νέος κωδικός ──
    async requestReset(email, {captchaToken = ''} = {}){
      email = norm(email).toLowerCase();
      if(!validEmail(email)) return {error: MSG.badEmail, field: 'email'};
      try {
        const {error} = await call(cl => cl.auth.resetPasswordForEmail(email, {...(captchaToken && {captchaToken})}));
        if(error) return {error: errorText(error, {online: isOnline(win), send: true})};
        sentAt = now();
        return {error: ''};
      } catch(e) { return fail()(e); }
    },
    async verifyReset(email, code){
      code = norm(code).replace(/\s/g, '');
      if(!/^\d{6}$/.test(code)) return {error: MSG.badCode, field: 'code'};
      try {
        const {data, error} = await call(cl => cl.auth.verifyOtp({email: norm(email).toLowerCase(), token: code, type: 'recovery'}));
        if(error || !data?.user) return {error: err(error || {code: 'otp_expired'}), field: 'code'};
        setThr({});
        return {user: setUser(data.user)};
      } catch(e) { return fail('code')(e); }
    },
    /** Νέος κωδικός (μετά την επαναφορά, ή αλλαγή με τον τωρινό: current). */
    async setPassword(password, repeat, {current = null} = {}){
      const chk = passwordCheck(password || '', repeat);
      if(!chk.rules.len || !chk.rules.letter || !chk.rules.digit) return {error: MSG.weak, field: 'password'};
      if(!chk.rules.match) return {error: MSG.mismatch, field: 'repeat'};
      if(current !== null && !current) return {error: MSG.noPassword, field: 'current'};
      try {
        const attrs = {password, ...(current !== null && {current_password: current})};
        const {data, error} = await call(cl => cl.auth.updateUser(attrs));
        if(error){ const m = err(error); if(m === MSG.needCurrent) knowPw(true); return {error: m, field: [MSG.wrongCurrent, MSG.needCurrent].includes(m) ? 'current' : 'password'}; }
        knowPw(true);
        return {user: setUser(data.user)};
      } catch(e) { return fail()(e); }
    },

    // ── Αλλαγή email: κωδικός 6 ψηφίων στο ΝΕΟ email ──
    async changeEmail(newEmail){
      newEmail = norm(newEmail).toLowerCase();
      if(!validEmail(newEmail)) return {error: MSG.badEmail, field: 'email'};
      if(newEmail === user?.email) return {error: MSG.sameEmail, field: 'email'};
      try {
        const {error} = await call(cl => cl.auth.updateUser({email: newEmail}));
        if(error) return {error: errorText(error, {online: isOnline(win), send: true}), field: 'email'};
        sentAt = now();
        return {error: ''};
      } catch(e) { return fail('email')(e); }
    },
    async confirmEmailChange(newEmail, code){
      code = norm(code).replace(/\s/g, '');
      if(!/^\d{6}$/.test(code)) return {error: MSG.badCode, field: 'code'};
      try {
        const {data, error} = await call(cl => cl.auth.verifyOtp({email: norm(newEmail).toLowerCase(), token: code, type: 'email_change'}));
        if(error || !data?.user) return {error: err(error || {code: 'otp_expired'}), field: 'code'};
        return {user: setUser(data.user)};
      } catch(e) { return fail('code')(e); }
    },

    /** Επιβεβαίωση ταυτότητας πριν από τη διαγραφή: ο κωδικός (νέα σύνδεση, φρέσκια). */
    async reauthPassword(password, {captchaToken = ''} = {}){
      if(!password) return {error: MSG.noPassword, field: 'password'};
      if(!user?.email) return {error: MSG.session};
      const r = await this.signIn(user.email, password, {captchaToken});
      return r.user ? {error: ''} : {error: r.error, field: 'password', wait: r.wait};
    },
    /** Για λογαριασμούς Google: νέα σύνδεση με Google· μετά την επιστροφή, το reauth() δίνει 'delete'. */
    async reauthGoogle(purpose = 'delete'){
      try { ss()?.setItem('ergolav.account.reauth', JSON.stringify({purpose, at: now()})); } catch {}
      return this.signInGoogle();
    },
    /** Αν μόλις έγινε επανασύνδεση με Google για κάποιον σκοπό (μέσα σε 10′): ο σκοπός, μία φορά. */
    takeReauth(){
      try {
        const r = JSON.parse(ss()?.getItem('ergolav.account.reauth') || 'null');
        ss()?.removeItem('ergolav.account.reauth');
        return r && now() - r.at < 600000 ? r.purpose : '';
      } catch { return ''; }
    },
    /**
     * Έχει ο λογαριασμός κωδικό πρόσβασης; Το Supabase δεν το δείχνει (λογαριασμός Google που όρισε κωδικό μένει
     * providers: ['google']): ρωτάμε τη βάση, has_password() — μόνο για τον τρέχοντα χρήστη, μόνο true/false.
     * Χωρίς απάντηση (π.χ. χωρίς ίντερνετ): ό,τι ξέρουμε, αλλιώς από τους τρόπους σύνδεσης.
     */
    async hasPassword(){
      if(!user) return false;
      try {
        const {data, error} = await call(cl => cl.rpc('has_password'));
        if(!error && typeof data === 'boolean') knowPw(data);
      } catch {}
      return pwKnown?.id === user.id ? pwKnown.v : !!user.providers?.includes('email');
    },
    onLock(f){ lockListeners.add(f); return () => lockListeners.delete(f); },

    /**
     * Αποσύνδεση: αυτής της συσκευής (προεπιλογή) ή όλων (global). Δεν αγγίζει δεδομένα της εφαρμογής (ergolav.*).
     * Όλων: {error: ''} ΜΟΝΟ αν ο server επιβεβαίωσε ότι έκλεισαν οι άλλες. Πρώτα εκείνες και μετά αυτή, ώστε αν αποτύχει (5xx, χρόνος,
     * κομμένη σύνδεση) να μένει συνδεδεμένη εδώ και να ξαναδοκιμάζει. out: η συνεδρία εδώ δεν ισχύει πια, άρα δεν μπορεί να κλείσει τις
     * άλλες· αποσυνδέεται μόνο αυτή, και το μήνυμα λέει τι να κάνει.
     */
    async signOut({global = false} = {}){
      expectSignOut = true;                        // αν η συνεδρία αποδειχτεί άκυρη ενώ ρωτάμε, το λέμε εδώ, όχι με κλείδωμα
      const failed = await revoke(global ? 'others' : 'local');
      if(global && !failed) await revoke('local');
      expectSignOut = false;
      // Η συνεδρία εδώ τελείωσε: την αρνήθηκε ο server (403), ή δεν υπάρχει πια στη συσκευή. Όποιο άλλο σφάλμα ξαναδοκιμάζεται.
      const over = failed?.status === 403 || failed?.name === 'AuthSessionMissingError' || !storedSession(config, win);
      if(global && failed && !over) return {error: MSG.allFailed};
      await forget();
      emit();
      return global && failed ? {error: MSG.onlyHere, out: true} : {error: ''};
    },

    /**
     * Διαγραφή λογαριασμού (Edge Function). wipeLocal: σβήνονται και τα δεδομένα της συσκευής (ergolav.*), ΜΟΝΟ αν διαγράφηκε ο λογαριασμός.
     * {error: '', wiped}: έγινε. {error, reauth}: θέλει ξανά επιβεβαίωση ταυτότητας. Χωρίς καθαρή απάντηση: ό,τι δώσει το settleDelete.
     */
    async deleteAccount({wipeLocal = false} = {}){
      let d;
      try {
        const {data, error} = await call(cl => cl.auth.getSession());
        if(!data?.session) return {error: error ? err(error) : MSG.session};
        d = {id: data.session.user.id, at: now(), wipe: wipeLocal};
      } catch(e) { return {error: err(e)}; }       // δεν ζητήθηκε τίποτα
      markDelete(d);
      try {
        const {data, error} = await call(cl => cl.functions.invoke('delete-account', {method: 'POST', body: {}}));
        if(data?.deleted) return await erased(wipeLocal);
        const st = error?.context?.status;
        if(st === 403){ markDelete(null); return {error: MSG.reauth, reauth: true}; }
        if(st) markDelete(d = {...d, ended: true});
      } catch { /* δεν ήρθε απάντηση */ }
      return settle(d);
    },
    /**
     * Διαγραφή που δεν ξέρουμε αν έγινε: ρωτά τον server αν υπάρχει ακόμα ο λογαριασμός. null: δεν εκκρεμεί τίποτα. {error: '', wiped}: έγινε,
     * και η συσκευή καθάρισε όπως είχε ζητηθεί. {error, wait}: ακόμα δεν ξέρουμε, ξανά σε wait ms. {error}: δεν έγινε. {error, out}: η
     * συνεδρία τελείωσε πριν μάθουμε, άρα δεν σβήνεται τίποτα.
     * free(): όσο ρωτούσαμε, δεν ζήτησε κάτι άλλο ο χρήστης; Αλλιώς η απάντηση δεν μετράει: null, και ξαναρωτάμε μετά. Το ίδιο αν στο
     * μεταξύ το έλυσε άλλη καρτέλα, ή έγινε νέα προσπάθεια.
     */
    async settleDelete(free = () => true){ const d = pendingDelete(); return d && settle(d, free); },
    /** Όσο δεν ξέρουμε αν έγινε η διαγραφή: το μήνυμα. Αλλιώς ''. */
    deleting(){ const d = pendingDelete(); return d ? unknown(d) : ''; },
    /** Πριν ζητήσουμε ξανά ταυτότητα για διαγραφή, ή όταν ο κωδικός δεν πέρασε: μήπως ο λογαριασμός δεν υπάρχει πια; Αλλιώς null. */
    async alreadyDeleted({wipeLocal = false} = {}){ return user && await fate(user.id) === 'gone' ? erased(wipeLocal) : null; },

    /** Ο client της βάσης για τον συνδεδεμένο χρήστη (συγχρονισμός του «Άλλαξέ το»)· null χωρίς σύνδεση. */
    // Χωρίς σήμα: null (οι συγχρονισμοί στο παρασκήνιο δεν ξεκινούν καν, ούτε περιμένουν).
    async db(){ return enabled && user && isOnline(win) ? {client: await c(), userId: user.id} : null; },

    // ── Στοιχεία επιχείρησης ──
    async remote(){
      const {data, error} = await (await c()).from('profiles').select('business_name,specialty,phone,logo_path').eq('id', user.id).maybeSingle();
      if(error) throw error;
      return data || {};
    },

    /** Ανεβάζει το τοπικό προφίλ (και το λογότυπο) στον λογαριασμό. */
    async upload(local = loadProfile()){
      if(!user) return {error: MSG.session};
      try {
        const cl = await c();
        let logo_path = null;
        const url = local?.logo ? getLogo(local.logo) : '';
        const blob = dataUrlToBlob(url);
        if(blob){
          logo_path = `${user.id}/${local.logo}.${blob.type === 'image/png' ? 'png' : 'jpg'}`;
          const {error} = await cl.storage.from(BUCKET).upload(logo_path, blob, {upsert: true, contentType: blob.type});
          if(error) throw error;
        }
        const {error} = await cl.from('profiles').upsert({id: user.id, business_name: norm(local?.name) || null,
          specialty: norm(local?.trade) || null, phone: norm(local?.phone) || null, logo_path});
        if(error) throw error;
        // Παλιά λογότυπα του χρήστη που δεν χρησιμοποιούνται πια: σβήνονται (μόνο στον δικό του φάκελο).
        try {
          const {data: files} = await cl.storage.from(BUCKET).list(user.id, {limit: 100});
          const old = (files || []).map(f => `${user.id}/${f.name}`).filter(p => p !== logo_path);
          if(old.length) await cl.storage.from(BUCKET).remove(old);
        } catch {}
        try { store()?.removeItem(PENDING); } catch {}
        return {error: ''};
      } catch(e) {
        try { store()?.setItem(PENDING, '1'); } catch {}
        return {error: err(e)};
      }
    },

    /** Γράφει στη συσκευή το προφίλ του λογαριασμού — ΠΑΝΤΑ με αντίγραφο ασφαλείας πρώτα. */
    async download(remote){
      try {
        let logo = '';
        if(remote?.logo_path){
          const {data, error} = await (await c()).storage.from(BUCKET).download(remote.logo_path);
          if(error) throw error;
          logo = await blobToDataUrl(data);
        }
        const backup = backupProfile(now());
        if(backup === null) return {error: MSG.noBackup};
        const r = saveProfile({name: remote.business_name, trade: remote.specialty, phone: remote.phone, logo});
        if(r.error) return {error: MSG.generic};
        return {error: '', profile: r.profile, backup};
      } catch(e) { return {error: err(e)}; }
    },

    /**
     * Μετά τη σύνδεση. {action}:
     *  'uploaded'   λογαριασμός άδειος, η συσκευή έχει προφίλ → ανέβηκε
     *  'downloaded' η συσκευή χωρίς προφίλ, ο λογαριασμός έχει → κατέβηκε (με αντίγραφο)
     *  'conflict'   έχουν και τα δύο και διαφέρουν → ρωτάμε (local, remote)
     *  'same' | 'none'
     */
    async syncProfile(){
      if(!user) return {action: 'none'};
      const r = await (async () => {
        try {
          const local = loadProfile(), remote = await this.remote();
          const pending = (() => { try { return store()?.getItem(PENDING) === '1'; } catch { return false; } })();
          if(local && (!remoteHasProfile(remote) || pending)){
            const r = await this.upload(local);
            return r.error ? {action: 'none', error: r.error} : {action: 'uploaded'};
          }
          if(!local && remoteHasProfile(remote)){
            const r = await this.download(remote);
            return r.error ? {action: 'none', error: r.error} : {action: 'downloaded', profile: r.profile};
          }
          if(local && remoteHasProfile(remote)) return sameProfile(local, remote) ? {action: 'same'} : {action: 'conflict', local, remote};
          return {action: 'none'};
        } catch(e) { return {action: 'none', error: err(e)}; }
      })();
      if(r.action !== 'conflict' && !r.error) markProfileSynced();
      return r;
    },

    /** Απάντηση στη διαφορά: 'device' (ανεβαίνει το τοπικό) ή 'account' (κατεβαίνει, με αντίγραφο). */
    async keep(choice, remote){
      const r = choice === 'device' ? await this.upload(loadProfile()) : choice === 'account' ? await this.download(remote) : {error: ''};
      if(!r.error && choice) markProfileSynced();
      return r;
    },

    /**
     * Στο παρασκήνιο (συγχρονισμός λογαριασμού): τα στοιχεία επιχείρησης ίδια σε κάθε συσκευή.
     * - Πριν ταιριάξει η συσκευή με τον λογαριασμό (πρώτη σύνδεση): όπως το syncProfile, αλλά διαφορά → τίποτα
     *   (η ερώτηση γίνεται μόνο στη σύνδεση).
     * - Μετά: αλλαγή που περιμένει στη συσκευή (PENDING) → ανεβαίνει. Αλλιώς, αν ο λογαριασμός έχει άλλα στοιχεία, άλλαξαν
     *   σε άλλη συσκευή → κατεβαίνουν, με αντίγραφο ασφαλείας πρώτα. Δηλαδή κερδίζει η πιο πρόσφατη αλλαγή.
     * {action: 'uploaded' | 'downloaded' | 'same' | 'none', error?}
     */
    async refreshProfile(){
      if(!user || !isOnline(win)) return {action: 'none'};
      let marked = false;
      try { marked = store()?.getItem(PROFILE_SYNCED) === user.id; } catch {}
      // Διαφορά χωρίς απάντηση (π.χ. συνδεδεμένος από πριν από αυτή την έκδοση): τίποτα δεν αλλάζει, αλλά δεν είναι
      // «όλα στον λογαριασμό» (unresolved) — η αποσύνδεση δεν σβήνει τα στοιχεία της συσκευής.
      if(!marked){ const r = await this.syncProfile(); return r.action === 'conflict' ? {action: 'none', unresolved: true} : r; }
      try {
        const local = loadProfile();
        const pending = (() => { try { return store()?.getItem(PENDING) === '1'; } catch { return false; } })();
        if(local && pending){ const r = await this.upload(local); return r.error ? {action: 'none', error: r.error} : {action: 'uploaded'}; }
        const remote = await this.remote();
        if(!remoteHasProfile(remote)){
          if(!local) return {action: 'none'};
          const r = await this.upload(local);
          return r.error ? {action: 'none', error: r.error} : {action: 'uploaded'};
        }
        if(local && sameProfile(local, remote)) return {action: 'same'};
        const r = await this.download(remote);
        return r.error ? {action: 'none', error: r.error} : {action: 'downloaded', profile: r.profile};
      } catch(e) { return {action: 'none', error: err(e)}; }
    },

    /** Ο τεχνίτης άλλαξε τα στοιχεία του: ανεβαίνουν, αν είναι συνδεδεμένος (αλλιώς μένουν για μετά). */
    async profileSaved(){ return user ? this.upload(loadProfile()) : {error: ''}; },
  };
}
