// Χάρτης (MAP_ENABLED) με MapLibre από το vendor/ (χωρίς CDN) και το δικό μας σχέδιο (src/map-style.js). Αυτό το αρχείο και η
// βιβλιοθήκη φορτώνονται ΜΟΝΟ όταν ανοίξει ένας χάρτης (import() από το src/app.js)· με το flag κλειστό δεν φορτώνεται τίποτα,
// και τίποτα από αυτά δεν μπαίνει στο precache (tools/sw-manifest.mjs, EXCLUDE). Τα στοιχεία του χάρτη δεν μπαίνουν ΠΟΤΕ
// στην cache του service worker.
//
// ΚΑΘΕ χάρτης: minZoom 10 (επίπεδο πόλης) και όρια μέσα στην Ελλάδα — κανένας δεν ανοίγει ποτέ σε όλη την Ελλάδα.
// Αφετηρία: όσο πιο κοντά χωράνε όλες οι πινέζες, αλλιώς η πόλη του τεχνικού. Οι αποφάσεις είναι στο src/day-map.js.
//
// Στοιχεία δρόμων: OpenFreeMap (από το OpenStreetMap), χωρίς κλειδί και χωρίς λογαριασμό. Βλέπει μόνο ποιο κομμάτι χάρτη
// ζητήθηκε, ποτέ πελάτη ή διεύθυνση. Αλλαγή παρόχου: ΜΟΝΟ η σταθερά TILES (και το connect-src του CSP).
import { clusterPoints, groupLabel, GPS_OK_METERS, openZoom, keepBase, fixStart, canLocateHere, PIN_ZOOM } from './day-map.js';
import { MIN_ZOOM, MAX_ZOOM, GREECE_BOUNDS } from './cities.js';
import { styleFor, signImage, housePin, LAYERS_ON } from './map-style.js';
import { esc } from './html.js';
import { CREDIT_HTML, messageFor } from './geocode.js';

export const TILES = {
  source: 'https://tiles.openfreemap.org/planet',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
};
// Η εκδοχή «csp» της βιβλιοθήκης: ο worker είναι δικό μας αρχείο (worker-src 'self'), όχι blob.
export const MAPLIBRE = {js: 'vendor/maplibre-gl-5.7.3/maplibre-gl-csp.js', worker: 'vendor/maplibre-gl-5.7.3/maplibre-gl-csp-worker.js', css: 'vendor/maplibre-gl-5.7.3/maplibre-gl.css'};

let loading = null;
/** Το MapLibre, μία φορά. Χωρίς σήμα/αρχείο: απορρίπτεται — ο καλών απλώς δεν δείχνει χάρτη. */
export function loadMapLibre(doc = document){
  if(globalThis.maplibregl?.Map) return Promise.resolve(globalThis.maplibregl);
  return loading ??= new Promise((resolve, reject) => {
    const css = doc.createElement('link');
    css.rel = 'stylesheet'; css.href = MAPLIBRE.css;
    // Πριν από το CSS της εφαρμογής: οι δικοί μας κανόνες κερδίζουν.
    doc.head.prepend(css);
    const s = doc.createElement('script');
    s.src = MAPLIBRE.js; s.async = true;
    s.onload = () => { const M = globalThis.maplibregl; if(!M?.Map) return reject(new Error('maplibre')); M.setWorkerUrl(new URL(MAPLIBRE.worker, doc.baseURI).href); resolve(M); };
    s.onerror = () => { loading = null; s.remove(); reject(new Error('maplibre')); };
    doc.head.append(s);
  });
}

// ── Σχέδιο και σήματα που διάλεξε, σε αυτή τη συσκευή (καμία πληροφορία για δουλειές ή πελάτες) ──
const VIEW = 'ergolav.map.view';
const darkNow = (doc = document) => doc.documentElement.dataset.theme ? doc.documentElement.dataset.theme === 'dark' : !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches;
export function readView(){
  let v; try { v = JSON.parse(localStorage.getItem(VIEW) || '{}'); } catch { /* χωρίς μνήμη */ }
  const on = {...LAYERS_ON};
  for(const k of Object.keys(on)) if(typeof v?.on?.[k] === 'boolean') on[k] = v.on[k];
  return {look: ['blue', 'warm', 'night'].includes(v?.look) ? v.look : darkNow() ? 'night' : 'blue', on};
}
export function saveView(patch){
  try { localStorage.setItem(VIEW, JSON.stringify({...JSON.parse(localStorage.getItem(VIEW) || '{}'), ...patch})); } catch { /* χωρίς μνήμη: ισχύει μέχρι να κλείσει */ }
}

/** Κοινή βάση: minZoom 10, όρια Ελλάδας, attribution πάντα ορατό. Τα zoom εδώ και στο day-map.js: κλίμακα 256 px. */
export function mapOptions(){
  return {attributionControl: {compact: false}, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, maxBounds: GREECE_BOUNDS};
}
const gl = z => z - 1;                                       // το MapLibre μετρά σε πλακίδια 512 px: ένα λιγότερο
const at = p => [p.lng, p.lat];
const still = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function baseMap(M, el, {lat, lng, zoom}, view = readView()){
  const o = mapOptions(), [[s, w], [n, e]] = o.maxBounds;
  const map = new M.Map({container: el, ...o, minZoom: gl(o.minZoom), maxZoom: gl(o.maxZoom), maxBounds: [[w, s], [e, n]],
    center: [lng, lat], zoom: gl(Math.max(MIN_ZOOM, zoom)), style: styleFor(view.look, view.on, TILES), dragRotate: false, pitchWithRotate: false, touchPitch: false,
    locale: {'NavigationControl.ZoomIn': 'Πιο κοντά', 'NavigationControl.ZoomOut': 'Πιο μακριά', 'Map.Title': 'Χάρτης'}});
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
  map.addControl(new M.NavigationControl({showCompass: false}), 'top-right');
  map.on('styleimagemissing', e => { if(view.on[e.id] !== undefined && !map.hasImage(e.id)) map.addImage(e.id, signImage(e.id, view.look), {pixelRatio: 2}); });
  return map;
}
/** Λάθος πριν φανεί έστω ένα κομμάτι: ο πάροχος δεν απαντά. Μετά, ένα κομμάτι που λείπει δεν είναι είδηση. */
function onNoMap(map, fn){
  let settled = false;
  map.on('sourcedata', e => { if(e.sourceId === 'm' && e.tile) settled = true; });
  map.on('error', e => { if(e.sourceId === 'm' && !settled){ settled = true; fn(); } });
}
const moveTo = (map, {lat, lng, zoom}) => map.jumpTo({center: [lng, lat], zoom: gl(Math.max(MIN_ZOOM, zoom))});
function button(cls, html, label, onClick){
  const b = document.createElement('button');
  b.type = 'button'; b.className = cls; b.innerHTML = html; b.title = label; b.setAttribute('aria-label', label);
  b.onclick = e => { e.stopPropagation(); onClick(); };
  return b;
}

/**
 * Χάρτης περιοχής: πινέζες (δουλειές, αριθμημένες, με ομαδοποίηση) ή κουκίδες (πελάτες, χωρίς αριθμό), και το σπιτάκι της
 * βάσης αν υπάρχει (δεν μετράει στις πινέζες, δεν απομακρύνει τον χάρτη). city: η πόλη. onPick(items): πάτημα πινέζας.
 * onShop(): πάτημα στο σπιτάκι. onFail(): ο πάροχος του χάρτη δεν απαντά (οι πινέζες μένουν).
 * Επιστρέφει {destroy(), overview(), pick(item), focus(item), showBase(), setLook(look), setLayer(k, on), map}.
 */
export async function areaMap(el, {city, pins = [], dots = [], shop = null, onPick, onShop = null, onFail = () => {}}){
  const M = await loadMapLibre(), view = readView();
  const map = baseMap(M, el, city, view), pts = [...pins, ...dots].map(p => at(p.loc));
  let alive = true, touched = false, picked = null, marks = [];
  const box = list => list.reduce((b, c) => b.extend(c), new M.LngLatBounds(list[0], list[0]));
  /** Η αρχική εικόνα: όσο πιο κοντά γίνεται ώστε να φαίνονται όλες. Η βάση μπαίνει μόνο αν δεν μας απομακρύνει. */
  function overview(duration = still() ? 0 : 700){
    const padding = {top: onShop ? 106 : 62, bottom: 34, left: 30, right: 62};
    const cam = list => { const c = map.cameraForBounds(box(list), {padding, maxZoom: gl(PIN_ZOOM)}); return c && {...c, z: openZoom(pts.length, c.zoom + 1)}; };
    touched = false; pick(null);
    const near = pts.length ? cam(pts) : null, both = near && shop ? cam([...pts, at(shop)]) : null;
    const c = both && keepBase(near.zoom, both.zoom) ? both : near;
    if(c?.z) map.easeTo({center: c.center, zoom: gl(c.z), duration}); else map.easeTo({center: at(city), zoom: gl(Math.max(MIN_ZOOM, city.zoom)), duration});
  }
  function pick(item){ picked = item; for(const m of marks) m.getElement().classList.toggle('on', !!item && m.items.includes(item)); }
  function draw(){
    for(const m of marks) m.remove();
    marks = [];
    const add = (b, p, items, anchor) => { const m = new M.Marker({element: b, anchor}).setLngLat(p).addTo(map); m.items = items; marks.push(m); };
    for(const d of dots) add(button(`map-dot${d.faint ? ' faint' : ''}`, '<span></span>', d.name, () => onPick([d])), at(d.loc), [d], 'center');
    const xy = pins.map(p => { const {x, y} = map.project(at(p.loc)); return {x, y, p}; });
    for(const g of clusterPoints(xy)){
      const items = g.items.map(i => i.p), one = items.length === 1;
      add(button(`map-pin${one && items[0].faint ? ' faint' : ''}${one ? '' : ' group'}`, `<span>${esc(one ? String(items[0].n) : groupLabel(items))}</span>`,
        one ? `${items[0].n}. ${items[0].name}` : `${items.length} δουλειές`, () => onPick(items)), one ? at(items[0].loc) : map.unproject([g.x, g.y]), items, 'bottom');
    }
    pick(picked);
  }
  if(shop){
    const name = shop.kind === 'home' ? 'Το σπίτι σου' : 'Το συνεργείο σου';
    new M.Marker({element: button('map-shop', housePin(shop.kind), name, () => onShop?.()), anchor: 'bottom'}).setLngLat(at(shop)).addTo(map);
  }
  overview(0); draw();
  map.on('zoomend', draw);
  for(const e of ['dragstart', 'zoomstart']) map.on(e, o => { if(o.originalEvent) touched = true; });
  map.on('resize', () => { if(alive && !touched && !picked) overview(0); });
  onNoMap(map, () => { if(alive) onFail(); });
  return {map, overview, pick,
    focus(item){ pick(item); map.easeTo({center: at(item.loc), zoom: Math.max(map.getZoom(), gl(PIN_ZOOM - 1)), duration: still() ? 0 : 900}); },
    /** Εκεί που μόλις έβαλε τη βάση του: να τη δει, ακόμα κι αν είναι μακριά από τις δουλειές. */
    showBase(){ if(shop){ touched = true; map.easeTo({center: at(shop), zoom: Math.max(map.getZoom(), gl(PIN_ZOOM - 2)), duration: still() ? 0 : 700}); } },
    setLook(look){ view.look = look; saveView({look}); map.setStyle(styleFor(look, view.on, TILES), {diff: false}); },
    setLayer(k, on){ view.on[k] = on; saveView({on: view.on}); if(map.getLayer(k)) map.setLayoutProperty(k, 'visibility', on ? 'visible' : 'none'); },
    destroy(){ if(!alive) return; alive = false; map.remove(); }};
}
/** Ο χάρτης της μέρας στο Ημερολόγιο (ίδιοι κανόνες). */
export const dayMap = (el, pins, {onPick, city, shop = null}) => areaMap(el, {city, pins, shop, onPick});

/** Κύκλος ακρίβειας γύρω από μια θέση, σε μέτρα. */
function circle({lat, lng}, radius){
  const ring = Array.from({length: 49}, (_, i) => { const a = i / 24 * Math.PI; return [lng + radius * Math.cos(a) / (111320 * Math.cos(lat * Math.PI / 180)), lat + radius * Math.sin(a) / 110540]; });
  return {type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: [ring]}};
}

// ── «Διόρθωση θέσης»: σταθερό σταυρόνημα, ο τεχνικός σέρνει τον χάρτη ──
/**
 * root: το #mapFix. loc: η τοποθεσία (ή null). text: η διεύθυνση του πελάτη (γεμίζει το κουτί αναζήτησης). city: η πόλη.
 * typeahead(opts): αναζήτηση την ώρα που γράφει (src/geocode.js, με σειρά απόστασης από την πόλη). onSave({lat, lng, result}).
 * base: {kind} → βάζουμε τη ΒΑΣΗ του τεχνικού: σπιτάκι αντί για σταυρόνημα, επιλογή συνεργείο/σπίτι (γυρίζει στο onSave), και
 * onNone() για το «Δεν έχω βάση».
 * Η θέση του κινητού ΔΕΝ αποθηκεύεται ποτέ· μόνο το σημείο του σταυρονήματος, όταν πατήσει «Αποθήκευση εδώ».
 */
export async function openFix(root, {title, text, loc, city, typeahead, onSave, onClose, base = null, onNone = null, env = globalThis}){
  const $ = s => root.querySelector(s);
  $('[data-fix-title]').textContent = title;
  $('[data-fix-text]').textContent = base ? 'Σύρε τον χάρτη μέχρι η πινέζα να δείχνει το σημείο σου. Τη βλέπεις μόνο εσύ.' : text || 'Χωρίς διεύθυνση';
  let kind = base?.kind === 'home' ? 'home' : 'shop';
  const aim = $('[data-fix-aim]'), kinds = $('[data-fix-kind]');
  const showKind = () => { aim.innerHTML = base ? housePin(kind) : ''; aim.className = base ? 'fix-house' : 'crosshair'; kinds.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === kind))); };
  const aimName = base ? 'η πινέζα' : 'το σταυρόνημα';
  kinds.hidden = !base; showKind();
  kinds.onclick = e => { const b = e.target.closest('[data-kind]'); if(b){ kind = b.dataset.kind; showKind(); } };
  $('[data-fix-none]').hidden = !onNone;
  $('[data-fix-msg]').textContent = '';
  $('[data-fix-q]').value = text || '';
  $('[data-fix-results]').innerHTML = '';
  $('[data-fix-here]').hidden = !canLocateHere(env);          // ΜΟΝΟ σε κινητό
  root.hidden = false;
  document.documentElement.classList.add('fix-open');
  // Το «Άκυρο» δουλεύει από την πρώτη στιγμή, και όσο ακόμα κατεβαίνει ο χάρτης.
  let alive = true, ta = null, map = null;
  const save = $('[data-fix-save]');
  save.disabled = true;
  const close = () => {
    if(!alive) return;
    alive = false;
    ta?.cancel(); map?.remove(); root.hidden = true;
    document.documentElement.classList.remove('fix-open');
    onClose?.();
  };
  $('[data-fix-cancel]').onclick = close;
  const M = await loadMapLibre();
  if(!alive) return null;
  save.disabled = false;
  const start = fixStart({loc, city});                          // α) η θέση του πελάτη, αλλιώς γ) η πόλη (μέχρι να έρθει το β)
  root.dataset.from = start.from;
  map = baseMap(M, $('[data-fix-map]'), start);
  let picked = null, touched = false, firstDone = start.from === 'a';
  map.on('dragstart', () => { touched = true; });     // ο τεχνικός έσυρε τον χάρτη: δεν τον μετακινούμε πια εμείς
  const near = (a, b) => a && b && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;   // ±1 μ.
  const msg = t => { $('[data-fix-msg]').textContent = t; };
  // Χωρίς χάρτη δεν αποθηκεύεται θέση στα τυφλά: μόνο από την αναζήτηση ή από το «Είμαι εδώ τώρα».
  onNoMap(map, () => { if(alive && !picked){ save.disabled = true; msg('Ο χάρτης δεν φόρτωσε τώρα. Δοκίμασε ξανά σε λίγο.'); } });
  ta = typeahead({
    onResults(list){
      // β) η πρώτη απάντηση για τη διεύθυνση του πελάτη: ο χάρτης πάει στο πρώτο αποτέλεσμα (όχι πινέζα, όχι επιλογή).
      if(!alive) return;
      if(!firstDone && list.length && !touched){
        const b = fixStart({first: list[0], city});
        moveTo(map, b);
        root.dataset.from = b.from;
      }
      firstDone = true;
      $('[data-fix-results]').innerHTML = list.map((r, i) => `<button type="button" class="sug" data-r="${i}">${esc(r.label)}</button>`).join('') + (list.length ? CREDIT_HTML : '');
      if(list.length > 1) msg('Βρέθηκαν πολλές διευθύνσεις με αυτό το όνομα. Διάλεξε τη σωστή.');
      $('[data-fix-results]').querySelectorAll('[data-r]').forEach(btn => btn.onclick = () => {
        picked = list[+btn.dataset.r]; save.disabled = false;
        moveTo(map, {...picked, zoom: PIN_ZOOM + 1});
        $('[data-fix-results]').innerHTML = '';
        msg(`Σύρε τον χάρτη αν χρειάζεται, ώστε ${aimName} να πέσει πάνω στην είσοδο, και πάτα «Αποθήκευση εδώ».`);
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
      map.getSource('acc')?.setData(circle({lat, lng}, accuracy));
      moveTo(map, {lat, lng, zoom: accuracy > 200 ? 16 : 18});
      picked = null; touched = true; save.disabled = false;
      msg(accuracy > GPS_OK_METERS
        ? `Ακρίβεια περίπου ±${Math.round(accuracy)} μ. Σύρε τον χάρτη ώστε ${aimName} να πέσει πάνω στην είσοδο και πάτα «Αποθήκευση εδώ».`
        : `Ακρίβεια περίπου ±${Math.round(accuracy)} μ. Αν ${aimName} είναι στην είσοδο, πάτα «Αποθήκευση εδώ».`);
    }, () => msg('Δεν δόθηκε άδεια τοποθεσίας. Σύρε τον χάρτη με το χέρι.'),
    {enableHighAccuracy: true, timeout: 15000, maximumAge: 0});
  };
  $('[data-fix-save]').onclick = () => {
    const ctr = map.getCenter(), at = {lat: ctr.lat, lng: ctr.lng};
    onSave({...at, result: near(at, picked) ? picked : null, ...(base && {kind})});
    close();
  };
  $('[data-fix-none]').onclick = () => { onNone?.(); close(); };
  return {close, map};
}
