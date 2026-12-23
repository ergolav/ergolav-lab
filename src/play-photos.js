// Φωτογραφίες στα αιτήματα (REQUEST_PHOTOS_ENABLED, migration 20261224000000_job_photos). Μικραίνουν στο κινητό, χάνουν ό,τι κρυφό
// γράφει η κάμερα (τοποθεσία, ώρα, συσκευή) και μετά φεύγουν. Όσες έρχονται μένουν μόνο στη μνήμη της σελίδας.
import { fitImage } from './image.js';
import { esc } from './html.js';

export const MAX_BYTES = 220000;        // η βάση δέχεται έως 300.000
const TRIES = [[1280, .72], [1280, .55], [1024, .55], [800, .5], [640, .4]];

const toBytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
function toB64(bytes){ let s = ''; for(let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }
export const isB64 = s => typeof s === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(s);
export const src = b64 => 'data:image/jpeg;base64,' + b64;

/** JPEG μόνο με όσα χρειάζεται η εικόνα (ίδιος κανόνας με το job_jpeg_ok της βάσης): όχι Exif, XMP, IPTC, σχόλια, δεύτερη εικόνα ή
 *  δεδομένα μετά το τέλος. Το canvas του Safari γράφει δικό του Exif, γι' αυτό δεν αρκεί το ξαναζωγράφισμα. null αν δεν είναι JPEG. */
export function stripMeta(b){
  if(!(b?.length > 4) || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const keep = [[0, 2]], says = (at, text) => [...text].every((c, k) => b[at + k] === c.charCodeAt(0));
  let i = 2;
  while(i + 4 <= b.length){
    if(b[i] !== 0xff) return null;
    const m = b[i + 1];
    if(m === 0xff){ i++; continue; }                               // γέμισμα
    if(m === 0xda){                                                // η ίδια η εικόνα, ως το τέλος της
      let z = i + 2;
      while(z + 1 < b.length && !(b[z] === 0xff && b[z + 1] === 0xd9)) z++;
      if(z + 1 >= b.length) return null;
      keep.push([i, z + 2]); i = -1; break;
    }
    const end = i + 2 + (b[i + 2] << 8 | b[i + 3]);
    if(end > b.length || end < i + 4) return null;
    if([0xc0, 0xc1, 0xc2, 0xc4, 0xdb, 0xdd].includes(m) || (m === 0xe0 && end - i === 18 && says(i + 4, 'JFIF\0')) || (m === 0xe2 && says(i + 4, 'ICC_PROFILE\0'))) keep.push([i, end]);
    i = end;
  }
  if(i !== -1) return null;
  const out = new Uint8Array(keep.reduce((n, [a, z]) => n + z - a, 0));
  let at = 0;
  for(const [a, z] of keep){ out.set(b.subarray(a, z), at); at += z - a; }
  return out;
}

/** Αρχείο από το κινητό → base64 JPEG έτοιμο να φύγει. Ρίχνει Error με ελληνικό μήνυμα. */
export async function shrink(file, fit = fitImage){
  for(const [max, quality] of TRIES){
    const {url} = await fit(file, {max, quality}), b = stripMeta(toBytes(url.slice(url.indexOf(',') + 1)));
    if(!b) break;
    if(b.length <= MAX_BYTES) return toB64(b);
  }
  throw new Error('Δεν μπόρεσα να ετοιμάσω την εικόνα.');
}

/** Οι φωτογραφίες ενός αιτήματος, σαν μικρές εικόνες. Όσες δεν έχουν φορτωθεί ζητιούνται από το loadPhotos. */
export const photoStrip = (live, a) => !live.photos || !a.photos?.length ? '' : `<div class="fd-photos pj-photos">${a.photos.map((n, i) => {
  const s = live.photoSrc(a.id, n);
  return `<div><button type="button" data-photo="${+n}" data-of="${esc(a.id)}" aria-label="Φωτογραφία ${i + 1}">${s ? `<img src="${esc(s)}" alt="">` : '<span aria-hidden="true">…</span>'}</button></div>`;
}).join('')}</div>`;

export function loadPhotos(live, root){
  for(const b of root.querySelectorAll('[data-photo]')) if(!b.querySelector('img')) void fill(live, b);
}
async function fill(live, b){
  const me = live.user();
  let s = null;
  try { s = await live.photo(b.dataset.of, +b.dataset.photo); } catch { /* δεν φορτώθηκε: μένει κουμπί για ξανά */ }
  if(me !== live.user() || !b.isConnected) return;
  b.innerHTML = s ? '<img alt="">' : '<span>Ξανά</span>';
  if(s) b.querySelector('img').src = s;
}

/** Πάτημα σε φωτογραφία: μεγάλη, ή ξαναδοκιμάζει να τη φορτώσει. true αν ήταν φωτογραφία. */
export function tapPhoto(live, b){
  if(!b || !('photo' in b.dataset)) return false;
  const s = live.photoSrc(b.dataset.of, +b.dataset.photo);
  if(!s){ b.innerHTML = '<span aria-hidden="true">…</span>'; void fill(live, b); return true; }
  const box = document.createElement('dialog');
  box.className = 'pj-view';
  box.setAttribute('aria-label', 'Φωτογραφία');
  box.innerHTML = '<img alt="Φωτογραφία του αιτήματος"><button type="button" class="primary">Κλείσιμο</button>';
  box.querySelector('img').src = s;
  box.onclick = () => box.close();
  // Διαλέχτηκε άλλος ή έκλεισε το αίτημα όσο ήταν ανοιχτή: κλείνει κι αυτή.
  const stop = live.watch(() => { if(!live.photoSrc(b.dataset.of, +b.dataset.photo)) box.close(); });
  box.onclose = () => { stop(); box.remove(); if(b.isConnected) b.focus({preventScroll: true}); };
  document.querySelector('#app').append(box);
  box.showModal();
  return true;
}

// ── Όσες περιμένουν να ανέβουν: στην καρτέλα, ώστε να συνεχίσουν μετά από ξαναφόρτωμα. Μόνο για τον ίδιο λογαριασμό, έως μισή ώρα ──
const KEY = 'ergolav.play.upload', KEEP_MS = 30 * 60e3;
const tab = () => sessionStorage;
export function dropUpload(store = tab){ try { store().removeItem(KEY); } catch { /* τίποτα */ } }
export function saveUpload(up, store = tab){ if(!up.length){ dropUpload(store); return true; } try { store().setItem(KEY, JSON.stringify(up)); return true; } catch { dropUpload(store); return false; } }
/** Λίστα: μία εγγραφή ανά αίτημα {id, uid, at, total, left: [{n, b64}]}. */
export function readUpload(uid, store = tab, now = Date.now()){
  let v = null;
  try { v = JSON.parse(store().getItem(KEY)); } catch { /* χαλασμένο */ }
  const ok = !uid || !Array.isArray(v) ? [] : v.filter(u => u?.uid === uid && now - u.at < KEEP_MS && Array.isArray(u.left) && u.left.length && u.left.every(p => isB64(p?.b64) && p.n >= 1 && p.n <= 4));
  if(!ok.length) dropUpload(store);
  return ok;
}
