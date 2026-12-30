// Ημερολόγιο προσφορών (πρώην «Οι προσφορές μου»): κάθε προσφορά στη μέρα που πάει ο τεχνίτης.
// Μήνας (προεπιλογή) ή Λίστα· λίστα ημέρας κάτω από το πλέγμα· «Χωρίς ημερομηνία»· αλλαγή ημερομηνίας και κατάστασης.
// Ό,τι γινόταν από το ιστορικό (το ίδιο PDF, «Στείλε ξανά», σβήσιμο) γίνεται κι από εδώ. Όλα τοπικά, και χωρίς σύνδεση.
import { listQuotes, updateQuote, deleteQuote } from './history.js';
import { today, addDays, longDate, daysBetween } from './dates.js';
import { monthGrid, shiftMonth, monthOf, byDay, pickDay, listOrder, undated, splitClient, endOf } from './calendar.js';
import { mountWhen, nativeDatePicker, dateChip } from './when-ui.js';
import { statisticsMarkup } from './statistics.js';
import { esc } from './html.js';
import { CAL, BIN } from './icons.js';

const $ = id => document.getElementById(id);
const eur = c => (c / 100).toLocaleString('el-GR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €';
export const STATUS = {draft: 'Πρόχειρη', sent: 'Στάλθηκε', won: 'Κλείστηκε', lost: 'Χάθηκε'};
const CHOICES = ['sent', 'won', 'lost'];        // «Άλλαξε κατάσταση»· η «Πρόχειρη» μπαίνει μόνο από την εφαρμογή
const monthFmt = new Intl.DateTimeFormat('el-GR', {timeZone: 'UTC', month: 'long', year: 'numeric'});
const wdFmt = new Intl.DateTimeFormat('el-GR', {timeZone: 'UTC', weekday: 'short'});
const WEEKDAYS = Array.from({length: 7}, (_, i) => wdFmt.format(Date.UTC(2026, 10, 9 + i)));   // 9/11/2026 = Δευτέρα
const VIEW = 'ergolav.calView';                 // Μήνας ή Λίστα: όπως το άφησε ο τεχνίτης σε αυτή τη συσκευή
const DAY_VIEW = 'ergolav.calDayView';          // η μέρα ως Λίστα ή Χάρτης (MAP_ENABLED)
const count = n => n === 1 ? '1 προσφορά' : `${n} προσφορές`;

/**
 * show/cta: της εφαρμογής. onOpen(no): άνοιγμα του PDF της προσφοράς (ίδιο με το ιστορικό). onNew(): νέα προσφορά.
 * onChange(): άλλαξε κάτι (σβήσιμο, ημερομηνία, κατάσταση). now(): η ώρα (για τα τεστ).
 * hub: οι Προσφορές της νέας έκδοσης (src/play-calendar.js): «Μήνας | Λίστα | Κέρδη», μέρες που γεμίζουν, «Βρες μου κενό». null: όπως πριν.
 * tools: «Διόρθωση» και «Κατέβασε PDF» σε κάθε προσφορά (νέα έκδοση, src/play-quotes.js): (q) → html των κουμπιών, open(κλειδί) για τη διόρθωση, save(κλειδί, κουμπί) για το αρχείο. null: όπως πριν.
 * dayMap(el, jobs, day): χάρτης της μέρας (MAP_ENABLED)· με αυτό η μέρα έχει εναλλαγή «Λίστα / Χάρτης». null: όπως πριν.
 */
export function mountCalendar({show, cta, onOpen, onNew, onChange = () => {}, now = Date.now, dayMap = null, hub = null, tools = null}){
  const root = $('s-history');
  const VIEWS = ['month', 'list', hub ? 'money' : 'stats'];
  let view = (() => { try { const saved = localStorage.getItem(VIEW); return VIEWS.includes(saved) ? saved : 'month'; } catch { return 'month'; } })();
  let y, m, sel, quotes = [], msgTimer = 0, swipedAt = 0, lastFocus = null;
  let dayView = (() => { try { return dayMap && localStorage.getItem(DAY_VIEW) === 'map' ? 'map' : 'list'; } catch { return 'list'; } })();
  // Κλειδί προσφοράς: το id (σταθερό, μοναδικό και σε δύο κινητά)· ο αριθμός μόνο για ό,τι δεν έχει ακόμα id.
  const keyOf = q => q.id ?? q.no;
  const find = key => quotes.find(q => keyOf(q) === key);
  const ref = q => `data-no="${q.no}"${q.id ? ` data-id="${q.id}"` : ''}`;
  const keyFrom = el => el.dataset.id || +el.dataset.no;
  const t = () => today(now());
  // Νέα έκδοση: η χαμένη δεν είναι δουλειά που θα πάει, άρα μένει μόνο στη Λίστα.
  const shown = () => hub ? quotes.filter(q => q.status !== 'lost') : quotes;
  const amount = n => hub ? n === 1 ? '1 δουλειά' : `${n} δουλειές` : count(n);

  // ── Σχεδίαση
  function render(){
    quotes = listQuotes();
    const empty = !quotes.length;
    const stats = view === 'stats' || view === 'money';
    $('calEmpty').hidden = !empty || stats;
    $('calViews').hidden = !hub && empty && !stats;
    $('calNewWrap').hidden = (empty && !stats) || view === 'money';
    $('calStats').hidden = !stats;
    if(hub){ $('calFind').hidden = empty; root.querySelector('.cal-nav').hidden = view === 'list' || (empty && !stats); }
    $('calH1').textContent = hub ? 'Προσφορές' : stats ? 'Στατιστικά επιχείρησης' : view === 'list' ? 'Προσφορές' : 'Ημερολόγιο';
    root.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    $('calMonth').hidden = empty || view !== 'month';
    $('calList').hidden = empty || view !== 'list';
    $('calUndated').hidden = empty || stats;
    if(view === 'money') return renderMoney();
    if(stats){ $('calStats').innerHTML = statisticsMarkup(quotes); return; }
    if(empty) return;
    if(view === 'month') renderMonth(); else renderList();
    renderUndated();
  }

  function renderTitle(){
    const title = monthFmt.format(Date.UTC(y, m - 1, 1));
    $('calTitle').textContent = title[0].toLocaleUpperCase('el-GR') + title.slice(1);
  }
  const month = () => `${y}-${String(m).padStart(2, '0')}`;
  function renderMoney(){ renderTitle(); $('calStats').innerHTML = hub.money(quotes, month()); }
  const renderNow = () => view === 'money' ? renderMoney() : renderMonth();
  function renderMonth(){
    const weeks = monthGrid(y, m), from = weeks[0][0].date, to = weeks.at(-1)[6].date, td = t();
    const map = byDay(shown(), from, to);
    renderTitle();
    $('calGrid').innerHTML = WEEKDAYS.map(w => `<span class="cal-wd" aria-hidden="true">${esc(w)}</span>`).join('') +
      weeks.flat().map(c => cell(c, map.get(c.date) || [], td)).join('');
    const day = sel >= from && sel <= to ? map.get(sel) || [] : byDay(shown(), sel, sel).get(sel) || [];
    const toggle = dayMap && !hub && day.length ? `<div class="seg day-view" role="group" aria-label="Η μέρα ως">
      <button type="button" data-dayview="list" aria-pressed="${dayView === 'list'}">Λίστα</button><button type="button" data-dayview="map" aria-pressed="${dayView === 'map'}">Χάρτης</button></div>` : '';
    const asMap = toggle && dayView === 'map';
    $('calDay').innerHTML = `<h2 class="cal-dh"><span>${esc(longDate(sel, now()))}${sel === td ? ' · σήμερα' : ''}</span>${day.length ? `<small>${amount(day.length)}</small>` : ''}</h2>${toggle}` +
      (asMap ? '<div data-daymapview></div>' : day.length ? `<div class="quotes">${day.map(q => item(q, {day: sel})).join('')}</div>`
        : hub ? '<p class="cal-free">Ελεύθερη μέρα</p>' : `<p class="privacy">Καμία προσφορά αυτή τη μέρα.</p>`);
    if(asMap) dayMap($('calDay').querySelector('[data-daymapview]'), day, sel);
  }
  // Μέρα του πλέγματος: αριθμός, κουκκίδες με το χρώμα της κατάστασης (έως 3, μετά «+2»). Σήμερα τονισμένη.
  function cell(c, list, td){
    const cls = ['cal-d', !c.inMonth && 'out', c.date === td && 'today', c.date === sel && 'sel', hub && `lv${Math.min(list.length, 3)}`].filter(Boolean).join(' ');
    const dots = list.slice(0, 3).map(q => `<i class="dot st-${q.status}${q.scheduled_from_created ? ' faint' : ''}"></i>`).join('') +
      (list.length > 3 ? `<small>+${list.length - 3}</small>` : '');
    const label = `${longDate(c.date, now())}${c.date === td ? ', σήμερα' : ''}${list.length ? `, ${amount(list.length)}` : hub ? ', ελεύθερη' : ''}`;
    return `<button type="button" class="${cls}" data-day="${c.date}" aria-label="${esc(label)}" aria-pressed="${c.date === sel}">` +
      `<span class="cal-n">${+c.date.slice(8)}</span><span class="cal-dots">${hub ? list.length || '' : dots}</span></button>`;
  }

  // Λίστα: όπως το παλιό ιστορικό, αλλά κατά ημερομηνία — πρώτα οι επόμενες, μετά οι προηγούμενες, ανά μέρα.
  function renderList(){
    const td = t(), {upcoming, past} = listOrder(quotes, td);
    const days = list => {
      let html = '', cur = null;
      for(const q of list){
        if(q.scheduled_date !== cur){
          html += `${cur ? '</div>' : ''}<h3 class="cal-lh">${esc(longDate(q.scheduled_date, now()))}${q.scheduled_date === td ? ' · σήμερα' : ''}</h3><div class="quotes">`;
          cur = q.scheduled_date;
        }
        html += item(q, {list: true});
      }
      return html + (cur ? '</div>' : '');
    };
    const group = (title, list) => list.length ? `<h2 class="cal-gh">${title} <span>(${list.length})</span></h2>${days(list)}` : '';
    $('calList').innerHTML = group('Επόμενες', upcoming) + group('Προηγούμενες', past) ||
      '<p class="privacy" style="margin-top:18px">Καμία προσφορά με ημερομηνία.</p>';
  }

  function renderUndated(){
    const list = undated(view === 'month' ? shown() : quotes);
    $('calUndated').hidden = !list.length;
    $('calUndated').innerHTML = list.length ? `<h2 class="cal-gh">Χωρίς ημερομηνία <span>(${list.length})</span></h2>
      ${hub ? '' : '<p class="privacy">Πάτα μια μέρα και μπαίνει στο ημερολόγιο.</p>'}
      <div class="quotes">${list.map(q => item(q, {undated: true})).join('')}</div>` : '';
    // «Άλλη μέρα»: το πάτημα ανοίγει απευθείας τον επιλογέα ημερομηνίας του κινητού (βλ. when-ui.js).
    $('calUndated').querySelectorAll('[data-pick]').forEach(i => nativeDatePicker(i));
  }

  // Μία προσφορά: ώρα, πελάτης, περιοχή, σύνολο, κατάσταση. Πάτημα = το ίδιο PDF (όπως στο ιστορικό).
  // Από κάτω: «Άλλαξε ημερομηνία», «Άλλαξε κατάσταση», «Σβήσε» (ή, χωρίς ημερομηνία, οι μέρες με ένα πάτημα).
  // day: η μέρα της λίστας ημέρας (πολυήμερη: «μέρα 2 από 3», η ώρα μόνο την πρώτη)· list: στη Λίστα (με τον τίτλο).
  function item(q, {day = null, list = false, undated: none = false} = {}){
    const {name, area} = splitClient(q.client);
    const multi = q.duration_days > 1;
    const time = q.scheduled_time && (list || day === q.scheduled_date) ? q.scheduled_time : '';
    const span = !multi ? '' : day ? `μέρα ${daysBetween(q.scheduled_date, day) + 1} από ${q.duration_days}`
      : q.scheduled_date ? `${q.duration_days} μέρες, ως ${longDate(endOf(q), now())}` : `${q.duration_days} μέρες`;
    const acts = none && !hub ? `
      <div class="cal-quick" role="group" aria-label="Βάλε μέρα"><span>Βάλε μέρα:</span>
        <button type="button" class="wchip" data-quick="0" ${ref(q)}>Σήμερα</button>
        <button type="button" class="wchip" data-quick="1" ${ref(q)}>Αύριο</button>
        ${dateChip('Άλλη μέρα', `data-pick="${q.no}"${q.id ? ` data-pick-id="${q.id}"` : ''}`)}
      </div>` : '';
    return `<div class="q-item cal-q st-${q.status}${q.scheduled_from_created ? ' faint' : ''}">
      <button type="button" class="q-open" data-a="open" ${ref(q)}>
        ${time ? `<span class="cal-time num">${time}</span>` : ''}
        <span class="cal-main"><b>${name ? esc(name) : 'Χωρίς όνομα πελάτη'}</b>
          <small>${[area && esc(area), `Αρ. ${q.no}`, list && q.title && esc(q.title)].filter(Boolean).join(' · ')}</small>
          <small class="cal-st"><i class="dot"></i>${STATUS[q.status]}${span ? ` · <span class="nw">${esc(span)}</span>` : ''}${q.scheduled_from_created ? ' · <em class="cal-created nw">ημ. δημιουργίας</em>' : ''}</small></span>
        <span class="num cal-sum">${eur(q.sum.total)}</span></button>${acts}${tools ? `<div class="cal-acts new">${tools.buttons(q, ref(q))}</div>` : ''}
      <div class="cal-acts">
        ${none && !hub ? '' : `<button type="button" data-a="date" ${ref(q)} aria-label="${none ? 'Βάλε μέρα' : 'Άλλαξε ημερομηνία'}">${hub ? CAL : '📅 '}${none ? 'Βάλε μέρα' : 'Ημερομηνία'}</button>`}
        <button type="button" data-a="status" ${ref(q)} aria-label="Άλλαξε κατάσταση"><i class="dot"></i>Κατάσταση</button>
        <button type="button" class="q-del" data-a="del" ${ref(q)} aria-label="Σβήσε την προσφορά ${q.no}">${hub ? BIN : 'Σβήσε'}</button>
      </div></div>`;
  }

  // ── Κινήσεις
  // undo: μόνο στη νέα έκδοση, κουμπί «Αναίρεση» όσο φαίνεται το μήνυμα.
  let undo = null;
  function message(text, back = null){
    const el = $('calMsg');
    el.textContent = text; el.hidden = !text; undo = hub && back;
    if(undo) el.insertAdjacentHTML('beforeend', ' <button type="button" data-a="undo">Αναίρεση</button>');
    clearTimeout(msgTimer);
    if(text) msgTimer = setTimeout(() => { el.hidden = true; undo = null; }, undo ? 8000 : 5000);
  }
  function goTo(date){ sel = date; [y, m] = monthOf(date); }
  function move(n){
    [y, m] = shiftMonth(y, m, n);
    sel = pickDay(y, m, t(), shown());
    renderNow();
    $('calGrid').classList.remove('anim'); void $('calGrid').offsetWidth; $('calGrid').classList.add('anim');
  }
  // Ημερομηνία/ώρα/διάρκεια μιας προσφοράς: αποθηκεύεται και το ημερολόγιο πάει στη νέα μέρα.
  // Αναίρεση: γυρίζει μόνο ό,τι άλλαξε, στην τιμή που είχε.
  const undoOf = (no, keys) => { const q = find(no); if(!q) return null; const was = Object.fromEntries(keys.map(k => [k, q[k]]));
    if(keys.includes('scheduled_date') && q.scheduled_from_created) was.scheduled_from_created = true;
    return () => { if(!updateQuote(no, was)) return message('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.'); if(was.scheduled_date) goTo(was.scheduled_date); message('Έγινε αναίρεση.'); render(); onChange(); }; };
  function setSchedule(no, patch){
    const back = undoOf(no, ['scheduled_date', 'scheduled_time', 'duration_days']);
    if(!updateQuote(no, patch)) return message('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.');
    if(patch.scheduled_date){ goTo(patch.scheduled_date); message(`Μπήκε ${longDate(patch.scheduled_date, now())}.`, back); }
    else message('Μπήκε στο «Χωρίς ημερομηνία».', back);
    render(); onChange();
  }
  function setStatus(no, status){
    const back = undoOf(no, ['status']);
    if(!updateQuote(no, {status})) return message('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.');
    message(hub && status === 'lost' && view === 'month' ? 'Χάθηκε: μένει μόνο στη Λίστα.' : `Κατάσταση: ${STATUS[status]}.`, back);
    render(); onChange();
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if(!b || !root.contains(b)) return;
    const no = keyFrom(b), a = b.dataset.a;
    if(b.dataset.day){
      if(Date.now() - swipedAt < 400) return;          // το δάχτυλο σηκώθηκε σε μέρα μετά από swipe: όχι πάτημα
      goTo(b.dataset.day); renderMonth();
      if(hub) $('calGrid').querySelector('.sel')?.focus({preventScroll: true});
      return;
    }
    if(b.dataset.dayview){
      dayView = b.dataset.dayview;
      try { localStorage.setItem(DAY_VIEW, dayView); } catch {}
      return renderMonth();
    }
    if(b.dataset.view){
      view = b.dataset.view;
      try { localStorage.setItem(VIEW, view); } catch {}
      return render();
    }
    if(b.dataset.quick) return setSchedule(no, {scheduled_date: addDays(t(), +b.dataset.quick)});
    if(a === 'prev' || a === 'next') return move(a === 'next' ? 1 : -1);
    if(a === 'today'){ goTo(t()); return renderNow(); }
    if(a === 'undo'){ const f = undo; undo = null; return f?.(); }
    if(a === 'find') return hub.find();
    if(a === 'cost-new' || b.dataset.cost) return hub.expense(b.dataset.cost ? +b.dataset.cost : null);
    if(a === 'open') return onOpen(no);
    if(a === 'edit') return tools?.open(no);
    if(a === 'pdf') return tools?.save(no, b);
    if(a === 'new') return onNew();
    if(a === 'date') return openDate(no);
    if(a === 'status') return openStatus(no);
    if(a === 'del'){
      // Σβήσιμο σε δύο πατήματα (χωρίς παράθυρο): το πρώτο ρωτάει «Σίγουρα;».
      if(!b.classList.contains('sure')){ b.classList.add('sure'); b.textContent = 'Σίγουρα;'; return; }
      const n = find(no)?.no ?? no;
      deleteQuote(no); message(`Η προσφορά ${n} σβήστηκε.`); render(); onChange();
    }
  });
  // «Άλλη μέρα» σε προσφορά χωρίς ημερομηνία: ό,τι διαλέξει στον επιλογέα του κινητού.
  root.addEventListener('change', e => {
    const no = e.target.dataset?.pickId || +e.target.dataset?.pick;
    if(no && /^\d{4}-\d\d-\d\d$/.test(e.target.value)) setSchedule(no, {scheduled_date: e.target.value});
  });

  // Οριζόντιο swipe στο πλέγμα: προηγούμενος / επόμενος μήνας (το κάθετο κύλισμα μένει στη σελίδα: touch-action: pan-y).
  let sx = null, sy = 0;
  const grid = $('calGrid');
  grid.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; });
  grid.addEventListener('pointercancel', () => { sx = null; });
  grid.addEventListener('pointerup', e => {
    if(sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if(Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)){ swipedAt = Date.now(); move(dx < 0 ? 1 : -1); }
  });

  // ── Φύλλα: «Άλλαξε ημερομηνία» (ίδια φόρμα με τη νέα προσφορά) και «Άλλαξε κατάσταση»
  const sheetEl = $('calSheet');
  const about = q => { const {name} = splitClient(q.client); return `${name || 'Χωρίς όνομα πελάτη'} · Αρ. ${q.no}`; };
  // focus: ποιο στοιχείο παίρνει την εστίαση (αλλιώς το διαλεγμένο ή το πρώτο κουμπί).
  function sheet(title, text, html, focus = ''){
    if(!sheetEl.classList.contains('on')) lastFocus = document.activeElement;      // φύλλο που αλλάζει περιεχόμενο: γυρίζει εκεί που ήταν πριν ανοίξει
    if(hub) message('');      // το μήνυμα κάθεται χαμηλά: θα κάλυπτε τα κουμπιά του φύλλου
    $('calSheetTitle').textContent = title;
    $('calSheetBody').innerHTML = `${text ? `<p>${esc(text)}</p>` : ''}${html}`;
    sheetEl.scrollTop = 0;
    $('calSheetBody').querySelector('[data-a="close"]').onclick = closeSheet;
    $('veil').classList.add('on'); sheetEl.classList.add('on'); sheetEl.inert = false;
    setTimeout(() => ((focus && $('calSheetBody').querySelector(focus)) || $('calSheetBody').querySelector('[aria-pressed="true"]') || $('calSheetBody').querySelector('button:not(:disabled)'))?.focus(), 60);
    return $('calSheetBody');
  }
  function closeSheet(){
    if(!sheetEl.classList.contains('on')) return;
    sheetEl.classList.remove('on'); sheetEl.inert = true;
    if(!document.querySelector('.sheet.on')) $('veil').classList.remove('on');
    if(lastFocus?.isConnected) lastFocus.focus();
  }
  sheetEl.inert = true;
  $('veil').addEventListener('click', closeSheet);
  document.addEventListener('keydown', e => { if(e.key === 'Escape') closeSheet(); });

  function openDate(no){
    const q = find(no);
    if(!q) return;
    const body = sheet(q.scheduled_date ? 'Άλλαξε ημερομηνία' : 'Βάλε μέρα', about(q), `${hub ? hub.chips(q) : ''}<div class="when" data-when></div>
      <div class="sheet-btns"><button type="button" class="ghost" data-a="close">Άκυρο</button><button type="button" class="primary" data-a="save">Αποθήκευση</button></div>`);
    const when = mountWhen(body.querySelector('[data-when]'), {initial: q, id: 'whenEdit', now});
    body.querySelector('[data-a="save"]').onclick = () => { closeSheet(); setSchedule(no, when.value()); };
    body.querySelectorAll('[data-free]').forEach(b => b.onclick = () => { closeSheet(); setSchedule(no, {scheduled_date: b.dataset.free}); });
  }
  function openStatus(no){
    const q = find(no);
    if(!q) return;
    const body = sheet('Άλλαξε κατάσταση', about(q), `<div class="cal-sts">${CHOICES.map(s =>
      `<button type="button" class="cal-stb st-${s}" data-set="${s}" aria-pressed="${q.status === s}"><i class="dot"></i>${STATUS[s]}</button>`).join('')}</div>
      <div class="sheet-btns"><button type="button" class="ghost" data-a="close">Άκυρο</button></div>`);
    body.querySelectorAll('[data-set]').forEach(b => b.onclick = () => { closeSheet(); setStatus(no, b.dataset.set); });
  }

  hub?.mount(root, {sheet, close: closeSheet, schedule: setSchedule, quotes: () => quotes, key: keyOf, today: t, month, redraw: render, message});

  return {
    /** Η προβολή που δείχνει τώρα ('month' ή 'list'). */
    get view(){ return view; },
    /** Ανοίγει το ημερολόγιο· reset: στον τρέχοντα μήνα με επιλεγμένη τη σημερινή μέρα (αλλιώς εκεί που ήταν).
     *  view: 'month' (κουμπί «Ημερολόγιο») ή 'list' (κουμπί «Προσφορές»)· χωρίς view, όπως ήταν. */
    open({reset = true, view: v} = {}){
      if(VIEWS.includes(v)){ view = v; try { localStorage.setItem(VIEW, view); } catch {} }
      if(reset || !sel) goTo(t());
      message('');
      render();
      show('s-history', hub ? 'Προσφορές' : view === 'stats' ? 'Στατιστικά' : view === 'list' ? 'Προσφορές' : 'Ημερολόγιο');
      cta(null);
    },
  };
}
