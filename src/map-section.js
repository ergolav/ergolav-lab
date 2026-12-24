// Ενότητα «Χάρτης» (MAP_ENABLED): ημέρα [Σήμερα][Αύριο][Εβδομάδα][Μέρα], χάρτης πάνω στις δουλειές, ο βοηθός που τις λέει μία
// μία (src/day-guide.js), «Χωρίς θέση (Ν)» από κάτω, και στο «Τι δείχνει ο χάρτης»: όλοι οι πελάτες, χρώματα, σημεία, πόλη.
// Χωρίς σύνδεση: η λίστα των δουλειών με την πλοήγηση, χωρίς χάρτη. Ο χάρτης φορτώνεται μόνο όταν ανοίξει η οθόνη (mapUi: import του src/map-ui.js).
// Οι κανόνες (ημέρες σε ώρα Ελλάδας, σειρά, αρίθμηση) είναι καθαρές συναρτήσεις: test/map-section.test.js.
import { today as athensToday, addDays, weekday, longDate, isDate } from './dates.js';
import { byDay, splitClient } from './calendar.js';
import { PIN, placeText } from './locations.js';
import { locationOf } from './day-map.js';
import { daySteps } from './day-guide.js';
import { esc } from './html.js';

export const RANGES = ['today', 'tomorrow', 'week', 'day'];

/** Οι μέρες του φίλτρου, σε ώρα Ελλάδας: {from, to}. «Αυτή την εβδομάδα» = Δευτέρα ως Κυριακή της τρέχουσας. */
export function rangeFor(kind, now = Date.now(), picked = null){
  const t = athensToday(now);
  if(kind === 'tomorrow'){ const d = addDays(t, 1); return {from: d, to: d}; }
  if(kind === 'week'){ const mon = addDays(t, -weekday(t)); return {from: mon, to: addDays(mon, 6)}; }
  if(kind === 'day' && isDate(picked)) return {from: picked, to: picked};
  return {from: t, to: t};
}

/** Οι δουλειές μέσα στις μέρες (όχι οι «Χάθηκε»), μία φορά η καθεμία (και οι πολυήμερες), με σειρά μέρας και ώρας. */
export function jobsIn(quotes, {from, to}){
  const map = byDay(quotes.filter(q => q.status !== 'lost'), from, to), seen = new Set(), out = [];
  for(const d of [...map.keys()].sort()) for(const q of map.get(d)){
    const k = q.id ?? q.no;
    if(seen.has(k)) continue;
    seen.add(k); out.push({q, day: d});
  }
  return out;
}

/** Δουλειές → πινέζες (αριθμημένες 1, 2, 3 με τη σειρά) και «Χωρίς θέση». Το συνεργείο δεν είναι εδώ: δεν μετράει. */
export function jobsPlan(jobs, deps){
  const pins = [], noPlace = [];
  jobs.forEach(({q, day}, i) => {
    const loc = locationOf(q, deps), {name} = splitClient(q.client || '');
    const item = {n: i + 1, q, day, loc, client_id: q.client_id ?? loc?.client_id ?? null, name: name || 'Χωρίς όνομα πελάτη',
      place: placeText(loc), time: q.scheduled_time && q.scheduled_date === day ? q.scheduled_time : '', faint: loc?.geo_status === 'auto'};
    (loc && PIN.has(loc.geo_status) ? pins : noPlace).push(item);
  });
  return {pins, noPlace};
}

/** Όλοι οι πελάτες → κουκίδες (χωρίς αριθμό), μία ανά τοποθεσία με θέση· όσοι δεν έχουν καμία θέση → «Χωρίς θέση». */
export function clientsPlan(clients, locationsOf){
  const dots = [], noPlace = [];
  for(const c of clients){
    const locs = locationsOf(c.id), pinned = locs.filter(l => PIN.has(l.geo_status));
    for(const loc of pinned) dots.push({loc, client_id: c.id, name: c.name, place: placeText(loc), faint: loc.geo_status === 'auto'});
    if(!pinned.length) noPlace.push({loc: locs[0] ?? null, client_id: c.id, name: c.name, place: placeText(locs[0]) || [c.address, c.area].filter(Boolean).join(', ')});
  }
  return {dots, noPlace};
}

const $ = id => document.getElementById(id);

/**
 * quotes()/clients(): της εφαρμογής. deps: {getLocation, locationsOf}. city(): η πόλη αναφοράς. shop(): το συνεργείο ή null.
 * hasCity(): δηλώθηκε πόλη; askCity(onDone): «Σε ποια πόλη δουλεύεις;». mapUi(): import του src/map-ui.js.
 * navigate(loc), fix(loc, onSaved), openClient(id, back), openBase(onSaved): της εφαρμογής. online(): σύνδεση. now(): ώρα (για τα τεστ).
 */
export function mountMapSection({show, cta, quotes, clients, deps, city, shop, hasCity, askCity, mapUi, navigate, fix, openClient, openBase,
  online = () => navigator.onLine, now = Date.now}){
  let range = 'today', picked = null, mode = 'jobs', handle = null, gen = 0, steps = [], step = 0, view = null;

  function syncButtons(){
    $('mapDays').querySelectorAll('[data-range]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.range === range)));
    $('mapDayPick').classList.toggle('on', range === 'day');
    $('mapShow').querySelectorAll('[data-show]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.show === mode)));
    $('mapDays').hidden = mode !== 'jobs';
    $('mapLook').querySelectorAll('[data-look]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.look === view?.look)));
    $('mapLayers').querySelectorAll('[data-layer]').forEach(b => b.setAttribute('aria-pressed', String(!!view?.on[b.dataset.layer])));
  }
  const rangeText = r => r.from === r.to ? longDate(r.from, now()) : `${longDate(r.from, now())} – ${longDate(r.to, now())}`;

  // ── Ο βοηθός ──
  const voice = () => window.speechSynthesis?.getVoices().find(v => v.localService && /^el/i.test(v.lang));      // ΜΟΝΟ φωνή της συσκευής: το πρόγραμμα δεν φεύγει από το κινητό
  function plan(items, r){
    const days = (Date.parse(r.to) - Date.parse(r.from)) / 864e5 + 1, long = d => longDate(d, now());
    const when = range === 'tomorrow' ? 'Αύριο' : range === 'week' ? 'Αυτή την εβδομάδα' : r.from === athensToday(now()) ? 'Σήμερα' : long(r.from);
    return daySteps(items, {when, today: days === 1 && when === 'Σήμερα', days, dayName: long, now: now()});
  }
  /** Δείχνει ένα βήμα. move: ο χάρτης πηγαίνει εκεί. */
  function say(n, move = true){
    const t = steps[n];
    if(!t) return;
    step = n; window.speechSynthesis?.cancel();
    $('mapWords').querySelector('b').textContent = t.head; $('mapWords').querySelector('span').textContent = t.text;
    $('mapSteps').hidden = !t.next; $('mapNext').textContent = t.next || ''; $('mapPrev').disabled = !n;
    $('mapGo').hidden = !t.item; $('mapGo').textContent = t.item?.pinned === false ? 'Βάλε θέση' : 'Πλοήγηση';
    $('mapHear').hidden = !voice();
    $('mapBot').classList.remove('talk'); void $('mapBot').offsetWidth; $('mapBot').classList.add('talk');
    if(t.item) showCard([t.item], false); else $('mapCard').innerHTML = '';
    if(!handle || !move) return;
    if(t.item?.pinned) handle.focus(t.item); else handle.overview();
  }
  const place = i => { if(i.loc) fix(i.loc, render); else if(i.client_id) openClient(i.client_id, open); else if(i.q) openClient(null, open, i.q); };
  $('mapNext').onclick = () => say((step + 1) % steps.length);
  $('mapPrev').onclick = () => say(Math.max(0, step - 1));
  $('mapBot').onclick = () => say(0);
  $('mapGo').onclick = () => { const i = steps[step]?.item; if(i) i.pinned ? navigate(i.loc) : place(i); };
  $('mapHear').onclick = () => {
    const v = voice(), t = steps[step];
    if(!v || !t) return;
    const u = new SpeechSynthesisUtterance(`${t.head.replaceAll(' · ', ', ')}. ${t.text}`);
    u.voice = v; u.lang = v.lang; speechSynthesis.cancel(); speechSynthesis.speak(u);
  };
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => { $('mapHear').hidden = !voice(); });

  async function render(){
    const my = ++gen;
    syncButtons();
    const c = city();
    $('mapCityName').textContent = `Πόλη: ${hasCity() ? c.name : `${c.name} (δεν έχεις διαλέξει ακόμα)`}`;
    $('mapCard').innerHTML = '';
    $('mapFail').hidden = true;
    let pins = [], dots = [], noPlace = [];
    if(mode === 'jobs'){
      const r = rangeFor(range, now(), picked), jobs = jobsIn(quotes(), r);
      ({pins, noPlace} = jobsPlan(jobs, deps));
      for(const i of pins) i.pinned = true;
      for(const i of noPlace) i.pinned = false;
      steps = plan([...pins, ...noPlace].sort((a, b) => a.n - b.n), r);
      $('mapSummary').textContent = `${rangeText(r)} · ${jobs.length === 1 ? '1 δουλειά' : `${jobs.length} δουλειές`}`;
    } else {
      const list = clients();
      ({dots, noPlace} = clientsPlan(list, deps.locationsOf));
      $('mapSummary').textContent = list.length === 1 ? '1 πελάτης' : `${list.length} πελάτες`;
      steps = [{head: 'Οι πελάτες σου', text: dots.length ? 'Πάτα μια κουκίδα για να δεις ποιος είναι.' : 'Κανένας δεν έχει θέση στον χάρτη ακόμα.', next: null}];
    }
    say(0, false);
    $('mapNoPlace').innerHTML = noPlace.length ? `<h3>Χωρίς θέση (${noPlace.length})</h3>${noPlace.map((i, k) => `<div class="day-item">
      <span>${i.n ? `<b>${i.n}.</b> ` : ''}${i.time ? `${esc(i.time)} · ` : ''}${esc(i.name)}<small class="hint" style="display:block">${esc(i.place || 'Χωρίς διεύθυνση')}</small></span>
      <button type="button" class="ghost" data-np="${k}">${i.loc ? 'Διόρθωση θέσης' : 'Άνοιγμα πελάτη'}</button></div>`).join('')}` : '';
    $('mapNoPlace').querySelectorAll('[data-np]').forEach(b => b.onclick = () => {
      place(noPlace[+b.dataset.np]);
    });
    handle?.destroy(); handle = null;
    const box = $('mapArea');
    // Χωρίς σύνδεση: η λίστα των δουλειών με την πλοήγηση, χωρίς χάρτη, χωρίς σφάλμα.
    $('mapBase').hidden = !online();
    if(!online()){
      box.hidden = true;
      $('mapOffline').hidden = false;
      const all = [...pins, ...dots].sort((a, b) => (a.n || 0) - (b.n || 0));
      $('mapOffline').innerHTML = `<p class="privacy">Χωρίς σύνδεση: ο χάρτης θέλει ίντερνετ. Η πλοήγηση δουλεύει κανονικά.</p>${all.map((i, k) => `<div class="day-item">
        <span>${i.n ? `<b>${i.n}.</b> ` : ''}${i.time ? `${esc(i.time)} · ` : ''}${esc(i.name)}<small class="hint" style="display:block">${esc(i.place)}</small></span>
        <button type="button" class="ghost" data-off="${k}">🧭 Πλοήγηση</button></div>`).join('')}`;
      $('mapOffline').querySelectorAll('[data-off]').forEach(b => b.onclick = () => navigate(all[+b.dataset.off].loc));
      return;
    }
    box.hidden = false; $('mapOffline').hidden = true; $('mapOffline').innerHTML = '';
    try {
      const m = await mapUi();
      if(my !== gen) return;
      box.innerHTML = '';
      view = m.readView(); syncButtons();
      const h = await m.areaMap(box, {city: c, pins, dots, shop: shop(), onPick: pick, onShop: base, onFail: () => { if(my === gen) $('mapFail').hidden = false; }});
      if(my !== gen) return h.destroy();
      handle = h;
    } catch {
      box.innerHTML = '<p class="privacy">Ο χάρτης δεν φόρτωσε τώρα· η λίστα και η πλοήγηση δουλεύουν κανονικά.</p>';
    }
  }

  /** Πάτημα στον χάρτη: μία δουλειά → ο βοηθός τη λέει· πολλές στο ίδιο σημείο, ή πελάτης → κάρτες. */
  function pick(items){
    const n = items.length === 1 ? steps.findIndex(t => t.item === items[0]) : -1;
    if(n > 0) return say(n);
    handle?.pick(items[0]); showCard(items);
    $('mapCard').scrollIntoView({block: 'nearest', behavior: 'smooth'});
  }
  const base = () => openBase(async saved => {
    await render();
    if(!saved || !handle) return;
    $('mapWords').querySelector('b').textContent = 'Ωραία, το σημείωσα!'; $('mapWords').querySelector('span').textContent = 'Πάτα το σπιτάκι όποτε θες να το αλλάξεις.';
    handle.showBase();
  });
  $('mapBase').onclick = base;

  function showCard(items, full = true){
    const card = $('mapCard');
    card.innerHTML = items.map((i, k) => `<div class="card">${full ? `<b>${i.n ? `${i.n}. ` : ''}${i.time ? esc(i.time) + ' · ' : ''}${esc(i.name)}</b>` : ''}
      <div>${esc(i.place || 'Χωρίς διεύθυνση')}</div>${i.q ? `<small class="hint" style="display:block">${esc(i.q.title || 'Χωρίς τίτλο')} · Αρ. ${i.q.no}${i.day && mode === 'jobs' && range === 'week' ? ` · ${esc(longDate(i.day, now()))}` : ''}</small>` : ''}
      ${i.loc?.access_notes ? `<small class="loc-notes">🔑 ${esc(i.loc.access_notes)}</small>` : ''}
      <div class="nav-row">${full ? `<button type="button" class="ghost" data-c="nav" data-k="${k}">🧭 Πλοήγηση</button>` : ''}
        ${i.loc ? `<button type="button" class="ghost" data-c="fix" data-k="${k}">Διόρθωση θέσης</button>` : ''}
        ${i.client_id ? `<button type="button" class="ghost" data-c="client" data-k="${k}">Άνοιγμα πελάτη</button>` : ''}</div></div>`).join('');
    card.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      const i = items[+b.dataset.k];
      if(b.dataset.c === 'nav') navigate(i.loc);
      else if(b.dataset.c === 'fix') fix(i.loc, render);
      else openClient(i.client_id, open);
    });
  }

  $('mapDays').addEventListener('click', e => {
    const b = e.target.closest('[data-range]');
    if(!b) return;
    range = b.dataset.range; render();
  });
  $('mapDay').addEventListener('change', e => { if(isDate(e.target.value)){ picked = e.target.value; range = 'day'; render(); } });
  $('mapShow').addEventListener('click', e => { const b = e.target.closest('[data-show]'); if(b){ mode = b.dataset.show; render(); } });
  $('mapLook').addEventListener('click', e => { const b = e.target.closest('[data-look]'); if(b && view && handle){ view.look = b.dataset.look; handle.setLook(view.look); syncButtons(); } });
  $('mapLayers').addEventListener('click', e => { const k = e.target.closest('[data-layer]')?.dataset.layer; if(k && view && handle){ view.on[k] = !view.on[k]; handle.setLayer(k, view.on[k]); syncButtons(); } });
  $('mapCityChange').onclick = () => askCity(render);

  function open(){
    show('s-map', 'Χάρτης'); cta(null);
    // Χωρίς πόλη: ο χάρτης ανοίγει στην Αθήνα και ρωτάμε μία φορά «Σε ποια πόλη δουλεύεις;».
    if(!hasCity()) askCity(render);
    return render();
  }
  return {open, render, get state(){ return {range, mode, picked}; }, leave(){ window.speechSynthesis?.cancel(); handle?.destroy(); handle = null; gen++; }};
}
