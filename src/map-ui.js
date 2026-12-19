// Χάρτης (MAP_ENABLED) με Leaflet από το vendor/ (χωρίς CDN). Αυτό το αρχείο και η βιβλιοθήκη φορτώνονται ΜΟΝΟ όταν
// ανοίξει ένας χάρτης (import() από το src/app.js)· με το flag κλειστό δεν φορτώνεται τίποτα, και τίποτα από αυτά δεν
// μπαίνει στο precache (tools/sw-manifest.mjs, EXCLUDE). Τα tiles δεν μπαίνουν ΠΟΤΕ στην cache του service worker.
//
// ΚΑΘΕ χάρτης: minZoom 10 (επίπεδο πόλης) και όρια μέσα στην Ελλάδα — κανένας δεν ανοίγει ποτέ σε όλη την Ελλάδα.
// Αφετηρία: η πόλη του τεχνικού (src/work-area.js). Οι αποφάσεις (zoom, αφετηρία διόρθωσης) είναι στο src/day-map.js.
//
// Tiles: tile.openstreetmap.org — επιτρέπεται μόνο για μικρή χρήση (το /max/, μόνο η ομάδα), χωρίς προφόρτωση/offline.
// ΠΡΙΝ ανοίξει σε όλους τους τεχνικούς: αλλάζει ΜΟΝΟ η σταθερά TILES (και το img-src του CSP) σε πάροχο tiles.
// Οι όροι του OSM ζητούν σωστό Referer: η σελίδα στέλνει «no-referrer», οπότε στα tiles στέλνεται ΜΟΝΟ το origin.
import { clusterPoints, groupLabel, GPS_OK_METERS, viewFor, fixStart, canLocateHere, PIN_ZOOM } from './day-map.js';
import { MIN_ZOOM, MAX_ZOOM, GREECE_BOUNDS } from './cities.js';
import { esc } from './html.js';
import { CREDIT_HTML, messageFor } from './geocode.js';

export const TILES = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  host: 'https://tile.openstreetmap.org',
  attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  maxZoom: MAX_ZOOM,
  referrerPolicy: 'strict-origin-when-cross-origin',
};
export const LEAFLET = {js: 'vendor/leaflet-1.9.4/leaflet.js', css: 'vendor/leaflet-1.9.4/leaflet.css'};

let loading = null;
/** Το Leaflet (window.L), μία φορά. Χωρίς σήμα/αρχείο: απορρίπτεται — ο καλών απλώς δεν δείχνει χάρτη. */
export function loadLeaflet(doc = document){
  if(globalThis.L?.map) return Promise.resolve(globalThis.L);
  return loading ??= new Promise((resolve, reject) => {
    const css = doc.createElement('link');
    css.rel = 'stylesheet'; css.href = LEAFLET.css;
    doc.head.append(css);
    const s = doc.createElement('script');
    s.src = LEAFLET.js; s.async = true;
    s.onload = () => globalThis.L?.map ? resolve(globalThis.L) : reject(new Error('leaflet'));
    s.onerror = () => { loading = null; s.remove(); reject(new Error('leaflet')); };
    doc.head.append(s);
  });
}

/** Κοινή βάση: minZoom 10, όρια Ελλάδας, attribution OSM πάντα ορατό. */
export function mapOptions(){
  return {zoomControl: true, attributionControl: true, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, maxBounds: GREECE_BOUNDS, maxBoundsViscosity: 1};
}
// Αφαίρεση χάρτη χωρίς σφάλμα: αν είναι στη μέση animation zoom (π.χ. pinch ή «Είμαι εδώ τώρα» και αμέσως «Αποθήκευση εδώ»),
// περιμένει να τελειώσει — αλλιώς το Leaflet ψάχνει στοιχεία που έχουν φύγει (_leaflet_pos).
function removeMap(map){
  if(map._animatingZoom) return void map.once('zoomend', () => setTimeout(() => removeMap(map)));
  map.stop(); map.off(); map.remove();
}
function baseMap(L, el, {lat, lng, zoom}){
  const map = L.map(el, mapOptions()).setView([lat, lng], Math.max(MIN_ZOOM, zoom));
  map.attributionControl.setPrefix(false);
  L.tileLayer(TILES.url, {maxZoom: TILES.maxZoom, minZoom: MIN_ZOOM, attribution: TILES.attribution, referrerPolicy: TILES.referrerPolicy}).addTo(map);
  return map;
}
const pinIcon = (L, label, {faint = false, group = false} = {}) => L.divIcon({
  className: `map-pin${faint ? ' faint' : ''}${group ? ' group' : ''}`, html: `<span>${esc(label)}</span>`,
  iconSize: group ? [44, 38] : [30, 38], iconAnchor: group ? [22, 38] : [15, 38]});
const dotIcon = (L, faint) => L.divIcon({className: `map-dot${faint ? ' faint' : ''}`, html: '<span></span>', iconSize: [18, 18], iconAnchor: [9, 9]});
const shopIcon = L => L.divIcon({className: 'map-shop', html: '<span aria-hidden="true">🔧</span>', iconSize: [34, 34], iconAnchor: [17, 17]});

/**
 * Χάρτης περιοχής: πινέζες (δουλειές, αριθμημένες, με ομαδοποίηση) ή κουκίδες (πελάτες, χωρίς αριθμό), και το σημάδι του
 * συνεργείου αν υπάρχει (δεν μετράει στις πινέζες, δεν αλλάζει το κέντρο). city: η πόλη. onPick(items): πάτημα.
 * Επιστρέφει {destroy(), map}.
 */
export async function areaMap(el, {city, pins = [], dots = [], shop = null, onPick}){
  const L = await loadLeaflet();
  const pts = [...pins, ...dots].map(p => ({lat: p.loc.lat, lng: p.loc.lng}));
  const probe = baseMap(L, el, city);
  const v = viewFor(city, pts, list => probe.getBoundsZoom(L.latLngBounds(list.map(p => [p.lat, p.lng])), false, L.point(60, 60)));
  probe.setView([v.lat, v.lng], v.zoom, {animate: false});
  const map = probe;
  const layer = L.layerGroup().addTo(map);
  if(shop) L.marker([shop.lat, shop.lng], {icon: shopIcon(L), keyboard: false, zIndexOffset: -100, title: 'Το συνεργείο σου'}).addTo(map);
  function draw(){
    layer.clearLayers();
    for(const d of dots){
      const m = L.marker([d.loc.lat, d.loc.lng], {icon: dotIcon(L, d.faint), title: d.name});
      m.on('click', () => onPick([d]));
      layer.addLayer(m);
    }
    const xy = pins.map(p => ({...map.latLngToLayerPoint([p.loc.lat, p.loc.lng]), p}));
    for(const g of clusterPoints(xy)){
      const items = g.items.map(i => i.p), one = items.length === 1;
      const m = L.marker(map.layerPointToLatLng([g.x, g.y]), {icon: pinIcon(L, one ? String(items[0].n) : groupLabel(items), {faint: one && items[0].faint, group: !one}),
        keyboard: true, title: one ? `${items[0].n}. ${items[0].name}` : `${items.length} δουλειές`});
      m.on('click', () => onPick(items));
      layer.addLayer(m);
    }
  }
  map.on('zoomend', draw);
  draw();
  // Ο χάρτης μπορεί να κλείσει πριν τρέξει αυτό (π.χ. γρήγορη αλλαγή φίλτρου): ποτέ κλήση σε χάρτη που έφυγε.
  let alive = true;
  setTimeout(() => { if(alive) map.invalidateSize(); }, 50);
  return {map, destroy(){ if(!alive) return; alive = false; removeMap(map); }};
}
/** Ο χάρτης της μέρας στο Ημερολόγιο (ίδιοι κανόνες). */
export const dayMap = (el, pins, {onPick, city, shop = null}) => areaMap(el, {city, pins, shop, onPick});

// ── «Διόρθωση θέσης»: σταθερό σταυρόνημα, ο τεχνικός σέρνει τον χάρτη ──
/**
 * root: το #mapFix. loc: η τοποθεσία (ή null). text: η διεύθυνση του πελάτη (γεμίζει το κουτί αναζήτησης). city: η πόλη.
 * typeahead(opts): αναζήτηση την ώρα που γράφει (src/geocode.js, με σειρά απόστασης από την πόλη). onSave({lat, lng, result}).
 * Η θέση του κινητού ΔΕΝ αποθηκεύεται ποτέ· μόνο το σημείο του σταυρονήματος, όταν πατήσει «Αποθήκευση εδώ».
 */
export async function openFix(root, {title, text, loc, city, typeahead, onSave, onClose, env = globalThis}){
  const $ = s => root.querySelector(s);
  $('[data-fix-title]').textContent = title;
  $('[data-fix-text]').textContent = text || 'Χωρίς διεύθυνση';
  $('[data-fix-msg]').textContent = '';
  $('[data-fix-q]').value = text || '';
  $('[data-fix-results]').innerHTML = '';
  $('[data-fix-here]').hidden = !canLocateHere(env);          // ΜΟΝΟ σε κινητό
  root.hidden = false;
  document.documentElement.classList.add('fix-open');
  const L = await loadLeaflet();
  const start = fixStart({loc, city});                          // α) η θέση του πελάτη, αλλιώς γ) η πόλη (μέχρι να έρθει το β)
  root.dataset.from = start.from;
  const map = baseMap(L, $('[data-fix-map]'), start);
  let picked = null, me = null, touched = false, firstDone = start.from === 'a', alive = true;
  map.on('dragstart', () => { touched = true; });     // ο τεχνικός έσυρε τον χάρτη: δεν τον μετακινούμε πια εμείς
  const near = (a, b) => a && b && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;   // ±1 μ.
  const msg = t => { $('[data-fix-msg]').textContent = t; };
  const ta = typeahead({
    onResults(list){
      // β) η πρώτη απάντηση για τη διεύθυνση του πελάτη: ο χάρτης πάει στο πρώτο αποτέλεσμα (όχι πινέζα, όχι επιλογή).
      if(!alive) return;
      if(!firstDone && list.length && !touched){
        const b = fixStart({first: list[0], city});
        map.setView([b.lat, b.lng], b.zoom, {animate: false});
        root.dataset.from = b.from;
      }
      firstDone = true;
      $('[data-fix-results]').innerHTML = list.map((r, i) => `<button type="button" class="sug" data-r="${i}">${esc(r.label)}</button>`).join('') + (list.length ? CREDIT_HTML : '');
      if(list.length > 1) msg('Βρέθηκαν πολλές διευθύνσεις με αυτό το όνομα. Διάλεξε τη σωστή.');
      $('[data-fix-results]').querySelectorAll('[data-r]').forEach(btn => btn.onclick = () => {
        picked = list[+btn.dataset.r];
        map.setView([picked.lat, picked.lng], PIN_ZOOM + 1, {animate: false});
        $('[data-fix-results]').innerHTML = '';
        msg('Σύρε τον χάρτη αν χρειάζεται, ώστε το σταυρόνημα να πέσει πάνω στην είσοδο, και πάτα «Αποθήκευση εδώ».');
      });
    },
    onError(code){ firstDone = true; msg(`${messageFor(code)} Μπορείς να σύρεις τον χάρτη με το χέρι.`); },
  });
  $('[data-fix-q]').oninput = e => { firstDone = true; ta.input(e.target.value); };
  if(start.from !== 'a' && text) ta.input(text);
  $('[data-fix-here]').onclick = () => {
    if(!navigator.geolocation) return void msg('Το κινητό δεν δίνει τοποθεσία· σύρε τον χάρτη με το χέρι.');
    msg('Βρίσκω πού είσαι…');
    // Άδεια τοποθεσίας ΜΟΝΟ τώρα, στο πάτημα. Η θέση του τεχνικού δεν αποθηκεύεται πουθενά.
    navigator.geolocation.getCurrentPosition(pos => {
      const {latitude: lat, longitude: lng, accuracy} = pos.coords;
      me?.remove();
      me = L.circle([lat, lng], {radius: accuracy, className: 'map-acc', interactive: false}).addTo(map);
      map.setView([lat, lng], accuracy > 200 ? 16 : 18, {animate: false});
      picked = null; touched = true;
      msg(accuracy > GPS_OK_METERS
        ? `Ακρίβεια περίπου ±${Math.round(accuracy)} μ. Σύρε τον χάρτη ώστε το σταυρόνημα να πέσει πάνω στην είσοδο και πάτα «Αποθήκευση εδώ».`
        : `Ακρίβεια περίπου ±${Math.round(accuracy)} μ. Αν το σταυρόνημα είναι στην είσοδο, πάτα «Αποθήκευση εδώ».`);
    }, () => msg('Δεν δόθηκε άδεια τοποθεσίας. Σύρε τον χάρτη με το χέρι.'),
    {enableHighAccuracy: true, timeout: 15000, maximumAge: 0});
  };
  const close = () => {
    if(!alive) return;
    alive = false;
    ta.cancel(); removeMap(map); root.hidden = true;
    document.documentElement.classList.remove('fix-open');
    onClose?.();
  };
  $('[data-fix-cancel]').onclick = close;
  $('[data-fix-save]').onclick = () => {
    const ctr = map.getCenter(), at = {lat: ctr.lat, lng: ctr.lng};
    onSave({...at, result: near(at, picked) ? picked : null});
    close();
  };
  setTimeout(() => { if(alive) map.invalidateSize(); }, 50);
  return {close, map};
}
