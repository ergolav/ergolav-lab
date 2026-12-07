// Αποσύρει τον ΠΑΛΙΟ service worker της ρίζας. Μέχρι 7/12/2026 η εφαρμογή ήταν στη ρίζα (…/ergolav-lab/) και τα
// κινητά των δοκιμών έχουν εκεί service worker που σερβίρει την παλιά έκδοση από την cache. Τώρα η εφαρμογή είναι στο
// app/, με δικό της service worker (app/sw.js, scope app/). Όταν ένα τέτοιο κινητό ανοίξει την παλιά διεύθυνση, ο
// browser βρίσκει αυτό το αρχείο ως «νέα έκδοση», και αυτό:
//   1. μπαίνει αμέσως (χωρίς «Ανανέωση»),
//   2. σβήνει ΜΟΝΟ τις caches του δικού του scope (ergolav-<scope>-…· όχι του app/, όχι δεδομένα: ό,τι έχει γράψει ο τεχνίτης στη συσκευή μένει),
//   3. απεγγράφεται και ξαναφορτώνει τις ανοιχτές σελίδες από το δίκτυο → site → (συνδεδεμένος) app/.
// Η ρίζα του site δεν εγγράφει ποτέ service worker· αυτό το αρχείο το βρίσκουν μόνο οι παλιές εγκαταστάσεις.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  const prefix = `ergolav-${new URL(self.registration.scope).pathname}-`;
  for(const name of await caches.keys()) if(name.startsWith(prefix)) await caches.delete(name);
  await self.registration.unregister();
  for(const client of await self.clients.matchAll({type: 'window'})) client.navigate(client.url).catch(() => {});
})()));
