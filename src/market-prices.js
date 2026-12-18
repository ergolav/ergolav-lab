// «Τι χρεώνουν οι άλλοι» (MARKET_PRICES_ENABLED) — μόνο Pro/Max, μόνο με λογαριασμό. Χωρίς AI, χωρίς API τρίτων.
// Ο υπολογισμός γίνεται ΜΟΝΟ στη βάση (supabase/migrations/20261218000002_market_prices.sql, market_price_ranges):
// ≥ 5 τεχνικοί, προσφορές > 30 ημερών, P25–P75 σε 5 €, ανά περιφέρεια, μόνο εργασία. Η εφαρμογή παίρνει μόνο το εύρος.
// Εδώ: (1) τι μπαίνει στις γραμμές της προσφοράς (είδος + εργασία της γραμμής), (2) το κείμενο, (3) οι ρυθμίσεις.
import { REGIONS } from './tech-prices.js';

export { REGIONS };
export const WORK = /^[a-z][a-z0-9-]{1,40}$/;
export const MAX_WORKS = 100;
const isCents = v => Number.isSafeInteger(v) && v >= 0;

/**
 * Η εργασία κάθε γραμμής, ΜΟΝΟ όταν ο τεχνικός έγραψε δική του «Εργασία για όλη τη δουλειά» (own, λεπτά): μοιράζεται
 * στις γραμμές του καταλόγου ανάλογα με την εργασία καταλόγου (qty × lab). Χωρίς δική του εργασία δεν στέλνεται τίποτα:
 * η πρόταση του καταλόγου δεν λέει τι χρεώνει ο τεχνικός. Γραμμές εκτός καταλόγου: τίποτα.
 * lines: [{id, qty, lab, added}] → [{work, lab} | null], ίδια σειρά.
 */
export function laborShares(lines, own){
  const ok = l => l && !l.added && WORK.test(l.id || '') && Number.isFinite(l.qty) && l.qty > 0 && Number.isFinite(l.lab) && l.lab > 0;
  const base = lines.map(l => ok(l) ? l.qty * l.lab : 0), total = base.reduce((s, v) => s + v, 0);
  if(!isCents(own) || own <= 0 || total <= 0) return lines.map(() => null);
  return lines.map((l, i) => base[i] > 0 ? {work: l.id, lab: Math.round(own * base[i] / total)} : null);
}

/** Γραμμή της προσφοράς + είδος/εργασία (μόνο με το flag). Χωρίς share: η γραμμή μένει ακριβώς όπως πριν. */
export const withLabor = (row, share) => share && share.lab > 0 ? {...row, work: share.work, lab: share.lab} : row;

/** Ό,τι έρχεται από τη βάση ελέγχεται: μόνο work/low/high/techs, ποτέ τίποτα άλλο. */
export function cleanRange(r){
  if(!r || typeof r !== 'object' || !WORK.test(r.work || '')) return null;
  const low = r.low_cents, high = r.high_cents, techs = r.techs;
  if(!isCents(low) || !isCents(high) || high <= low || low % 500 || high % 500 || !Number.isSafeInteger(techs) || techs < 5) return null;
  return {work: r.work, low, high, techs};
}

const euros = c => (c / 100).toLocaleString('el-GR', {maximumFractionDigits: 0});
/** «Στην περιοχή σου: 45–70 € (από 8 τεχνικούς)» — ανά μονάδα της γραμμής, μόνο εργασία. */
export function rangeText(r, unit){
  if(!r) return '';
  const per = unit && unit !== 'κατ.' ? `/${unit}` : '';
  const span = r.low > 0 ? `${euros(r.low)}–${euros(r.high)} €` : `έως ${euros(r.high)} €`;
  return `Στην περιοχή σου: ${span}${per} εργασία (από ${r.techs} τεχνικούς)`;
}

/** Τα εύρη για αυτά τα είδη (ό,τι δεν έχει ≥ 5 τεχνικούς απλώς λείπει). */
export async function fetchRanges({client}, works){
  const list = [...new Set(works.filter(w => WORK.test(w || '')))].slice(0, MAX_WORKS);
  if(!list.length) return new Map();
  const {data, error} = await client.rpc('market_price_ranges', {p_works: list});
  if(error) throw error;
  const out = new Map();
  for(const r of Array.isArray(data) ? data : []){ const c = cleanRange(r); if(c) out.set(c.work, c); }
  return out;
}

/** Κρυφή μνήμη ανά συνεδρία: κάθε είδος ζητιέται μία φορά. get(work) → εύρος | null | undefined (δεν ξέρουμε ακόμα). */
export function createMarketPrices({getDb, onUpdate = () => {}}){
  const known = new Map();
  let busy = null, wanted = new Set();
  async function run(){
    const works = [...wanted].filter(w => !known.has(w)); wanted = new Set();
    if(!works.length) return;
    try {
      const db = await getDb(); if(!db) return;
      const got = await fetchRanges(db, works);
      for(const w of works) known.set(w, got.get(w) ?? null);
      if(got.size) onUpdate();
    } catch {}                                   // χωρίς σήμα: απλώς δεν φαίνεται, ξαναδοκιμάζει την επόμενη φορά
  }
  return {
    get: w => known.get(w),
    want(works){
      for(const w of works) if(WORK.test(w || '') && !known.has(w)) wanted.add(w);
      if(!wanted.size || busy) return busy;
      busy = run().finally(() => { busy = null; });
      return busy;
    },
    forget(){ known.clear(); wanted.clear(); },
  };
}

// ── «Συμμετοχή στα ανώνυμα στατιστικά τιμών» και περιφέρεια (πίνακας market_price_prefs, μόνο ο ίδιος) ──
export const PREFS_TEXT = 'Βλέπεις τι χρεώνουν για εργασία άλλοι τεχνικοί στην περιφέρειά σου: μόνο εύρος, από 5 ή περισσότερους, ' +
  'από προσφορές παλαιότερες από 30 ημέρες. Η δική σου εργασία μετράει ανώνυμα, μόνο όταν γράφεις δικό σου ποσό. ' +
  'Ποτέ υλικά, πελάτες ή το όνομά σου. Το κλείνεις όποτε θέλεις.';
export const DEFAULT_PREFS = {participate: true, region: null};
export const regionOk = r => r === null || REGIONS.some(([c]) => c === r);

export async function loadPrefs({client, userId}){
  const {data, error} = await client.from('market_price_prefs').select('participate,region').eq('user_id', userId).maybeSingle();
  if(error) throw error;
  return data ? {participate: data.participate !== false, region: regionOk(data.region) ? data.region : null} : {...DEFAULT_PREFS};
}
export async function savePrefs({client, userId}, {participate, region}){
  if(typeof participate !== 'boolean' || !regionOk(region)) throw new Error('bad prefs');
  const {error} = await client.from('market_price_prefs').upsert({user_id: userId, participate, region}, {onConflict: 'user_id'});
  if(error) throw error;
  return {participate, region};
}
