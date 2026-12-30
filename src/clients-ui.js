// Καρτέλα πελάτη (CLIENTS_ENABLED, μόνο Pro/Max): προτάσεις στο «Πελάτης», τηλέφωνο και διεύθυνση, λίστα πελατών,
// καρτέλα (στοιχεία που διορθώνονται + οι προσφορές του). Οι δουλειές της ημέρας φαίνονται μόνο στο Ημερολόγιο.
// Με το flag κλειστό το mountClients ΔΕΝ καλείται: τίποτα δεν φαίνεται, τίποτα δεν αποθηκεύεται.
import { telOf } from './places.js';
import { listClients, getClient, saveClient, deleteClient, suggest, suggestionText, lastJob, sameName, clientField, commitClient, quotesOf, placeOf, matches, LIMITS } from './clients.js';
import { navUrlText } from './nav.js';
import { splitClient } from './calendar.js';
import { STATUS } from './calendar-ui.js';
import { esc } from './html.js';

const $ = id => document.getElementById(id);
const eur = c => (c / 100).toLocaleString('el-GR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €';
const dmy = s => `${+s.slice(8, 10)}/${+s.slice(5, 7)}/${s.slice(0, 4)}`;
const navHtml = place => {
  const url = navUrlText(place);
  return url ? `<div class="nav-row">
    <a class="ghost nav-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">🧭 Πλοήγηση</a></div>` : '';
};

/**
 * show/cta: της εφαρμογής. quotes(): οι προσφορές του συνδεδεμένου. onOpenQuote(id): το PDF της προσφοράς.
 * onChange(): άλλαξε πελάτης (για τον συγχρονισμό). home(): πίσω στην αρχική. now(): η ώρα (για τα τεστ).
 * Τοποθεσίες (MAP_ENABLED, src/locations-ui.js): onCard(id) στο άνοιγμα της καρτέλας, locationFor(client, address) → location_id
 * της προσφοράς, onDeleted(id) όταν σβηστεί ο πελάτης. Χωρίς αυτά: όπως πριν.
 */
export function mountClients({show, cta, showEmpty = false, quotes, onOpenQuote, onChange = () => {}, home, now = Date.now,
  onCard = () => {}, locationFor = null, addressBox = null, onDeleted = () => {}}){
  const input = $('client');
  let picked = null, samePhone = false, pickedText = '', other = '', cardId = null, cardBack = null;
  $('clientMore').hidden = false;

  // ── Προτάσεις κάτω από το «Πελάτης»: ό,τι γράφει (ή λέει με το μικρόφωνο του πληκτρολογίου) ──
  function renderSug(){
    const box = $('clientSug');
    const list = document.activeElement === input || box.contains(document.activeElement) ? suggest(input.value, quotes()) : [];
    box.hidden = !list.length;
    box.innerHTML = list.map(x => `<button type="button" class="sug" role="option" data-id="${esc(x.client.id)}"><b>${esc(x.client.name)}</b>${esc(x.text.slice(x.client.name.length))}</button>`).join('');
  }
  input.addEventListener('input', e => {
    if(e.isTrusted) samePhone = false;           // γράφει ο ίδιος ο τεχνικός: ισχύουν οι κανονικοί κανόνες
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
  // Προτάσεις διεύθυνσης όσο γράφει (MAP_ENABLED): βοηθούν, δεν μπλοκάρουν ποτέ την προσφορά.
  const address$ = addressBox?.($('clientAddress'), $('clientAddrSug')) ?? null;
  function pick(c){
    address$?.clear();
    picked = c.id;
    input.value = pickedText = clientField(c);
    $('clientPhone').value = c.phone;
    $('clientAddress').value = c.address;
  }

  // ── Ίδιο όνομα με πελάτη που υπάρχει, και τίποτα δεν δείχνει αν είναι ο ίδιος: ρωτά πριν από το PDF ──
  /** Η ερώτηση για τους πελάτες list. answer(id): ο ίδιος με αυτόν, answer(null): άλλος. */
  function askSame(list, answer){
    const box = $('sameAsk'), all = quotes();
    $('sameTitle').textContent = `Έχεις ήδη πελάτη «${list[0].name}». Είναι ο ίδιος;`;
    $('sameList').innerHTML = list.map(c => `<button type="button" class="ghost" data-same="${esc(c.id)}"><b>Ναι, ο ίδιος</b><small>${esc([suggestionText(c, lastJob(c.id, all)).slice(c.name.length).replace(/^ · /, ''), c.phone].filter(Boolean).join(' · ') || 'Χωρίς άλλα στοιχεία')}</small></button>`).join('');
    box.onclick = e => {
      const b = e.target.closest('button');
      if(!b) return;
      const id = b.dataset.same;
      box.close();
      if(id && getClient(id)) answer(id);
      else if(b.id === 'sameNo') answer(null);
    };
    box.showModal();
  }
  /** true: άνοιξε η ερώτηση, και μόλις απαντήσει τρέχει το next. */
  function ask(next){
    const list = other && other === input.value ? [] : sameName({client: input.value, phone: $('clientPhone').value, address: $('clientAddress').value, picked, samePhone});
    if(!list.length) return false;
    askSame(list, id => {
      if(id){ picked = id; pickedText = input.value; }      // ό,τι έγραψε τώρα μένει, και συμπληρώνει την καρτέλα
      else other = input.value;
      next();
    });
    return true;
  }
  /** Πελάτης για αντίγραφο προσφοράς: μόνο ένα όνομα, χωρίς να αγγίξει τη φόρμα της αρχικής (ίσως έχει άλλη προσφορά στη μέση).
   *  next(fields): το fields() αποθηκεύει τον πελάτη και δίνει τα πεδία του για την προσφορά. */
  function forCopy(client, next){
    const go = (id, fresh) => next(() => {
      const c = commitClient({client, picked: id, fresh});
      if(!c) return {};
      onChange(); syncButton();
      const location_id = locationFor ? locationFor(c, '', null) : null;
      return {client_id: c.id, ...(c.phone && {client_phone: c.phone}), ...(c.address && {client_address: c.address}), ...(location_id && {location_id})};
    });
    const list = sameName({client});
    if(list.length) askSame(list, id => go(id, !id)); else go(null, false);
  }

  // ── Αποθήκευση της προσφοράς: ο πελάτης της (νέος, αν δεν υπάρχει) ──
  /** Τα πεδία της προσφοράς για τον πελάτη: {client_id?, client_phone?, client_address?}. */
  function commit(){
    const c = commitClient({fresh: other === input.value && !!other, client: input.value, phone: $('clientPhone').value, address: $('clientAddress').value, picked, samePhone});
    if(!c) return {};
    samePhone = false; other = '';
    picked = c.id; pickedText = input.value;
    onChange();
    syncButton();
    const phone = $('clientPhone').value.trim() || c.phone, address = $('clientAddress').value.trim() || c.address;
    const location_id = locationFor ? locationFor(c, $('clientAddress').value.trim(), address$?.picked() ?? null) : null;
    return {client_id: c.id, ...(phone && {client_phone: phone}), ...(address && {client_address: address}), ...(location_id && {location_id})};
  }

  // ── Λίστα πελατών ──
  function syncButton(){
    const n = listClients().length;
    $('clientsOpenRow').hidden = !showEmpty && !n;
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
    onCard(id);
    show('s-client', 'Πελάτης'); cta(null);
  }
  function renderCard(c){
    $('cTitle').textContent = c.name;
    $('cCall').hidden = !c.phone;
    $('cCall').href = c.phone ? `tel:${telOf(c.phone)}` : '#';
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
    deleteClient(cardId); onDeleted(cardId); onChange(); syncButton(); cardBack?.();
  };
  $('cQuotes').addEventListener('click', e => { const id = e.target.closest('[data-open]')?.dataset.open; if(id) onOpenQuote(id); });

  syncButton();
  return {
    ask, commit, forCopy, syncButton, openCard, open,
    /** Ο πελάτης id μπαίνει στη νέα προσφορά (όπως το πάτημα σε πρόταση). */
    choose(id){ const c = getClient(id); if(c) pick(c); },
    /** Ο επόμενος πελάτης έρχεται από αίτημα: δεν ενώνεται με υπάρχοντα επειδή έχει το ίδιο μικρό όνομα. */
    fromRequest(){ picked = null; pickedText = ''; samePhone = true; },
    /** «Πίσω» της εφαρμογής: true αν το χειρίστηκε. */
    back(){
      const cur = document.querySelector('.screen.on')?.id;
      if(cur === 's-client'){ (cardBack || open)(); return true; }
      if(cur === 's-clients'){ home(); return true; }
      return false;
    },
    /** Νέα προσφορά από την αρχή (ή ήρθαν δεδομένα από τον λογαριασμό). */
    refresh(){ syncButton(); },
  };
}
