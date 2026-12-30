// Διευθύνσεις στην καρτέλα πελάτη (LOCATIONS_ENABLED): λίστα με «Πλοήγηση» και «Αλλαγή», και φόρμα. Τίποτα δεν φεύγει από τη συσκευή
// εδώ, εκτός από τον προορισμό όταν πατηθεί το «Ναι» της πλοήγησης. Με το flag κλειστό το mountLocations δεν καλείται.
import { listLocations, getLocation, saveLocation, deleteLocation, needsMoveQuestion, staleAuto, placeText, navAction, LABELS, LIMITS } from './locations.js';
import { splitAddress } from './places.js';
import { norm } from './clients.js';
import { esc } from './html.js';

const $ = id => document.getElementById(id);

/** Πριν φύγει από το ergolav: «Σίγουρα θες να πας στο Google Maps;», με ό,τι ακριβώς θα σταλεί. to: {url, what} (src/locations.js). */
export function askGo({url, what}, openUrl = u => window.open(u, '_blank', 'noopener')){
  const box = $('goAsk'), close = () => { if(box.open) box.close(); };
  $('goAskWhere').textContent = what;
  $('goAskYes').onclick = () => { close(); openUrl(url); };
  $('goAskNo').onclick = close;
  box.onclick = e => { if(e.target === box) close(); };
  box.showModal();
  $('goAskYes').focus();
}

/** getClient/saveClient: του src/clients.js. onChange(): άλλαξε κάτι (συγχρονισμός, ημερολόγιο). */
export function mountLocations({getClient, saveClient, onChange = () => {}}){
  let clientId = null, editing = null;
  $('cAddrWrap').hidden = true;
  $('cNav').hidden = true;                // πλοήγηση ανά διεύθυνση
  $('cLocs').hidden = false;
  for(const [el, k] of [['locLabel', 'label'], ['locAddress', 'address_text'], ['locArea', 'area'], ['locPostal', 'postal_code'], ['locNotes', 'access_notes']])
    $(el).maxLength = LIMITS[k];
  $('locLabels').innerHTML = LABELS.map(l => `<option value="${esc(l)}">`).join('');

  // Η πρώτη τοποθεσία είναι η «κύρια»: η διεύθυνση του πελάτη (PDF, προτάσεις) ακολουθεί το ΚΕΙΜΕΝΟ της.
  function syncClient(id){
    const c = getClient(id), first = listLocations(id)[0];
    if(c && first && (c.address !== first.address_text || (first.area && c.area !== first.area)))
      saveClient({...c, address: first.address_text, ...(first.area && {area: first.area})});
  }

  // ── Λίστα στην καρτέλα ──
  function render(id = clientId){
    clientId = id;
    $('locList').innerHTML = listLocations(id).map(l => `<div class="loc" data-loc="${esc(l.id)}">
      <b>${esc(l.label || 'Διεύθυνση')}</b>
      <div class="loc-addr">${esc([placeText(l), l.postal_code].filter(Boolean).join(', ') || 'Χωρίς διεύθυνση')}</div>
      ${l.access_notes ? `<small class="loc-notes">🔑 ${esc(l.access_notes)}</small>` : ''}
      <div class="nav-row">${navAction(l) ? '<button type="button" class="ghost" data-a="nav">🧭 Πλοήγηση</button>' : ''}
        <button type="button" class="ghost" data-a="edit">Αλλαγή</button></div></div>`).join('')
      || '<p class="privacy">Καμία διεύθυνση ακόμα.</p>';
    $('locForm').hidden = true;
  }
  $('locList').addEventListener('click', e => {
    const b = e.target.closest('[data-a]'), l = getLocation(b?.closest('[data-loc]')?.dataset.loc);
    if(!b || !l) return;
    if(b.dataset.a === 'nav'){ const to = navAction(l); if(to) askGo(to); }
    else edit(l);
  });
  $('locAdd').onclick = () => edit(null);

  // ── Φόρμα ──
  for(const id of ['locAddress', 'locArea']) $(id).addEventListener('input', () => { $('locAsk').hidden = true; message(''); });
  function message(t){ $('locMsg').textContent = t; $('locMsg').hidden = !t; }

  function edit(l){
    editing = l?.id ?? null;
    $('locLabel').value = l?.label ?? (listLocations(clientId).length ? '' : 'Σπίτι');
    $('locAddress').value = l?.address_text ?? '';
    $('locArea').value = l?.area ?? '';
    $('locPostal').value = l?.postal_code ?? '';
    $('locNotes').value = l?.access_notes ?? '';
    $('locDel').hidden = !l; $('locDel').classList.remove('sure'); $('locDel').textContent = 'Σβήσε τη διεύθυνση';
    $('locAsk').hidden = true; message('');
    $('locForm').hidden = false;
    $('locFormTitle').textContent = l ? 'Αλλαγή διεύθυνσης' : 'Νέα διεύθυνση';
    $('locAddress').focus();
  }
  const fields = () => ({label: $('locLabel').value, address_text: $('locAddress').value, area: $('locArea').value,
    postal_code: $('locPostal').value, access_notes: $('locNotes').value});

  /** toText: η απάντηση στην ερώτηση. true = η πλοήγηση πάει στη νέα διεύθυνση, false = μένει στο σημείο που είχε βάλει. */
  function save(toText = null){
    const f = fields(), cur = editing ? getLocation(editing) : null;
    if(!f.address_text.trim() && !f.area.trim()) return message('Γράψε τη διεύθυνση ή την περιοχή.');
    if(toText === null && needsMoveQuestion(cur, f.address_text, f.area)){ $('locAsk').hidden = false; $('locAskYes').focus(); return; }
    const drop = toText === true || staleAuto(cur, f.address_text, f.area);
    const l = saveLocation(cur ? {...f, id: cur.id, ...(drop && {geo_status: 'none', lat: null, lng: null})} : {...f, client_id: clientId, geo_status: 'none'});
    if(!l) return message('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.');
    syncClient(clientId); onChange(); render();
  }
  $('locSave').onclick = () => save();
  $('locCancel').onclick = () => { $('locForm').hidden = true; };
  $('locAskYes').onclick = () => save(true);
  $('locAskNo').onclick = () => save(false);
  $('locDel').onclick = () => {
    const b = $('locDel');
    if(!b.classList.contains('sure')){ b.classList.add('sure'); b.textContent = 'Σίγουρα;'; return; }
    deleteLocation(editing); syncClient(clientId); onChange(); render();
  };

  /** Η ίδια διεύθυνση στις τοποθεσίες ενός πελάτη (η περιοχή μετράει μόνο αν την ξέρουμε και από τις δύο πλευρές). */
  const twin = (list, f) => f.address_text ? list.find(l => norm(l.address_text) === norm(f.address_text) && (!f.area || !l.area || norm(l.area) === norm(f.area))) : undefined;
  /** Συμπληρώνει ΜΟΝΟ ό,τι λείπει από μια διεύθυνση που υπάρχει. */
  function complete(l, f){
    const add = {...(!l.area && f.area && {area: f.area}), ...(!l.postal_code && f.postal_code && {postal_code: f.postal_code})};
    if(Object.keys(add).length) saveLocation({id: l.id, ...add});
  }

  return {
    render,
    /**
     * Αποθήκευση προσφοράς: η διεύθυνσή της. Ίδιο κείμενο με υπάρχουσα του πελάτη → αυτή· νέο κείμενο → νέα διεύθυνση·
     * χωρίς κείμενο → η πρώτη του πελάτη. null αν δεν υπάρχει καμία.
     */
    forQuote(client, addressText){
      const a = String(addressText ?? '').replace(/\s+/g, ' ').trim(), list = listLocations(client.id);
      if(!a) return list[0]?.id ?? null;
      const f = splitAddress(a), same = twin(list, f) ?? list.find(l => norm(placeText(l)) === norm(a));
      if(same){ complete(same, f); syncClient(client.id); return same.id; }      // η καρτέλα κρατά την κύρια διεύθυνσή της
      const l = saveLocation({client_id: client.id, label: list.length ? '' : 'Σπίτι', geo_status: 'none', ...f, area: f.area || client.area});
      if(!l) return null;
      syncClient(client.id);
      return l.id;
    },
  };
}
