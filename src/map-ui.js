// Χάρτης (MAP_ENABLED) με Leaflet από το vendor/ (χωρίς CDN). Αυτό το αρχείο και η βιβλιοθήκη φορτώνονται ΜΟΝΟ όταν
// ανοίξει ένας χάρτης (import() από το src/app.js)· με το flag κλειστό δεν φορτώνεται τίποτα, και τίποτα από αυτά δεν
// μπαίνει στο precache (tools/sw-manifest.mjs, EXCLUDE). Τα tiles δεν μπαίνουν ΠΟΤΕ στην cache του service worker.
//
// Tiles: tile.openstreetmap.org — επιτρέπεται μόνο για μικρή χρήση (το /max/, μόνο η ομάδα), χωρίς προφόρτωση/offline.
// ΠΡΙΝ ανοίξει σε όλους τους τεχνικούς: αλλάζει ΜΟΝΟ η σταθερά TILES (και το img-src του CSP) σε πάροχο tiles.
// Οι όροι του OSM ζητούν σωστό Referer: η σελίδα στέλνει «no-referrer», οπότε στα tiles στέλνεται ΜΟΝΟ το origin.
import { clusterPoints, groupLabel, GPS_OK_METERS } from './day-map.js';
import { esc } from './html.js';
import { CREDIT_HTML } from './geocode.js';

export const TILES = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  host: 'https://tile.openstreetmap.org',
  attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  maxZoom: 19,
  referrerPolicy: 'strict-origin-when-cross-origin',
};
export const LEAFLET = {js: 'vendor/leaflet-1.9.4/leaflet.js', css: 'vendor/leaflet-1.9.4/leaflet.css'};
const GREECE = {lat: 38.3, lng: 23.8, zoom: 7};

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

function baseMap(L, el, {lat, lng, zoom}){
  const map = L.map(el, {zoomControl: true, attributionControl: true}).setView([lat, lng], zoom);
  map.attributionControl.setPrefix(false);      // το «© OpenStreetMap contributors» μένει ΠΑΝΤΑ ορατό
  L.tileLayer(TILES.url, {maxZoom: TILES.maxZoom, attribution: TILES.attribution, referrerPolicy: TILES.referrerPolicy}).addTo(map);
  return map;
}
const pinIcon = (L, label, {faint = false, group = false} = {}) => L.divIcon({
  className: `map-pin${faint ? ' faint' : ''}${group ? ' group' : ''}`, html: `<span>${esc(label)}</span>`,
  iconSize: group ? [44, 38] : [30, 38], iconAnchor: group ? [22, 38] : [15, 38]});

// ── Χάρτης ημέρας ──
/**
 * Οι πινέζες της μέρας (plan.pins από το dayPlan). onPick(items): πάτημα σε πινέζα ή ομάδα.
 * Επιστρέφει {destroy()}. Ομαδοποίηση από την αρχή σε κάθε zoom (pixels).
 */
export async function dayMap(el, pins, {onPick}){
  const L = await loadLeaflet();
  const first = pins[0]?.loc;
  const map = baseMap(L, el, first ? {lat: first.lat, lng: first.lng, zoom: 14} : GREECE);
  if(pins.length > 1) map.fitBounds(L.latLngBounds(pins.map(p => [p.loc.lat, p.loc.lng])), {padding: [40, 40], maxZoom: 16});
  const layer = L.layerGroup().addTo(map);
  function draw(){
    layer.clearLayers();
    const pts = pins.map(p => ({...map.latLngToLayerPoint([p.loc.lat, p.loc.lng]), p}));
    for(const g of clusterPoints(pts)){
      const items = g.items.map(i => i.p), one = items.length === 1;
      const at = map.layerPointToLatLng([g.x, g.y]);
      const m = L.marker(at, {icon: pinIcon(L, one ? String(items[0].n) : groupLabel(items), {faint: one && items[0].faint, group: !one}),
        keyboard: true, title: one ? `${items[0].n}. ${items[0].name}` : `${items.length} δουλειές`});
      m.on('click', () => onPick(items));
      layer.addLayer(m);
    }
  }
  map.on('zoomend', draw);
  draw();
  setTimeout(() => map.invalidateSize(), 50);
  return {destroy(){ map.remove(); }};
}

// ── «Διόρθωση στον χάρτη»: σταθερό σταυρόνημα, ο τεχνικός σέρνει τον χάρτη ──
/**
 * root: το #mapFix. start: {lat, lng} ή null. bias: κέντρο προτίμησης. search(text): η αναζήτηση (typeahead από το
 * src/geocode.js). onSave({lat, lng, result}): «Αποθήκευση εδώ» (result: το αποτέλεσμα που διάλεξε, αν το σταυρόνημα
 * έμεινε πάνω του). Η θέση του κινητού ΔΕΝ αποθηκεύεται ποτέ· μόνο το σημείο του σταυρονήματος, όταν πατήσει αποθήκευση.
 */
export async function openFix(root, {title, text, start, bias, typeahead, onSave, onClose}){
  const $ = s => root.querySelector(s);
  $('[data-fix-title]').textContent = title;
  $('[data-fix-text]').textContent = text || 'Χωρίς διεύθυνση';
  $('[data-fix-msg]').textContent = '';
  $('[data-fix-q]').value = text || '';
  $('[data-fix-results]').innerHTML = '';
  root.hidden = false;
  document.documentElement.classList.add('fix-open');
  const L = await loadLeaflet();
  const c = start || bias || GREECE;
  const map = baseMap(L, $('[data-fix-map]'), {lat: c.lat, lng: c.lng, zoom: start ? 18 : bias ? 13 : GREECE.zoom});
  let picked = null, me = null;
  const near = (a, b) => a && b && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;   // ±1 μ.
  const ta = typeahead({
    onResults(list){
      $('[data-fix-results]').innerHTML = list.map((r, i) => `<button type="button" class="sug" data-r="${i}">${esc(r.label)}</button>`).join('') + (list.length ? CREDIT_HTML : '');
      $('[data-fix-results]').querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
        picked = list[+b.dataset.r];
        map.setView([picked.lat, picked.lng], 18);
        $('[data-fix-results]').innerHTML = '';
        $('[data-fix-msg]').textContent = 'Σύρε τον χάρτη αν χρειάζεται, ώστε το σταυρόνημα να πέσει πάνω στην είσοδο.';
      });
    },
    onError(code){ $('[data-fix-msg]').textContent = code === 'offline' ? 'Η αναζήτηση θέλει σήμα· σύρε τον χάρτη με το χέρι.' : 'Η αναζήτηση δεν έγινε τώρα· σύρε τον χάρτη με το χέρι.'; },
  });
  $('[data-fix-q]').oninput = e => ta.input(e.target.value);
  if(!start && text) ta.input(text);
  $('[data-fix-here]').onclick = () => {
    if(!navigator.geolocation) return void ($('[data-fix-msg]').textContent = 'Το κινητό δεν δίνει τοποθεσία· σύρε τον χάρτη με το χέρι.');
    $('[data-fix-msg]').textContent = 'Βρίσκω πού είσαι…';
    // Άδεια τοποθεσίας ΜΟΝΟ τώρα, στο πάτημα. Η θέση του τεχνικού δεν αποθηκεύεται πουθενά.
    navigator.geolocation.getCurrentPosition(pos => {
      const {latitude: lat, longitude: lng, accuracy} = pos.coords;
      me?.remove();
      me = L.circle([lat, lng], {radius: accuracy, className: 'map-acc', interactive: false}).addTo(map);
      map.setView([lat, lng], accuracy > 200 ? 16 : 18);
      picked = null;
      $('[data-fix-msg]').textContent = accuracy > GPS_OK_METERS
        ? `Ακρίβεια περίπου ±${Math.round(accuracy)} μ. Σύρε τον χάρτη ώστε το σταυρόνημα να πέσει πάνω στην είσοδο και πάτα «Αποθήκευση εδώ».`
        : `Ακρίβεια περίπου ±${Math.round(accuracy)} μ. Αν το σταυρόνημα είναι στην είσοδο, πάτα «Αποθήκευση εδώ».`;
    }, () => { $('[data-fix-msg]').textContent = 'Δεν δόθηκε άδεια τοποθεσίας. Σύρε τον χάρτη με το χέρι.'; },
    {enableHighAccuracy: true, timeout: 15000, maximumAge: 0});
  };
  const close = () => {
    ta.cancel(); map.remove(); root.hidden = true;
    document.documentElement.classList.remove('fix-open');
    onClose?.();
  };
  $('[data-fix-cancel]').onclick = close;
  $('[data-fix-save]').onclick = () => {
    const ctr = map.getCenter(), at = {lat: ctr.lat, lng: ctr.lng};
    onSave({...at, result: near(at, picked) ? picked : null});
    close();
  };
  setTimeout(() => map.invalidateSize(), 50);
  return {close};
}
