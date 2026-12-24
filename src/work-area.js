// Πόλη και συνεργείο του τεχνικού (MAP_ENABLED), από τα «Τα στοιχεία σου»:
// - πόλη: ΥΠΟΧΡΕΩΤΙΚΗ (με το flag)· το σημείο αναφοράς για ΚΑΘΕ χάρτη (κέντρο, zoom) και για τη σειρά των αποτελεσμάτων
//   της αναζήτησης. Χωρίς πόλη: Αθήνα, και ο Χάρτης ρωτά «Σε ποια πόλη δουλεύεις;».
// - βάση (συνεργείο, ή kind 'home' για σπίτι): προαιρετική· μια πινέζα με σπιτάκι στον χάρτη, που τη βλέπει μόνο ο ίδιος.
// Μένουν σε αυτή τη συσκευή, ανά λογαριασμό (σε κοινό κινητό ο καθένας τα δικά του). Δεν μπαίνουν ΠΟΤΕ σε στατιστικά.
import { cityById, DEFAULT_CITY } from './cities.js';

export const KEY = 'ergolav.workArea';                 // {[uid ή '']: {city: id, shop: {address, area, lat, lng, kind?} | null}}
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
let viewerOf = () => '';
export function setViewer(fn){ viewerOf = typeof fn === 'function' ? fn : () => ''; }
const owner = () => { try { return viewerOf() || ''; } catch { return ''; } };
function all(){ try { const v = JSON.parse(storage()?.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function write(m){ try { const s = storage(); if(!s) return false; if(Object.keys(m).length) s.setItem(KEY, JSON.stringify(m)); else s.removeItem(KEY); return true; } catch { return false; } }

const coordOk = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && lat >= 34 && lat <= 42.5 && lng >= 19 && lng <= 30.5;
function cleanShop(s){
  if(!s || typeof s !== 'object' || !coordOk(s.lat, s.lng)) return null;
  const t = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  return {address: t(s.address), area: t(s.area), lat: Math.round(s.lat * 1e6) / 1e6, lng: Math.round(s.lng * 1e6) / 1e6, ...(s.kind === 'home' && {kind: 'home'})};
}

/** {city: {id, name, lat, lng, zoom} | null, shop: {...} | null} του συνδεδεμένου. */
export function getWorkArea(){
  const v = all()[owner()] || {};
  return {city: cityById(v.city), shop: cleanShop(v.shop)};
}
/** Η πόλη που ισχύει για τους χάρτες: η δική του, αλλιώς Αθήνα. */
export const reference = () => getWorkArea().city ?? DEFAULT_CITY;
export const hasCity = () => !!getWorkArea().city;

export function setCity(id){
  if(!cityById(id)) return false;
  const m = all(), cur = m[owner()] || {};
  m[owner()] = {...cur, city: id};
  return write(m);
}
/** null = «χωρίς μαγαζί». */
export function setShop(shop){
  const s = shop === null ? null : cleanShop(shop);
  if(shop !== null && !s) return false;
  const m = all(), cur = m[owner()] || {};
  m[owner()] = {...cur, shop: s};
  return write(m);
}
export function wipeWorkArea(uid){ const m = all(); delete m[uid || '']; write(m); }
