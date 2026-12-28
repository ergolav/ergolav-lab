// Αναφορά σφαλμάτων στο Sentry (στόχος 15) ΧΩΡΙΣ βιβλιοθήκη: ένα envelope με fetch, μόνο όταν υπάρχει SENTRY_DSN στο
// src/config.js. Χωρίς DSN: τίποτα δεν φορτώνεται, τίποτα δεν στέλνεται.
//
// Απόρρητο: στέλνεται ΜΟΝΟ ο τύπος του σφάλματος, το «καθαρισμένο» μήνυμα, τα σημεία του κώδικα (αρχείο:γραμμή, χωρίς
// query) και η έκδοση. ΠΟΤΕ χρήστης, email, IP, headers, cookies, localStorage, κείμενο προσφοράς, URL με παραμέτρους.
// Το scrub() σβήνει από το μήνυμα ό,τι μπορεί να είναι στοιχείο προσώπου: κείμενο σε εισαγωγικά, ελληνικές λέξεις,
// λατινικές λέξεις με κεφαλαίο (ονόματα), email, τηλέφωνα και αριθμούς, διευθύνσεις. Ελέγχεται στο test/monitor.test.js.

export const MAX_EVENTS = 10;            // ανά άνοιγμα της εφαρμογής: ένα σφάλμα σε βρόχο δεν «καίει» το όριο του Sentry
const MAX_MESSAGE = 300;
// Λέξεις του κώδικα και των browsers που μένουν (τα μηνύματα σφαλμάτων JavaScript είναι αγγλικά).
const KEEP = new Set(['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'Error', 'AbortError', 'NotAllowedError',
  'QuotaExceededError', 'SecurityError', 'NetworkError', 'Failed', 'Load', 'Cannot', 'Uncaught', 'Unexpected', 'Script',
  'Invalid', 'JSON', 'NaN', 'Infinity', 'undefined', 'null', 'Promise', 'Object', 'Array', 'String', 'Number', 'Date',
  'Response', 'Request', 'URL', 'HTML', 'DOM', 'CSS', 'PDF', 'API', 'HTTP', 'HTTPS', 'Supabase', 'ResizeObserver']);

/** Καθαρό μήνυμα: μόνο ό,τι δεν μπορεί να είναι στοιχείο προσώπου. */
export function scrub(text){
  let s = String(text ?? '').slice(0, 2000);
  s = s.replace(/https?:\/\/[^\s'"<>)]+/g, u => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return '[url]'; } });
  s = s.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]');
  s = s.replace(/"[^"]*"|'[^']*'|«[^»]*»|`[^`]*`/g, '[κείμενο]');
  s = s.replace(/\+?\d[\d\s().-]{5,}\d/g, '[αριθμός]');                      // τηλέφωνα, ΑΦΜ, κωδικοί
  s = s.replace(/\b\d{3,}\b/g, '[αριθμός]');                                  // αριθμοί οδών, ΤΚ, ποσά
  s = s.replace(/[\p{Script=Greek}][\p{Script=Greek}\p{M}'.-]*/gu, '[λέξη]');  // ελληνικό κείμενο (ονόματα, διευθύνσεις)
  s = s.replace(/\b[A-ZÀ-Ý][a-zà-ÿ]+\b/g, w => KEEP.has(w) ? w : '[λέξη]');    // λατινικά ονόματα (Giorgos, Patra)
  s = s.replace(/(\[λέξη\]\s*){2,}/g, '[λέξη] ').replace(/\s+/g, ' ').trim();
  return s.slice(0, MAX_MESSAGE);
}

/** Σημείο του κώδικα από γραμμή stack: μόνο αρχείο (χωρίς query/hash), γραμμή, στήλη και όνομα συνάρτησης. */
export function frames(stack){
  const out = [];
  for(const line of String(stack ?? '').split('\n').slice(0, 30)){
    const m = /(?:at\s+(?:([^\s(]+)\s+\()?|([^\s@]*)@)(https?:\/\/[^\s)]+?|[\w./-]+\.m?js[^\s)]*):(\d+):(\d+)/.exec(line);
    if(!m) continue;
    let file = m[3];
    try { const u = new URL(file); file = u.pathname; } catch { file = file.split(/[?#]/)[0]; }
    const fn = (m[1] || m[2] || '').replace(/[^\w$.<>]/g, '').slice(0, 80);
    out.push({filename: file, function: fn || '?', lineno: +m[4], colno: +m[5], in_app: /\/src\//.test(file)});
  }
  return out.reverse();                                   // το Sentry θέλει πρώτο το εξωτερικό
}

/** Το event που στέλνεται: ΜΟΝΟ τα πεδία παρακάτω (λίστα επιτρεπόμενων), τίποτα από τον browser ή τον χρήστη. */
export function buildEvent(error, {release = 'dev', id = () => crypto.randomUUID().replace(/-/g, ''), now = Date.now()} = {}){
  const name = /^[A-Za-z]{1,40}$/.test(error?.name || '') ? error.name : 'Error';
  return {
    event_id: id(), timestamp: now / 1000, platform: 'javascript', level: 'error', release: `ergolav@${release}`,
    environment: 'production',
    exception: {values: [{type: name, value: scrub(error?.message ?? error), stacktrace: {frames: frames(error?.stack)}}]},
  };
}

/** Από DSN «https://<key>@<host>/<project>» → διεύθυνση του envelope. null για ό,τι δεν μοιάζει με DSN του Sentry. */
export function envelopeUrl(dsn){
  try {
    const u = new URL(dsn);
    if(u.protocol !== 'https:' || !u.username || !/^\/\d+$/.test(u.pathname) || !/(^|\.)sentry\.io$/.test(u.hostname)) return null;
    return `https://${u.hostname}/api${u.pathname}/envelope/?sentry_version=7&sentry_key=${encodeURIComponent(u.username)}`;
  } catch { return null; }
}

// Τα τελευταία σφάλματα μένουν και στη συσκευή, με το ίδιο φίλτρο, για το «Γράψε μας» (src/help.js). Δεν φεύγουν ποτέ μόνα τους.
export const KEPT = 'ergolav.errors', MAX_KEPT = 5;
const local = () => globalThis.localStorage;
/** [{at: '28/12 19:25', text}], το πιο πρόσφατο πρώτο. */
export function keptErrors(store = local){
  try { const v = JSON.parse(store().getItem(KEPT)); return Array.isArray(v) ? v.filter(e => typeof e?.at === 'string' && typeof e?.text === 'string').slice(0, MAX_KEPT) : []; } catch { return []; }
}
/** Κρατά τα σφάλματα της σελίδας, έως MAX_EVENTS ανά άνοιγμα. Το ίδιο δεν γράφεται δεύτερη φορά: αλλάζει η ώρα του. */
export function keepErrors({release = 'dev', win = globalThis, store = local, now = Date.now} = {}){
  let n = 0;
  const keep = err => {
    if(n++ >= MAX_EVENTS) return;
    try {
      const {type, value, stacktrace} = buildEvent(err, {release, id: () => ''}).exception.values[0], last = stacktrace.frames.at(-1);
      const text = `${type}: ${value}${last ? ` (${last.filename.split('/').pop()}:${last.lineno})` : ''} [${release}]`;
      const at = new Date(now()).toLocaleString('el-GR', {timeZone: 'Europe/Athens', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false}).replace(',', '');
      store().setItem(KEPT, JSON.stringify([{at, text}, ...keptErrors(store).filter(e => e.text !== text)].slice(0, MAX_KEPT)));
    } catch { /* γεμάτη ή κλειστή μνήμη */ }
  };
  win.addEventListener('error', e => { if(e?.error || e?.message) keep(e.error || {name: 'Error', message: e.message}); });
  win.addEventListener('unhandledrejection', e => keep(e?.reason instanceof Error ? e.reason : {name: 'UnhandledRejection', message: String(e?.reason)}));
  return {report: keep};
}

/** Σύνδεση με τα σφάλματα της σελίδας. Χωρίς σωστό DSN: τίποτα. Επιστρέφει {sent} για τα tests. */
export function installMonitor({dsn = '', release = 'dev', win = globalThis, fetchImpl = (...a) => win.fetch(...a)} = {}){
  const url = envelopeUrl(dsn);
  if(!url || !win?.addEventListener) return null;
  const state = {sent: 0};
  const send = err => {
    if(state.sent >= MAX_EVENTS) return;
    state.sent++;
    try {
      const ev = buildEvent(err, {release});
      const body = `${JSON.stringify({event_id: ev.event_id, sent_at: new Date().toISOString()})}\n${JSON.stringify({type: 'event'})}\n${JSON.stringify(ev)}`;
      // text/plain: απλό αίτημα (χωρίς preflight)· keepalive: φτάνει και αν κλείσει η σελίδα. Αποτυχία = σιωπή.
      Promise.resolve(fetchImpl(url, {method: 'POST', body, keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: {'Content-Type': 'text/plain;charset=UTF-8'}})).catch(() => {});
    } catch {}
  };
  // report: σφάλμα που έπιασε η ίδια η εφαρμογή (π.χ. αποτυχία συγχρονισμού με σήμα, docs/monitoring.md §4).
  state.report = err => send(err);
  win.addEventListener('error', e => send(e?.error || {name: 'Error', message: e?.message}));
  win.addEventListener('unhandledrejection', e => send(e?.reason instanceof Error ? e.reason : {name: 'UnhandledRejection', message: String(e?.reason)}));
  return state;
}
