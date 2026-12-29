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

// <precache> — γράφεται από το `npm run sw:manifest`· μην το αλλάζεις με το χέρι.
const VERSION = 'bbe45a41839b';
const FILES = [
  'icons/apple-touch-icon.png',
  'icons/badge-96.png',
  'icons/ergolav-logo.jpg',
  'icons/holiday-logo.png',
  'icons/holiday-mark.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'index.html',
  'legal/privacy.html',
  'legal/terms.html',
  'manifest.webmanifest',
  'src/account-ui.js',
  'src/account.js',
  'src/address-box.js',
  'src/allaxe-engine.js',
  'src/allaxe-store.js',
  'src/allaxe-sync.js',
  'src/allaxe-ui.js',
  'src/analyses-data.js',
  'src/analysis-edits.js',
  'src/analysis-schema.js',
  'src/analysis-store.js',
  'src/analysis-ui.js',
  'src/app.js',
  'src/article.js',
  'src/calendar-ui.js',
  'src/calendar.js',
  'src/case-map.js',
  'src/case-pick.js',
  'src/cases-data.js',
  'src/catalog-tasks.js',
  'src/catalog.js',
  'src/cities.js',
  'src/clients-sync.js',
  'src/clients-ui.js',
  'src/clients.js',
  'src/config.js',
  'src/dates.js',
  'src/day-guide.js',
  'src/day-jobs.js',
  'src/day-map.js',
  'src/device-data.js',
  'src/expenses.js',
  'src/free-days.js',
  'src/geocode.js',
  'src/help.js',
  'src/history.js',
  'src/holiday.js',
  'src/html.js',
  'src/icons.js',
  'src/image.js',
  'src/installation-ui.js',
  'src/installation.js',
  'src/locations-sync.js',
  'src/locations-ui.js',
  'src/locations.js',
  'src/map-section.js',
  'src/market-prices.js',
  'src/material-prices.js',
  'src/max-club-data.js',
  'src/max-club.js',
  'src/max-network-ui.js',
  'src/max-network.js',
  'src/max-roles.js',
  'src/mic.js',
  'src/monitor.js',
  'src/nav.js',
  'src/net.js',
  'src/no-start.js',
  'src/number.js',
  'src/offline-ui.js',
  'src/offline.js',
  'src/parse.js',
  'src/pdf-parts.js',
  'src/phone-back.js',
  'src/photo.js',
  'src/pilot-jobs-ui.js',
  'src/pilot-jobs.js',
  'src/pilot-sends.js',
  'src/places.js',
  'src/play-calendar.js',
  'src/play-find.js',
  'src/play-jobs.js',
  'src/play-outside.js',
  'src/play-photos.js',
  'src/play-preview.js',
  'src/play-push.js',
  'src/play-request.js',
  'src/play-safety.js',
  'src/play-trial.js',
  'src/price-match.js',
  'src/price-rules.js',
  'src/price-watch.js',
  'src/prices.js',
  'src/product-catalog-ui.js',
  'src/profile.js',
  'src/push.js',
  'src/rewrite-client.js',
  'src/service-client.js',
  'src/settings-sync.js',
  'src/sha256.js',
  'src/share.js',
  'src/signature-ui.js',
  'src/signature.js',
  'src/similar.js',
  'src/stamp.js',
  'src/statistics.js',
  'src/storage-guard.js',
  'src/sync.js',
  'src/tasks.js',
  'src/team.js',
  'src/tech-prices.js',
  'src/trial.js',
  'src/turnstile.js',
  'src/unfinished.js',
  'src/when-ui.js',
  'src/where-sheet.js',
  'src/work-area.js',
  'vendor/anthropic-sdk-0.129.0.mjs',
  'vendor/anthropic-sdk.LICENSE',
  'vendor/fonts/Commissioner-OFL.txt',
  'vendor/fonts/commissioner-greek-wght-normal.woff2',
  'vendor/fonts/commissioner-latin-wght-normal.woff2',
  'vendor/html2pdf.bundle.min.js',
  'vendor/html2pdf.bundle.min.js.LICENSE.txt',
  'vendor/supabase-2.118.0.js',
  'vendor/supabase.LICENSE',
];
// </precache>

const SCOPE = new URL(self.registration.scope);
const PREFIX = `ergolav-${SCOPE.pathname}-`;
const CACHE = PREFIX + VERSION;
const KNOWN = new Set(FILES);
const INDEX = 'index.html';

self.addEventListener('install', event => {
  // cache:'reload': το GitHub Pages κρατά HTTP cache 10 λεπτών· χωρίς αυτό θα μπορούσαν να μπουν παλιά αρχεία.
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))));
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
