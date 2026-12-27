// Οι Προσφορές της νέας έκδοσης (?preview=play): «Μήνας | Λίστα | Κέρδη» και «Βρες μου κενό», πάνω στο ημερολόγιο (src/calendar-ui.js).
// Εδώ είναι μόνο ό,τι δεν έχει το παλιό: τα Κέρδη, τα έξοδα και η εύρεση ελεύθερης μέρας. Όλα τοπικά, και χωρίς σύνδεση.
import { esc } from './html.js';
import { icon } from './icons.js';
import { daysBetween, longDate } from './dates.js';
import { splitClient, undated } from './calendar.js';
import { freeDays, fits } from './free-days.js';
import { parseAmount, toCents } from './number.js';
import { listExpenses, setExpenses, expensesOf, without, withExpense, MAX_SUM } from './expenses.js';

const LENS = icon('M16.5 10.5a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM15 15l5 5');
const eur = c => (c / 100).toLocaleString('el-GR', {minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2}) + '\u00a0€';
const shortFmt = new Intl.DateTimeFormat('el-GR', {timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short'}), dayFmt = new Intl.DateTimeFormat('el-GR', {timeZone: 'UTC', day: 'numeric', month: 'short'});
const short = d => { const t = shortFmt.format(Date.parse(d)).replace(',', ''); return t[0].toLocaleUpperCase('el-GR') + t.slice(1); };
export const jobs = n => n === 1 ? '1 δουλειά' : `${n} δουλειές`;
const MANY = 40;      // πόσες δουλειές χωράει μια λίστα σε φύλλο
const KINDS = ['Βενζίνη', 'Εργαλεία', 'Εισφορές', 'Τηλέφωνο', 'Φαγητό'];

/** Τα ποσά ενός μήνα ('YYYY-MM'): όσες κλείστηκαν με μέρα μέσα σε αυτόν, και τα έξοδά του. Εργασία = ό,τι μένει χωρίς υλικά και ΦΠΑ. */
export function monthMoney(quotes, month, expenses = []){
  const own = quotes.filter(q => q.scheduled_date?.startsWith(month)), by = s => own.filter(q => q.status === s), sum = (l, k) => l.reduce((n, q) => n + q.sum[k], 0);
  const won = by('won'), wait = by('sent'), costs = expensesOf(expenses, month), out = costs.reduce((n, x) => n + x.sum, 0), lab = sum(won, 'lab');
  return {won: won.length, wait: wait.length, lost: by('lost').length, lab, mat: sum(won, 'mat'), vat: sum(won, 'vat'), total: sum(won, 'total'), hope: sum(wait, 'lab'), costs, out, left: lab - out,
    loose: quotes.filter(q => q.status === 'won' && !q.scheduled_date).length};
}

export function moneyMarkup(quotes, month, expenses){
  const s = monthMoney(quotes, month, expenses), bar = (t, v, c) => v ? `<div class="mon-bar"><div><span>${t}</span><b class="num">${eur(v)}</b></div><i aria-hidden="true"><i style="width:${v / s.total * 100}%;background:var(--${c})"></i></i></div>` : '';
  return `<div class="mon-big${s.left < 0 ? ' minus' : ''}"><span>${s.left < 0 ? 'Είσαι μέσα περίπου' : 'Σου μένουν περίπου'}</span><strong class="num">${eur(Math.abs(s.left))}</strong>
      <p>${eur(s.lab)} εργασία${s.out ? `, μείον ${eur(s.out)} έξοδα` : ''}. ${s.won ? `Από ${jobs(s.won)} που ${s.won === 1 ? 'κλείστηκε' : 'κλείστηκαν'}.` : 'Καμία κλειστή δουλειά αυτόν τον μήνα.'}</p></div>
    <section class="mon-card"><h2>Τα έξοδά μου${s.out ? `<small class="num">${eur(s.out)}</small>` : ''}</h2>${s.costs.map(x => `<button type="button" class="mon-cost" data-cost="${x.id}" aria-label="Άλλαξε: ${esc(x.what)}, ${eur(x.sum)}"><span>${esc(x.what)}${x.every ? '<small>κάθε μήνα</small>' : ''}</span><b class="num">${eur(x.sum)}</b><i aria-hidden="true">›</i></button>`).join('')}
      <button type="button" class="mon-plus" data-a="cost-new">+ Πρόσθεσε έξοδο</button></section>
    ${s.total ? `<section class="mon-card"><h2>Τι πληρώνουν οι πελάτες<small class="num">${eur(s.total)}</small></h2>${bar('Εργασία', s.lab, 'ok')}${bar('Υλικά', s.mat, 'pen')}${bar('ΦΠΑ', s.vat, 'dim')}</section>` : ''}
    ${s.won + s.wait + s.lost ? `<div class="mon-two"><section class="mon-card"><span>Περιμένεις ακόμα</span><strong class="num">${eur(s.hope)}</strong><small>${s.wait ? `αν κλείσουν: ${jobs(s.wait)}` : 'καμία δεν περιμένει'}</small></section>
      <section class="mon-card"><span>Κλείνεις</span><strong class="num">${s.won + s.lost ? `${s.won} στις ${s.won + s.lost}` : '—'}</strong><small>όσες έχουν απάντηση</small></section></div>` : ''}
    ${s.loose ? `<p class="mon-note">${s.loose === 1 ? '1 κλεισμένη δουλειά δεν έχει μέρα και δεν μετράει' : s.loose + ' κλεισμένες δουλειές δεν έχουν μέρα και δεν μετράνε'} σε κανέναν μήνα.</p>` : ''}
    <p class="mon-note">Είναι εκτίμηση από τις προσφορές σου. Δεν ξέρει αν πληρώθηκες. Τα υλικά των προσφορών έχουν ήδη αφαιρεθεί. Εισφορές και φόρος μετράνε μόνο αν τα βάλεις στα έξοδα.</p>
    <p class="mon-note">Τα έξοδα μένουν μόνο σε αυτή τη συσκευή.</p>`;
}

/**
 * Ό,τι προσθέτει η νέα έκδοση στο ημερολόγιο. Το ui το δίνει το calendar-ui: sheet(τίτλος, κείμενο, html), close(), schedule(κλειδί, αλλαγή), quotes(), key(q),
 * today(), month() ('YYYY-MM'), redraw(), message(κείμενο, αναίρεση).
 */
export function quotesHub(){
  let ui, off = false;
  const name = q => esc(splitClient(q.client).name || 'Χωρίς όνομα πελάτη'), row = (attr, main, side, more = '') => `<button type="button" class="hub-row${more}" ${attr}>${main}<small>${side}</small></button>`;
  const away = d => { const n = daysBetween(ui.today(), d); return n === 1 ? 'αύριο' : `σε ${n} μέρες`; };
  const on = (body, sel, f) => body.querySelectorAll(sel).forEach(b => { b.onclick = () => f(b.dataset); });
  const shut = '<div class="sheet-btns"><button type="button" class="ghost" data-a="close">Κλείσιμο</button></div>';

  /** Πρώτα η μέρα, μετά ποια δουλειά μπαίνει εκεί. */
  function find(focus = ''){
    const days = freeDays(ui.quotes(), ui.today(), 6, {off});
    const body = ui.sheet('Πότε μπορείς;', 'Οι επόμενες μέρες χωρίς δουλειά. Πάτα μία.', `${days.map((d, i) => row(`data-to="${d}"`, `<b>${esc(longDate(d, Date.parse(ui.today())))}</b>`, away(d), i ? '' : ' first')).join('') || '<p>Δεν βρήκα ελεύθερη μέρα στους επόμενους 4 μήνες.</p>'}
      <label class="hub-check" for="hubOff"><span>Και Κυριακές και αργίες</span><input type="checkbox" id="hubOff"${off ? ' checked' : ''}></label>${shut}`, focus);
    on(body, '[data-to]', s => pick(s.to));
    body.querySelector('#hubOff').onchange = e => { off = e.target.checked; find('#hubOff'); };
  }
  function pick(d){
    const all = ui.quotes().filter(q => q.status !== 'lost'), loose = undated(all), dated = all.filter(q => q.scheduled_date >= ui.today() && q.scheduled_date !== d).sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
    // Πολυήμερη: πρέπει να είναι ελεύθερες όλες οι μέρες της (οι δικές της, από πριν, δεν μετράνε). Αλλιώς φαίνεται, αλλά δεν πατιέται.
    const line = q => { const n = q.duration_days || 1, ok = fits(all.filter(x => x !== q), d, n);
      return row(`data-put="${esc(String(ui.key(q)))}"${ok ? '' : ' disabled'}`, `<span class="st-${q.status}"><i class="dot"></i><b>${name(q)}</b>${q.title ? ', ' + esc(q.title) : ''}</span>`, [n > 1 && `${n} μέρες`, !ok ? 'δεν χωράει' : q.scheduled_date && dayFmt.format(Date.parse(q.scheduled_date))].filter(Boolean).join(' · ')); };
    const list = (t, l) => l.length ? `<h4>${t}</h4>${l.slice(0, MANY).map(line).join('')}${l.length > MANY ? `<p>Και άλλες ${l.length - MANY}. Θα τις βρεις στη Λίστα.</p>` : ''}` : '';
    const body = ui.sheet(longDate(d, Date.parse(ui.today())), loose.length + dated.length ? 'Ποια δουλειά βάζω εκεί;' : 'Δεν έχεις δουλειά για να βάλω εκεί.', `${list('Χωρίς ημερομηνία', loose)}${list('Μετακίνησε άλλη', dated)}
      <div class="sheet-btns"><button type="button" class="ghost" data-again>‹ Άλλη μέρα</button><button type="button" class="ghost" data-a="close">Κλείσιμο</button></div>`);
    on(body, '[data-again]', () => find());
    on(body, '[data-put]', s => { const q = ui.quotes().find(x => String(ui.key(x)) === s.put); ui.close(); if(q) ui.schedule(ui.key(q), {scheduled_date: d}); });
  }

  function save(next, text){
    const before = listExpenses();
    ui.close();
    if(!setExpenses(next)) return ui.message('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.');
    ui.redraw(); ui.message(text, () => { const ok = setExpenses(before); ui.redraw(); ui.message(ok ? 'Έγινε αναίρεση.' : 'Η αναίρεση δεν αποθηκεύτηκε σε αυτή τη συσκευή.'); });
  }
  function expense(id = null){
    const month = ui.month(), x = listExpenses().find(y => y.id === id), going = x?.every && x.month < month;
    const body = ui.sheet(x ? 'Άλλαξε το έξοδο' : 'Νέο έξοδο', going ? 'Οι αλλαγές ισχύουν από αυτόν τον μήνα και μετά.' : '', `<form novalidate><div class="hub-chips">${KINDS.map(k => `<button type="button" class="wchip" data-kind="${k}">${k}</button>`).join('')}</div>
      <div class="field"><label for="costWhat">Τι ήταν</label><input id="costWhat" maxlength="40" autocomplete="off" placeholder="π.χ. Βενζίνη" value="${x ? esc(x.what) : ''}"></div>
      <div class="field"><label for="costSum">Πόσο, €</label><input id="costSum" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="π.χ. 45 ή 12,50" value="${x ? (x.sum / 100).toFixed(x.sum % 100 ? 2 : 0).replace('.', ',') : ''}" aria-describedby="costErr"></div>
      <label class="hub-check" for="costEvery"><span>Το πληρώνω κάθε μήνα</span><input type="checkbox" id="costEvery"${x?.every ? ' checked' : ''}></label><p class="ferr" id="costErr" role="alert"></p>
      ${x ? `<button type="button" class="hub-drop" data-drop>${going ? 'Σταμάτα το από αυτόν τον μήνα' : 'Σβήσε το έξοδο'}</button>` : ''}
      <div class="sheet-btns"><button type="button" class="ghost" data-a="close">Άκυρο</button><button class="primary">Αποθήκευση</button></div></form>`, x ? '#costSum' : '');
    const $ = s => body.querySelector(s), form = $('form');
    on(body, '[data-kind]', s => { $('#costWhat').value = s.kind; $('#costErr').textContent = ''; $('#costSum').focus(); });
    on(body, '[data-drop]', () => save(without(listExpenses(), id, month), going ? `Σταμάτησε: ${x.what}` : `Σβήστηκε: ${x.what}`));
    form.oninput = () => { $('#costErr').textContent = ''; };
    form.onsubmit = e => {
      e.preventDefault();
      const r = parseAmount($('#costSum').value), sum = r.error ? 0 : toCents(r.value);
      if(r.error || sum > MAX_SUM){ $('#costErr').textContent = r.error || 'Πολύ μεγάλο ποσό.'; return $('#costSum').focus(); }
      const what = $('#costWhat').value.trim() || 'Έξοδο';
      save(withExpense(listExpenses(), {id, what, sum, every: $('#costEvery').checked}, month), `${what}: ${eur(sum)}`);
    };
  }

  return {
    mount(root, api){
      ui = api;
      const views = root.querySelector('#calViews');
      views.innerHTML = [['month', 'Μήνας'], ['list', 'Λίστα'], ['money', 'Κέρδη']].map(([v, t]) => `<button type="button" data-view="${v}">${t}</button>`).join('');
      views.insertAdjacentHTML('beforebegin', `<button type="button" id="calFind" data-a="find">${LENS}Βρες μου κενό</button>`);
      root.querySelector('#calMonth').before(root.querySelector('.cal-nav'));
      root.querySelector('#calGrid').insertAdjacentHTML('afterend', `<p class="cal-key">${['Ελεύθερη', '1', '2', '3 και πάνω'].map((t, i) => `<span><i class="lv${i}"></i>${t}</span>`).join('')}</p>`);
    },
    find: () => find(), expense,
    money: (quotes, month) => moneyMarkup(quotes, month, listExpenses()),
    /** Ελεύθερες μέρες με ένα πάτημα, μέσα στο «Άλλαξε ημερομηνία». */
    chips: q => { const days = freeDays(ui.quotes().filter(x => ui.key(x) !== ui.key(q)), ui.today(), 5, {days: q.duration_days || 1}).filter(d => d !== q.scheduled_date).slice(0, 4);
      return days.length ? `<div class="hub-chips" role="group" aria-label="Ελεύθερες μέρες"><span>Ελεύθερες μέρες:</span>${days.map(d => `<button type="button" class="wchip" data-free="${d}">${esc(short(d))}</button>`).join('')}</div>` : ''; },
  };
}
