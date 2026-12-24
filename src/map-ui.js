// Χάρτης (MAP_ENABLED) με MapLibre από το vendor/ (χωρίς CDN) και το δικό μας σχέδιο (src/map-style.js). Αυτό το αρχείο και η
// βιβλιοθήκη φορτώνονται ΜΟΝΟ όταν ανοίξει ένας χάρτης (import() από το src/app.js)· με το flag κλειστό δεν φορτώνεται τίποτα,
// και τίποτα από αυτά δεν μπαίνει στο precache (tools/sw-manifest.mjs, EXCLUDE). Τα στοιχεία του χάρτη δεν μπαίνουν ΠΟΤΕ
// στην cache του service worker.
//
// ΚΑΘΕ χάρτης: minZoom 10 (επίπεδο πόλης) και όρια μέσα στην Ελλάδα — κανένας δεν ανοίγει ποτέ σε όλη την Ελλάδα.
// Ο χάρτης της μέρας ανοίγει από ψηλά, με όλες τις πινέζες και τη βάση μέσα (έως OPEN_MIN, περίπου ένας νομός). Οι αποφάσεις είναι στο src/day-map.js.
//
// Στοιχεία δρόμων: OpenFreeMap (από το OpenStreetMap), χωρίς κλειδί και χωρίς λογαριασμό. Βλέπει μόνο ποιο κομμάτι χάρτη
// ζητήθηκε, ποτέ πελάτη ή διεύθυνση. Αλλαγή παρόχου: ΜΟΝΟ η σταθερά TILES (και το connect-src του CSP).
import { clusterPoints, groupLabel, GPS_OK_METERS, openZoom, keepBase, bestCenter, edgePoint, slide, OPEN_MIN, fixStart, canLocateHere, PIN_ZOOM } from './day-map.js';
import { MIN_ZOOM, MAX_ZOOM, GREECE_BOUNDS } from './cities.js';
import { styleFor, signImage, housePin, LAYERS_ON } from './map-style.js';
import { esc } from './html.js';
import { CREDIT_HTML, messageFor } from './geocode.js';
import { searchDown, markSearch } from './address-box.js';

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
function baseMap(M, el, {lat, lng, zoom}, view = readView(), min = MIN_ZOOM, zoomButtons = true){
  const o = {...mapOptions(), minZoom: min}, [[s, w], [n, e]] = o.maxBounds;
  const map = new M.Map({container: el, ...o, minZoom: gl(o.minZoom), maxZoom: gl(o.maxZoom), maxBounds: [[w, s], [e, n]],
    center: [lng, lat], zoom: gl(Math.max(MIN_ZOOM, zoom)), style: styleFor(view.look, view.on, TILES), pixelRatio: Math.min(globalThis.devicePixelRatio || 1, 2), fadeDuration: still() ? 0 : 200, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    locale: {'NavigationControl.ZoomIn': 'Πιο κοντά', 'NavigationControl.ZoomOut': 'Πιο μακριά', 'Map.Title': 'Χάρτης'}});
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
  if(zoomButtons) map.addControl(new M.NavigationControl({showCompass: false}), 'top-right');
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

/** Ο χώρος που πιάνουν η ετικέτα, τα κουμπιά και το ύψος της πινέζας: τα σημεία μένουν μέσα από αυτόν, με αέρα γύρω. */
const PIN_H = 58, PAD = {top: PIN_H + 8, bottom: 36, left: 36, right: 66};
/**
 * Χάρτης περιοχής: πινέζες (δουλειές, αριθμημένες, με ομαδοποίηση) ή κουκίδες (πελάτες, χωρίς αριθμό), και το σπιτάκι της
 * βάσης αν υπάρχει. Ανοίγει ΠΑΝΤΑ από ψηλά, ίδια κάθε φορά· κοντά πάει μόνο με focus(). small: μέσα στη σελίδα — το ένα
 * δάχτυλο και η ροδέλα κυλούν τη σελίδα, όχι τον χάρτη.
 * labelBottom(): ως πού φτάνει η ετικέτα πάνω στον χάρτη, για να μην κρύβει πινέζες. over(): ό,τι στέκεται πάνω στον χάρτη.
 * onPick(items): πάτημα σε πινέζα (πολλά items: ίδιο ακριβώς σημείο). onShop(): πάτημα στο σπιτάκι. onAway(bool): έφυγε από
 * την αρχική εικόνα ή γύρισε. onFail(): ο πάροχος του χάρτη δεν απαντά (οι πινέζες μένουν).
 */
export async function areaMap(el, {city, pins = [], dots = [], shop = null, small = false, labelBottom = () => 0, over = () => [], onPick, onShop = null, onAway = () => {}, onFail = () => {}}){
  const M = await loadMapLibre(), view = readView();
  const map = baseMap(M, el, city, view, OPEN_MIN, !small);
  let alive = true, away = false, picked = null, marks = [], home = null, zoomer = null;
  const edge = document.createElement('div');
  edge.className = 'map-edge'; el.append(edge);
  const pts = () => [...pins, ...dots].map(p => at(p.loc));
  const box = list => list.reduce((b, c) => b.extend(c), new M.LngLatBounds(list[0], list[0]));
  const pad = () => ({...PAD, top: Math.min(Math.max(PAD.top, labelBottom() + PIN_H), el.clientHeight * .58)});
  const setAway = v => { if(away !== v){ away = v; onAway(v); } edges(); };

  /** Όλη η μέρα από ψηλά: όλες οι πινέζες και η βάση. */
  function overview(duration = still() ? 0 : 700){
    const list = pts(), cam = l => { const c = map.cameraForBounds(box(l), {padding: pad()}); return c && {center: c.center, fit: c.zoom + 1}; };
    const jobs = list.length ? cam(list) : null, both = jobs && shop ? cam([...list, at(shop)]) : null;
    let to = null;
    if(both && keepBase(both.fit)) to = {center: both.center, z: openZoom(list.length + 1, both.fit)};
    else if(jobs){
      const z = openZoom(list.length, jobs.fit);
      if(z) to = {center: jobs.center, z};
      else {
        // Σκόρπιες σε όλη τη χώρα: οι περισσότερες μαζί· οι υπόλοιπες φαίνονται στην άκρη.
        const px = 512 * 2 ** gl(OPEN_MIN), P = p => { const c = M.MercatorCoordinate.fromLngLat(p); return [c.x * px, c.y * px]; }, m = pad(), w = el.clientWidth, h = el.clientHeight;
        to = {z: OPEN_MIN, center: bestCenter(list, (a, b) => { const [ax, ay] = P(a), [bx, by] = P(b); return Math.abs(ax - bx) < w / 2 - Math.max(m.left, m.right) && by - ay < h / 2 - m.bottom && ay - by < h / 2 - m.top; })};
      }
    }
    setAway(false);
    map.easeTo({center: to?.center ?? at(city), zoom: gl(to?.z ?? Math.max(MIN_ZOOM, city.zoom)), duration});
  }
  /** Τονίζει την πινέζα, χωρίς να κουνήσει τον χάρτη. */
  function pick(item){ picked = item; for(const m of marks) m.getElement().classList.toggle('on', !!item && m.items.includes(item)); }
  /** Ό,τι δεν χώρεσε στην αρχική εικόνα (μακρινή βάση, μακρινή δουλειά): κολλημένο στην άκρη, με βελάκι προς τα εκεί. */
  function edges(){
    edge.replaceChildren();
    if(away || !alive) return;
    const w = el.clientWidth, h = el.clientHeight, m = {top: 26, bottom: 42, left: 26, right: 26}, o = el.getBoundingClientRect();
    const boxes = over().filter(e => e.offsetParent).map(e => e.getBoundingClientRect()).map(b => ({left: b.left - o.left, right: b.right - o.left, top: b.top - o.top, bottom: b.bottom - o.top}));
    const put = (p, html, label, go) => {
      const to = map.project(p);
      if(!edgePoint(to, w, h, {top: 0, bottom: 0, left: 0, right: 0})) return;
      const e = slide(edgePoint(to, w, h, m), boxes, w, h, m, 32), b = button('edge', `<i style="transform:rotate(${Math.round(Math.atan2(to.y - e.y, to.x - e.x) * 180 / Math.PI)}deg)"></i>${html}`, label, go);
      b.style.left = e.x + 'px'; b.style.top = e.y + 'px';
      boxes.push({left: e.x - 20, right: e.x + 20, top: e.y - 20, bottom: e.y + 20}); edge.append(b);
    };
    if(shop && pts().length) put(at(shop), '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5L3 11h2.500v8.500h5v-5.500h3v5.500h5V11H21z"/></svg></span>', `${baseName()} είναι πιο μακριά. Δες το`, showBase);
    for(const p of pins) put(at(p.loc), `<span>${p.n}</span>`, `Η δουλειά ${p.n} είναι πιο μακριά. Δες την`, () => onPick([p]));
  }
  const baseName = () => shop.kind === 'home' ? 'Το σπίτι σου' : 'Το συνεργείο σου';
  /** Πολλές στο ίδιο σημείο της οθόνης: πλησιάζει ώσπου να χωρίσουν. Ίδια ακριβώς θέση: τις δείχνει όλες. */
  function split(items){
    const list = items.map(i => at(i.loc)), b = box(list), one = Math.abs(b.getEast() - b.getWest()) < 1e-4 && Math.abs(b.getNorth() - b.getSouth()) < 1e-4;
    const cam = one ? null : map.cameraForBounds(b, {padding: pad(), maxZoom: gl(PIN_ZOOM + 1)});
    if(!cam || cam.zoom <= map.getZoom() + .1) return onPick(items);
    setAway(true); map.easeTo({...cam, duration: still() ? 0 : 700});
  }
  /** Κουκίδες πελατών που πέφτουν κοντά: πρώτα πλησιάζει ώσπου να ξεχωρίσουν. */
  function crowd(d){
    const p = map.project(at(d.loc)), near = dots.filter(x => { const q = map.project(at(x.loc)); return Math.hypot(q.x - p.x, q.y - p.y) < 30; });
    if(near.length < 2 || map.getZoom() >= gl(PIN_ZOOM)) return onPick([d]);
    split([d, ...near.filter(x => x !== d)]);
  }
  function draw(){
    for(const m of marks) m.remove();
    marks = [];
    const add = (b, p, items, anchor) => { const m = new M.Marker({element: b, anchor}).setLngLat(p).addTo(map); m.items = items; marks.push(m); };
    for(const d of dots) add(button(`map-dot${d.faint ? ' faint' : ''}`, '<span></span>', d.name, () => crowd(d)), at(d.loc), [d], 'center');
    const xy = pins.map(p => { const {x, y} = map.project(at(p.loc)); return {x, y, p}; });
    for(const g of clusterPoints(xy)){
      const items = g.items.map(i => i.p), one = items.length === 1;
      add(button(`map-pin${one && items[0].faint ? ' faint' : ''}${one ? '' : ' group'}`, `<span>${esc(one ? String(items[0].n) : groupLabel(items))}</span>`,
        one ? `Δουλειά ${items[0].n}, ${items[0].name}` : `${items.length} δουλειές μαζί: ${groupLabel(items)}`, () => one ? onPick(items) : split(items)), one ? at(items[0].loc) : map.unproject([g.x, g.y]), items, 'bottom');
    }
    pick(picked);
  }
  function drawBase(){
    home?.remove(); home = null;
    if(shop) home = new M.Marker({element: button('map-shop', housePin(shop.kind), baseName(), () => onShop?.()), anchor: 'bottom'}).setLngLat(at(shop)).addTo(map);
  }
  /** Εκεί που είναι η βάση, ακόμα κι αν είναι μακριά από τις δουλειές. */
  function showBase(){ if(shop){ setAway(true); map.easeTo({center: at(shop), zoom: Math.max(map.getZoom(), gl(PIN_ZOOM - 2)), duration: still() ? 0 : 700}); } }

  /** Μέσα στη σελίδα ο χάρτης δεν κλέβει την κύλιση· σε πλήρη οθόνη κουνιέται κανονικά και έχει κουμπιά zoom. */
  function setFull(on){
    const touch = !!globalThis.matchMedia?.('(any-pointer: coarse)').matches;
    map.dragPan[on || !touch ? 'enable' : 'disable'](); map.scrollZoom[on ? 'enable' : 'disable']();
    if(on && !zoomer) map.addControl(zoomer = new M.NavigationControl({showCompass: false}), 'bottom-right');
    else if(!on && zoomer){ map.removeControl(zoomer); zoomer = null; }
    map.resize();
  }
  if(small) setFull(false);
  overview(0); drawBase(); draw();
  map.on('zoomend', draw); map.on('move', edges);
  for(const e of ['dragstart', 'zoomstart']) map.on(e, o => { if(o.originalEvent) setAway(true); });
  map.on('resize', () => { if(alive && !away){ overview(0); draw(); } });
  let failed = false;
  onNoMap(map, () => { failed = true; if(alive) onFail(); });
  return {map, overview, pick, showBase, setFull, get failed(){ return failed; },
    /** Άλλη μέρα ή άλλη βάση, στον ίδιο χάρτη: ξανά από ψηλά. */
    update(next){ ({pins = [], dots = [], shop = null} = next); picked = null; overview(0); drawBase(); draw(); edges(); },
    /** Κοντά σε μία δουλειά: μόνο με πάτημα του τεχνικού. */
    focus(item){ setAway(true); pick(item); map.easeTo({center: at(item.loc), zoom: Math.max(map.getZoom(), gl(PIN_ZOOM - 1)), duration: still() ? 0 : 800}); },
    setLook(look){ view.look = look; saveView({look}); map.setStyle(styleFor(look, view.on, TILES), {diff: false}); },
    setLayer(k, on){ view.on[k] = on; saveView({on: view.on}); if(map.getLayer(k)) map.setLayoutProperty(k, 'visibility', on ? 'visible' : 'none'); },
    destroy(){ if(!alive) return; alive = false; map.remove(); edge.remove(); }};
}
/** Ο χάρτης της μέρας στο Ημερολόγιο (ίδιοι κανόνες). */
export async function dayMap(el, pins, {onPick, city, shop = null}){
  const all = button('map-all', 'Όλες', 'Όλες οι δουλειές στον χάρτη', () => h.overview());
  all.hidden = true; el.append(all);
  const h = await areaMap(el, {city, pins, shop, onPick, small: true, over: () => [all], onAway: away => { all.hidden = !away; }});
  return h;
}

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
  $('[data-fix-q]').value = text || ''; $('[data-fix-q]').hidden = searchDown();      // κουτί που δεν δουλεύει, δεν φαίνεται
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
    onError(code){
      firstDone = true; markSearch(code);
      if(!alive) return;
      $('[data-fix-q]').hidden = searchDown();
      if(!touched) msg(searchDown() ? `Σύρε τον χάρτη μέχρι ${aimName} να δείχνει την είσοδο.` : `${messageFor(code)} Σύρε τον χάρτη με το χέρι.`);
    },
  });
  $('[data-fix-q]').oninput = e => { firstDone = true; ta.input(e.target.value); };
  if(start.from !== 'a' && text && !searchDown()) ta.input(text);
  else if(!base && start.from !== 'a') msg(`Σύρε τον χάρτη μέχρι ${aimName} να δείχνει την είσοδο.`);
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
