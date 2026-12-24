// Ενότητα «Χάρτης» (MAP_ENABLED): μέρες → χάρτης από ψηλά → κάρτα «Επόμενη δουλειά» → λίστα. Ένα πάτημα και ένα «Ναι» ως την
// πλοήγηση. Χωρίς σύνδεση: η ίδια οθόνη χωρίς τον χάρτη. Ο χάρτης φορτώνεται μόνο όταν ανοίξει η οθόνη (mapUi: import του
// src/map-ui.js). Οι κανόνες (μέρες, σειρά, ποια είναι η επόμενη) είναι καθαρές συναρτήσεις στο src/day-jobs.js.
import { today as athensToday, longDate } from './dates.js';
import { PIN } from './locations.js';
import { dayTabs, dayItems, dayName, dayRoute, withoutDay, nextJob, nextBusyDay, mapLabel, isDate } from './day-jobs.js';
import { splitClient } from './calendar.js';
import { daySentence, dayAloud } from './day-guide.js';
import { mapText, telOf } from './places.js';
import { mountWhereSheet } from './where-sheet.js';
import { esc } from './html.js';

/** Όλοι οι πελάτες → κουκίδες (χωρίς αριθμό), μία ανά τοποθεσία με θέση. */
export function clientDots(clients, locationsOf){
  return clients.flatMap(c => locationsOf(c.id).filter(l => PIN.has(l.geo_status)).map(loc => ({loc, client_id: c.id, name: c.name, phone: c.phone || '',
    area: loc.area, address: mapText(loc.address_text, loc.area), pinned: true, faint: loc.geo_status === 'auto', notes: loc.access_notes || '', title: '', time: ''})));
}

const $ = id => document.getElementById(id);
const ICON = {
  go: '<path d="M3 11L21 3l-8 18-2.5-7.5z"/>',
  call: '<path d="M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z"/>',
  pin: '<path d="M12 21s7-6.3 7-11.5a7 7 0 0 0-14 0C5 14.7 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.400"/>',
  door: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M15 12v.5"/>',
};
const icon = k => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

/**
 * quotes()/clients(): της εφαρμογής. deps: {getLocation, locationsOf, getClient}. city(): η πόλη αναφοράς. shop(): η βάση ή null.
 * askCity(onDone): αλλαγή πόλης. mapUi(): import του src/map-ui.js. navigate(item), navigateDay(route): ερώτηση και
 * Google Maps. schedule(id, {scheduled_date, scheduled_time}): γράφει τη μέρα, true αν γράφτηκε.
 * placeJob(item, fields, name), fixOnMap, geocoder: για το φύλλο «Πού είναι η δουλειά;» (src/where-sheet.js). fix(loc, onSaved),
 * openClient(id, back, quote), openBase(onSaved): της εφαρμογής. online(), onNet(f): σύνδεση και αλλαγή της. now(): ώρα (για τα τεστ).
 */
export function mountMapSection({show, cta, quotes, clients, deps, city, shop, askCity, mapUi, navigate, navigateDay, schedule, placeJob, fixOnMap, geocoder, fix, openClient, openBase,
  online = () => navigator.onLine, onNet = () => {}, now = Date.now}){
  let day = null, items = [], sel = null, next = null, past = false, everyone = false, handle = null, gen = 0, view = null, full = false, lastToday = null, aim = null, turning = 0;
  const on = () => $('s-map').classList.contains('on');
  const isToday = () => day === athensToday(now());
  const when = () => { const n = dayName(day, now()); return n === 'Σήμερα' || n === 'Αύριο' ? n : longDate(day, now()); };

  // ── Κάρτες ──
  const main = i => i.pinned || i.address ? `<button type="button" class="job-go" data-act="nav">${icon('go')}Πλοήγηση</button>`
    : `<button type="button" class="job-go" data-act="place">${icon('pin')}Βάλε διεύθυνση</button>`;
  function heading(i){
    if(everyone) return 'Πελάτης';
    if(i === next) return past ? 'Τελευταία δουλειά · πέρασε η ώρα της' : isToday() ? 'Επόμενη δουλειά' : items.length > 1 ? 'Πρώτη δουλειά' : 'Η δουλειά της μέρας';
    return `Δουλειά ${i.n}`;
  }
  const card = (i, k) => `<article class="job" data-k="${k}" aria-label="${esc(heading(i))}">
    <div class="job-tap" data-act="focus"><p class="job-top"><span>${esc(heading(i))}</span>${items.length > 1 && !everyone ? `<small>${i.n} από ${items.length}</small>` : ''}</p>
    <p class="job-when">${i.time ? `<b>${esc(i.time)}</b>` : ''}<strong>${esc(i.area || i.address || (i.time ? 'Χωρίς διεύθυνση' : 'Χωρίς ώρα και διεύθυνση'))}</strong></p>
    <p class="job-who"><b>${esc(i.name)}</b>${i.title ? ` · ${esc(i.title)}` : ''}</p></div>
    ${i.notes ? `<p class="job-note">${icon('door')}<span>${esc(i.notes)}</span></p>` : ''}
    ${main(i)}${telOf(i.phone) ? `<a class="job-call" href="tel:${esc(telOf(i.phone))}">${icon('call')}Κλήση</a>` : ''}
    ${i.faint ? '<p class="job-about">Θέση κατά προσέγγιση</p>' : ''}<div class="job-more">${i.loc && (i.pinned || i.address) ? `<button type="button" class="linkbtn" data-act="fix">${i.pinned ? 'Διόρθωση θέσης' : 'Δείξε στον χάρτη'}</button>` : ''}${i.client_id ? '<button type="button" class="linkbtn" data-act="client">Καρτέλα πελάτη</button>' : ''}<button type="button" class="linkbtn job-all" data-act="more" aria-expanded="false" hidden>Όλη η σημείωση</button></div></article>`;
  const client = (...a) => { setFull(false); openClient(...a); };
  const where = mountWhereSheet({place: placeJob, fixOnMap, geocoder, bias: city, online,
    async onDone(i){ await refresh(i); $('mapCards').children[items.indexOf(sel)]?.querySelector('.job-go')?.focus({preventScroll: true}); }});
  const place = i => where.open(i);
  function act(name, i){
    if(!i) return;
    if(name === 'nav') navigate(i);
    else if(name === 'place') place(i);
    else if(name === 'fix') fix(i.loc, render);
    else if(name === 'client') client(i.client_id, open);
    else if(name === 'more') more(i);
    else if(name === 'focus') select(i, {near: true});
  }
  /** Μεγάλη σημείωση: δύο γραμμές, ώστε η «Πλοήγηση» να μένει στην οθόνη, και ολόκληρη με πάτημα. */
  function more(i){
    const el = $('mapCards').children[everyone ? 0 : items.indexOf(i)], open = el.classList.toggle('open'), b = el.querySelector('.job-all');
    b.textContent = open ? 'Λιγότερα' : 'Όλη η σημείωση'; b.setAttribute('aria-expanded', String(open)); fit();
  }
  function clip(){ for(const el of $('mapCards').children){ const n = el.querySelector('.job-note span'); if(n && !el.classList.contains('open')) el.querySelector('.job-all').hidden = n.scrollHeight <= n.clientHeight + 2; } }
  /** Το ύψος ακολουθεί την κάρτα που φαίνεται (χωρίς τηλέφωνο είναι πιο χαμηλή), μαλακά, χωρίς να πηδάει η σελίδα. */
  function fit(){
    clip();
    const el = $('mapCards').children[everyone ? 0 : items.indexOf(sel)];
    if(el && el.offsetHeight) $('mapCards').style.height = el.getBoundingClientRect().height + 'px';
  }
  const watch = globalThis.ResizeObserver ? new ResizeObserver(fit) : null;      // γράμματα που φορτώνουν ή μεγαλώνουν, περιστροφή
  const watchCards = () => { watch?.disconnect(); for(const c of $('mapCards').children) watch?.observe(c); };
  /** Γυρίζει την κάρτα στη δουλειά που διαλέχτηκε. Αν κάτι κόψει το μαλακό γύρισμα στη μέση, τελειώνει μονομιάς. */
  const leftOf = i => { const c = $('mapCards'), el = c.children[items.indexOf(i)]; return el ? el.offsetLeft - c.children[0].offsetLeft : 0; };
  function turn(i, soft){
    aim = i; clearTimeout(turning);
    const left = leftOf(i), calm = !soft || matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('mapCards').scrollTo({left, behavior: calm ? 'auto' : 'smooth'});
    turning = setTimeout(() => { if(aim === i && Math.abs($('mapCards').scrollLeft - leftOf(i)) > 2) $('mapCards').scrollTo({left: leftOf(i), behavior: 'auto'}); aim = null; }, calm ? 60 : 650);
  }
  /** Διαλέγει δουλειά. near: πάτημα του τεχνικού → ο χάρτης πάει κοντά. Αλλιώς μόνο τονίζει την πινέζα. */
  function select(i, {near = false, scroll = true} = {}){
    sel = i;
    $('mapList').querySelectorAll('li').forEach((li, k) => { li.classList.toggle('on', items[k] === i); li.querySelector('[data-row]').setAttribute('aria-current', String(items[k] === i)); });
    $('mapDots').querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', items[k] === i));
    const el = $('mapCards').children[items.indexOf(i)];
    if(scroll && el) turn(i, near);
    fit(); bar();
    if(near && i?.pinned && handle) handle.focus(i); else handle?.pick(i?.pinned ? i : null);
  }
  /** Σε πλήρη οθόνη: η επιλεγμένη δουλειά κάτω από τον χάρτη, με την πλοήγησή της. */
  function bar(){
    $('mapBar').hidden = !full || !sel;
    if(sel) $('mapBar').innerHTML = `<p><b>${esc([sel.time, sel.area || sel.name].filter(Boolean).join(' · '))}</b>${sel.area ? `<small>${esc(sel.name)}</small>` : ''}</p>${main(sel)}`;
  }
  $('mapBar').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if(b) act(b.dataset.act, sel); });
  $('mapCards').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if(b) act(b.dataset.act, items[+b.closest('[data-k]').dataset.k]); });
  $('mapCards').addEventListener('scroll', () => {
    if(everyone) return;
    clearTimeout($('mapCards')._t);
    $('mapCards')._t = setTimeout(() => {
      if(everyone || !items.length) return;
      const c = $('mapCards'), off = [...c.children].map(e => Math.abs(e.offsetLeft - c.children[0].offsetLeft - c.scrollLeft)), i = items[off.indexOf(Math.min(...off))];
      if(aim) return;      // γυρίζει μόνη της προς τη δουλειά που πατήθηκε: οι ενδιάμεσες δεν μετράνε
      if(i && i !== sel) select(i, {scroll: false});
    }, 120);
  }, {passive: true});
  for(const e of ['pointerdown', 'touchstart', 'wheel']) $('mapCards').addEventListener(e, () => { aim = null; }, {passive: true});
  $('mapList').addEventListener('click', e => {
    const li = e.target.closest('li'), i = items[+li?.dataset.k], b = e.target.closest('[data-act]');
    if(!i) return;
    if(b) return act(b.dataset.act, i);
    select(i, {near: true}); $('mapStage').scrollIntoView({block: 'nearest'});
  });

  // ── Μέρες ──
  function drawDays(){
    const had = $('mapDays').contains(document.activeElement), tabs = dayTabs(quotes(), now()), other = !tabs.some(t => t.day === day);
    $('mapDays').innerHTML = tabs.map(t => `<button type="button" data-day="${t.day}" aria-pressed="${t.day === day}" aria-label="${esc(`${t.name}, ${t.n === 1 ? '1 δουλειά' : `${t.n} δουλειές`}`)}"><b>${esc(t.name)}</b><small>${t.n}</small></button>`).join('')
      + `<label class="map-pick${other ? ' on' : ''}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.500" rx="3"/><path d="M3.500 10h17M8 2.500v4M16 2.500v4"/></svg>${other ? `<b>${esc(dayName(day, now()))}</b>` : ''}<input type="date" id="mapDay" aria-label="Άλλη μέρα" value="${day}"></label>`;
    const cur = $('mapDays').querySelector('[aria-pressed="true"],.map-pick.on');
    if(had) (cur?.matches('button') ? cur : $('mapDay')).focus({preventScroll: true});      // η γραμμή ξαναγράφεται: η εστίαση μένει στη μέρα
    if(cur) $('mapDays').scrollLeft = Math.max(0, cur.offsetLeft - $('mapDays').offsetLeft - 20 - ($('mapDays').clientWidth - cur.offsetWidth) * (cur.offsetLeft > $('mapDays').clientWidth / 2 ? .5 : 1));
  }
  const goDay = d => { day = d; everyone = false; render(); };
  $('mapDays').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if(b) goDay(b.dataset.day); });
  $('mapDays').addEventListener('change', e => { if(e.target.id === 'mapDay' && isDate(e.target.value)) goDay(e.target.value); });

  $('mapDayGo').onclick = async () => {
    // Η οθόνη έμεινε ανοιχτή και πέρασε η ώρα (ή η μέρα): πρώτα ξαναγράφεται.
    if(fresh()) await render();
    const route = dayRoute(items, day, now());
    if(route.stops.length > 1) navigateDay(route);
  };

  // ── Κλεισμένες δουλειές χωρίς μέρα: μία μία, επιτόπου ──
  const plan = $('mapPlan');
  let queue = [], total = 0, when1 = null;
  /** Η δουλειά όπως είναι ΤΩΡΑ: μπορεί να άλλαξε ή να σβήστηκε όσο ήταν ανοιχτό το φύλλο. */
  const still = q => withoutDay(quotes()).find(x => (x.id ?? x.no) === (q.id ?? q.no));
  function planNext(){
    while(queue.length && !still(queue[0])) queue.shift();
    const q = queue[0];
    if(!q) return plan.close();      // το κλείσιμο ξαναγράφει την οθόνη
    when1 = null; $('mapPlanTime').value = ''; $('mapPlanErr').hidden = true; $('mapPlanSkip').hidden = queue.length < 2;
    $('mapPlanWho').textContent = [splitClient(q.client || '').name || 'Χωρίς όνομα πελάτη', q.title].filter(Boolean).join(' · ') + (total > 1 ? ` (${total - queue.length + 1} από ${total})` : '');
    planDays();
    if(plan.open) $('mapPlanDays').querySelector('[data-day]').focus();
  }
  function planDays(){
    const tabs = dayTabs(quotes(), now()), other = when1 && !tabs.some(t => t.day === when1);
    $('mapPlanDays').innerHTML = tabs.map(t => `<button type="button" data-day="${t.day}" aria-pressed="${t.day === when1}" aria-label="${esc(`${t.name}, έχεις ήδη ${t.n}`)}"><b>${esc(t.name)}</b><small>${t.n}</small></button>`).join('')
      + `<label class="map-pick${other ? ' on' : ''}"><b>${other ? esc(dayName(when1, now())) : 'Άλλη'}</b><input type="date" id="mapPlanDay" aria-label="Άλλη μέρα" min="${athensToday(now())}" value="${when1 ?? ''}"></label>`;
    $('mapPlanSave').disabled = !when1;
  }
  const choose = d => { when1 = d; $('mapPlanErr').hidden = true; planDays(); ($('mapPlanDays').querySelector(`[data-day="${d}"]`) ?? $('mapPlanDay')).focus(); };
  $('mapNoDay').onclick = () => { queue = withoutDay(quotes()); total = queue.length; if(total){ planNext(); plan.showModal(); } };
  $('mapPlanDays').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if(b) choose(b.dataset.day); });
  $('mapPlanDays').addEventListener('change', e => { if(e.target.id === 'mapPlanDay' && isDate(e.target.value) && e.target.value >= athensToday(now())) choose(e.target.value); });
  $('mapPlanSave').onclick = () => {
    const q = queue[0];
    if(!q || !when1) return;
    if(!still(q)) return planNext();
    if(when1 < athensToday(now())){ when1 = null; planDays(); $('mapPlanErr').textContent = 'Άλλαξε η μέρα. Διάλεξε ξανά.'; $('mapPlanErr').hidden = false; return; }
    if(!schedule(q.id ?? q.no, {scheduled_date: when1, scheduled_time: $('mapPlanTime').value || null})){ $('mapPlanErr').textContent = 'Δεν αποθηκεύτηκε σε αυτή τη συσκευή.'; $('mapPlanErr').hidden = false; return; }
    if(queue.length === 1) day = when1;      // η τελευταία: δες τη στη μέρα της
    queue.shift(); planNext();
  };
  $('mapPlanSkip').onclick = () => { queue.shift(); planNext(); };
  plan.addEventListener('click', e => { if(e.target === plan || e.target.closest('[data-close]')) plan.close(); });
  plan.addEventListener('close', async () => { if(!on()) return; await render(); $('mapDays').querySelector('[aria-pressed="true"],input')?.focus({preventScroll: true}); });

  // ── Βοηθός ──
  const voice = () => window.speechSynthesis?.getVoices().find(v => v.localService && /^el/i.test(v.lang));      // ΜΟΝΟ φωνή της συσκευής: το πρόγραμμα δεν φεύγει από το κινητό
  const ears = () => { $('mapHear').hidden = !voice() || !items.length || everyone; };
  $('mapHear').onclick = () => {
    const v = voice();
    if(!v) return;
    if(speechSynthesis.speaking) return speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(dayAloud(items, when()));
    u.voice = v; u.lang = v.lang; speechSynthesis.speak(u);
  };
  window.speechSynthesis?.addEventListener?.('voiceschanged', ears);

  // ── Η οθόνη ──
  async function render(){
    const my = ++gen;
    window.speechSynthesis?.cancel();
    day ??= athensToday(now()); lastToday = athensToday(now());
    items = everyone ? clientDots(clients(), deps.locationsOf) : dayItems(quotes(), day, deps);
    ({item: next, past} = everyone ? {item: null, past: false} : nextJob(items, day, now()));
    drawDays();
    const pins = items.filter(i => i.pinned), net = online(), busy = !items.length && !everyone ? nextBusyDay(quotes(), day) : null, written = items.length > 0 && items.every(i => i.address);
    $('mapLabel').textContent = everyone ? `${items.length === 1 ? '1 πελάτης' : `${items.length} πελάτες`} στον χάρτη` : mapLabel(items, day, now());
    $('mapEveryone').hidden = !everyone;
    $('mapStage').hidden = !net || !pins.length;
    $('mapStrip').hidden = net && !!pins.length || !items.length;
    $('mapStripText').textContent = net ? `${written ? 'Δείξε το σημείο' : 'Βάλε διεύθυνση'} για να δεις ${items.length === 1 ? 'τη δουλειά' : 'τις δουλειές'} στον χάρτη.` : 'Ο χάρτης θέλει ίντερνετ. Όλα τα άλλα δουλεύουν.';
    $('mapStripGo').hidden = !net; $('mapStripGo').textContent = written ? 'Δείξε' : 'Βάλε';
    $('mapFail').hidden = $('mapStage').hidden || !handle?.failed;
    $('mapEmpty').hidden = !!items.length;
    $('mapEmptyText').textContent = everyone ? 'Κανένας πελάτης δεν έχει θέση στον χάρτη ακόμα.' : daySentence([], when());
    $('mapNextDay').hidden = !busy; $('mapNextDay').onclick = () => goDay(busy);
    $('mapCards').innerHTML = everyone ? '' : items.map(card).join(''); $('mapCards').hidden = !items.length || everyone; watchCards();
    $('mapDots').innerHTML = items.length > 1 && !everyone ? items.map(() => '<i></i>').join('') : '';
    $('mapList').hidden = items.length < 2 || everyone;      // μία δουλειά: τα λέει όλα η κάρτα
    $('mapList').innerHTML = everyone ? '' : items.map((i, k) => `<li data-k="${k}"${i.pinned ? '' : ' class="off"'}><button type="button" class="map-row" data-row aria-label="${esc(`Δουλειά ${i.n}, ${[i.time, i.name, i.area].filter(Boolean).join(', ')}`)}"><i>${i.n}</i><span>${i.time ? `<b>${esc(i.time)}</b> · ` : ''}${esc(i.name)}${i.area ? `<small>${esc(i.area)}</small>` : ''}</span></button>${
      i.pinned || i.address ? `<button type="button" class="row-go" data-act="nav" aria-label="Πλοήγηση για ${esc(i.name)}">${icon('go')}</button>` : '<button type="button" class="row-add" data-act="place">Βάλε διεύθυνση</button>'}</li>`).join('');
    const route = everyone ? null : dayRoute(items, day, now()), loose = everyone ? [] : withoutDay(quotes());
    $('mapDayGo').hidden = !(route?.stops.length > 1); $('mapDayGo').querySelector('span').textContent = route?.rest ? 'Οι υπόλοιπες στο Google Maps' : 'Όλη η μέρα στο Google Maps';
    $('mapNoDay').hidden = !loose.length; $('mapNoDay').querySelector('span').textContent = loose.length === 1 ? '1 κλεισμένη δουλειά χωρίς μέρα' : `${loose.length} κλεισμένες δουλειές χωρίς μέρα`;
    $('mapBotRow').hidden = !items.length || everyone;
    $('mapSay').textContent = daySentence(items, when());
    ears();
    if($('mapStage').hidden){ setFull(false); handle?.destroy(); handle = null; }
    select(everyone ? null : next);
    if($('mapStage').hidden) return;
    const data = {city: city(), pins: everyone ? [] : pins, dots: everyone ? pins : [], shop: shop()};
    if(handle){ handle.update(data); return select(sel); }
    try {
      const m = await mapUi();
      if(my !== gen) return;
      $('mapArea').innerHTML = ''; view = m.readView();
      const h = await m.areaMap($('mapArea'), {...data, small: true, labelBottom: () => $('mapLabel').offsetTop + $('mapLabel').offsetHeight,
        over: () => [$('mapLabel'), $('mapFull')], onPick: pick, onShop: base, onAway: away => { $('mapAll').hidden = !away; }, onFail: () => { $('mapFail').hidden = $('mapStage').hidden; }});
      if(my !== gen) return h.destroy();
      handle = h; $('mapAll').hidden = true; if(full){ h.setFull(true); h.overview(0); } select(sel);
    } catch { if(my === gen){ setFull(false); $('mapStage').hidden = true; $('mapFail').hidden = false; } }
  }

  /** Ξαναγράφει την οθόνη και μένει στην ίδια δουλειά (π.χ. βρέθηκε η θέση της λίγο μετά την αποθήκευση). */
  async function refresh(keep = sel){
    if(!on() || everyone) return;
    const key = i => i?.q && (i.q.id ?? i.q.no), was = key(keep);
    await render();
    const same = items.find(i => key(i) === was);
    if(same && same !== sel) select(same);
  }
  /** Πάτημα στον χάρτη. Πολλές στο ίδιο ακριβώς σημείο: κάθε πάτημα πάει στην επόμενή τους. */
  function pick(list){
    const i = list.length > 1 ? list[(list.indexOf(sel) + 1) % list.length] : list[0];
    if(everyone){
      sel = i; $('mapCards').hidden = false; $('mapCards').innerHTML = card(i, items.indexOf(i)); watchCards(); fit(); bar(); handle.focus(i);
      return;
    }
    select(i, {near: true});
  }
  $('mapAll').onclick = () => { handle?.overview(); select(sel, {scroll: false}); };
  function setFull(v){
    if(full === v) return;
    full = v; $('mapStage').classList.toggle('full', v); document.documentElement.classList.toggle('map-full', v);
    $('mapFull').setAttribute('aria-label', v ? 'Κλείσιμο πλήρους οθόνης' : 'Πλήρης οθόνη'); $('mapFull').setAttribute('aria-pressed', String(v));
    bar(); handle?.setFull(v); $('mapAll').hidden = true; handle?.overview(0);
  }
  $('mapFull').onclick = () => setFull(!full);
  $('mapStripGo').onclick = () => place(items.find(i => !i.pinned) ?? items[0]);
  const base = () => openBase(async saved => { await render(); if(saved) handle?.showBase(); });

  // ── Γρανάζι ──
  const sheet = $('mapSheet');
  async function settings(){
    view ??= await mapUi().then(m => m.readView()).catch(() => null);
    $('mapCityName').textContent = city().name;
    $('mapBase').textContent = shop() ? 'Άλλαξε τη βάση μου' : 'Βάλε τη βάση μου';
    $('mapBase').hidden = !online();
    marks(); sheet.showModal();
  }
  function marks(){
    $('mapLook').querySelectorAll('[data-look]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.look === view?.look)));
    $('mapLayers').querySelectorAll('[data-layer]').forEach(b => b.setAttribute('aria-pressed', String(!!view?.on[b.dataset.layer])));
    $('mapShowAll').setAttribute('aria-pressed', String(everyone));
  }
  $('mapGear').onclick = settings;
  sheet.addEventListener('click', e => { if(e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });
  $('mapLook').addEventListener('click', async e => { const look = e.target.closest('[data-look]')?.dataset.look; if(look && view){ view.look = look; handle ? handle.setLook(look) : (await mapUi()).saveView({look}); marks(); } });
  $('mapLayers').addEventListener('click', async e => { const k = e.target.closest('[data-layer]')?.dataset.layer; if(k && view){ view.on[k] = !view.on[k]; handle ? handle.setLayer(k, view.on[k]) : (await mapUi()).saveView({on: view.on}); marks(); } });
  $('mapCityChange').onclick = () => { sheet.close(); askCity(render); };
  $('mapBase').onclick = () => { sheet.close(); base(); };
  $('mapShowAll').onclick = () => { everyone = !everyone; sheet.close(); render(); };
  $('mapEveryone').onclick = () => { everyone = false; render(); };

  // Γύρισε ή έφυγε το σήμα με την οθόνη ανοιχτή.
  onNet(() => { if(on() && online() === $('mapStage').hidden && items.some(i => i.pinned)) render(); });
  document.addEventListener('keydown', e => { if(e.key === 'Escape' && full && on() && !document.querySelector('dialog[open]')) setFull(false); });
  // Ξανάνοιξε το κινητό: άλλαξε η μέρα ή η επόμενη δουλειά όσο ήταν κλειστό.
  document.addEventListener('visibilitychange', () => {
    if(document.hidden || !on()) return;
    if(fresh()) render();
  });
  /** Άλλαξε η μέρα ή η επόμενη δουλειά από την τελευταία φορά που γράφτηκε η οθόνη. */
  function fresh(){
    const t = athensToday(now());
    if(t !== lastToday){ if(day === lastToday) day = null; return true; }
    return !everyone && nextJob(items, day, now()).item !== next;
  }

  function open(){
    show('s-map', 'Χάρτης'); cta(null);
    return render();
  }
  return {open: () => { day = null; everyone = false; return open(); }, render, refresh, get state(){ return {day, everyone, full}; },
    /** «Πίσω» μέσα στην οθόνη: πρώτα το φύλλο, μετά η πλήρης οθόνη, μετά οι πελάτες. */
    back(){ if(where.isOpen){ where.close(); return true; } for(const d of [plan, sheet]) if(d.open){ d.close(); return true; } if(full){ setFull(false); return true; } if(everyone){ everyone = false; render(); return true; } return false; },
    leave(){ window.speechSynthesis?.cancel(); setFull(false); queue = []; where.close(); if(!$('mapFix').hidden) $('mapFix').querySelector('[data-fix-cancel]').click(); for(const d of [plan, sheet]) if(d.open) d.close(); handle?.destroy(); handle = null; gen++; items = []; sel = next = null;
      for(const id of ['mapCards', 'mapList', 'mapBar', 'mapDays', 'mapDots']) $(id).innerHTML = ''; $('mapLabel').textContent = $('mapSay').textContent = ''; }};
}
