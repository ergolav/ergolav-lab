// Καρτέλα πελάτη (CLIENTS_ENABLED, μόνο Pro/Max): προτάσεις στο «Πελάτης», τηλέφωνο και διεύθυνση, λίστα πελατών,
// καρτέλα (στοιχεία που διορθώνονται + οι προσφορές του) και «Σήμερα» (οι σημερινές δουλειές με πλοήγηση).
// Με το flag κλειστό το mountClients ΔΕΝ καλείται: τίποτα δεν φαίνεται, τίποτα δεν αποθηκεύεται.
import { listClients, getClient, saveClient, deleteClient, suggest, clientField, commitClient, quotesOf, placeOf, matches, LIMITS } from './clients.js';
import { todayJobs, navLinks } from './today.js';
import { splitClient } from './calendar.js';
import { STATUS } from './calendar-ui.js';
import { esc } from './html.js';

const $ = id => document.getElementById(id);
const eur = c => (c / 100).toLocaleString('el-GR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €';
const dmy = s => `${+s.slice(8, 10)}/${+s.slice(5, 7)}/${s.slice(0, 4)}`;
const navHtml = (place, label = '') => {
  const n = navLinks(place);
  return n ? `<div class="nav-row">
    <a class="ghost nav-btn" href="${esc(n.google)}" target="_blank" rel="noopener noreferrer" aria-label="Πλοήγηση${label} με Google Maps">🧭 Πλοήγηση</a>
    <a class="ghost nav-btn" href="${esc(n.waze)}" target="_blank" rel="noopener noreferrer" aria-label="Πλοήγηση${label} με Waze">Waze</a></div>` : '';
};

/**
 * show/cta: της εφαρμογής. quotes(): οι προσφορές του συνδεδεμένου. onOpenQuote(id): το PDF της προσφοράς.
 * onChange(): άλλαξε πελάτης (για τον συγχρονισμό). home(): πίσω στην αρχική. now(): η ώρα (για τα τεστ).
 */
export function mountClients({show, cta, quotes, onOpenQuote, onChange = () => {}, home, now = Date.now}){
  const input = $('client');
  let picked = null, pickedText = '', cardId = null, cardBack = null;
  $('clientMore').hidden = false;

  // ── Προτάσεις κάτω από το «Πελάτης»: ό,τι γράφει (ή λέει με το μικρόφωνο του πληκτρολογίου) ──
  function renderSug(){
    const box = $('clientSug');
    const list = document.activeElement === input || box.contains(document.activeElement) ? suggest(input.value, quotes()) : [];
    box.hidden = !list.length;
    box.innerHTML = list.map(x => `<button type="button" class="sug" role="option" data-id="${esc(x.client.id)}"><b>${esc(x.client.name)}</b>${esc(x.text.slice(x.client.name.length))}</button>`).join('');
  }
  input.addEventListener('input', () => {
    if(picked && input.value !== pickedText) picked = null;     // άλλαξε μετά την επιλογή: δεν είναι πια ο ίδιος
    renderSug();
  });
  input.addEventListener('focus', renderSug);
  input.addEventListener('blur', () => setTimeout(renderSug, 150));
  // pointerdown πριν από το blur: το πάτημα «πιάνει» πριν κρυφτεί η λίστα.
  $('clientSug').addEventListener('pointerdown', e => e.preventDefault());
  $('clientSug').addEventListener('click', e => {
    const c = getClient(e.target.closest('[data-id]')?.dataset.id);
    if(!c) return;
    pick(c);
    input.blur();
    $('clientSug').hidden = true;
  });
  function pick(c){
    picked = c.id;
    input.value = pickedText = clientField(c);
    $('clientPhone').value = c.phone;
    $('clientAddress').value = c.address;
  }

  // ── Αποθήκευση της προσφοράς: ο πελάτης της (νέος, αν δεν υπάρχει) ──
  /** Τα πεδία της προσφοράς για τον πελάτη: {client_id?, client_phone?, client_address?}. */
  function commit(){
    const c = commitClient({client: input.value, phone: $('clientPhone').value, address: $('clientAddress').value, picked});
    if(!c) return {};
    picked = c.id; pickedText = input.value;
    onChange();
    syncButton();
    const phone = $('clientPhone').value.trim() || c.phone, address = $('clientAddress').value.trim() || c.address;
    return {client_id: c.id, ...(phone && {client_phone: phone}), ...(address && {client_address: address})};
  }

  // ── «Σήμερα» στην αρχική ──
  function renderToday(){
    const jobs = todayJobs(quotes(), now()), box = $('todayBox');
    box.hidden = !jobs.length;
    if(!jobs.length){ box.innerHTML = ''; return; }
    box.innerHTML = `<b>Σήμερα</b><div class="today-list">${jobs.map(q => {
      const c = q.client_id ? getClient(q.client_id) : null;
      const {name, area} = splitClient(q.client);
      const place = [q.client_address || c?.address || '', area || c?.area || ''].filter(Boolean).join(', ');
      return `<div class="today-job">
        <button type="button" class="q-open" data-open="${esc(q.id || '')}">
          ${q.scheduled_time && q.scheduled_date ? `<span class="cal-time num">${esc(q.scheduled_time)}</span>` : ''}
          <span class="cal-main"><b>${esc(name || 'Χωρίς όνομα πελάτη')}</b><small>${esc(q.title)} · Αρ. ${q.no}</small>
          <small>${place ? esc(place) : 'Χωρίς διεύθυνση'}</small></span></button>
        ${navHtml(place, ` στη δουλειά ${q.no}`)}</div>`;
    }).join('')}</div>`;
  }
  $('todayBox').addEventListener('click', e => { const id = e.target.closest('[data-open]')?.dataset.open; if(id) onOpenQuote(id); });

  // ── Λίστα πελατών ──
  function syncButton(){
    const n = listClients().length;
    $('clientsOpenRow').hidden = !n;
    $('clientsOpen').textContent = `👥 Πελάτες (${n})`;
  }
  function renderList(){
    const q = $('clientsSearch').value.trim(), all = listClients();
    const list = q ? all.filter(c => matches(c, q) || placeOf(c).toLowerCase().includes(q.toLowerCase())) : all;
    $('clientsEmpty').hidden = !!all.length;
    $('clientsList').innerHTML = list.map(c => `<button type="button" class="q-open client-row" data-card="${esc(c.id)}">
      <span class="cal-main"><b>${esc(c.name)}</b><small>${esc([placeOf(c), c.phone].filter(Boolean).join(' · ') || 'Χωρίς στοιχεία')}</small></span></button>`).join('')
      || (all.length ? '<p class="privacy">Κανένας πελάτης με αυτό το όνομα.</p>' : '');
  }
  function open(){
    $('clientsSearch').value = '';
    show('s-clients', 'Πελάτες'); cta(null);
    renderList();
  }
  $('clientsOpen').onclick = open;
  $('clientsSearch').addEventListener('input', renderList);
  $('clientsList').addEventListener('click', e => { const id = e.target.closest('[data-card]')?.dataset.card; if(id) openCard(id, open); });

  // ── Καρτέλα ──
  const FIELDS = {cName: 'name', cPhone: 'phone', cAddress: 'address', cArea: 'area', cNotes: 'notes'};
  function openCard(id, back = open){
    const c = getClient(id);
    if(!c) return back();
    cardId = id; cardBack = back;
    for(const [el, k] of Object.entries(FIELDS)){ $(el).value = c[k]; $(el).maxLength = LIMITS[k]; }
    $('cMsg').hidden = true;
    $('cDel').classList.remove('sure'); $('cDel').textContent = 'Σβήσε τον πελάτη';
    renderCard(c);
    show('s-client', 'Πελάτης'); cta(null);
  }
  function renderCard(c){
    $('cTitle').textContent = c.name;
    $('cCall').hidden = !c.phone;
    $('cCall').href = c.phone ? `tel:${c.phone.replace(/[^\d+]/g, '')}` : '#';
    $('cNav').innerHTML = navHtml(placeOf(c));
    const list = quotesOf(c.id, quotes());
    $('cQuotes').innerHTML = list.length ? list.map(q => `<button type="button" class="q-open" data-open="${esc(q.id || '')}">
      <span class="cal-main"><b>${esc(q.title || 'Χωρίς τίτλο')}</b><small>${dmy(q.date)} · Αρ. ${q.no} · ${esc(STATUS[q.status] || '')}</small></span>
      <span class="num cal-sum">${eur(q.total)}</span></button>`).join('')
      : '<p class="privacy">Δεν υπάρχουν ακόμα προσφορές για αυτόν τον πελάτη.</p>';
  }
  function message(t){ $('cMsg').textContent = t; $('cMsg').hidden = !t; }
  $('cSave').onclick = () => {
    const c = getClient(cardId);
    if(!c) return cardBack?.();
    const patch = Object.fromEntries(Object.entries(FIELDS).map(([el, k]) => [k, $(el).value]));
    if(!patch.name.trim()){ message('Γράψε το όνομα του πελάτη.'); return $('cName').focus(); }
    const saved = saveClient({...c, ...patch});
    if(!saved) return message('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.');
    renderCard(saved); message('Αποθηκεύτηκε.'); onChange(); syncButton();
  };
  $('cDel').onclick = () => {
    const b = $('cDel');
    if(!b.classList.contains('sure')){ b.classList.add('sure'); b.textContent = 'Σίγουρα; Οι προσφορές του μένουν.'; return; }
    deleteClient(cardId); onChange(); syncButton(); cardBack?.();
  };
  $('cQuotes').addEventListener('click', e => { const id = e.target.closest('[data-open]')?.dataset.open; if(id) onOpenQuote(id); });

  syncButton();
  renderToday();
  return {
    commit, renderToday, syncButton, openCard, open,
    /** «Πίσω» της εφαρμογής: true αν το χειρίστηκε. */
    back(){
      const cur = document.querySelector('.screen.on')?.id;
      if(cur === 's-client'){ (cardBack || open)(); return true; }
      if(cur === 's-clients'){ home(); return true; }
      return false;
    },
    /** Νέα προσφορά από την αρχή (ή ήρθαν δεδομένα από τον λογαριασμό). */
    refresh(){ syncButton(); renderToday(); },
  };
}
