// Service worker του ergolav: η εφαρμογή ανοίγει και δουλεύει χωρίς σήμα (βλ. docs/offline.md).
//
// Κανόνες:
// - Πιάνει ΜΟΝΟ αιτήματα GET του ίδιου origin, μέσα στο scope του. Supabase, Turnstile, AI και ό,τι δεν είναι GET
//   πάνε στο δίκτυο όπως πριν, χωρίς να τα αγγίξει.
// - Στην cache μπαίνουν ΜΟΝΟ τα αρχεία της λίστας FILES, όπως ανεβαίνουν· ποτέ απαντήσεις με προσωπικά δεδομένα.
// - Το aggelosemiris.github.io είναι κοινό για όλα τα repos: κάθε cache λέγεται «ergolav-<scope>-<VERSION>» και
//   σβήνονται μόνο οι παλιές ΑΥΤΟΥ του scope.
// - Νέα έκδοση: περιμένει μέχρι να πατήσει ο τεχνίτης «Ανανέωση» (μήνυμα 'skipWaiting' από το src/offline.js).
// - Ειδοποιήσεις (docs/push.md): τις δείχνει, και στο πάτημα ανοίγει το αίτημα που αφορούν. Τίποτα δεν αποθηκεύεται εδώ.

// <precache> — άδειο στο repo: τη λίστα και το VERSION τα γράφει το χτίσιμο, από τα αρχεία που ανεβαίνουν (tools/build-pages.mjs).
const VERSION = 'dev';
const FILES = [];
// </precache>

const SCOPE = new URL(self.registration.scope);
const PREFIX = `ergolav-${SCOPE.pathname}-`;
const CACHE = PREFIX + VERSION;
const KNOWN = new Set(FILES);
const INDEX = 'index.html';

self.addEventListener('install', event => {
  // cache:'no-cache': ρωτά πάντα τον server αν άλλαξε το αρχείο (το GitHub Pages κρατά HTTP cache 10 λεπτών, και θα έμπαιναν παλιά αρχεία).
  // Όσα μόλις κατέβασε η σελίδα δεν ξανακατεβαίνουν. Η σελίδα τα ζητά με ?v=<commit>, που γράφει το index.html: με το ίδιο ?v= τα βρίσκει.
  event.waitUntil((async () => {
    const fresh = {cache: 'no-cache'}, html = await (await fetch(INDEX, fresh)).text();
    const v = /src="src\/app\.js(\?v=[0-9a-f]+)"/.exec(html)?.[1] || '';
    await (await caches.open(CACHE)).addAll(FILES.map(f => new Request(/^src\/[^/]+\.js$/.test(f) ? f + v : f, fresh)));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for(const name of await caches.keys()) if(name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if(event.data === 'skipWaiting') self.skipWaiting();
});

async function cached(file){
  const cache = await caches.open(CACHE);
  return cache.match(new URL(file, SCOPE).href, {ignoreSearch: true});
}

// Σελίδα: η ρίζα (και με ?code= της σύνδεσης Google) και το index.html από την cache· άλλο αρχείο της λίστας (π.χ.
// legal/terms.html) από την cache· οτιδήποτε άλλο από το δίκτυο, και χωρίς σήμα το index.html.
async function page(request, file){
  if(file === '' || file === INDEX) return (await cached(INDEX)) || fetch(request);
  if(KNOWN.has(file)) return (await cached(file)) || fetch(request);
  try { return await fetch(request); }
  catch(e) { return (await cached(INDEX)) || Promise.reject(e); }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if(request.method !== 'GET') return;
  const url = new URL(request.url);
  if(url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  const file = decodeURIComponent(url.pathname.slice(SCOPE.pathname.length));
  if(request.mode === 'navigate') return event.respondWith(page(request, file));
  // Στατικά αρχεία της λίστας: πρώτα η cache. Τα ?v= αφορούν μόνο την HTTP cache, γι' αυτό ignoreSearch.
  if(KNOWN.has(file)) return event.respondWith(cached(file).then(r => r || fetch(request)));
  // Οτιδήποτε άλλο (π.χ. /api/ του server δοκιμών, το βίντεο): ο browser το φέρνει όπως πριν.
});

// ── Ειδοποιήσεις (docs/push.md) ──
// Το μήνυμα έρχεται κρυπτογραφημένο από την Edge Function job-push. Νέο αίτημα στην ειδικότητά του: {id, trade, job, area, when}. Προσωπική:
// και {kind, note}, όπου reply = απάντηση και quote = προσφορά στο αίτημά του (again: άλλαξε), pick = τον διάλεξε πελάτης, won = ο
// πελάτης δέχτηκε την προσφορά του.
// Τα αιτήματα είναι μόνο στην προεπισκόπηση του /max/. Όταν ανοίξουν σε όλους, αλλάζει και εδώ η διεύθυνση.
const HOME = './?preview=play', JOBS = HOME + '&job=', MINE = HOME + '&mine=';
const said = v => typeof v === 'string' ? v.trim() : '', uuid = v => /^[0-9a-f-]{36}$/.test(v) ? v : '';
/** [τίτλος, από κάτω, ετικέτα, πού ανοίγει]. Κάθε απάντηση είναι δική της ειδοποίηση· η αλλαγμένη προσφορά παίρνει τη θέση της προηγούμενης. */
function wording(d){
  const id = uuid(d?.id), trade = said(d?.trade), job = said(d?.job) || trade, area = said(d?.area), when = said(d?.when);
  if(d?.kind === 'reply') return ['Σου απάντησε τεχνικός', [job, area], 'mine-reply-' + uuid(d.note), MINE + id];
  if(d?.kind === 'quote') return [d.again === true ? 'Ο τεχνικός άλλαξε την προσφορά' : 'Ήρθε η προσφορά του τεχνικού', [job, area], 'mine-quote-' + id, MINE + id];
  if(d?.kind === 'pick') return ['Σε διάλεξε πελάτης', [job, area, when], 'job-pick-' + id, JOBS + id];
  if(d?.kind === 'won') return ['Ο πελάτης δέχτηκε την προσφορά', [job, area, when], 'job-won-' + id, JOBS + id];
  if(d?.kind) return ['Νέα ειδοποίηση από το ergolav', [], 'job-', HOME];      // είδος που αυτή η έκδοση δεν ξέρει ακόμα
  return [trade ? 'Νέο αίτημα: ' + trade : 'Νέο αίτημα στο ergolav', [said(d?.job), area, when], 'job-' + id, JOBS + id];
}

// Τα ανοιχτά παράθυρα που έχουν τις δουλειές, πρώτο αυτό που είδε τελευταίο. Όχι οι Όροι, το /app/ ή το απλό /max/.
async function jobWindows(){
  return (await self.clients.matchAll({type: 'window', includeUncontrolled: true})).filter(c => {
    const url = new URL(c.url);
    return url.origin === SCOPE.origin && [SCOPE.pathname, SCOPE.pathname + INDEX].includes(url.pathname) && url.searchParams.get('preview') === 'play';
  });
}

self.addEventListener('push', event => event.waitUntil((async () => {
  let d = null;
  // Χαλασμένο μήνυμα: γενικό κείμενο, ποτέ σιωπή. Το iPhone παίρνει πίσω την άδεια από όποιον δεν δείχνει τίποτα.
  try { d = event.data.json(); } catch { /* πιο κάτω */ }
  const [title, body, tag, url] = wording(d), mine = url.startsWith(MINE);
  const open = await jobWindows().catch(() => []);
  await self.registration.showNotification(title, {
    body: body.filter(Boolean).join(' · ') || 'Άνοιξε το ergolav για να το δεις.',
    lang: 'el', tag, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: {id: uuid(d?.id), url, ...(mine && {mine})},
    ...(d?.kind === 'quote' && {renotify: true}),      // ίδια ετικέτα με την προηγούμενη, και πάλι να χτυπήσει
    // Κλειστή εφαρμογή στο iPhone: το notificationclick δεν φτάνει πάντα (WebKit 268797), ενώ το navigate ανοίγει το αίτημα.
    // Ανοιχτή εφαρμογή: όχι navigate, γιατί ξαναφορτώνει τη σελίδα και χάνεται ό,τι γράφει εκείνη την ώρα.
    ...(!open.length && {navigate: url})
  });
})()));

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const {id = '', url = JOBS, mine = false} = event.notification.data || {};
  event.waitUntil((async () => {
    const [w] = await jobWindows();
    if(w) try { await w.focus(); return url === HOME ? undefined : w.postMessage(mine ? {mine: id} : {job: id}); } catch { /* δεν έρχεται μπροστά: ανοίγει νέο */ }
    await self.clients.openWindow(url);
  })());
});
