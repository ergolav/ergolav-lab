// «Πού είναι η δουλειά;» (MAP_ENABLED): φύλλο πάνω από τον Χάρτη, με τρεις τρόπους — γράφω τη διεύθυνση, είμαι εκεί τώρα, δείχνω στον
// χάρτη. Χωρίς αναζήτηση ή χωρίς σήμα μένει ένα απλό πεδίο: το κείμενο κρατιέται όπως γράφτηκε, και η πλοήγηση δουλεύει με αυτό.
import { GPS_OK_METERS, canLocateHere } from './day-map.js';
import { mountAddressBox, splitAddress } from './address-box.js';
import { splitClient } from './calendar.js';

const $ = id => document.getElementById(id);
/**
 * place(item, fields, name): γράφει· true αν γράφτηκε. fixOnMap(item, {at, text, onSaved(pos), onCancel}): το σταυρόνημα.
 * onDone(item): γράφτηκε. geocoder, bias, online: όπως στο src/address-box.js. env: για τα τεστ.
 */
export function mountWhereSheet({place, fixOnMap, onDone, geocoder, bias, online = () => true, env = globalThis}){
  const sheet = $('mapWhere');
  let item = null, spot = null, turn = 0, session = 0;      // session: άλλαξε οθόνη ή λογαριασμός → ό,τι ήταν ανοιχτό δεν γράφει πια
  const box = mountAddressBox({input: $('mapWhereText'), box: $('mapWhereSug'), geocoder, bias, online, onPick: f => { if(f.geo_status === 'none'){ say('Βρέθηκε μόνο η περιοχή. Γράψε και αριθμό, ή δείξε το σημείο στον χάρτη.'); return sync(); } save(f); }});
  const say = t => { $('mapWhereMsg').textContent = t; $('mapWhereMsg').hidden = !t; };
  const typed = () => $('mapWhereText').value.trim(), named = () => $('mapWhereNameRow').hidden || !!$('mapWhereName').value.trim();
  function sync(){ $('mapWhereSave').disabled = !/\p{L}/u.test(typed()) || !named(); }
  function rough(on){ $('mapWhereRough').hidden = !on; $('mapWhereMore').hidden = on; $('mapWhereSave').hidden = on; }
  /** Το κείμενο που υπάρχει στο πεδίο, μαζί με το σημείο: το ένα δεν σβήνει το άλλο. */
  const words = () => typed() ? box.picked() ?? splitAddress(typed()) : {};
  function save(fields){
    if(!named()){ say('Γράψε πρώτα το όνομα του πελάτη.'); return $('mapWhereName').focus(); }
    if(!place(item, fields, $('mapWhereName').value.trim())) return say('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.');
    const done = item;
    sheet.close(); onDone(done);
  }
  $('mapWhereText').addEventListener('input', () => { say(''); spot = null; rough(false); sync(); });
  $('mapWhereName').addEventListener('input', sync);
  $('mapWhereText').addEventListener('keydown', e => { if(e.key === 'Enter' && !$('mapWhereSave').disabled && !$('mapWhereSave').hidden){ e.preventDefault(); save(words()); } });
  $('mapWhereSave').onclick = () => save(words());

  // Άδεια τοποθεσίας ΜΟΝΟ εδώ, στο πάτημα.
  $('mapWhereHere').onclick = () => {
    if(!named()){ say('Γράψε πρώτα το όνομα του πελάτη.'); return $('mapWhereName').focus(); }
    const my = ++turn;
    say('Βρίσκω πού είσαι…'); $('mapWhereHere').disabled = true;
    const end = f => (...a) => { $('mapWhereHere').disabled = false; if(my === turn && sheet.open) f(...a); };
    env.navigator.geolocation.getCurrentPosition(end(({coords}) => {
      spot = {lat: coords.latitude, lng: coords.longitude};
      if(coords.accuracy <= GPS_OK_METERS) return save({...words(), ...spot, geo_status: 'confirmed', byHand: true});
      say(`Το κινητό βρήκε το σημείο με ακρίβεια περίπου ${Math.round(coords.accuracy)} μέτρα.`); rough(true); $('mapWhereFix').hidden = !online(); $('mapWhereFix').focus();
    }), end(err => say(err?.code === 1 ? 'Δεν δόθηκε άδεια τοποθεσίας. Γράψε τη διεύθυνση ή δείξε το σημείο στον χάρτη.' : 'Το κινητό δεν βρήκε το σημείο. Γράψε τη διεύθυνση ή δείξε το στον χάρτη.')),
    {enableHighAccuracy: true, timeout: 15000, maximumAge: 0});
  };
  $('mapWhereKeep').onclick = () => save({...words(), ...spot, geo_status: 'auto', byHand: true});
  function onMap(at){
    if(!named()){ say('Γράψε πρώτα το όνομα του πελάτη.'); return $('mapWhereName').focus(); }
    const i = item, text = $('mapWhereText').value, name = $('mapWhereName').value, w = words();
    const mine = ++session, live = f => (...a) => { if(mine === session) f(...a); };
    sheet.close();
    // «Άκυρο» στον χάρτη: γυρίζει στο φύλλο, με ό,τι είχε γράψει.
    fixOnMap(i, {at, text, onCancel: live(() => open(i, {text, name})),
      onSaved: live(pos => { if(place(i, {...w, ...pos, byHand: true}, name.trim())) onDone(i); else { open(i, {text, name}); say('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.'); } })});
  }
  $('mapWhereMap').onclick = () => onMap(null);
  $('mapWhereFix').onclick = () => onMap(spot);
  sheet.addEventListener('click', e => { if(e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });
  sheet.addEventListener('close', () => { turn++; box.clear(); $('mapWhereHere').disabled = false; });

  function open(i, {text = [i.loc?.address_text || i.q?.client_address || '', i.loc?.address_text ? i.loc.area : ''].filter(Boolean).join(', '), name = ''} = {}){
    item = i; spot = null; turn++; box.clear(); say(''); rough(false);
    const who = splitClient(i.q?.client || '').name;
    $('mapWhereWho').textContent = [i.time, who, i.title].filter(Boolean).join(' · ');
    $('mapWhereNameRow').hidden = !!(who || i.client_id); $('mapWhereName').value = name; $('mapWhereText').value = text;
    $('mapWhereHere').hidden = !canLocateHere(env); $('mapWhereMap').hidden = !online(); $('mapWhereMore').hidden = $('mapWhereHere').hidden && $('mapWhereMap').hidden;
    sync(); sheet.showModal();
    ($('mapWhereNameRow').hidden ? $('mapWhereText') : $('mapWhereName')).focus();
  }
  return {open, get isOpen(){ return sheet.open; }, close(){ session++; if(sheet.open) sheet.close(); }};
}
