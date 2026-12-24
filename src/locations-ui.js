// Τοποθεσίες στην καρτέλα πελάτη (MAP_ENABLED): λίστα διευθύνσεων, φόρμα με αναζήτηση την ώρα που γράφει, «Διόρθωση
// στον χάρτη», «Πλοήγηση». Ο χάρτης ΔΕΝ φορτώνεται από εδώ: το fix(loc) το δίνει η εφαρμογή (import του src/map-ui.js
// μόνο όταν πατηθεί). Με το flag κλειστό το mountLocations δεν καλείται και η καρτέλα μένει όπως πριν.
import { listLocations, getLocation, saveLocation, deleteLocation, choose, setPosition, applyAuto, needsMoveQuestion,
  placeText, searchText, biasOf, navAction, LABELS, LIMITS } from './locations.js';
import { typeahead, CREDIT_HTML, messageFor } from './geocode.js';
import { navUrlText, navUrlStops, STOPS_MOBILE, STOPS_OTHER } from './nav.js';
import { norm } from './clients.js';
import { esc } from './html.js';

const $ = id => document.getElementById(id);
export const STATUS_TEXT = {confirmed: 'Επιβεβαιωμένη θέση', auto: 'Θέση κατά προσέγγιση', needs_choice: 'Χρειάζεται επιλογή περιοχής', none: 'Χωρίς θέση'};

/**
 * geocoder: από το createGeocoder (src/geocode.js) ή null (χωρίς λογαριασμό). fix(loc, {onSaved}): ανοίγει τη διόρθωση
 * στον χάρτη. getClient/saveClient: του src/clients.js. onChange(): άλλαξε κάτι (συγχρονισμός, ημερολόγιο).
 * online(): υπάρχει σήμα; openUrl(url): άνοιγμα της πλοήγησης (για τα τεστ).
 */
export function mountLocations({geocoder, fix, getClient, saveClient, onChange = () => {}, online = () => navigator.onLine,
  openUrl = url => window.open(url, '_blank', 'noopener'), bias = () => biasOf()}){
  let clientId = null, editing = null, picked = null, askMove = null;
  $('cAddrWrap').hidden = true;
  $('cNav').hidden = true;                // πλοήγηση ανά τοποθεσία (με θέση), όχι με το κείμενο
  $('cLocs').hidden = false;
  for(const [el, k] of [['locLabel', 'label'], ['locAddress', 'address_text'], ['locArea', 'area'], ['locPostal', 'postal_code'], ['locNotes', 'access_notes']])
    $(el).maxLength = LIMITS[k];
  $('locLabels').innerHTML = LABELS.map(l => `<option value="${esc(l)}">`).join('');

  /** Αυτόματη αναζήτηση μετά την αποθήκευση χωρίς επιλογή: 1 → 'auto', 2+ → 'needs_choice', 0 → 'none'. Χωρίς σήμα/λογαριασμό: μένει 'none'. */
  async function autoLocate(id){
    const l = getLocation(id);
    if(!l || !geocoder || !online() || !searchText(l)) return l;
    try {
      const r = await geocoder.search(searchText(l), {bias: bias()});
      const saved = applyAuto(id, r.results, {approx: r.approx});
      onChange();
      return saved;
    } catch { return l; }
  }

  // Η πρώτη τοποθεσία είναι η «κύρια»: η διεύθυνση του πελάτη (PDF, προτάσεις) ακολουθεί το ΚΕΙΜΕΝΟ της.
  function syncClient(id){
    const c = getClient(id), first = listLocations(id)[0];
    if(c && first && (c.address !== first.address_text || (first.area && c.area !== first.area)))
      saveClient({...c, address: first.address_text, ...(first.area && {area: first.area})});
  }

  // ── Λίστα στην καρτέλα ──
  function render(id = clientId){
    clientId = id;
    const list = listLocations(id);
    $('locList').innerHTML = list.map(l => `<div class="loc st-${l.geo_status}" data-loc="${esc(l.id)}">
      <div class="loc-top"><b>${esc(l.label || 'Διεύθυνση')}</b><span class="loc-st">${esc(STATUS_TEXT[l.geo_status])}</span></div>
      <div class="loc-addr">${esc([placeText(l), l.postal_code].filter(Boolean).join(', ') || 'Χωρίς διεύθυνση')}</div>
      ${l.access_notes ? `<small class="loc-notes">🔑 ${esc(l.access_notes)}</small>` : ''}
      <div class="nav-row"><button type="button" class="ghost" data-a="nav">🧭 Πλοήγηση</button>
        <button type="button" class="ghost" data-a="fix">${l.geo_status === 'needs_choice' ? 'Διάλεξε θέση' : 'Διόρθωση στον χάρτη'}</button>
        <button type="button" class="ghost" data-a="edit">Αλλαγή</button></div></div>`).join('')
      || '<p class="privacy">Καμία διεύθυνση ακόμα.</p>';
    $('locForm').hidden = true;
  }
  $('locList').addEventListener('click', e => {
    const b = e.target.closest('[data-a]'), l = getLocation(b?.closest('[data-loc]')?.dataset.loc);
    if(!b || !l) return;
    if(b.dataset.a === 'nav') return navigate(l);
    if(b.dataset.a === 'fix') return openFix(l);
    if(b.dataset.a === 'edit') return edit(l);
  });
  $('locAdd').onclick = () => edit(null);

  /** Πριν φύγει από το ergolav: «Σίγουρα θες να πας στο Google Maps;», με ό,τι ακριβώς θα σταλεί. */
  function askGo(url, what, fixIt = null, stops = null, note = ''){
    const box = $('goAsk'), close = () => { if(box.open) box.close(); };
    $('goAskWhere').textContent = what;
    $('goAskStops').innerHTML = (stops ?? []).map(s => `<li>${esc(s)}</li>`).join(''); $('goAskStops').hidden = !stops;
    $('goAskLead').textContent = stops ? 'Θα σταλούν μόνο:' : 'Θα σταλεί μόνο:'; $('goAskNote').textContent = note; $('goAskNote').hidden = !note;
    $('goAskApprox').hidden = !fixIt;
    $('goAskFix').onclick = () => { close(); fixIt?.(); };
    $('goAskYes').onclick = () => { close(); openUrl(url); };
    $('goAskNo').onclick = close;
    box.onclick = e => { if(e.target === box) close(); };
    box.showModal();
    $('goAskYes').focus();
  }
  // ── Πλοήγηση: με τη θέση, αλλιώς με το κείμενο της διεύθυνσης· πάντα μετά από «Ναι». Χωρίς τίποτα: διόρθωση στον χάρτη ──
  function navigate(l){
    const a = navAction(l);
    if(a.kind === 'fix') return openFix(l);
    askGo(a.url, a.kind === 'text' ? a.text : `το σημείο στον χάρτη${placeText(l) ? ` (${placeText(l)})` : ''}`, a.kind === 'approx' ? () => openFix(l) : null);
  }
  /** Δουλειά χωρίς καρτέλα πελάτη, με γραμμένη διεύθυνση. */
  const navigateText = address => { const url = navUrlText(address); if(url) askGo(url, address); };
  /** Όλη η μέρα: λέει πόσες διευθύνσεις φεύγουν, ποιες, και ό,τι δεν χώρεσε. */
  function navigateDay({stops, missing}, touch = !!globalThis.matchMedia?.('(any-pointer: coarse)').matches){
    const r = navUrlStops(stops.map(s => s.to), touch ? STOPS_MOBILE : STOPS_OTHER);
    if(!r) return;
    const more = stops.length - r.n, notes = [more && `Το Google Maps παίρνει έως ${r.n} στάσεις${touch ? ' στο κινητό' : ''}. ${more === 1 ? 'Μένει έξω η τελευταία.' : `Μένουν έξω οι ${more} τελευταίες.`}`,
      stops.slice(0, r.n).some(s => s.about) && 'Όπου γράφει «περίπου», η θέση είναι κατά προσέγγιση.',
      missing && (missing === 1 ? 'Μία δουλειά δεν έχει διεύθυνση και μένει έξω.' : `${missing} δουλειές δεν έχουν διεύθυνση και μένουν έξω.`)].filter(Boolean).join(' ');
    askGo(r.url, `${r.n} διευθύνσεις, με αυτή τη σειρά`, null, stops.slice(0, r.n).map(s => s.about ? `${s.show} · περίπου` : s.show), notes);
  }
  function openFix(l){
    return fix(l, {onSaved: () => { render(l.client_id); onChange(); }});
  }

  // ── Φόρμα ──
  const ta = geocoder ? typeahead({geocoder, bias,
    onResults(list){
      $('locSug').hidden = !list.length;
      $('locSug').innerHTML = list.map((r, i) => `<button type="button" class="sug" role="option" data-r="${i}">${esc(r.label)}</button>`).join('') + (list.length ? CREDIT_HTML : '');
      $('locSug').querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
        picked = list[+b.dataset.r];
        $('locAddress').value = [picked.street, picked.housenumber].filter(Boolean).join(' ') || $('locAddress').value;
        if(picked.area) $('locArea').value = picked.area;
        if(picked.postal_code) $('locPostal').value = picked.postal_code;
        $('locSug').hidden = true;
        message('Θέση από την αναζήτηση: θα αποθηκευτεί επιβεβαιωμένη.');
      });
    },
    onError(code){ $('locSug').hidden = true; message(messageFor(code)); },
  }) : null;
  $('locAddress').addEventListener('input', () => { picked = null; askMove = null; $('locAsk').hidden = true; ta?.input(addressQuery()); });
  $('locSug').addEventListener('pointerdown', e => e.preventDefault());
  // Στην αναζήτηση ΜΟΝΟ διεύθυνση και περιοχή — ποτέ ετικέτα ή σημειώσεις πρόσβασης.
  const addressQuery = () => [$('locAddress').value, $('locArea').value].map(s => s.trim()).filter(Boolean).join(', ');
  function message(t){ $('locMsg').textContent = t; $('locMsg').hidden = !t; }

  function edit(l){
    editing = l?.id ?? null; picked = null; askMove = null;
    $('locLabel').value = l?.label ?? (listLocations(clientId).length ? '' : 'Σπίτι');
    $('locAddress').value = l?.address_text ?? '';
    $('locArea').value = l?.area ?? '';
    $('locPostal').value = l?.postal_code ?? '';
    $('locNotes').value = l?.access_notes ?? '';
    $('locDel').hidden = !l; $('locDel').classList.remove('sure'); $('locDel').textContent = 'Σβήσε τη διεύθυνση';
    $('locAsk').hidden = true; $('locSug').hidden = true; message('');
    $('locForm').hidden = false;
    $('locFormTitle').textContent = l ? 'Αλλαγή διεύθυνσης' : 'Νέα διεύθυνση';
    $('locAddress').focus();
  }
  const fields = () => ({label: $('locLabel').value, address_text: $('locAddress').value, area: $('locArea').value,
    postal_code: $('locPostal').value, access_notes: $('locNotes').value});

  async function save(moveAnswer = null){
    const f = fields(), cur = editing ? getLocation(editing) : null;
    if(!f.address_text.trim() && !f.area.trim()) return message('Γράψε τη διεύθυνση ή την περιοχή.');
    // Άλλαξε το κείμενο ενώ η πινέζα είναι επιβεβαιωμένη: ΡΩΤΑΜΕ, ποτέ αυτόματα.
    if(!picked && cur && moveAnswer === null && needsMoveQuestion(cur, f.address_text)){
      askMove = f; $('locAsk').hidden = false; $('locAskYes').focus(); return;
    }
    const textChanged = !cur || cur.address_text !== f.address_text.replace(/\s+/g, ' ').trim() || cur.area !== f.area.replace(/\s+/g, ' ').trim();
    let l = saveLocation(cur ? {...f, id: cur.id, ...(moveAnswer === true && {geo_status: 'none', lat: null, lng: null})}
      : {...f, client_id: clientId, geo_status: 'none'});
    if(!l) return message('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.');
    if(picked) l = choose(l.id, picked) || l;
    syncClient(clientId); onChange();
    render();
    if(!picked && l.geo_status !== 'confirmed' && (textChanged || moveAnswer === true)){
      const after = await autoLocate(l.id);
      if(after) render();
    }
  }
  $('locSave').onclick = () => save();
  $('locCancel').onclick = () => { ta?.cancel(); $('locForm').hidden = true; };
  $('locAskYes').onclick = () => { $('locAsk').hidden = true; save(true); };
  $('locAskNo').onclick = () => { $('locAsk').hidden = true; save(false); };
  $('locDel').onclick = () => {
    const b = $('locDel');
    if(!b.classList.contains('sure')){ b.classList.add('sure'); b.textContent = 'Σίγουρα;'; return; }
    deleteLocation(editing); syncClient(clientId); onChange(); render();
  };

  return {
    render, navigate, navigateText, navigateDay, openFix, autoLocate,
    /**
     * Αποθήκευση προσφοράς: η τοποθεσία της. Ίδιο κείμενο με υπάρχουσα του πελάτη → αυτή· νέο κείμενο → νέα τοποθεσία
     * (και αυτόματη αναζήτηση στο παρασκήνιο)· χωρίς κείμενο → η πρώτη του πελάτη. null αν δεν υπάρχει καμία.
     */
    forQuote(client, addressText){
      const a = String(addressText ?? '').replace(/\s+/g, ' ').trim(), list = listLocations(client.id);
      if(!a) return list[0]?.id ?? null;
      const same = list.find(l => norm(l.address_text) === norm(a));
      if(same) return same.id;
      const l = saveLocation({client_id: client.id, label: list.length ? '' : 'Σπίτι', address_text: a, area: client.area, geo_status: 'none'});
      if(!l) return null;
      syncClient(client.id);
      autoLocate(l.id);
      return l.id;
    },
    setPosition, choose,
  };
}
