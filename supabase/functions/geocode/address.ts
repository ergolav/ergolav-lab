// Καθαρή λογική της αναζήτησης διεύθυνσης (χωρίς δίκτυο): κανονικοποίηση, παραλλαγές, μορφή αποτελεσμάτων.
// Τη χρησιμοποιεί η Edge Function «geocode» (./handler.ts) και τη δοκιμάζει το test/geocode-function.test.js.

/** Για το κλειδί της cache: μικρά, χωρίς τόνους/διαλυτικά, τελικό σ → σ, χωρίς σημεία στίξης, ένα κενό. */
export const fold = (s: string): string => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/ς/g, 'σ').replace(/[.,·;:]/g, ' ').replace(/\s+/g, ' ').trim();

// Γένος και πτώση από την επόμενη λέξη: «Αγ. Παρασκευής» → Αγίας, «Αγ. Παρασκευή» → Αγία, «Αγ. Δημητρίου» → Αγίου,
// «Αγ. Δημήτριος» → Άγιος, «Αγ. Αναργύρων» → Αγίων, «Αγ. Ανάργυροι» → Άγιοι. Όσα δεν φαίνονται από την κατάληξη, με το όνομά τους.
const words = (s: string) => new Set(s.split(' '));
const HE = words('ιωαννησ αθανασησ δημητρησ βασιλησ σωστησ θωμασ λουκασ ανδρεασ ηλιασ μηνασ σαββασ κοσμασ νικολασ νικητασ ζαχαριασ σπυριδων παντελεημων τρυφων θεραπων');      // ονομαστική
const SHE = words('παρασκευη βαρβαρα μαρινα σοφια ειρηνη αννα ελενη κυριακη τριαδα αικατερινη φωτεινη ευφημια αναστασια θεοδωρα θεοδοσια παυλα ελεουσα μαρια μαγδαληνη θεκλα ζωνη λαυρα φιλοθεη ματρωνα ευδοκια πελαγια μονη μαυρα ευγενια χριστινα λυδια κασσιανη ρουμελη γαληνη μαρκελλα ισιδωρα αγαθη σκεπη');      // ονομαστική
function saint(next: string): string {
  const w = fold(next);
  if (w === 'τριαδοσ') return 'Αγίας';
  if (SHE.has(w)) return 'Αγία';
  if (/(ωνοσ|ονοσ|οντοσ|αντοσ)$/.test(w)) return 'Αγίου';      // Σπυρίδωνος, Παντελεήμονος, Θεράποντος, Μάμαντος
  if (HE.has(w) || /οσ$/.test(w)) return 'Άγιος';
  if (/ων$/.test(w) && w !== 'συμεων') return 'Αγίων';
  if (/οι$/.test(w)) return 'Άγιοι';
  if (/(ησ|ασ)$/.test(w)) return 'Αγίας';
  return 'Αγίου';      // και όσα τελειώνουν σε -α/-η χωρίς να είναι στη λίστα: Ανδρέα, Σώστη, Νικήτα
}

/** Συντομογραφίες → ολόκληρες λέξεις (Λεωφ., Αγ., Πλ., Οδ., Αρ.). Τα υπόλοιπα μένουν όπως γράφτηκαν. */
export function expand(text: string): string {
  // «Αγ.Παρασκευής», «Λ.Κηφισίας»: και χωρίς κενό μετά την τελεία.
  const words = String(text ?? '').replace(/(^|[\s,])(Αγ|Λεωφ|Λ|Πλ|Οδ)\.(?=\p{L})/giu, '$1$2. ').replace(/\s+/g, ' ').trim().split(' ');
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i], k = fold(w).replace(/\s/g, '');
    if (k === 'λεωφ' || (k === 'λ' && w.endsWith('.'))) { out.push('Λεωφόρος'); continue; }
    if (/^αγ$/.test(k)) { out.push(saint(words[i + 1] ?? '')); continue; }
    if (/^πλ$/.test(k)) { out.push('Πλατεία'); continue; }
    if (/^οδ$/.test(k)) continue;                          // «Οδ. Ερμού» → «Ερμού»
    out.push(w);
  }
  return out.join(' ');
}

/** Οι παραλλαγές με τη σειρά που δοκιμάζονται: ολόκληρη → χωρίς αριθμό → μόνο η περιοχή (μετά το τελευταίο κόμμα). */
export function variants(text: string): string[] {
  const full = expand(text);
  const noNumber = full.replace(/(^|\s)\d+[α-ωa-z]?(?=[\s,]|$)/giu, ' ').replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim();
  const i = full.lastIndexOf(',');
  const area = i >= 0 ? full.slice(i + 1).trim() : '';
  return [...new Set([full, noNumber, area].filter(v => v.replace(/[\s,]/g, '').length >= 3))];
}

export type Bias = { lat: number; lng: number };
// Ελλάδα (με περιθώριο): ό,τι είναι έξω δεν γίνεται κέντρο προτίμησης.
const GR = { minLat: 34.5, maxLat: 42, minLng: 19, maxLng: 30 };
/** Κέντρο προτίμησης στρογγυλεμένο σε 2 δεκαδικά (~1 χλμ.): ποτέ η ακριβής θέση πελάτη. null αν δεν στέκει. */
export function cleanBias(b: unknown): Bias | null {
  const o = b as { lat?: unknown; lng?: unknown } | null;
  const lat = Number(o?.lat), lng = Number(o?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < GR.minLat || lat > GR.maxLat || lng < GR.minLng || lng > GR.maxLng) return null;
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
}

/** Κλειδί cache: η κανονικοποιημένη αναζήτηση + το στρογγυλεμένο κέντρο. ΚΑΝΕΝΑ στοιχείο χρήστη. */
export const cacheKey = (q: string, bias: Bias | null): string =>
  `${fold(expand(q))}|${bias ? `${bias.lat.toFixed(2)},${bias.lng.toFixed(2)}` : '-'}`.slice(0, 300);

export type Result = { label: string; street: string; housenumber: string; area: string; city: string; postal_code: string; lat: number; lng: number };

/** Ένα αποτέλεσμα του παρόχου (Geoapify, format=json) → ό,τι δείχνει η εφαρμογή. null αν δεν είναι στην Ελλάδα ή χωρίς θέση. */
export function fromProvider(r: Record<string, unknown>): Result | null {
  const s = (v: unknown) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  const num = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;      // null → όχι 0
  const lat = num(r?.lat), lng = num(r?.lon);
  if (s(r?.country_code).toLowerCase() !== 'gr' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const street = s(r.street), housenumber = s(r.housenumber);
  const area = s(r.suburb) || s(r.district) || s(r.city) || s(r.county) || s(r.state);
  const city = s(r.city) || s(r.county);      // «Κέντρο» υπάρχει σε κάθε πόλη: η πόλη τις ξεχωρίζει
  const postal_code = s(r.postcode).replace(/\s/g, '').slice(0, 10);
  const first = [street, housenumber].filter(Boolean).join(' ') || s(r.name) || s(r.address_line1);
  const label = [first, area !== first ? area : '', city !== area && city !== first ? city : '', postal_code].filter(Boolean).join(', ');
  if (!label) return null;
  return { label: label.slice(0, 200), street: street.slice(0, 120), housenumber: housenumber.slice(0, 20), area: area.slice(0, 120), city: city.slice(0, 120),
    postal_code, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

/** Χωρίς διπλά (ίδια ετικέτα στο ίδιο μέρος, ~1 χλμ.), έως limit. Ίδια ετικέτα σε άλλο μέρος δεν είναι διπλή. */
export function dedupe(list: (Result | null)[], limit = 5): Result[] {
  const seen = new Set<string>(), out: Result[] = [];
  for (const r of list) {
    const k = r ? `${fold(r.label)}|${r.lat.toFixed(2)}|${r.lng.toFixed(2)}` : '';
    if (!r || seen.has(k)) continue;
    seen.add(k); out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}
