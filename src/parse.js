// Μετατρέπει ελεύθερη ομιλία («δώδεκα μέτρα σωλήνα και μια λεκάνη…») ή σημειώσεις σε γραμμές προσφοράς.
import { CATALOG, WORK_WORDS, ROOM_WORDS } from './catalog.js';
import { parseAmount, toCents } from './number.js';

export const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ');
// Φωνητική μορφή: ανοχή στα συνηθισμένα ορθογραφικά (σολήνας/σωλήνας, λεκανι/λεκάνη, κολα/κόλλα).
export const phon = memo(t => t.replace(/ει|οι/g, 'ι').replace(/αι/g, 'ε').replace(/[ηυ]/g, 'ι').replace(/ω/g, 'ο'));
/** Θυμάται την απάντηση ανά λέξη: οι ίδιες λέξεις ξαναδιαβάζονται πολλές φορές, και η οθόνη ακρόασης ξανατρέχει το parse σε κάθε ενδιάμεσο αποτέλεσμα φωνής. */
function memo(f){
  const known = new Map();
  return t => { let v = known.get(t); if(v === undefined){ if(known.size > 4000) known.clear(); known.set(t, v = f(t)); } return v; };
}

// Greeklish → ελληνικά («dwdeka metra swlina» → «δωδεκα μετρα σωλινα»).
const GL = [['th','θ'],['ch','χ'],['ps','ψ'],['ks','ξ'],['ou','ου'],['mp','μπ'],['a','α'],['b','μπ'],['c','κ'],['d','δ'],['e','ε'],
  ['f','φ'],['g','γ'],['h','η'],['i','ι'],['j','τζ'],['k','κ'],['l','λ'],['m','μ'],['n','ν'],['o','ο'],['p','π'],['q','κ'],['r','ρ'],
  ['s','σ'],['t','τ'],['u','ου'],['v','β'],['w','ω'],['x','χ'],['y','υ'],['z','ζ']];
const isLatin = t => /^[a-z]+$/.test(t);
const g = t => isLatin(t) ? greek(t) : t;          // greeklish token → ελληνικά (τα αγγλικά keywords ελέγχονται πρώτα)
const sound = memo(t => phon(g(t)));                // η λέξη όπως ακούγεται, και από greeklish
function greek(t){
  let o = '';
  for(let i = 0; i < t.length;){ const p = GL.find(([l]) => t.startsWith(l, i)); if(p){ o += p[1]; i += p[0].length; } else o += t[i++]; }
  return o;
}

const UNITS = {ενα:1,ενασ:1,εναν:1,μια:1,μιασ:1,δυο:2,τρια:3,τρεια:3,τρεισ:3,τεσσερα:4,τεσσερισ:4,πεντε:5,εξι:6,
  επτα:7,εφτα:7,οκτω:8,οχτω:8,εννεα:9,εννια:9};
const TEENS = {δεκα:10,εντεκα:11,ενδεκα:11,δωδεκα:12,δεκατρια:13,δεκατρεισ:13,δεκατεσσερα:14,δεκατεσσερισ:14,
  δεκαπεντε:15,δεκαεξι:16,δεκαεξη:16,δεκαεπτα:17,δεκαεφτα:17,δεκαοκτω:18,δεκαοχτω:18,δεκαεννεα:19,δεκαεννια:19};
const TENS = {εικοσι:20,τριαντα:30,σαραντα:40,πενηντα:50,εξηντα:60,εβδομηντα:70,ογδοντα:80,ενενηντα:90};
const HUNDREDS = {εκατο:100,εκατον:100,διακοσια:200,διακοσιεσ:200,διακοσιοι:200,τριακοσια:300,τριακοσιεσ:300,τετρακοσια:400,
  πεντακοσια:500,εξακοσια:600,επτακοσια:700,εφτακοσια:700,οκτακοσια:800,οχτακοσια:800,εννιακοσια:900,εννεακοσια:900,χιλια:1000,χιλιεσ:1000};
const FRAC = {μισο:0.5,μιση:0.5,μισα:0.5,μιαμιση:1.5};
const EN_NUM = {one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,fifteen:15,twenty:20,thirty:30,fifty:50,hundred:100};

// Ηλεκτρικά χαρακτηριστικά («φωτιστικό 10 βατ», «κλιματιστικό 9000 BTU»): περιγράφουν το είδος, ποτέ πόσα. Και κολλητά («10W»).
const SPEC = /^(βατ|watts?|w|kw|κιλοβατ|κιλοβατωρ\p{L}*|βολτ|volts?|v|btu)$/u, SPEC_ONE = /^\d+(?:[.,]\d+)?(?:βατ|watts?|w|kw|βολτ|volts?|v|btu)$/;

// Σπάει σε φράσεις: στίξη (όχι μέσα σε δεκαδικούς) και συνδετικά που η ομιλία συχνά βγάζει χωρίς στίξη.
// Με τόνους και κεφαλαία («επίσης», «ΚΑΙ»): πριν, μόνο τα άτονα πεζά χώριζαν — «επίσης»/«μετά» με τόνο δεν χώριζαν ποτέ.
const SPLIT = /[.,;!?·](?=\s|$)|\n|\s(?:και|επίσης|επισης|έπειτα|επειτα|μετά|μετα|ακόμα|ακομα|ακόμη|ακομη|συν|and|also)\s/iu;

// Άρνηση πριν από υλικό («δεν χρειάζεται θερμοσίφωνας», «εκτός από την μπανιέρα»).
const NEG = new Set(['δεν','χωρισ','εκτοσ','οχι','μην','μη','without','no']);
// Διόρθωση («όχι, συγγνώμη, 15 μέτρα»): η επόμενη αναφορά στο ίδιο υλικό ΑΝΤΙΚΑΘΙΣΤΑ την ποσότητα.
const CORR = new Set(['οχι','συγγνωμη','συγνωμη','λαθοσ','τελικα','μαλλον','διορθωση','ενοω','δηλαδη']);
// Ρητές λέξεις διόρθωσης για ποσότητα ΧΩΡΙΣ επανάληψη υλικού («όχι, τελικά 15 μέτρα»).
const CORR_EXPLICIT = new Set(['οχι','τελικα','μαλλον','λαθοσ','συγγνωμη','συγνωμη','διορθωση']);
// Λέξεις γεμίσματος — μια φράση μόνο από αυτές δεν είναι υλικό.
const FILLER = new Set(['λοιπον','εεε','εε','εμ','οκ','οκει','ναι','καλα','και','ρε','που','λεμε','ας','πουμε','τελοσ','παντων','αυτα','αυτο','ετσι']);

// Λόγια της κουβέντας: μόνα τους δεν είναι είδος («Και μετά.», «εντάξει», «αυτό ήταν», «τίποτα άλλο»). Με κάτι δίπλα δεν μετράνε.
const TALK = new Set(['μετα','υστερα','επειτα','επισησ','τωρα','ενταξει','ωραια','τιποτα','αλλο','αλλα','ηταν','ειναι','τελειωσα','τελειωσαμε','ετοιμο','ετοιμοσ','πεσ','γραψε','βαλε','σημειωσε','ακου','οριστε',
  'ευχαριστω','εντωμεταξυ','αρα','οποτε','μαλιστα','σωστα','για','να','δω','δουμε','περιμενε','μισο','λεπτο','κι','το','τα','τι','αυτη','αυτοσ','εδω','εκει','ακομα','ακομη','επιπλεον']);

const numberWord = memo(t => {
  if(UNITS[t] ?? TEENS[t] ?? TENS[t] ?? HUNDREDS[t] ?? FRAC[t] ?? EN_NUM[t]) return UNITS[t] ?? TEENS[t] ?? TENS[t] ?? HUNDREDS[t] ?? FRAC[t] ?? EN_NUM[t];
  // Μία λέξη 21–99: «εικοσιπέντε», «σαρανταεφτά», «ενενηνταεννιά» (ήταν σιωπηλά 1 / «δεν είπες ποσότητα»).
  for(const [k, v] of Object.entries(TENS)) if(t.startsWith(k) && UNITS[t.slice(k.length)]) return v + UNITS[t.slice(k.length)];
  // «δυόμισι», «τρεισήμισι», «εναμισι» → +0.5
  const m = t.match(/^(.+?)η?μισ[ιηυ]$/);
  if(m){ const base = UNITS[m[1]] ?? TEENS[m[1]]; if(base) return base + 0.5; }
  return null;
});

const PANEL = /^\d\d\/\d{3}\/\d{3,4}$/;      // «22/600/1000»: τύπος, ύψος, μήκος καλοριφέρ
const ORDINAL = /^\d+[οoη](σ|υ)?$/;      // «στο 2ο μπάνιο», «3ος όροφος»: δεύτερο, όχι δύο
/** Αριθμός από token· null για ό,τι δεν είναι ποσότητα (τιμές €, ώρες, τηλέφωνα). */
const toNumber = (tok, next = '') => next && /^(€|ευρω|eur|%)/.test(next) ? null : countIn(tok);      // «80 ευρώ»: τιμή, όχι πόσα
const countIn = memo(tok => {
  if(/[€%:]/.test(tok) || PANEL.test(tok) || ORDINAL.test(tok)) return null;     // τιμή / ποσοστό / ώρα, μέγεθος, «2ο»
  const d = tok.match(/^(\d+(?:[.,]\d+)?)/);
  if(d){
    if(d[1].replace(/\D/g, '').length >= 5) return null;                         // τηλέφωνο, κωδικός
    if(/^[1-9]\d{0,2}\.\d{3}$/.test(d[1])) return Number(d[1].replace('.', ''));   // «1.200» = χίλια διακόσια (ήταν 1,2)
    return parseFloat(d[1].replace(',', '.'));
  }
  return numberWord(tok) ?? (isLatin(tok) ? numberWord(greek(tok)) : null);
});
const isWordNumber = t => !/\d/.test(t) && numberWord(t) != null;
// Λέξη που μοιάζει με ποσότητα αλλά δεν διαβάζεται («εικοσιπεν», «χιλιάδες» χωρίς αριθμό): ποτέ σιωπηλά 1 — ρωτάμε.
const NUMBERISH = /^(εικοσι|τριαντα|σαραντα|πενηντα|εξηντα|εβδομηντα|ογδοντα|ενενηντα|εκατον?$|διακοσ|τριακοσ|τετρακοσ|πεντακοσ|εξακοσ|επτακοσ|εφτακοσ|οκτακοσ|οχτακοσ|εννιακοσ|εννεακοσ|χιλια|χιλιεσ$)/;
const isNumberish = t => NUMBERISH.test(t) && toNumber(t) == null;
// Μονάδες όπου ένας αριθμός χωρίς μονάδα («τρία καλώδια») δεν εννοείται: ποσότητα με ερώτηση.
const NEEDS_UNIT = new Set(['μ.', 'τ.μ.']);
// Λέξεις που κάνουν μια δεύτερη αναφορά ρητή πρόσθεση («μια λεκάνη ακόμα»).
const MORE = new Set(['ακομα', 'ακομη', 'επιπλεον', 'αλλη', 'αλλο', 'αλλα', 'αλλεσ', 'αλλοι', 'αλλουσ']);
// «Θέλω να πω δώδεκα», «ήθελα να πω»: διόρθωση, όπως το «συγγνώμη».
const CORR_PHRASE = ['θελω|ηθελα', 'να', 'πω'];
const corrPhraseAt = tokens => tokens.findIndex((_, k) => CORR_PHRASE.every((w, j) => new RegExp(`^(${w})$`).test(tokens[k + j] || '')));

// Η φωνή συνήθως δεν βάζει κόμμα: «δέκα μέτρα σωλήνα όχι δώδεκα» σπάει πριν από τη λέξη διόρθωσης, σαν να είχε ειπωθεί
// «δέκα μέτρα σωλήνα, όχι δώδεκα». Μόνο αν μετά έρχεται σκέτη ποσότητα (αριθμός/μονάδα) ή ποσό («80 ευρώ όχι 90 ευρώ») — «…όχι τρεις λεκάνες» μένει όπως είναι.
function splitCorrection(seg){
  const words = seg.split(/\s+/), toks = words.map(w => norm(w).replace(/[«»'()".,;:!?]/g, ''));
  for(let k = 1; k < toks.length; k++){
    const phrase = CORR_PHRASE.every((w, j) => new RegExp(`^(${w})$`).test(toks[k + j] || ''));
    if(!CORR_EXPLICIT.has(toks[k]) && !phrase) continue;
    const tail = toks.slice(k + (phrase ? CORR_PHRASE.length : 1));
    if(!tail.some(t => toNumber(t) != null || MONEY.test(t))) continue;
    if(!tail.every(t => toNumber(t) != null || unitOf(t) || CORR.has(t) || FILLER.has(t) || EURO.test(t) || MONEY.test(t))) continue;
    if(toks.slice(0, k).every(t => FILLER.has(t) || CORR.has(t) || NEG.has(t) || toNumber(t) != null)) continue;   // «όχι δέκα δώδεκα…»
    return [words.slice(0, k).join(' '), words.slice(k).join(' ')];
  }
  return [seg];
}

/** Αριθμός που ξεκινά στο i, και σύνθετος από διαδοχικές λέξεις («είκοσι πέντε») → {n, end}· null αν δεν είναι αριθμός. */
function numAt(tokens, i, {money = false} = {}){
  if(tokens[i] == null) return null;                                         // «30 επί» στο τέλος (ήταν εξαίρεση)
  let n = toNumber(tokens[i], money ? '' : tokens[i + 1]), end = i;
  if(n == null) return null;
  if(isWordNumber(tokens[i]) && /^χιλιαδ/.test(tokens[i + 1] || '') && n < 1000){ n *= 1000; end++; }   // «δύο χιλιάδες»
  while((isWordNumber(tokens[end]) || /^χιλιαδ/.test(tokens[end])) && isWordNumber(tokens[end + 1] || '')){
    const m = numberWord(tokens[end + 1]);
    if(n % 1000 === 0 && m < 1000 && m >= 100) n += m;                       // «χίλια διακόσια»
    else if(n % 100 === 0 && m < 100) n += m;
    else if(n >= 20 && n % 10 === 0 && m < 10) n += m;
    else break;
    end++;
  }
  return {n, end};
}

// Αριθμοί που περιγράφουν το προϊόν, όχι ποσότητα: διάσταση («30 επί 60», «30x60») ή μέγεθος («80 λίτρα», «60 εκ.»).
// Τα «μέτρα», «τετραγωνικά», «τεμάχια», «σακιά» είναι μονάδες ποσότητας και δεν ανήκουν εδώ.
const DIM_SEP = new Set(['επι', 'x', 'χ', '×', '*']);
// Μονάδα μεγέθους → [είδος, εμφάνιση, συντελεστής προς λίτρα/εκατοστά]. Διαβάζει και τις ετικέτες τύπων του καταλόγου.
const SIZE_UNIT = {λιτρα:['vol','λ.',1], λιτρων:['vol','λ.',1], λιτ:['vol','λ.',1], λ:['vol','λ.',1], εκατοστα:['len','εκ.',1], εκατοστων:['len','εκ.',1], εκ:['len','εκ.',1], ποντουσ:['len','εκ.',1], ποντων:['len','εκ.',1],
  χιλιοστα:['len','χιλ.',0.1], χιλιοστων:['len','χιλ.',0.1], χιλ:['len','χιλ.',0.1], ιντσα:['inch','"',1], ιντσεσ:['inch','"',1], ιντσασ:['inch','"',1], χερι:['coat','χέρι',1], χερια:['coat','χέρια',1],
  θεσεων:['slot','θέσεων',1], θεσεισ:['slot','θέσεων',1], αμπερ:['amp','A',1],
  εξοδων:['out','εξόδων',1], εξοδουσ:['out','εξόδων',1], εξοδοι:['out','εξόδων',1], γουρνα:['bowl','γούρνα',1], γουρνεσ:['bowl','γούρνες',1], γουρνων:['bowl','γούρνες',1]};
const fmtNum = n => String(n).replace('.', ',');
const dimSize = (at, a, b) => ({at, kind:'dim', said:[a, b], v:[a, b].sort((x, y) => x - y), label:`${fmtNum(a)}×${fmtNum(b)}`});
const SIZE_GENITIVE = {τριων:3, τεσσαρων:4, τεσσερων:4};
const SIZE_LABEL = {diameter: n => `Φ${n}`, amp: n => `${n}A`, vol: n => `${n} λ.`, slot: n => `${n} θέσεων`, out: n => `${n} εξόδων`, len: n => `${n} εκ.`, side: n => `${n} εκ.`};
const sized = (kind, value, at) => ({at, kind, v: [value], label: SIZE_LABEL[kind](fmtNum(value))});
const diameter = (at, value) => sized('diameter', value, at);
// «εκατοστάρης», «δεκαεξάρα», «τριανταδυάρα», «80άρης»: μέγεθος. Αν είναι λίτρα, θέσεις, αμπέρ ή διάμετρος το λέει το είδος (pickSize).
const ARI = /^(.+)αρ(?:ησ|η|α|ασ|ι|ια|ιου|εσ|ηδεσ|ιδεσ)$/;
const ARI_ONES = {δυ:2, τρι:3, τεσσ:4, πεντ:5, εξ:6, επτ:7, εφτ:7, οκτ:8, οχτ:8, εννι:9}, ARI_MORE = {δεκ:10, εντεκ:11, ενδεκ:11, δωδεκ:12, εκατοστ:100, κατοστ:100, διακοσ:200, τριακοσ:300};
function ariNumber(stem){
  if(/^\d{1,3}$/.test(stem)) return Number(stem);
  if(ARI_ONES[stem] ?? ARI_MORE[stem]) return ARI_ONES[stem] ?? ARI_MORE[stem];
  if(stem.startsWith('δεκα') && ARI_ONES[stem.slice(4)]) return 10 + ARI_ONES[stem.slice(4)];
  for(const [k, v] of Object.entries(TENS)){ if(stem === k.slice(0, -1)) return v; if(stem.startsWith(k) && ARI_ONES[stem.slice(k.length)]) return v + ARI_ONES[stem.slice(k.length)]; }
  const rest = /^εκατον?(.+)$/.exec(stem)?.[1], n = rest && ariNumber(rest);
  return n && n < 100 ? 100 + n : null;
}
const ariOf = memo(t => { const m = t.match(ARI); return m && ariNumber(m[1]); });
// Οι έξοδοι ενός συλλέκτη λέγονται και αλλιώς. Χωρίς συλλέκτη στη φράση («δύο παροχές νερού») είναι ποσότητα.
const OUTLETS = /^(παροχ(η|εσ|ων)|αναχωρησ(η|εισ|εων)|κυκλωμα(τα|των)?|θεσε(ισ|ων)|εξοδο)$/;
// Λέξη που περιγράφει, και ο αριθμός μετά από αυτή δεν είναι πλήθος: «τύπου 22», «ύψος 60», «μήκος 1,70».
const DESCRIBES = /^(τυπ(οσ|ου|ο)|νουμερο|μοντελ(ο|ου)|υψο(σ|υσ)|βαθο(σ|υσ)|παχο(σ|υσ)|μηκο(σ|υσ)|πλατο(σ|υσ)|φαρδο(σ|υσ))$/;
const toCm = n => n < 4 ? Math.round(n * 100) : n;      // «1,70» → 170

/** Θέσεις των tokens που είναι χαρακτηριστικά (δεν γίνονται ποσότητα) και τα μεγέθη που ειπώθηκαν. outlets: η φράση έχει συλλέκτη. */
function attributes(tokens, inchNear = () => false, outlets = false){
  const at = new Set(), sizes = [];
  for(let i = 0; i < tokens.length; i++){
    const token = tokens[i], next = tokens[i + 1] || '';
    // «καλοριφέρ δέκα στοιχεία», «καλοριφέρ 22»: περιγράφουν το σώμα. «Δέκα στοιχεία καλοριφέρ»: πλήθος.
    const fin = i && !unitOf(tokens[i - 1]) ? numAt(tokens, i) : null;
    if(PANEL.test(token)){ at.add(i); continue; }
    if(fin && (/^(στοιχει(α|ων)|φετ(εσ|ων))$/.test(tokens[fin.end + 1] || '') || (/^(πανελ|καλοριφερ)$/.test(tokens[tokens[i - 1] === 'των' ? i - 2 : i - 1] || '') && [11, 21, 22, 33].includes(fin.n) && !unitOf(tokens[fin.end + 1] || '')))){
      const last = /^(στοιχ|φετ)/.test(tokens[fin.end + 1] || '') ? fin.end + 1 : fin.end; for(let k = i; k <= last; k++) at.add(k); i = last; continue;
    }
    const metric = token.match(/^(?:φι|φη|fi|[φfø])(\d+)$/);
    if(metric){ at.add(i); sizes.push(diameter(i, Number(metric[1]))); continue; }
    // «φι 20», «Φ 20», «διάμετρος είκοσι»: το 20 ήταν ποσότητα, ή χανόταν και έμπαινε Φ16.
    const dia = /^(φι|φη|fi|[φfø]|διαμετρ(οσ|ου|ο))$/.test(token) && (/^\d{1,3}$/.test(next) || isWordNumber(next)) ? numAt(tokens, i + 1) : null;
    if(dia){
      // «φι είκοσι πέντε μέτρα»: Φ20, πέντε μέτρα. Η τελευταία λέξη του αριθμού μετράει τη μονάδα που ακολουθεί.
      const end = dia.end > i + 1 && unitOf(tokens[dia.end + 1] || '') ? dia.end - 1 : dia.end, n = end < dia.end ? dia.n - numberWord(tokens[dia.end]) : dia.n;
      const last = /^(χιλιοστ|χιλ$|mm$)/.test(tokens[end + 1] || '') ? end + 1 : end;
      for(let k = i; k <= last; k++) at.add(k);
      sizes.push(diameter(i, n)); i = last; continue;
    }
    // «Σωλήνα των 20», «θερμοσίφωνας των 80»: μέγεθος, όπως το «εικοσάρα», ποτέ πόσα. Με δική του μονάδα («των 80 λίτρων») το διαβάζουν οι κανόνες πιο κάτω.
    const of = token === 'των' ? numAt(tokens, i + 1) : null, per = of ? tokens[of.end + 1] || '' : '';
    if(of && !(unitOf(per) || SIZE_UNIT[per] || DIM_SEP.has(per) || OUTLETS.test(per) || SPEC.test(per) || EURO.test(per) || NOISE.test(per) || /^(στοιχει|φετ)/.test(per))){
      for(let k = i; k <= of.end; k++) at.add(k);
      sizes.push({at: i, kind: 'ari', of: true, v: [of.n], label: fmtNum(of.n)}); i = of.end; continue;
    }
    const ari = ariOf(token);
    if(ari){
      const tens = ari < 10 && !at.has(i - 1) ? TENS[tokens[i - 1]] ?? 0 : 0;      // «είκοσι πεντάρα» = 25
      if(tens) at.add(i - 1);
      at.add(i); sizes.push({at: i, kind: 'ari', v: [tens + ari], label: String(tens + ari)}); continue;
    }
    const what = DESCRIBES.test(token) ? numAt(tokens, i + 1) : null;
    if(what){
      for(let k = i; k <= what.end; k++) at.add(k);
      if(/^(μηκ|πλατ|φαρδ)/.test(token) && !unitOf(tokens[what.end + 1] || '')) sizes.push(sized('len', toCm(what.n), i));
      i = what.end; continue;
    }
    const spokenInch = /^(?:ιντσα|ιντσασ)$/.test(token) ? [1, '1"', 0]
      : /^(?:μιση|μισησ)$/.test(token) && (/^ιντσ/.test(next) || inchNear(i) && !unitOf(next)) ? [0.5, '1/2"', /^ιντσ/.test(next) ? 1 : 0]
      : /^(?:τρια|τρεισ)$/.test(token) && /^τεταρτ/.test(next) && (/^ιντσ/.test(tokens[i + 2] || '') || inchNear(i))
        ? [0.75, '3/4"', /^ιντσ/.test(tokens[i + 2] || '') ? 2 : 1] : null;
    if(spokenInch && (spokenInch[2] || inchNear(i))){
      const [n, label, extra] = spokenInch;
      sizes.push({at: i, kind: 'inch', v: [n], label});
      for(let j = 0; j <= extra; j++) at.add(i + j);
      i += extra; continue;
    }
    const x = tokens[i].match(/^(\d+(?:[.,]\d+)?)(?:[xχ×*]|επι)(\d+(?:[.,]\d+)?)$/);   // και «30επί60» (ήταν 30 τ.μ.)
    if(x){ at.add(i); sizes.push(dimSize(i, ...[x[1], x[2]].map(v => parseFloat(v.replace(',', '.'))))); continue; }
    // Ίντσες: «1/2», «3/4"», «1"» (σπείρωμα βάνας/διακόπτη).
    // Αμπέρ: «16A» γραμμένο κολλητά (ετικέτα ασφάλειας ή σημειώσεις).
    const amp = tokens[i].match(/^(\d+)a$/);
    if(amp){ at.add(i); sizes.push({at: i, kind: 'amp', v: [+amp[1]], label: `${amp[1]}A`}); continue; }
    const f = tokens[i].match(/^(\d)\/(\d{1,2})"?$/) ?? tokens[i].match(/^(\d+)()"$/);
    if(f){ const v = f[2] ? +f[1] / +f[2] : +f[1]; at.add(i); sizes.push({at: i, kind: 'inch', v: [v], label: `${f[0].replace(/"$/, '')}"`}); continue; }
    if(SPEC_ONE.test(token)){ at.add(i); continue; }
    const a = numAt(tokens, i) ?? (SIZE_GENITIVE[token] ? {n: SIZE_GENITIVE[token], end: i} : null);
    if(!a) continue;
    if(SPEC.test(tokens[a.end + 1] || '')){ for(let k = i; k <= a.end + 1; k++) at.add(k); i = a.end + 1; continue; }      // βγαίνει από την ποσότητα, δεν είναι μέγεθος του καταλόγου
    const b = DIM_SEP.has(tokens[a.end + 1]) ? numAt(tokens, a.end + 2) : null;
    const word = (tokens[a.end + 1] || '').replace(/\.$/, ''), u = outlets && OUTLETS.test(word) ? SIZE_UNIT.εξοδων : SIZE_UNIT[word];
    // «30 επί» χωρίς δεύτερο αριθμό: ημιτελής διάσταση — ούτε διάσταση ούτε ποσότητα (θα ζητηθεί).
    const half = !b && DIM_SEP.has(tokens[a.end + 1]);
    const last = b ? b.end : u ? a.end + 1 : half ? a.end + 1 : -1;
    if(last < 0) continue;
    for(let k = i; k <= last; k++) at.add(k);
    if(!half) sizes.push(b ? dimSize(i, a.n, b.n) : {at: i, kind: u[0], v: [Math.round(a.n * u[2] * 100) / 100], label: u[0] === 'inch' ? `${fmtNum(a.n)}"` : u[0] === 'amp' ? `${fmtNum(a.n)}A` : `${fmtNum(a.n)} ${u[1]}`, ...(u[1] === 'χιλ.' && {millimetres: a.n})});
    i = last;
  }
  return {at, sizes};
}

const usesSize = (options, d) => { const s = pickSize(options, [d]); return !!s && options.flatMap(optSizes).some(o => o.kind === s.kind); };
/** Μεγέθη ενός τύπου του καταλόγου, από την ετικέτα του («100 λ.», «80×120», «4 εξόδων», «1½ γούρνα») και τη διατομή (sec). */
const OPT_SIZES = new Map();
function optSizes(o){
  if(!OPT_SIZES.has(o)){
    const sizes = attributes(norm(o.label.replace('½', ',5')).split(/\s+/)).sizes;
    // Μπανιέρα, ντουζιέρα, καμπίνα λέγονται και με τη μεγάλη τους πλευρά: «μπανιέρα 1,70», «ντουζιέρα 90».
    const side = /^\d{2,3}×\d{2,3}$/.test(o.label) ? [sized('side', Math.max(...sizes[0].v))] : [];
    OPT_SIZES.set(o, [...sizes, ...side, ...(o.sec ? [{kind: 'sec', v: [o.sec]}] : [])]);
  }
  return OPT_SIZES.get(o);
}
/** Από όσα μεγέθη ειπώθηκαν, αυτό που αφορά το είδος, όπως το μετράει ο κατάλογος: «εκατοστάρης» → 100 λ., «1,70 επί 70» → 170×70. */
function pickSize(options, said){
  const kinds = new Set(options.flatMap(optSizes).map(s => s.kind));
  const fit = said.map(d => {
    if(d.kind === 'ari'){
      const kind = ['diameter', 'vol', 'slot', 'amp', 'side', 'len', 'out', ...(d.of ? ['sec'] : [])].find(k => kinds.has(k));
      return kind && (d.of || d.v[0] >= 10 || kind === 'out') ? {...sized(kind === 'sec' ? 'diameter' : kind, /^(side|len)$/.test(kind) ? toCm(d.v[0]) : d.v[0], d.at), kind} : null;
    }
    if(d.millimetres != null && kinds.has('diameter')) return diameter(d.at, d.millimetres);
    if(kinds.has('side') && d.kind === 'dim') return dimSize(d.at, ...d.said.map(toCm));
    if(kinds.has('side') && d.kind === 'len') return sized('side', d.v[0], d.at);
    return d;
  }).filter(Boolean);
  return fit.find(d => kinds.has(d.kind)) ?? fit[0];
}
const sameSize = (a, b) => a.kind === b.kind && a.v.join() === b.v.join();
const sizeDist = (a, b) => a.kind !== b.kind || a.v.length !== b.v.length ? Infinity : a.v.reduce((d, x, k) => d + Math.abs(x - b.v[k]), 0);

/** Οι δύο τύποι με το πιο κοντινό μέγεθος σε αυτό που ειπώθηκε (με τη σειρά του καταλόγου)· αλλιώς ο συνηθισμένος. */
function nearest(item, said, options = item.options){
  const d = o => Math.min(Infinity, ...optSizes(o).map(s => sizeDist(s, said)));
  const near = options.filter(o => d(o) < Infinity).sort((a, b) => d(a) - d(b)).slice(0, 2);
  return near.length ? near.sort((a, b) => item.options.indexOf(a) - item.options.indexOf(b))
    : [options.find(o => o === item.options[item.def ?? 0]) ?? options[0]];
}

// Keywords σε φωνητική μορφή (υπολογίζονται μία φορά).
const PH = new Map(CATALOG.map(c => [c, {
  kw: c.keywords.map(k => phon(k).split('+')), not: (c.notWords || []).map(phon), after: (c.notAfter || []).map(phon), before: (c.notBefore || []).map(phon),
  ctx: new Map(Object.entries(c.context || {}).map(([k, need]) => [phon(k), need.map(phon)])),
}]));
// Keywords δύο λέξεων («σετ ντους»): η δεύτερη λέξη ανήκει στο ίδιο υλικό και δεν πιάνει δικό της.
const PAIRS = [...PH.values()].flatMap(p => p.kw.filter(k => k.length > 1));

const QUALIFIER_LINK = new Set(['για', 'το', 'τον', 'τη', 'την', 'του', 'τησ']);

/** Όσα υλικά μπορεί να εννοεί η λέξη, με τη σειρά του καταλόγου· ποιο είναι το λέει η φράση (findItem). */
const mayBe = memo(token => CATALOG.filter(c => (isLatin(token) && c.en?.includes(token)) || PH.get(c).kw.some(([a]) => sound(token).startsWith(a))));
function findItem(tokens, i){
  const items = mayBe(tokens[i]); if(!items.length) return undefined;
  let before = i - 1;
  while(QUALIFIER_LINK.has(tokens[before])) before--;
  const tok = sound(tokens[i]), prev = sound(tokens[i - 1] || ''), prevContent = sound(tokens[before] || '');
  // Ως τον επόμενο αριθμό: στο «σωλήνα δύο σπιράλ», «βάνα δύο διακόπτες», «διακόπτες έναν νιπτήρα» αρχίζει άλλο είδος, δεν προσδιορίζει αυτό. Χανόταν σιωπηλά.
  const next = [tokens[i + 1], tokens[i + 2]].map((t, k, all) => t && !all.slice(0, k + 1).some(x => x && toNumber(x) != null) ? sound(t) : '');
  const en = isLatin(tokens[i]) ? tokens[i] : null;
  if(PAIRS.some(([a, b]) => prev.startsWith(a) && tok.startsWith(b))) return undefined;
  let all;                                                                   // όλη η φράση, για keywords με context
  const inPhrase = need => (all ??= tokens.map(t => [t, sound(t)])).some(forms => need.some(w => forms.some(t => t.startsWith(w))));
  return items.find(c => {
    const p = PH.get(c);
    const hit = (en && c.en?.includes(en)) || p.kw.some(([a, b]) => tok.startsWith(a) && (!b || (next[0] || '').startsWith(b)) &&
      (!p.ctx.has(a) || inPhrase(p.ctx.get(a))));
    return hit && !p.not.some(w => tok.startsWith(w)) && !p.after.some(k => prev.startsWith(k) || prevContent.startsWith(k)) &&
      !p.before.some(k => next.some(n => n.startsWith(k)));
  });
}

const hasAny = (tokens, kws) => tokens.some(t => kws.some(k => t.startsWith(k) || sound(t).startsWith(phon(k))));

// Λογικά όρια ποσότητας ανά μονάδα· πάνω από αυτά η γραμμή ζητάει επιβεβαίωση.
const QTY_LIMIT = {'τεμ.':30, 'μ.':300, 'τ.μ.':200, 'σακί':60, 'κάδος':10, 'κατ.':3, 'kg':500, 'λ.':500};
// Μονάδες όπου η ποσότητα δεν «εννοείται» 1 — αν δεν ειπώθηκε, τη ζητάμε.
const MEASURED = new Set(['μ.', 'τ.μ.', 'σακί', 'kg', 'λ.', 'κάδος']);

// qtyWhy: λόγος ελέγχου πέρα από το όριο — 'unit' (αριθμός χωρίς μονάδα), 'unread' (ποσότητα που δεν διαβάστηκε).
function checkQty(line){
  line.qtyCheck = line.qty > (QTY_LIMIT[line.unit] ?? 100) || !!line.qtyWhy;
  return line;
}

function makeLine(item, qty, tokens, qtyMissing, {dim, sizes = [], near = []} = {}){
  const line = {id:item.id, name:item.name, code:item.code || '', unit:item.unit, qty,
                mat:item.mat || 0, lab:item.lab || 0};
  const q = (item.qualifiers || []).find(q => hasAny(tokens, q.kw));
  if(q) line.name = q.name;
  if(dim) line.name += ' ' + dim;
  if(item.options){
    // Αν δεν ειπώθηκε τύπος και το υλικό έχει συνηθισμένη επιλογή (def), την παίρνουμε χωρίς ερώτηση.
    // Τύπος με άλλη διάσταση από αυτή που ειπώθηκε δεν μπαίνει σιωπηλά — ρωτάμε.
    const sameDim = o => o.label.startsWith(dim + ' ');
    const fits = o => !dim || !/^\d+×\d+/.test(o.label) || sameDim(o);
    const family = Object.entries(item.families || {}).find(([, words]) => hasAny(tokens, words))?.[0];
    const options = family ? item.options.filter(o => o.family === family) : item.options;
    const fallback = item.options[item.def];
    const said0 = options.find(o => hasAny(tokens, o.kw)) ?? options.find(o => o.near && hasAny(near, o.near));
    let picked = said0 ?? (family ? options.find(o => o.defaultForFamily) ?? options[0] : fallback);
    line.typeSaid = !!said0;
    if(picked && !fits(picked)) picked = undefined;
    // Μέγεθος που ειπώθηκε: μπαίνει ο τύπος με αυτό το μέγεθος, χωρίς ερώτηση. Αν δεν υπάρχει στον κατάλογο,
    // η γραμμή ρωτάει (τα δύο πιο κοντινά ή «Άλλο μέγεθος») — όχι σιωπηλά άλλο είδος.
    const said = pickSize(options, sizes);
    if(said && options.some(o => optSizes(o).length)){
      const hits = options.filter(o => optSizes(o).some(s => sameSize(s, said)));
      if(hits.length === 1){ picked = hits[0]; line.typeSaid = true; }
      else if(hits.length > 1){
        picked = hits.includes(picked) ? picked : hits.find(o => o.family && o.family === fallback?.family);
        line.typeSaid = !!picked;
      } else {
        picked = undefined;
        line.sizeCheck = {said: said.label, near: nearest(item, said, options)};
      }
    }
    const base = line.base = line.name;
    line.options = options;
    line.pick = o => ({name:`${base} ${dim && sameDim(o) ? o.label.slice(dim.length + 1) : o.label}`, code:o.code, mat:o.mat, lab:o.lab ?? item.lab ?? 0, use:o.use});
    if(picked){ Object.assign(line, line.pick(picked)); }
    else line.flag = true;
  }
  if(item.choose){
    // Αμφίσημη λέξη («ντους»): η γραμμή ρωτάει ποιο υλικό — και γίνεται εκείνο (lineFor).
    Object.assign(line, {flag: true, choose: item.choose.map(id => CATALOG.find(c => c.id === id))});
  }
  if(qtyMissing && MEASURED.has(line.unit)) line.qtyMissing = true;
  return checkQty(line);
}

// Συντομογραφίες σημειώσεων («12 μ.», «τ.μ.», «τεμ.») — η τελεία τους δεν κλείνει φράση.
const ABBR = /(^|[\s\d])(τ\.\s?μ|τμ|μ|τεμ|τεμαχ|μετ|κιλ|λιτ|σακ|κουτ|εκ|χιλ|κ)\./gi;   // «κ. Νικολάου»: όχι τέλος φράσης

// Μονάδες που μπορεί να ακολουθούν την ποσότητα (κανονικοποιημένες ρίζες → εμφάνιση).
const UNIT_WORDS = [[/^(μ|μετρ|μετ|m|meters?|metres?)$|^μετρ(?!ητ)/, 'μ.'], [/^(τμ|τετραγων|sqm|m2)/, 'τ.μ.'], [/^(τεμ|κομματ|pcs|pieces?)/, 'τεμ.'], [/^(σακ|τσουβαλ)/, 'σακί'],
  [/^(κιλ|kg)/, 'kg'], [/^λιτ/, 'λ.'], [/^κουτ/, 'κουτί'], [/^(ζευγ|ζευγαρ)/, 'ζεύγος']];
const unitOf = tok => UNIT_WORDS.find(([re]) => re.test(tok))?.[1];
const wordTok = w => norm(w).replace(/[«»"'();:!?]/g, '').replace(/^[.,]+|[.,]+(?!\d)/g, '');      // «2,5» μένει 2,5 (γινόταν 25)

// Λέξεις που δεν κάνουν μια φράση υλικό: άρθρα/προθέσεις, και ό,τι δείχνει ώρα, ημέρα, ποσό, τηλέφωνο, διεύθυνση,
// πρόσωπο («στις 10 το πρωί», «σε 3 μέρες», «οδός Ερμού 25», «κύριος Νικολάου»).
const STOP = new Set(['για','τον','την','τη','το','τα','του','τησ','των','στο','στη','στην','στον','στα','στουσ','στισ','σε','με','απο',
  'ο','η','οι','ενα','ενασ','μια','θα','να','πιο','ακομα','ακομη','ολα','ολο','αλλο','αλλα','που','πωσ','οτι','κι']);
const NOISE = /^(κωδικοσ?$|ωρα|ωρεσ|ωρων|πρωι|απογευμ|βραδ|μεσημερ|λεπτ(?:α|ο|ων)$|μερα$|μερασ$|μερεσ|ημερ(?:α|ασ|εσ|ων)$|εβδομαδ|μηνα|μηνεσ|τηλ$|τηλεφων|κινητ(?:ο|ου|α|ων)$|οδοσ|οδο$|λεωφ|οροφο|οροφων$|κυρι|ευρω|eur|φπα|ποσοστ|εργασ|αυριο|σημερα|μεθαυριο|χθεσ|δευτερα$|δευτερασ$|τριτη|τεταρτη|πεμπτ|παρασκευ|σαββατ|κυριακ|ιανουαρ|φεβρουαρ|μαρτι(?:ο|ου|οσ)$|μαρτη$|απριλ|μαιου|μαιοσ|ιουν|ιουλ|αυγουστ|σεπτεμβρ|οκτωβρ|νοεμβρ|δεκεμβρ)/;
// Λέξεις που δεν είναι μέρος του ονόματος υλικού («θέλω ροπ» → «Ροπ», «επίσης σιφόνι»).
const ASK_WORDS = new Set(['θελω','θελουμε','θελει','βαλε','βαλτε','βαζουμε','βαλουμε','βαζω','χρειαζεται','χρειαζονται','χρειαζομαι',
  'χρειαζομαστε','επισησ','ακομα','ακομη','λοιπον','ε','εε','εμ','παρε','παρτε','φερε','φερτε','και','μου','μασ']);

// Προσωπικά στοιχεία και τοποθεσίες βγαίνουν από τη φράση ΠΡΙΝ γίνει τίτλος ή υλικό — ποτέ στο PDF:
// τηλέφωνα, «κύριο/κυρία/κ. Όνομα», «για τον/την Όνομα», «στο/στη Χαλάνδρι» (κεφαλαίο = κύριο όνομα).
const PERSON = /^(κυρ(ιο|ια|ιοσ|ιου|ιασ|ιε)|κ)$/;
const PLACE_PREP = new Set(['στο','στη','στην','στον','στα','στισ','στουσ','σε','απο','προσ']);
const ARTICLE = new Set(['τον','την','τη','το','τουσ','τισ']);
const isCap = w => /^\p{Lu}/u.test(w || '');
const isPhone = w => /^\+?[\d().-]+$/.test(w) && w.replace(/\D/g, '').length >= 5;
export function scrub(seg){
  const w = seg.split(/\s+/).filter(Boolean), n = w.map(wordTok), drop = new Set();
  for(let i = 0; i < w.length; i++){
    if(isPhone(w[i]) && !SPEC.test(n[i + 1] || '')){                                                   // «6912345678», «210 1234567»
      drop.add(i);
      for(const k of [i - 1, i + 1]) if(/^\+?\d{2,4}$/.test(w[k] || '')) drop.add(k);
    }
    if(PERSON.test(n[i]) && w[i + 1]){                                   // «κύριο Παπαδόπουλο», «κ. Νικολάου Γιώργο»
      drop.add(i); drop.add(i + 1);
      if(isCap(w[i + 2])) drop.add(i + 2);
    }
  }
  for(let i = 0; i < w.length; i++){
    const next = i + 2 < w.length ? i + 2 : -1;
    if(n[i] === 'για' && ARTICLE.has(n[i + 1]) && next > 0 && (drop.has(next) || isCap(w[next]))){   // «για τον (κύριο) Γιώργο»
      drop.add(i); drop.add(i + 1);
      for(let k = next; k < w.length && (drop.has(k) || isCap(w[k])); k++) drop.add(k);
    }
    if(PLACE_PREP.has(n[i]) && i + 1 < w.length && (drop.has(i + 1) || isCap(w[i + 1]))){     // «στο Χαλάνδρι», «στο 69…»
      drop.add(i);
      for(let k = i + 1; k < w.length && (drop.has(k) || isCap(w[k])); k++) drop.add(k);
    }
  }
  return w.filter((_, i) => !drop.has(i)).join(' ');
}

// Υλικό εκτός καταλόγου: κρατάμε ποσότητα/μονάδα και ό,τι απομένει ως όνομα.
// keep: φράση με ουσιαστικό (όχι μόνο γεμίσματα, όχι ώρα/ημερομηνία/ποσό/τηλέφωνο/πρόσωπο/τόπος) → γραμμή προϊόντος
// χωρίς τιμή, για να τη συμπληρώσει ή να τη σβήσει ο χρήστης (ποτέ σιωπηλά χαμένο). Ποσότητα που δεν ειπώθηκε = 1.
function unknownLine(raw, sure = false){
  const seg = scrub(raw);
  let qty = null, unit = '';
  const words = seg.split(/\s+/), toks = words.map(wordTok), {at} = attributes(toks);
  // «καθρέφτης 60 επί 80», «σωλήνα φι 32», «ηλιακός 160 λίτρα»: μέγεθος, μένει στο όνομα. Τα λίτρα είναι ποσότητα μόνο σε υγρά («βερνίκι 2,5 λίτρα»).
  if(!toks.some(t => /^(ηλιακ|δοχει|δεξαμεν|μποιλερ|θερμοσιφων|βαρελ|ντεποζιτ|πιεστικ|λεβητ|καζαν|ψυγει|καδο)/.test(t))) toks.forEach((t, k) => { if(SIZE_UNIT[t]?.[0] === 'vol') for(let j = k; j >= 0 && at.has(j) && (j === k || toNumber(toks[j]) != null); j--) at.delete(j); });
  let past = -1;                                                               // ως πού φτάνει ο αριθμός που διαβάστηκε
  const rest = words.filter((w, k) => {
    if(k <= past) return false;
    const t = toks[k];
    // Ολόκληρος ο αριθμός («πενήντα δύο τετραγωνικά σοβά» ήταν 50 «Δύο σοβά»). Τα «10 βατ» μένουν στο όνομα.
    const n = !at.has(k) && (/^\d+(?:[.,]\d+)?$/.test(t) || isWordNumber(t) || isLatin(t)) ? numAt(toks, k) : null;
    if(n && qty == null && !SPEC.test(toks[n.end + 1] || '')){ qty = n.n; past = n.end; return false; }
    const u = t.length <= 12 && !at.has(k) && unitOf(t);
    if(u && !unit && qty != null){ unit = u; return false; }
    return true;
  });
  while(rest.length && (TALK.has(wordTok(rest[0])) || ASK_WORDS.has(wordTok(rest[0])) || FILLER.has(wordTok(rest[0])) || STOP.has(wordTok(rest[0])) || CORR.has(wordTok(rest[0])))) rest.shift();
  if(rest.length && rest.every(w => PANEL.test(wordTok(w)))) rest.unshift('Πάνελ', 'καλοριφέρ');      // «…και δύο 22 600 800»
  const name = rest.join(' ').replace(/^[\s,.:-]+|[\s,.:;-]+$/g, '');
  const nouns = rest.map(wordTok).filter(t => /\p{L}{2,}|^φ\d/u.test(t) && !STOP.has(t) && !FILLER.has(t) && !CORR.has(t) && !NEG.has(t) && !ASK_WORDS.has(t));
  // «όχι σίτες», «χωρίς ντουλάπι»: άρνηση — όχι προϊόν. Το «όχι» δεν γίνεται ποτέ όνομα είδους.
  const keep = nouns.length > 0 && !toks.some(t => NOISE.test(t) && !((sure || (toks.length === 2 && qty != null)) && /^τηλεφων/.test(t))) && !NEG.has(toks.find(Boolean) || '');      // sure, «ένα τηλέφωνο»: είναι εξάρτημα του ντους, όχι τηλέφωνο
  // Δεν μπαίνει, αλλά έχει αριθμό και λέξη που δεν είναι ώρα, μέρα ή διεύθυνση («προκαταβολή 50 ευρώ»): η οθόνη το λέει, δεν το χάνει σιωπηλά.
  const lost = !keep && !toks.some(t => /^(οδοσ|οδο$|λεωφ|τηλ|κινητ)/.test(t)) && toks.some(t => toNumber(t) != null || ORDINAL.test(t) || MONEY.test(t) || EURO.test(t)) && nouns.some(t => !NOISE.test(t) && toNumber(t) == null && !ORDINAL.test(t) && !EURO.test(t) && !MONEY.test(t));
  return checkQty({id:'unknown', ...(lost && {lost}), name: name ? name[0].toUpperCase() + name.slice(1) : seg, said: seg.replace(/[.,;:!?]+$/, ''),
    unit: unit || (keep ? 'τεμ.' : ''), qty: qty ?? 1, mat:0, lab:0, unknown:true, keep});
}

/** Η αρχή του αριθμού που τελειώνει στη θέση end («πέντε εκατόν είκοσι» → από το «εκατόν»: το «πέντε» είναι ποσότητα). */
function numStart(tokens, end){
  for(let i = Math.max(0, end - 5); i < end; i++) if(isWordNumber(tokens[i]) && numAt(tokens, i, {money: true})?.end === end) return i;
  return end;
}
const EURO = /^(€|ευρω|eur|euro)$/, MONEY = /^\d[\d.,]*€$/;
const LABOR_FILL = /^(για|περιπου|μονο|υδραυλικ(ου|η|ησ)|ηλεκτρολογ(ου|ικη|ικησ)|τεχνικου|τεχνιτη|μαστορα)$/;
/** Ποσό που αρχίζει στη θέση i, με ψηφία ή λέξεις: {from, to, euro}. euro: ειπώθηκε και το «ευρώ». */
function sumAt(t, i){
  if(t[i] == null) return null;
  if(MONEY.test(t[i])) return {from: i, to: i, euro: true};
  const end = /^\d[\d.,]*$/.test(t[i]) ? i : isWordNumber(t[i]) ? numAt(t, i, {money: true}).end : -1;
  return end < 0 ? null : EURO.test(t[end + 1] || '') ? {from: i, to: end + 1, euro: true} : {from: i, to: end, euro: false};
}
const MULTILAYER = /^πολυστρωμ/;
const PER_WORD = /^(μετρο|μ|τετραγωνικο|τμ|m2|sqm|καθενα|καθεμια|καθενασ|κομματι|τεμαχιο|τεμ|εκαστ(οσ|η|ο)|σακι|κιλο|σημειο)$/, PER_TIME = /^(ωρα|μερα|ημερα|μεροκαματο)$/;
const PER_NOUN = /^(ενα|μια|ενασ|εναν|σωμα|στοιχειο|φετα|παροχη|κυκλωμα|δωματιο|διαμερισμα|οροφοσ?)$/;      // μόνο με άρθρο
/** Τιμή μονάδας, από τη θέση i και μετά: «το μέτρο», «ανά τετραγωνικό», «η μία», «για την καθεμία», «το σώμα», «η πρίζα» (items) → {end, time}· αλλιώς null.
 *  time: «την ώρα». Το «για ένα μπάνιο» δεν είναι τιμή μονάδας. */
function perUnit(t, i, items = []){
  let k = i + (t[i] === 'για' ? 1 : 0); const from = k;
  while(/^(το|τη|την|τον|η|ο|ανα|καθε)$/.test(t[k] || '')) k++;
  const w = t[k] || '', time = PER_TIME.test(w);
  return time || PER_WORD.test(w) || (k > from && (PER_NOUN.test(w) || (items[k] && !isPlural(w)))) ? {end: k, time} : null;
}
const RANGE = /^(με|εωσ|ωσ|μεχρι|η)$/;      // «40 με 50», «40 ή 50»
/** Όλη η φράση είναι ΜΟΝΟ για την εργασία: ένα ποσό με «ευρώ» (και «το μέτρο», «40 με 50», «χωρίς ΦΠΑ») ή/και μια διάρκεια. Οτιδήποτε άλλο
 *  (αριθμός χωρίς «ευρώ», «20 τετραγωνικά», «Φ20», «κουζίνας», «μαζί», «και υλικά», δεύτερο ποσό) → false, και η φράση δεν κόβεται. */
function onlyLabor(tokens){
  const timed = !!laborTime(tokens);
  let sums = 0;
  for(let i = 0; i < tokens.length; i++){
    const t = tokens[i];
    if(/^εργασια(σ)?$/.test(t) || LABOR_FILL.test(t)) continue;
    if(/^(με|χωρισ|συν)$/.test(t) && VAT.test(tokens[i + 1] || '')){ i++; continue; }
    if(timed && PER.test(t)){ if(DURATION.test(tokens[i + 1] || '')) i++; continue; }      // «την ώρα»: θα ρωτήσουμε
    const a = sumAt(tokens, i), after = a && (tokens[a.to + 1] || ''), per = a?.euro && perUnit(tokens, a.to + 1);
    if(!a) return false;
    if(a.euro) sums++; else if(!DURATION.test(after) && !(RANGE.test(after) && sumAt(tokens, a.to + 2)?.euro)) return false;
    i = per && !per.time ? per.end : a.euro ? a.to : a.to + 1;
  }
  return sums <= 1;
}
/** Φωνή χωρίς παύση: «μπαταρία νιπτήρα εργασία 120 ευρώ» → το υλικό και η εργασία χωριστά, ώστε το ποσό να μη χαθεί
 *  και οι ώρες να μη γίνουν τεμάχια. Κόβει ΜΟΝΟ όταν είναι σίγουρο (onlyLabor)· αλλιώς η φράση μένει όπως είναι: ένα ποσό
 *  που λείπει φαίνεται, ένα λάθος ποσό ή μια χαμένη ποσότητα όχι. */
function splitLabor(seg, i, segs){
  const LABOR = /(^|[^α-ω])εργασι/, own = norm(seg);
  if(!LABOR.test(own)) return [seg];
  // Μετά από παύση ακολουθεί κάτι που ΔΕΝ είναι νέο υλικό («, 80 ευρώ», «, συγγνώμη, 150», «και υλικά», «, την ώρα»): αλλάζει
  // το νόημα του ποσού. Το ίδιο αν υπάρχει αλλού δεύτερη εργασία. Και στις δύο περιπτώσεις δεν μαντεύουμε.
  const after = segs.slice(i + 1).find(s => /[α-ω\d]/.test(norm(s)) && !/^\s*ε+μ*\s*$/.test(norm(s)));
  if(after != null){
    const w = norm(after).split(/\s+/).filter(Boolean);
    if(!w.some((_, k) => findItem(w, k)) || /^\s*(οχι|λαθοσ|τελικα|μαλλον|διορθωση)(?![α-ω])/.test(norm(after))) return [seg];
  }
  if(own.split(LABOR).length > 3 || segs.some((s, k) => k !== i && /(^|[^α-ω])(εργασι|εργατικ|τοποθετησ|υλικ(α|ων)(?![α-ω])|μαζι|συνολ)/.test(norm(s)))) return [seg];
  const raw = seg.split(/\s+/), t = raw.map(w => norm(w).replace(/[«»'().,;:!?]+$/g, '').replace(/^[«('"]+/, ''));
  const k = t.findIndex(w => /^εργασι/.test(w));
  if(k < 1) return [seg];
  const num = w => /^\d[\d.,]*$/.test(w || '') || isWordNumber(w || '');
  let at = k;
  if(EURO.test(t[k - 1]) || DURATION.test(t[k - 1])){ if(num(t[k - 2])) at = numStart(t, k - 2); }
  else if(MONEY.test(t[k - 1])) at = k - 1;
  // «μπαταρία 80 ευρώ εργασία 40 ευρώ»: το ποσό πριν είναι του υλικού, αφού η εργασία έχει δικό της μετά.
  // Με διάρκεια μετά («θερμοσίφωνας 250 ευρώ εργασία τρεις ώρες») δεν ξέρουμε τίνος είναι το ποσό: δεν κόβουμε.
  const rest = t.slice(k);
  if(EURO.test(t[k - 1]) || MONEY.test(t[k - 1])){
    if(rest.some(w => EURO.test(w) || MONEY.test(w))) at = k;
    else if(rest.some(w => DURATION.test(w))) return [seg];
  }
  if(at < 1 || t.slice(Math.max(0, at - 3), at).some(w => /^(με|μαζι|χωρισ|εκτοσ|συν|δεν|οχι)$/.test(w))) return [seg];
  const head = t.slice(0, at), tail = t.slice(at);
  if(head.some(w => /^(υλικ|κοστοσ|εκπτωσ|συνολ|δεν$)/.test(w))) return [seg];
  if(!head.some((_, i) => findItem(head, i)) || tail.some((_, i) => findItem(tail, i)) || !onlyLabor(tail) || !laborSaid(tail)) return [seg];
  return [raw.slice(0, at).join(' '), raw.slice(at).join(' ')];
}

// ── Εργασία πάνω σε κάτι που υπάρχει ήδη: «ξεβούλωμα λεκάνης», «επισκευή θερμοσίφωνα», «ξήλωμα νιπτήρα» ──
// Δεν χρεώνει ΚΑΙΝΟΥΡΓΙΟ είδος: γίνεται γραμμή εργασίας με το όνομα που ειπώθηκε, και την τιμή την γράφει ο τεχνικός.
// Όχι η «αλλαγή» και η «αντικατάσταση»: εκεί μπαίνει καινούργιο.
const SERVICE = /^(ξεβουλω|ξεβουλον|βουλωμεν|βουλωσ|αποφραξ|αποφρασ|ξεφραξ|επισκευ|επιδιορθω|μερεμετ|καθαρισ|καθαριζ|συντηρησ|σερβισ$|ελεγχο|ελεγχω|ελεγξ|ρυθμιση$|μετακιν|σταζει$|σταζουν$|εξαερωσ|εξαερων|αδειασμ|ξεπλυμ|πλυσιμ|αφαλατωσ)/;
const TEAR = /^(ξηλω|αποξηλω|καθαιρεσ|απεγκαταστασ|ξεμοντ)/, TEAR_OFF = new Set(['tile', 'screed', 'plaster', 'drywall', 'waterproof']);
const GEN_END = /(ου|ησ|ων)$/;                  // «διακόπτης ελέγχου», «υλικά καθαρισμού»: προσδιορίζει, δεν είναι η εργασία
const FITS = /^(με|μαζι|συν|βαλ|βαζ|τοποθετ|εγκαταστ|αλλαγ|αλλαζ|αλλαξ|αντικατ|νεο|νεα|νεασ|νεου|καινουρ)/;      // από εδώ και πέρα μπαίνει κάτι
const cleaned = memo(seg => norm(seg).split(/\s+/).map(t => t.replace(/[«»'()"]/g, '').replace(/[.,;:!?]+$/, ''))), cleanTokens = seg => [...cleaned(seg)];
/** {at, item}: η λέξη της εργασίας και το είδος που αφορά (-1: κανένα). null αν η φράση δεν λέει τέτοια εργασία. */
function workAt(t){
  const at = t.findIndex(w => (SERVICE.test(w) || TEAR.test(w)) && !GEN_END.test(w));
  if(at < 0) return null;
  let item = -1;
  for(let i = at + 1; i < t.length; i++){
    if(FITS.test(t[i])) break;
    // Αριθμός μόνο κολλητά στην εργασία («ξεβούλωμα δύο λεκανών»)· αλλιώς αρχίζει άλλο υλικό («επισκευή μπάνιου 10 μέτρα σωλήνα»).
    if(toNumber(t[i], t[i + 1]) != null && !t.slice(at + 1, i).every(w => STOP.has(w) || toNumber(w) != null)) break;
    const it = findItem(t, i);
    if(it && it.id !== 'demolition'){ item = i; break; }
  }
  return {at, item};
}
/** Κόβει τη φράση ώστε η εργασία να μείνει μόνη της: «μπαταρία νιπτήρα | ξεβούλωμα λεκάνης | με σιφόνι». */
function splitWork(seg){
  const raw = seg.split(/\s+/).filter(Boolean), t = cleanTokens(seg), w = workAt(t), isItem = i => { const it = findItem(t, i); return it && it.id !== 'demolition'; };
  if(!w) return [seg];
  const before = t.slice(0, w.at).findIndex((_, i) => isItem(i));
  if(w.item < 0) return before < 0 || w.at === t.length - 1 ? [seg] : [raw.slice(0, w.at).join(' '), raw.slice(w.at).join(' ')];
  let end = t.length;
  for(let k = w.item + 1; k < t.length; k++) if((FITS.test(t[k]) || toNumber(t[k], t[k + 1]) != null) && t.slice(k).some((_, i) => isItem(k + i))){ end = k; break; }
  const from = before < 0 ? 0 : w.at;
  return [raw.slice(0, from), raw.slice(from, end), raw.slice(/^(με|μαζι|συν)$/.test(t[end] || '') ? end + 1 : end)].map(x => x.join(' ')).filter(Boolean);
}
/** «Ξεβούλωμα λεκάνης και νιπτήρα» → «ξεβούλωμα λεκάνης και ξεβούλωμα νιπτήρα». Μόνο σε γενική πτώση: το «…και μπαταρία» είναι καινούργιο. */
const MASC = /(ηρασ|ωνασ|ακασ|ηνασ|οβασ|[υπηακωσφ]τησ)$/, MASC_GEN = /(ηρα|ωνα|ακα|ηνα|[υπηακωσφ]τη)$/;
function spreadWork(text){
  return text.split('\n').map(line => {
    const part = line.split(/(\s(?:και|κι)\s)/iu);
    let word = '';
    for(let i = 0; i < part.length; i += 2){
      const pieces = part[i].split(/[.,;!?·](?=\s|$)/), head = cleanTokens(pieces[0].trim()).filter(w => w && !STOP.has(w));
      const same = word && head.length && (findItem(head, 0) ? head.length <= 3 : head.length === 1 && /(ησ|ασ|ου)$/.test(head[0]) && !NOISE.test(head[0])) && head.every(w => toNumber(w) == null && !FITS.test(w) && !SERVICE.test(w)) && !MASC.test(head[0]) && (/(ου|ησ|ασ|ων)$/.test(head[0]) || MASC_GEN.test(head[0]));
      if(same) part[i] = part[i].replace(/^\s*/, m => m + word + ' ');
      const last = pieces.at(-1).trim(), w = workAt(cleanTokens(last));
      word = same && pieces.length === 1 ? word : w && w.item >= 0 ? last.split(/\s+/)[w.at] : '';
    }
    return part.join('');
  }).join('\n');
}
// ── Εξάρτημα ή άλλο προϊόν ──
// «Κάλυμμα λεκάνης», «εξαεριστικό καλοριφέρ», «φλάντζα λεκάνης»: το είδος σε γενική (ή μετά από «για», «στο») λέει ΤΙΝΟΣ είναι κάτι άλλο. Δεν το
// αγοράζει κανείς, κι όμως χρεωνόταν ολόκληρο. Αν το άλλο υπάρχει στον κατάλογο, μπαίνει μόνο αυτό· αλλιώς γίνεται γραμμή που ζητά τιμή.
// Άκλιτα: ίδια σε ενικό και πληθυντικό, και σε κάθε πτώση.
const FIXED = /^(καλοριφερ|μποιλερ|σπιραλ|ρακορ|ημιρακορ|ντουσ|σποτ|ρελε|φλοτερ|νιπελ|ταυ|ταφ|τεφλον)$/;
/** 'gen': σίγουρα γενική. 'maybe': γενική ή αιτιατική («νιπτήρα», «καλοριφέρ»). 'fem': «λεκάνη». '': ονομαστική αρσενικού, πληθυντικός. */
function caseOf(t, k){
  const w = t[k];
  if(/^(του|τησ|των)$/.test(t[k - 1] || '')) return 'gen';
  if(FIXED.test(w)) return 'maybe';
  if(/(ου|ων)$/.test(w) && w !== 'θερμοσιφων') return 'gen';
  if(/(ησ|ασ)$/.test(w)) return MASC.test(w) ? '' : 'gen';
  return MASC_GEN.test(w) ? 'maybe' : /[ηα]$/.test(w) ? 'fem' : '';
}
// Δεν είναι εξάρτημα, είναι η δουλειά ή η περιγραφή: «τοποθέτηση λεκάνης», «αλλαγή παλιάς λεκάνης». Το είδος μένει.
const DOES = /^(τοποθετ|αλλαγ|αλλαζ|αλλαξ|αντικατ|προμηθ|αγορ|εγκαταστ|συνδεσ(η|ησ|εισ|εων)$|μονταρ|συναρμολογ|βαλσιμ|στησιμ|στρωσ|επιστρωσ|πλακοστρωσ|κολλημ|κολλησ|επικολλησ|περασμ|τραβηγμ|απλωμ|εφαρμογ|παραδοσ|παραλαβ|παραγγελ|κοστ|τιμ|αξι|χρεωσ|ανακαινισ|κατασκευ|δημιουργ|μετατροπ|υλικ|εργασ|εργατικ|δουλει|προσφορ|συνολ|ποσοτητ|ειδ(οσ|η|ουσ|ων)$|τυπ|μαρκ|μοντελ|χρωμα)/;
const HAUL = /^(μεταφορ|απομακρυνσ|αποκομιδ|φορτωμ|πεταμ)/;      // μόνο για μπάζα· «μεταφορά μπανιέρας» δεν είναι καινούργια μπανιέρα
const PACKS = /^(ρολ|σωληναρι|κουλουρ|βεργ|κουβαδ|τσουβαλ|σακ|πακετ|παλετ|φυλλ|δοχει|κομματ|τεμαχ|ζευγ|καροτσ|φορτηγ|δρομολογ)/;      // πώς μετριέται, όχι εξάρτημα
const DESCRIPTIVE = /^(λευκ|ασπρ|μαυρ|γκρι|μπεζ|διπλ|μον(οσ|η|ο|ου|ησ)$|απλ|μικρ(οσ|η|ο|ου|ησ|α|εσ|οι|ουσ|ων)$|μεγαλ|χαμηλ|ψηλ|ανοξειδωτ|λαστιχεν|πλαστικ|μεταλλικ|χρωμε|ορειχαλκιν|επιτοιχ|επιδαπεδ|εντοιχ|χωνευτ|εξωτερικ|εσωτερικ|καινουρ|νεο|νεα|παλι|παλαι|κρεμαστ|αναμικτ|αναμεικτ|ηλεκτρικ|ηλιακ|γωνιακ|κεντρικ|υπαρχ|ιδι|χαλασμεν|σπασμεν|τρυπι|στρογγυλ|ορθογωνι|πορσελαν|ακρυλικ|γυαλιν)/;
const PART = /^(καλυμμ|καπακ|καθισμ|λαστιχ|βασ(η|εισ|ησ|εων)$|στηριξ|στηριγμ|ανοδι|ραβδ|μονωσ|εξαερ|κλειδ|πομολ|χερουλ|μεντεσ|κασ(α|εσ|ασ)$|πλαισι|κουμπ|πλακετ|ροζετ|φυσιγγ|κεφαλ|σιτ(α|εσ|ασ)$|φιλτρ|κουρτιν|τηλεφων|ποδ(ι|ια|ιου|αρικ)|κολ[οω]ν|παγκ|καθρεφτ|κουτ|βαλβιδ|κλαπετ|πηνι|ακροφυσι|ρουμπιν|εξαρτημ|ανταλλακτικ|σετ$|κιτ$|σημει|παροχ|γραμμ|αποχετευσ|καναλ|σχαρ|βραχιον|διακοπτ|χρονοδιακοπτ|φετ|στοιχει|αντλι|λεβητ|καυστηρ|δοχει|διαρρο|βλαβ|ζημι|υδραυλικα$)/;
const NOT_NOUN = /(ουμε|ουν|ουνε|εται|ονται|ησω|αζω|ιζω)$|^(εχει|εχω|βαζει|ειχα|ειχε|εβαλα|βαλαμε|πηρα|εφερα|εκανα|μπαινει|μπηκε|πανω|κατω|μεσα|εξω|διπλα|πισω|μπροστα|πρωτα|καθε|περιπου|μονο)$/;
// Μικρά υλικά: δίπλα σε συσκευή που μπορεί να είναι σε γενική («σπιράλ θερμοσίφωνα»), είναι δικά της.
const SMALL = new Set(['gasket', 'hose', 'coupling', 'cable', 'valve', 'fuse', 'socket', 'screw', 'wall-plug', 'ballvalve', 'siphon', 'end-cap', 'nipple', 'sleeve', 'reducer', 'half-union', 'tee', 'elbow',
  'check-valve', 'relief-valve', 'waste-valve', 'heater-element', 'heater-thermostat', 'float', 'flush', 'silicone', 'ptfe-tape', 'hemp', 'pipe-clamp']);
const DEVICE = new Set(['basin', 'sink', 'heater', 'radiator', 'panel', 'manifold', 'circulator', 'pipe', 'showerask']), ELECTRIC = new Set(['cable', 'fuse', 'socket']);
/** Βγάζει νόημα «το μικρό του μεγάλου»; «καλώδιο θερμοσίφωνα», «σιφόνι νιπτήρα» ναι· «καλώδιο νιπτήρα», «σιφόνι πίνακα» είναι δύο είδη. */
const partOfDevice = (small, big) => ELECTRIC.has(small) ? /^(heater|panel|circulator)$/.test(big) : big !== 'panel' || /^(screw|wall-plug)$/.test(small);
const isKnown = memo(w => CATALOG.some(c => PH.get(c).kw.some(([a, b]) => !b && sound(w).startsWith(a))));
const nounish = w => /\p{L}{3,}/u.test(w) && !isLatin(w) && isContent(w) && !DOES.test(w) && !PACKS.test(w) && !TALK.has(w) && !MORE.has(w) && !NOT_NOUN.test(w) && !hasAny([w], ROOM_WORDS);
/** Επίθετο του είδους που ακολουθεί; Σε γενική συμφωνεί κι αυτό («ιταλικής λεκάνης»)· «στήριξης λεκάνης» είναι ουσιαστικό. */
const describes = (w, c) => !PART.test(w) && (DESCRIPTIVE.test(w) || (c === 'gen' ? /(ικ|μεν|ερ)(ησ|ου|ων)$|ιν(ησ|ου)$/ : /([^τ]ικ|μεν)(οσ|η|ο|ουσ|οι|εσ|α)$|[^ζπτ]ιν(οσ|η|ο|ουσ|οι|εσ)$/).test(w));

const sizeWord = w => !!ariOf(w) || !!SIZE_UNIT[w] || /^(μισησ?$|ιντσ|τεταρτ)/.test(w);
/** Ειπώθηκαν μετά το είδος i τα δικά του μέτρα; «τρεις διακόπτες σωλήνα δεκαεξάρι δέκα μέτρα» ναι, «δύο γωνίες σωλήνα πέντε μέτρα καλώδιο» όχι. */
function measured(t, items, i){
  for(let k = i + 1; k < t.length && !items[k]; k++){
    const a = numAt(t, k); if(!a || unitOf(t[a.end + 1] || '') !== items[i].unit) continue;
    const x = items.findIndex((it, j) => j > a.end + 1 && it); return x < 0 || items[x].unit !== items[i].unit || !t.slice(a.end + 2, x).every(w => describes(w, '') || sizeWord(w));
  }
  return false;
}
const WHERE = /^(κατω|πανω|πισω|μπροστα|μεσα|διπλα|κοντα|εξω)$/;
/** Τίνος είναι το είδος στη θέση i: {head, link}, η λέξη που προσδιορίζει. null όταν το είδος αγοράζεται. */
function headOf(t, items, i){
  const c = caseOf(t, i), it = items[i]; let k = i - 1, link = '', between = false;
  for(; k >= 0; k--){
    if(/^(το|τη|την|τον|τα|τισ|τουσ|του|τησ|των)$/.test(t[k])) continue;
    if(t[k] === 'απο' && WHERE.test(t[k - 1] || '')){ link = 'στο'; k--; continue; }      // «φίλτρο κάτω από τον νεροχύτη»
    if(link && WHERE.test(t[k])) continue;
    if(/^(για|στο|στη|στην|στον|στα|στισ|στουσ)$/.test(t[k])){ link = t[k]; continue; }
    if(!link && toNumber(t[k]) != null && /^(για|στισ|στουσ|στα)$/.test(t[k - 1] || '')) continue;      // «φλάντζες για δύο λεκάνες»
    if(items[k] || !(describes(t[k], c) || sizeWord(t[k]))) break;      // «δεκαεξάρι σωλήνα», «μισής ίντσας διακόπτη»: το μέγεθος, όχι εξάρτημά του
  }
  // «μπαταρία νιπτήρα σιφονιού»: ο νιπτήρας ανήκει ήδη στη μπαταρία, δεν είναι δικό του ουσιαστικό.
  if(k > 0 && !items[k] && isKnown(t[k])){ let j = k - 1; while(j > 0 && QUALIFIER_LINK.has(t[j])) j--; if(items[j]) k = j; }
  if(t[k] === 'αντι') return {head: -1, link};      // «μπαταρία αντί για βρύση»
  if(k > 0 && !items[k] && !items[k - 1] && c !== 'gen' && caseOf(t, k) === 'gen' && PART.test(t[k - 1])) k--;      // «ράβδος μαγνησίου θερμοσίφωνα»
  // «σποτ λεντ στην ψευδοροφή», «σωλήνα αποχέτευσης νιπτήρα»: η λέξη ανάμεσα περιγράφει το είδος που ήρθε πριν.
  if(k > 0 && !items[k] && nounish(t[k]) && (link || caseOf(t, k) === 'gen')){ let j = k - 1; while(j > 0 && !items[j] && describes(t[j], '')) j--; if(items[j] && items[j] !== it){ k = j; between = true; } }
  if(/^στ/.test(link) && (k < 0 || !(items[k] || nounish(t[k])))) return t.some((w, j) => j !== i && (items[j] ? items[j] !== it && !/^στ/.test(t[j - 1] || '') : nounish(w) && !DESCRIPTIVE.test(w))) ? {head: -1, link} : null;      // «στον πίνακα έξι ασφάλειες»
  if(k < 0) return null;
  const w = t[k], H = items[k];
  if(H){
    if(H === it || H.includes?.includes(it.id)) return null;
    if(link) return {head: k, link};
    if(it.unit !== H.unit && it.unit !== 'τεμ.' && measured(t, items, i)) return null;
    // «αλλαγή λεκάνης μπαταρίας»: λίστα σε γενική, και τα δύο αγοράζονται. «αλλαγή φλάντζας λεκάνης»: μόνο η φλάντζα.
    const listed = caseOf(t, k) === 'gen' || (caseOf(t, k) === 'maybe' && t.slice(0, k).some(x => DOES.test(x)));
    if(c === 'gen') return !listed || SMALL.has(H.id) || /^τουαλετ/.test(t[i]) || (H.id === 'tank' && it.id === 'wc') ? {head: k, link} : null;
    // «αντίσταση ογδοντάρη θερμοσίφωνα»: όσα λίτρα κι αν πει. «Σπιράλ σαραντάρι θερμοσίφωνα»: το 40 είναι του σπιράλ. «Σιφόνι πενηντάρη νιπτήρα»: έχει δικό του μέγεθος, αγοράζεται.
    const only = it.id === 'heater' && /^(heater-element|heater-thermostat|relief-valve)$/.test(H.id), near = t.slice(k + 1, i).every((w, j) => only && w === 'ασφαλειασ' || ariOf(w) && (only || !nextsSize(t, {at: k + 1 + j, kind: 'ari', v: [ariOf(w)]}, k, i, H, it)));
    if(c !== 'maybe' || !DEVICE.has(it.id) || (SMALL.has(H.id) && !partOfDevice(H.id, it.id)) || !(between || (near && (SMALL.has(H.id) || (H.id === 'pipe' && it.id === 'radiator'))))) return null;
    const a = numAt(t, i + 1);      // «σπιράλ θερμοσίφωνα 80 λίτρα»: έχει δικό του μέγεθος, άρα αγοράζεται
    return a && (SIZE_UNIT[t[a.end + 1]] || unitOf(t[a.end + 1] || '') === it.unit && it.unit !== H.unit) ? null : {head: k, link};
  }
  if(!(nounish(w) || PART.test(w)) || (HAUL.test(w) && it.id === 'debris') || norm(it.name).includes(w.slice(0, Math.max(4, w.length - 2)))) return null;      // «φυσίγγιο σιλικόνης», «σώμα καλοριφέρ»
  const noun = PART.test(w) || /([σξψ]η|μα|ματα|οσ|ησ|ασ)$/.test(w) || (!FIXED.test(t[i]) && /(α|η|ι|εσ|οι)$/.test(w));
  return link || c === 'gen' || (c === 'maybe' && noun) || (c === 'fem' && k === i - 1 && /^(καλυμμ|καπακ|καθισμ)/.test(w)) ? {head: k, link} : null;
}
/** Οι λέξεις h και h+1 είναι ένα είδος («κεντρικός διακόπτης»). */
const isPair = (t, h) => PAIRS.some(([a, b]) => sound(t[h]).startsWith(a) && sound(t[h + 1] || '').startsWith(b));
/** Άλλο προϊόν από του καταλόγου όταν ακολουθεί αυτό (notOf): «διακόπτης καλοριφέρ», «πόρτα ντουζιέρας». → η θέση του, ή -1. */
function otherThan(t, items, h){
  if(!items[h]?.notOf || (/^γωνια/.test(t[h - 1] || '') && /^(για|θερμοσιφ|μποιλερ)/.test(t[h + 1] || '') && !t.slice(h + 1).some(w => /^(καλοριφ|σωμα)/.test(w)))) return -1;      // «γωνιακός διακόπτης θερμοσίφωνα»: του νερού, τον έχουμε
  for(let k = h + 1, link = false; k < t.length; k++){
    if(/^(το|τη|την|τον|του|τησ|των)$/.test(t[k])) continue;
    if(t[k] === 'για'){ link = true; continue; }
    if(k === h + 1 && isPair(t, h)) continue;
    if(items[h].notOf.some(w => phon(t[k]).startsWith(phon(w)))) return link || /gen|maybe/.test(caseOf(t, k)) ? k : -1;
    if(!describes(t[k], caseOf(t, k)) || items[k]) return -1;
  }
  return -1;
}
const isMoney = (t, k) => EURO.test(t[k] || '') || MONEY.test(t[k] || '');
const ofPrice = (t, k) => /^(το|τη|την|τον|η|ο|ανα|καθε)$/.test(t[k - 1] || '') && isMoney(t, k - 2);      // «12 ευρώ το ένα»: δεν είναι πόσα
/** Λίστα με την ποσότητα ΜΕΤΑ («κάλυμμα λεκάνης δύο διακόπτες τρεις»): κανένας αριθμός πριν από το πρώτο είδος, και ένας μετά το τελευταίο. */
function countsAfter(t, items, h, i, at){
  const some = items.findIndex(Boolean), first = some < 0 ? h : Math.min(h, some), last = Math.max(i, items.findLastIndex(Boolean)), number = k => { const a = at.has(k) || ofPrice(t, k) ? null : numAt(t, k); return a && !isMoney(t, a.end + 1); };
  return !t.some((_, k) => k < first && number(k)) && t.some((_, k) => k > last && number(k));
}
/** Από πού ως πού φτάνει η φράση με κεφαλή το h και τελευταία λέξη το i: με την ποσότητα και την τιμή της, όχι με όσα ανήκουν στα διπλανά είδη. */
function phraseAround(t, items, h, i, at = new Set()){
  const next = items.findIndex((it, k) => k > i && it), postfix = countsAfter(t, items, h, i, at);
  let from = h, to = i, counted = false;
  for(let k = h - 1; k >= 0; k--){
    if(items[k] && items[k] === items[h] && k === h - 1){ from = k; continue; }      // «έξι γωνιακούς διακόπτες καλοριφέρ»
    if(items[k] || isMoney(t, k) || ofPrice(t, k) || SIZE_UNIT[t[k]]){ for(from = h; from - 1 > k && PART.test(t[from - 1]); ) from--; break; }
    if(/^(με|μαζι|συν|και|για)$/.test(t[k])) break;
    const last = unitOf(t[k]) && toNumber(t[k - 1] || '') != null ? k - 1 : toNumber(t[k]) != null ? k : -1;
    if(last >= 0){ if(!(postfix && items.slice(0, last).some(Boolean))){ from = numStart(t, last); counted = true; } break; }
    from = k;
    if(NEG.has(t[k])) break;
  }
  for(let k = i + 1; k < t.length && !items[k] && !/^εργασι/.test(t[k]); k++){
    if(at.has(k)){ to = k; continue; }
    if(next >= 0 && PART.test(t[k])) break;      // «κάλυμμα λεκάνης εξαεριστικό καλοριφέρ»
    const a = numAt(t, k, {money: true}), unit = a && unitOf(t[a.end + 1] || '');
    if(MONEY.test(t[k])) { to = k; continue; }
    if(a && EURO.test(t[a.end + 1] || '')){ to = k = a.end + 1; continue; }
    if(next < 0){ to = k; continue; }
    // «κάλυμμα λεκάνης δύο σιφόνια»: των σιφονιών. Δικός του μόνο σε λίστα με την ποσότητα μετά, ή με μονάδα που δεν είναι του επόμενου («μπάζα δέκα σακιά πέντε μέτρα σωλήνα»).
    if(a && (counted || !(postfix || (unit && unit !== items[next].unit)))) break;
    if(a){ to = k = unit ? a.end + 1 : a.end; counted = true; continue; }
    if(/^(με|μαζι|συν)$/.test(t[k]) || DOES.test(t[k]) || t.slice(k, next).every(w => describes(w, ''))) break;
    to = k;
  }
  return [from, to];
}
const BULK = /^(κουβαδ|κυβικ|φορτηγ|καροτσ|δρομολογ|παλετ|κιβωτι|πακετ|κουτ)/;
/** Μονάδα που δεν είναι του καταλόγου: «μπάζα δέκα σακιά» (ο κατάλογος έχει κάδους) χρέωνε δέκα κάδους. Μένει όπως ειπώθηκε και ζητά τιμή. Κιλά που βγάζουν ακέραια
 *  σακιά («κόλλα 50 κιλά») γίνονται σακιά ({bags}). Μέτρα σε πλακάκι: τετραγωνικά, όπως πριν. */
function otherUnit(t, items, at){
  const last = items.findLastIndex(Boolean), postfix = !numAt(t, 0) && t.some((_, k) => k > last && !at.has(k) && numAt(t, k));
  for(let k = 0; k < t.length; k++){
    const a = at.has(k) ? null : numAt(t, k); if(!a) continue;
    const word = t[a.end + 1] || '', u = unitOf(word), b = items.findIndex((it, j) => it && j > a.end), p = items.findLastIndex((it, j) => it && j < k);
    const next = b >= 0 && t.slice(a.end + 2, b).every(w => describes(w, '') || w === 'απο') ? b : -1, prev = p >= 0 && !t.slice(p + 1, k).some((_, j) => !at.has(p + 1 + j) && numAt(t, p + 1 + j)) ? p : -1;
    const fits = i => i >= 0 && (u === items[i].unit || items[i].unit === 'κατ.' || (u === 'τ.μ.' && items[i].options?.some(o => o.sec === a.n)) || (u === 'μ.' && items[i].unit !== 'σακί' && items[i].unit !== 'κάδος') || (items[i].unit === 'τεμ.' && /^(τ\.μ\.|ζεύγος)$/.test(u)));
    const packed = i => i >= 0 && (/^(σακί|κάδος)$/.test(items[i].unit) || /^(screw|wall-plug)$/.test(items[i].id));
    const i = postfix && prev >= 0 ? prev : next >= 0 && !(packed(prev) && !packed(next)) ? next : prev;      // «μπάζα δέκα σακιά λεκάνη»: των μπάζων
    if(i >= 0 && (u ? !fits(next) && !fits(prev) : BULK.test(word) && packed(i))){
      const pack = u === 'kg' && items[i].unit === 'σακί' ? items[i].per?.pack : 0;
      if(pack && a.n % pack === 0) return {from: k, to: a.end + 1, bags: [String(a.n / pack), 'σακιά']};
      const [from, to] = phraseAround(t, items, i, i, at); return [Math.min(from, k), Math.max(to, a.end + 1)];
    }
    k = a.end;
  }
  return null;
}
const FEATURE = /^(τεταρτ|παροχ|αναχωρησ|κυκλωμα|θεσεισ|σειρ|τρυπ|οπεσ|χρον|συρταρ|χερ|ταχυτητ|φασ|πλευρ|φορεσ|φορα$|μεροκαμ|δωματ|οροφ|σημει|γουρν|ραφι|φυλλ|ματια|ανθρωπ|ατομ|τεχνιτ|μαστορ|εργατ|σταδ|αποχρωσ|χρωματ|βηματ|σκαλ)/;
/** «λεκάνη δύο ροζέτες»: δύο ροζέτες (εκτός καταλόγου), όχι δύο λεκάνες. */
function otherCount(t, items, at){
  for(let k = 1; k < t.length; k++){
    const a = at.has(k) || items[k] ? null : numAt(t, k); if(!a) continue;
    const p = items.findLastIndex((it, j) => it && j < k), q = items.findLastIndex((it, j) => it && j < p && it !== items[p]), bare = p >= 0 && !t.slice(0, k).some((_, j) => j > q && ((!at.has(j) && numAt(t, j)) || (j > p && ariOf(t[j]))));
    const its = j => bare && at.has(j) && !!ariOf(t[j]) && (ariAgrees(t[j], t[p]) || takesSize(items[p], {at: j, kind: 'ari', v: [ariOf(t[j])]}));      // «γωνίες δύο δεκαεξάρες»: δύο γωνίες, όχι άλλο προϊόν
    let w = a.end + 1; while(w < t.length && !items[w] && (its(w) || describes(t[w], ''))) w++;
    if(p >= 0 && items[p].unit === 'τεμ.' && Number.isInteger(a.n) && a.n > 1 && t[w] && !items[w] && !items[w + 1] && nounish(t[w]) && /(εσ|α|οι|ουσ)$/.test(t[w]) && !FEATURE.test(t[w]) && !norm(items[p].name).includes(t[w].slice(0, 4))) return phraseAround(t, items, w, w, at);
    k = a.end;
  }
  return null;
}
const PLACE = /^(σπιτ|διαμερισμ|δωματι|οροφ|τοιχ|κτιρι|κτηρι|πολυκατοικ|μαγαζ|γραφει|αυλ|ταρατσ|υπογει|πελατ|χωρ|δουλει)/;
/** «Μπιντέ με δύο σπιράλ», «κλιματιστικό με 4 μέτρα χαλκοσωλήνα»: ό,τι είναι πριν από το «με» δεν το έχει ο κατάλογος, και χανόταν. */
function unknownHost(t, items){
  const m = t.indexOf('με'), head = t.slice(0, Math.max(0, m)).filter(w => toNumber(w) == null && !STOP.has(w) && !ASK_WORDS.has(w) && !FILLER.has(w));
  if(!head.length || head.length > 3 || !items.some((it, k) => it && k > m) || items.slice(0, m).some(Boolean) || head.some(w => !nounish(w) || PLACE.test(w) || SERVICE.test(w) || TEAR.test(w) || FITS.test(w))) return null;
  return [0, m - 1];
}
/** Κόβει τη φράση ώστε ό,τι δεν υπάρχει στον κατάλογο να μείνει μόνο του: «μία λεκάνη με | κάλυμμα λεκάνης | δύο σπιράλ» → [{seg}, {seg, out: true}, {seg}]. */
function splitOut(seg){
  const raw = seg.trim().split(/\s+/), t = cleanTokens(seg.trim());
  if(!t[0] || workAt(t)) return [{seg}];
  const items = t.map((_, k) => findItem(t, k)), at = attributes(t, k => (items.slice(0, k).findLast(Boolean) ?? items.slice(k + 1).find(Boolean))?.inch, items.some(c => c?.id === 'manifold')).at;
  let cut = null;
  for(let i = 0; i < t.length && !cut; i++){
    if(!items[i] || at.has(i)) continue;
    const other = otherThan(t, items, i); if(other >= 0){ items[other] = undefined; cut = phraseAround(t, items, i, other, at); break; }
    const own = headOf(t, items, i);
    if(own){ if(own.head >= 0 && !items[own.head] && !/^στ(ο|η|ην|ον|α|ισ|ουσ)$/.test(t[own.head - 1] || '')) cut = phraseAround(t, items, own.head, i, at); continue; }      // «ντουζιέρα στη θέση της μπανιέρας»: τόπος, όχι προϊόν
    // Ηλιακός, ή καλοριφέρ με διαστάσεις: δεν υπάρχουν στον κατάλογο (έχει έναν ηλεκτρικό θερμοσίφωνα και μία τιμή για κάθε καλοριφέρ).
    const next = items.findIndex((it, k) => k > i && it), prev = items.findLastIndex((it, k) => k < i && it), here = k => k > prev && (next < 0 || k < next);
    if((items[i].id === 'heater' && t.some((w, k) => here(k) && (/^ηλιακ/.test(w) || (/^ενεργει/.test(w) && /^(διπλ|τριπλ)/.test(t[k - 1] || '')))))
      || (items[i].id === 'radiator' && t.some((w, k) => here(k) && (PANEL.test(w) || (k > i && at.has(k)))))) cut = phraseAround(t, items, i, i, at);
  }
  cut ??= otherUnit(t, items, at) ?? otherCount(t, items, at) ?? unknownHost(t, items);
  if(!cut) return [{seg}];
  if(cut.bags){ raw.splice(cut.from, cut.to + 1 - cut.from, ...cut.bags); return splitOut(raw.join(' ')); }
  const [from, to] = cut, side = (a, b, re) => { let x = raw.slice(a, b), y = t.slice(a, b); while(y.length && re.test(y.at(-1))){ x.pop(); y.pop(); } while(y.length && /^(με|μαζι|συν|και)$/.test(y[0])){ x.shift(); y.shift(); } return x.join(' '); };
  return [...splitOut(side(0, from, /^(με|μαζι|συν|και)$/)), {seg: raw.slice(from, to + 1).join(' '), out: true}, ...splitOut(side(to + 1, raw.length, /^(με|μαζι|συν|και)$/))].filter(x => x.seg);
}

// ── Παύση ──
// Η φωνή βάζει τελεία ή κόμμα όπου σταματά ο τεχνικός: «Ένας πίνακας. 36.», «Θερμοσίφωνας. 120 λίτρα.», «Ξεβούλωμα λεκάνης. 80 ευρώ.» Ο αριθμός ήταν
// μόνος του, χανόταν σιωπηλά, και έμπαινε το συνηθισμένο μέγεθος. Ό,τι δεν στέκεται μόνο του ενώνεται με αυτό που αφορά. Διορθώσεις («…, όχι, δώδεκα»)
// τις χειρίζεται ήδη το parse: δεν τις αγγίζουμε.
// Φράση που τελειώνει έτσι δεν έχει τελειώσει: «σωλήνα φι. Είκοσι.», «θερμοσίφωνας με. Δύο σπιράλ.», «εκατόν. Είκοσι τετραγωνικά.»
const OPEN = /^(φι|φη|fi|φ|διαμετρ(οσ|ου|ο)|των|με|για|στο|στη|στην|στον|σε|ανα|καθε|επι|απο|προσ|εωσ|εκατον)$/;
const isPaid = w => EURO.test(w || '') || MONEY.test(w || '');
const justWork = t => t.includes('εργασια') && t.every(w => /^(η|την|για|εργασια)$/.test(w));
/** Η θέση του είδους με το οποίο αρχίζει η φράση («διακόπτες», «γωνιακοί διακόπτες»)· αλλιώς -1. */
const firstItem = t => { const k = t.findIndex((_, j) => findItem(t, j)); return k >= 0 && t.slice(0, k).every(w => describes(w, '') || PACKS.test(w)) ? k : -1; };
/** Η φράση αρχίζει με είδος που δεν έχει δικό του αριθμό: «διακόπτες», «διακόπτες τρία σιφόνια». Όχι «διακόπτες τρεις». */
function uncounted(t){
  const k = firstItem(t); if(k < 0) return false;
  const at = attributes(t, () => false, findItem(t, k).id === 'manifold').at; for(const m of moneyIn(t)) for(let x = m.from; x <= (perUnit(t, m.to + 1)?.end ?? m.to); x++) at.add(x);
  const j = t.findIndex((_, x) => x > k && !at.has(x) && numAt(t, x)); if(j < 0) return true;
  const end = numAt(t, j).end, of = unitOf(t[end + 1] || '') ? end + 2 : end + 1;
  return of < t.length && !!findItem(t, of) && findItem(t, of) !== findItem(t, k);
}
/** Το είδος έχει τύπους ή όνομα με τέτοιο μέγεθος. */
const takesSize = (item, d) => item.options ? usesSize(item.options, d) : item.sizeInName ? d.kind === 'dim' : !!item.inch && (/^(inch|diameter)$/.test(d.kind) || (d.kind === 'ari' && d.v[0] >= 10));
/** Τι δεν στέκεται μόνο του στη φράση t και ανήκει στην προηγούμενη p. {join}: όλη («Σωλήνα δέκα μέτρα. Φι 20.», «Συλλέκτης. Πέντε παροχών.», «Νεροχύτης. Διπλός.»,
 *  «Κάλυμμα. Για λεκάνη.»). {head}: οι πρώτες λέξεις («Θερμοσίφωνας. Εκατό λίτρα με δύο σπιράλ.»). {noun}: εννοείται το είδος της p («…και ένας 100 λίτρα»). */
function leansOn(p, t){
  const had = p.map((_, k) => findItem(p, k)), k = had.findLastIndex(Boolean), item = had[k], of = t.findIndex((_, j) => findItem(t, j));
  if(!p.some(isContent)) return {};
  if(of >= 0 && /^(για|στο|στη|στην|στον)$/.test(t[0]) && t.every((w, j) => j === of || STOP.has(w) || toNumber(w) != null)) return {join: true};
  if(t.length <= 2 && isContent(p.at(-1)) && t.every(w => DESCRIPTIVE.test(w) && !/κα$/.test(w))) return {join: true};
  const all = attributes([...p, ...t], () => !!item?.inch, item?.id === 'manifold'), isSize = j => all.at.has(p.length + j), sizes = to => all.sizes.filter(d => d.at >= p.length && d.at < p.length + to);
  const sized = [...all.at].some(j => j < p.length), counted = p.some((_, j) => !all.at.has(j) && numAt(p, j)), fits = to => !!item && (sizes(to).length ? sizes(to).every(d => takesSize(item, d)) : item.id === 'radiator');
  if(of >= 0){
    let e = 0; while(e < of && isSize(e)) e++;
    if(e && (sized || !fits(e) || (e === of && sizes(e).some(d => takesSize(findItem(t, of), d))))) return {};
    const a = item && !counted ? numAt(t, e) : null;
    if(a && a.end + 1 < of && unitOf(t[a.end + 1]) === item.unit && item.unit !== 'τεμ.' && findItem(t, of).unit !== item.unit) e = a.end + 2;
    return e ? {head: e} : {};
  }
  const left = t.filter((w, j) => !isSize(j) && !FILLER.has(w));
  if(!t.some((_, j) => isSize(j))) return {};
  if(!left.length) return !sized && (fits(t.length) || !item) ? {join: true} : {};
  if(!fits(t.length) || new Set(had.filter(Boolean)).size > 1 || !left.some((_, j) => numAt(left, j)) || !left.every(w => toNumber(w) != null || unitOf(w) || STOP.has(w))) return {};
  if(!sized && !counted) return {join: true};
  let from = k; while(from > 0 && describes(p[from - 1], '')) from--;
  return {noun: p.filter((w, j) => j >= from && !all.at.has(j) && (had[j] || isContent(w)) && !DOES.test(w)).join(' ')};
}
function joinPauses(segs){
  const out = [], list = segs.map(s => (s || '').trim()).filter(Boolean), words = s => cleanTokens(s || '').filter(Boolean);
  const glue = (a, b) => a.replace(/[.,;:!?]+$/, '') + ' ' + (/^[^\s](\s|\p{Ll})/u.test(b) && !isContent(words(b)[0]) ? b[0].toLowerCase() + b.slice(1) : b);
  const plain = t => t.every(w => !CORR.has(w) && !NEG.has(w)), number = (t, k) => numAt(t, k, {money: true});
  for(let i = 0; i < list.length; i++){
    const t = words(list[i]), prev = out.at(-1), p = words(prev), next = words(list[i + 1]), last = p.at(-1) || '';
    if(t.length === 1 && /^προμηθ/.test(t[0]) && DOES.test(next[0] || '')) continue;      // «προμήθεια και τοποθέτηση λεκάνης»: μία δουλειά, μία γραμμή
    const a = number(t, 0), rest = a ? t.slice(a.end + 1) : [], join = () => { out[out.length - 1] = glue(prev, list[i]); }, toNext = () => { list[i + 1] = glue(list[i], list[i + 1]); };
    // «Εργασία 15 ευρώ. Η μία.», «Εργασία 100 ευρώ, με ΦΠΑ»: αλλάζει το ποσό που μόλις ειπώθηκε.
    if(isPaid(last) && (perUnit(t, 0)?.end === t.length - 1 || (t.length === 2 && VAT.test(t[1])))){ join(); continue; }
    if(t.length && plain(t) && plain(p)){
      const had = p.map((_, k) => findItem(p, k)), k = had.findLastIndex(Boolean), item = had[k], own = t.map((_, j) => findItem(t, j)), some = own.some(Boolean), n = toNumber(last);
      if(OPEN.test(last) || (/^(το|τη|την|τον|η|ο)$/.test(last) && (isPaid(p.at(-2)) || OPEN.test(p.at(-2) || '')))){ join(); continue; }
      if(n != null && number(t, 1) == null && (unitOf(t[0]) || SIZE_UNIT[t[0]] || EURO.test(t[0]) || OUTLETS.test(t[0]))){ join(); continue; }      // «Δέκα. Μέτρα σωλήνα.», «Εργασία εκατό. Ευρώ.»
      // «Σιφόνι δύο. Διακόπτες.», «Θερμοσίφωνας με δύο. Σπιράλ.»: ο αριθμός είναι του επόμενου. Όχι στο «Διακόπτες δύο. Σιφόνι.» και στο «Πίνακας 24. Ασφάλειες.»
      if(n != null && item && uncounted(t)){
        const from = numStart(p, p.length - 1), first = t[firstItem(t)], one = !isPlural(p[k]) && !FIXED.test(p[k]), size = from === k + 1 && one && sizeAfter(item, p[k], numAt(p, from).n, true);
        if(/^(με|για|στα|στισ|στουσ)$/.test(p[from - 1]) || (!size && n > 1 && (isPlural(first) || FIXED.test(first)) && (one || toNumber(p[k - 1] || '') != null))){ join(); continue; }
      }
      // «Στον πίνακα. Έξι ασφάλειες.», «Ντουζιέρα. Με πόρτα.»: μία φράση, για να μη χρεωθεί ο πίνακας ή μια πόρτα δωματίου.
      if(some && ((/^στ(ο|η|ην|ον)$/.test(p[k - 1] || '') && p.every((w, j) => j === k || STOP.has(w) || ASK_WORDS.has(w) || FILLER.has(w))) || (t[0] === 'με' && p.some(isContent) && !isTitle(prev)))){ join(); continue; }
      const money = MONEY.test(t[0]) ? t.slice(1) : a && EURO.test(rest[0] || '') ? rest.slice(1) : null, later = words(list[i + 2]);
      if(money && !money.length && justWork(next) && !sumAt(later, 0) && !sumAt(later, 1)){ toNext(); continue; }      // «Λεκάνη. Εκατό ευρώ. Εργασία.»
      if(justWork(p) && !some && (onlyLabor(t.filter(w => w !== 'απο')) || (a && !rest.length && !(next.length && findItem(next, 0))))){ join(); continue; }      // «Εργασία. Ογδόντα.», «Εργασία. 40 με 50 ευρώ.»
      if(money && money.every(w => /^(με|χωρισ|συν|φπα|το|η|την|ο|ενα|μια|ενασ|καθε|μετρο|κομματι|τεμαχιο|ολα|ολεσ|μαζι)$/.test(w)) && (workAt(p) || item || p.some(isContent)) && !p.some(isPaid)){ join(); continue; }
      const said = p.some((_, j) => number(p, j));
      if(a && (!rest.length || (rest.length === 1 && SIZE_UNIT[rest[0]]))){
        const sized = attributes(p).sizes.length > 0;
        if(item && !sized && (rest.length || sizeAfter(item, p[k], a.n, true, said))){ join(); continue; }
        if(item && !said && !rest.length && item.unit === 'τεμ.'){ join(); continue; }      // «Πρίζες. 5.» Όχι σε μέτρα: εκεί ρωτάμε
      }
      // «Σωλήνας. 10 μέτρα. Φι 20.», «Μπάζα. Δέκα σακιά.»: πόσα από αυτό.
      const measure = a && rest.length === 1 ? unitOf(rest[0]) : null;
      if(measure && item && !said && (item.unit === measure || (/^(σακί|κάδος)$/.test(item.unit) && /^(σακί|kg)$/.test(measure)))){ join(); continue; }
      if(a && uncounted(next) && (!rest.length || (measure && (!item || said || findItem(next, firstItem(next)).unit === measure)))){ toNext(); continue; }      // «Δύο. Πρίζες.», «Δέκα μέτρα. Σωλήνα φι 20.»
      if(measure && item?.unit === 'τεμ.' && !said){ join(); continue; }      // «Μπανιέρα. Ενάμισι μέτρο.», «Σιλικόνη. Δύο κουτιά.»: χανόταν σιωπηλά
      if(a && !rest.length && item?.unit === 'τεμ.' && !p.some((_, j) => j > k && number(p, j))){ join(); continue; }      // «Πρίζες πέντε διακόπτες. Τρεις.»
      // «Διακόπτες. Δύο σιφόνι.»: δύο διακόπτες. Ο ενικός που ακολουθεί δεν παίρνει τον αριθμό.
      if(a?.n > 1 && item?.unit === 'τεμ.' && !said && k === p.length - 1 && (isPlural(p[k]) || FIXED.test(p[k])) && firstItem(rest) === 0 && !isPlural(rest[0]) && !FIXED.test(rest[0])){ join(); continue; }
      // Γενική: «Ανεμιστήρας. Οροφής.», «Ξεβούλωμα. Λεκάνης.», «Φλάντζα. Λεκάνης δύο σπιράλ.» Οι αρσενικές ονομαστικές («διακόπτης», «πίνακας») είναι νέο είδος.
      const work = SERVICE.test(last) || TEAR.test(last), whose = caseOf(t, 0) === 'gen' && (own[0] || hasAny([t[0]], ROOM_WORDS));
      if(!a && isContent(last) && (whose || (t.length === 1 && isContent(t[0]) && !MASC.test(t[0]) && (work ? /(ησ|ασ|ου|ων)$/.test(t[0]) || MASC_GEN.test(t[0]) : /([^τ]ησ|ου|ων)$/.test(t[0]))))){ join(); continue; }
      const {join: whole, head, noun} = p.length ? leansOn(p, t) : {};
      if(whole){ join(); continue; }
      if(head){ const raw = list[i].split(/\s+/).filter(w => words(w)[0]); out[out.length - 1] = glue(prev, raw.slice(0, head).join(' ')); list[i] = raw.slice(head).join(' '); }
      if(noun) list[i] += ' ' + noun;
    }
    out.push(list[i]);
  }
  return out;
}

// ── Τιμή που ειπώθηκε: «μπαταρία νιπτήρα 60 ευρώ», «λεκάνη 200€» ──
const NOT_PRICE = /^(εκπτωσ|προκαταβολ|καπαρο|εναντι|εργασ|εργατικ|τοποθετ|εγκαταστ|μεταφορ|εωσ|μεχρι|πανω|κατω|αντι|δωρο|συνολ|υλικα$|υλικων$|κοστοσ|κοστιζ|κερδοσ|φορο)/;
/** Τα ποσά σε ευρώ μιας φράσης: [{from, to, cents}] (θέσεις λέξεων). Ποσό που δεν διαβάζεται: cents null. */
function moneyIn(t){
  const out = [];
  for(let i = 0; i < t.length; i++){
    const last = MONEY.test(t[i]) ? i : EURO.test(t[i]) && i > 0 && (/^\d[\d.,]*$/.test(t[i - 1]) || isWordNumber(t[i - 1])) ? i - 1 : -1;
    if(last < 0) continue;
    const from = numStart(t, last), a = laborAmount(t.slice(from, i + 1));
    out.push({from, to: i, cents: a?.cents ?? null});
  }
  return out;
}
/** Για το ένα ή για όλα; 'unit' («η μία», «το μέτρο»), 'total' («όλα μαζί»), '' αν δεν ειπώθηκε. after: οι λέξεις μετά το ποσό. */
function perWhat(after){
  const w = after.slice(0, 3).join(' ');
  return perUnit(after, 0) || /^((το|τη|την|η|ο|ανα|καθε) )?(ενα|μια|ενασ|καθε|καθενα|κομματι|τεμαχιο|μετρο|τετραγωνικο|σακι|κιλο|εκαστ)/.test(w) ? 'unit' : /^((και )?(ολα|ολεσ|ολοι|μαζι|συνολο|συνολικα)|και (τα|οι|τισ|τουσ) )/.test(w) ? 'total' : '';
}
const VAT = /^φπα/;

/** Η γραμμή της εργασίας. Το ποσό που ειπώθηκε («ξεβούλωμα λεκάνης 80 ευρώ») βγαίνει από το όνομα και προτείνεται στην εργασία. */
function workLine(seg){
  const raw = seg.split(/\s+/).filter(Boolean), t = cleanTokens(seg), e = t.findIndex((w, i) => MONEY.test(w) || (EURO.test(w) && i > 0));
  let price = null, words = raw;
  if(e >= 0){
    const last = MONEY.test(t[e]) ? e : e - 1, from = numStart(t, last), a = laborAmount(t.slice(from, e + 1));
    if(a?.cents && !t.some(w => /^φπα/.test(w))) price = a.cents;
    if(a) words = raw.filter((_, i) => (i < from || i > e) && !(i === from - 1 && /^(για|με|στα|προσ)$/.test(t[i])) && !/^(φπα|εργασια)$/.test(t[i]) && !(/^(με|χωρισ|συν|και|το|τον)$/.test(t[i]) && /^φπα/.test(t[i + 1] || '')));
  }
  // Διάρκεια («δύο ώρες»): μένει στο όνομα, δεν γίνεται πλήθος. Με πλήθος δεν ξέρουμε αν το ποσό είναι για όλα ή για το ένα: το γράφει ο ίδιος.
  const time = laborTime(cleanTokens(words.join(' '))), line = unknownLine(words.join(' '));
  if(time) Object.assign(line, {name: words.join(' ').replace(/^./, c => c.toUpperCase()), qty: 1, unit: 'τεμ.', qtyCheck: false});
  const use = price && line.qty === 1, sum = !use && moneyIn(t)[0]?.cents;
  return {...line, unit: line.unit || 'τεμ.', keep: true, work: true, ...(use && {price}), ...(sum && {heard: `${fmtNum(sum / 100)}€`})};
}
/** Είδος εκτός καταλόγου με τιμή («ανεμιστήρας οροφής 45 ευρώ»): ήταν να χαθεί χωρίς μήνυμα. Η τιμή βγαίνει από το όνομα και μπαίνει στο πεδίο. */
function pricedUnknown(seg, sure){
  const raw = seg.split(/\s+/).filter(Boolean), t = cleanTokens(seg), m = moneyIn(t);
  if(m.length !== 1 || m[0].cents == null || t.some(w => NOT_PRICE.test(w))) return unknownLine(seg, sure);
  const per = perWhat(t.slice(m[0].to + 1)), line = unknownLine(raw.slice(0, m[0].from).join(' '), sure);
  if(!line.keep || !line.name) return unknownLine(seg, sure);
  // Με πλήθος ή με ΦΠΑ δεν μαντεύουμε: η κάρτα γράφει τι άκουσε, και την τιμή τη βάζει ο ίδιος.
  return {...line, ...((line.qty === 1 || per === 'unit') && !t.some(w => VAT.test(w)) ? {price: m[0].cents} : {heard: `${fmtNum(m[0].cents / 100)}€`})};
}
// Αλλάζει το ένα με το άλλο: το πρώτο φεύγει, δεν χρεώνεται («αλλάζω τη μπανιέρα με ντουζιέρα»).
const SWAPS = new Set(['bathtub>shower', 'bathtub>cabin', 'shower>bathtub', 'tap>mixer']);
function swapped(tokens, items){
  const c = tokens.findIndex(t => /^(αλλαγ|αλλαζ|αλλαξ|αντικατ|μετατροπ)/.test(t)); if(c < 0) return -1;
  const a = items.findIndex((it, i) => it && i > c), w = tokens.findIndex((t, i) => i > a && /^(με|σε)$/.test(t)), b = items.findIndex((it, i) => it && i > w);
  return a >= 0 && w > a && b > w && SWAPS.has(items[a].id + '>' + items[b].id) ? a : -1;
}
/** Σκέτος αριθμός αμέσως μετά το είδος που είναι μέγεθος και όχι πλήθος: «πίνακας 24», «θερμοσίφωνας 80», «ασφάλεια 16». Μέγεθος που δεν
 *  έχουμε («πίνακας 30») θα ρωτηθεί. Πληθυντικός («ασφάλειες 16»), μικρός αριθμός ή μονάδα μετά: μένει ποσότητα. counted: το
 *  πλήθος ειπώθηκε ήδη («δύο θερμοσίφωνες 100»), άρα ο αριθμός είναι μέγεθος. */
function sizeAfter(item, token, n, alone, counted = false){
  if(item.unit !== 'τεμ.' || !item.options || (!counted && /(εσ|οι|ουσ|ων)$/.test(token))) return null;
  const single = item.options.flatMap(optSizes).filter(s => ['slot', 'vol', 'len', 'amp', 'out', 'side'].includes(s.kind));
  const metres = !Number.isInteger(n) && n < 3, v = s => metres && ['len', 'side'].includes(s.kind) ? toCm(n) : n;      // «μπανιέρα 1,70», «πόρτα 0,80»
  const known = single.find(s => s.v[0] === v(s));
  if(known) return known;
  const s = single.find(s => s.kind !== 'amp');
  return s && (v(s) !== n || (alone && n >= (s.kind === 'side' ? 50 : 5))) ? sized(s.kind, v(s)) : null;
}
/** Γένος ουσιαστικού, από την κατάληξη: 'm', 'f', 'n'. */
const genderOf = w => FIXED.test(w) ? 'n' : MASC.test(w) || MASC_GEN.test(w) || /(ηρεσ|ωνεσ|ακεσ|ηνεσ|[υπηακωσφ]τεσ|οσ|ουσ|οι)$/.test(w) ? 'm' : /(ματα|μα|ιασ?|ο|ι)$/.test(w) && !/(μπαταρια|γωνια|ασφαλεια|βιδα)$/.test(w) || (/α$/.test(w) && isPlural(w)) ? 'n' : 'f';
/** Συμφωνεί το «δεκαεξάρι», «εικοσάρες» με το ουσιαστικό; «δεκαεξάρι σωλήνα» το λένε όλοι. */
const ariAgrees = (w, noun) => (FIXED.test(noun) || isPlural(noun) === /ρ(εσ|ια|[ηι]δεσ)$/.test(w)) && (/^σωλην/.test(noun) || (/ρ(α|εσ)$/.test(w) ? 'f' : /ρι$/.test(w) ? 'mn' : /ρια$/.test(w) ? 'n' : 'm').includes(genderOf(noun)));
/** Μέγεθος d ανάμεσα στο είδος p και στο i: είναι του επόμενου; Σε όποιο υπάρχει τέτοιο μέγεθος, και μετά σε όποιο συμφωνεί· αλλιώς του προηγούμενου. */
function nextsSize(t, d, p, i, prev, next){
  if(!takesSize(next, d) || !takesSize(prev, d) || t.slice(p + 1, d.at).some(w => ariOf(w))) return takesSize(next, d);      // «νιπτήρα πενηντάρη εκατοστάρη θερμοσίφωνα»: ο νιπτήρας έχει ήδη το δικό του
  const has = it => { const s = it.options && pickSize(it.options, [d]); return !!s && it.options.flatMap(optSizes).some(o => o.kind === s.kind && o.v[0] === s.v[0]); }, score = (it, k) => (has(it) ? 2 : 0) + (ariAgrees(t[d.at], t[k]) ? 1 : 0);
  return d.kind === 'ari' && !d.of && score(next, i) > score(prev, p);
}
/** Συμφωνεί το επίθετο με το ουσιαστικό; «διπλό νεροχύτη» ναι, «διπλό πόρτα» όχι. */
const agrees = (adj, noun) => (/(οσ|οι|ουσ)$/.test(adj) ? 'm' : /(ον?|ου)$/.test(adj) ? 'mn' : /(ην?|ησ|εσ)$/.test(adj) ? 'f' : /α$/.test(adj) ? 'nf' : 'mfn').includes(genderOf(noun));
const isPlural = t => !FIXED.test(t) && /((εσ|οι|ουσ)|(σιφ[οω]ν|καλωδ|καζανακ|πλακακ|πλακιδ|ντουλαπ)ια|(επιπλ|φωτιστικ|κολ+αρ|φιλτρ|υδρομετρ|πιεστικ|ευκαμπτ|θερμαντικ)α|ματα)$/.test(t);
/** Ο αριθμός a (αρχίζει στο j), ανάμεσα στο είδος i και στο επόμενο, μετράει το ΕΠΟΜΕΝΟ; «σιφόνι δύο διακόπτες», «θερμοσίφωνας με δύο σπιράλ», «μπαταρία τρία
 *  μέτρα σωλήνα»: ναι (πριν γίνονταν δύο σιφόνια). «διακόπτες δύο σιφόνι», «σωλήνα δέκα μέτρα λεκάνη», «πρίζες πέντε διακόπτες τρεις»: όχι. */
function countsNext(tokens, items, used, i, j, a){
  const b = items.findIndex((it, k) => k > a.end && it); if(b < 0 || items[b] === items[i]) return false;
  if(/^(με|μαζι|συν)$/.test(tokens[j - 1])) return true;
  const unit = unitOf(tokens[a.end + 1] || ''); if(unit) return unit !== items[i].unit && unit === items[b].unit;
  const number = k => !used.has(k) && numAt(tokens, k), last = items.findLastIndex(Boolean), tail = tokens.findIndex((_, k) => k > last && number(k));
  if(tokens.some((_, k) => k > a.end && k < b && number(k)) || isPlural(tokens[i])) return false;
  if(tail > 0 && !bareSize(items[last], tokens, last, k => used.has(k), true, false)) return false;      // λίστα με την ποσότητα μετά
  return a.n === 1 ? !isPlural(tokens[b]) : isPlural(tokens[b]) || FIXED.test(tokens[b]);
}
/** Μέγεθος που ειπώθηκε χωρίς τη μονάδα του, μετά το είδος στη θέση i: «πίνακας χωνευτός 24», «καλώδιο 2,5», «μπανιέρα 1,70», «μπανιέρα ένα εξήντα»,
 *  «ντουζιέρα 80 120», «σπιράλ μισό μέτρο». → {size, from, end}· null αν ο αριθμός είναι ποσότητα. busy(k): η λέξη k ανήκει ήδη αλλού. */
function bareSize(item, tokens, i, busy, alone, counted){
  if(!item.options) return null;
  let from = i + 1;
  while(from <= i + 3 && !busy(from) && isContent(tokens[from] || '')) from++;
  const a = busy(from) ? null : numAt(tokens, from), free = n => n && !unitOf(tokens[n.end + 1] || '') && !SIZE_UNIT[tokens[n.end + 1]] && !DIM_SEP.has(tokens[n.end + 1]);
  if(!a) return null;
  // Διατομή («καλώδιο 2,5», «καλώδιο 2,5 τετραγωνικά») μόνο αν υπάρχει στον κατάλογο και δεν ακολουθεί άλλη μονάδα («καλώδιο 4 μέτρα» = 4 μ.).
  const unit = unitOf(tokens[a.end + 1] || '');
  if(from === i + 1 && (!unit || unit === 'τ.μ.') && item.options.some(o => o.sec === a.n)) return {size: {kind: 'sec', v: [a.n], label: fmtNum(a.n)}, from, end: unit ? a.end + 1 : a.end};
  const kinds = new Set(item.options.flatMap(optSizes).map(s => s.kind)), long = item.unit === 'τεμ.' && ['side', 'len'].find(k => kinds.has(k));
  if(long && unitOf(tokens[a.end + 1] || '') === 'μ.') return tokens.map((_, k) => k > a.end + 1 && findItem(tokens, k)).find(Boolean)?.unit === 'μ.' ? null      // «νιπτήρα πέντε μέτρα σωλήνα»: του σωλήνα
    : {size: sized(long, Math.round(a.n * 100)), from, end: a.end + 1};
  if(!free(a)) return null;
  if(counted && alone && item.options.some(o => optSizes(o).some(s => s.kind === 'diameter' && s.v[0] === a.n))) return {size: sized('diameter', a.n), from, end: a.end};      // «δέκα μέτρα σωλήνα 20»
  if(long === 'side'){
    const b = busy(a.end + 1) ? null : numAt(tokens, a.end + 1), side = n => n >= 50 || (!Number.isInteger(n) && n < 3);
    if(free(b) && a.n === 1 && b.n < 100 && b.n % 10 === 0) return {size: sized('side', 100 + b.n), from, end: b.end};
    if(free(b) && side(a.n) && side(b.n)) return {size: dimSize(i, toCm(a.n), toCm(b.n)), from, end: b.end};
  }
  // «θερμοσίφωνας ογδόντα δύο σπιράλ»: 80 λίτρα και δύο σπιράλ, όχι 82.
  const head = a.end > from ? a.n - numberWord(tokens[a.end]) : 0, exact = n => { const s = sizeAfter(item, tokens[i], n, false, counted); return s?.v[0] === n && s; };
  if(head && !exact(a.n) && exact(head)) return {size: exact(head), from, end: a.end - 1};
  const size = sizeAfter(item, tokens[i], a.n, alone, counted);
  return size && {size, from, end: a.end};
}

/** Ποσό εργασίας από φράση με «εργασία»: {cents} ή {ask} όταν ο αριθμός είναι ασαφής· null αν δεν ειπώθηκε ποσό.
 *  ΜΟΝΟ εδώ (φωνή + «ευρώ/€»): τελεία και ακριβώς 3 ψηφία = χιλιάδες («1.200 ευρώ» → 1200). Αλλού αυστηρά όπως number.js. */
const DURATION = /^(ωρ(α|εσ|ων|ιτσα|ουλεσ)|(η)?μερ(α|εσ|ων)|μεροκαματ|(ε)?βδομαδ|λεπτ(α|ων)$)/;
const PER = /^(προσ|απο|ανα|καθε|επι|x|χ|την|τη|το|η)$/;
/** Διάρκεια ή πλήθος, όχι χρήματα: «δύο ώρες εργασία», «τρεις μέρες», «δύο εργασίες». Επιστρέφει τη φράση, αλλιώς ''. */
function laborTime(tokens){
  for(let i = 1; i < tokens.length; i++){
    if(!DURATION.test(tokens[i]) && !/^εργασι(εσ|ων)$/.test(tokens[i])) continue;
    const n = tokens[i - 1];
    if(/^\d+([.,]\d+)?$/.test(n) || isWordNumber(n)) return `${n} ${tokens[i]}`;
  }
  return '';
}
function laborAmount(tokens){
  // Ο αριθμός της διάρκειας δεν είναι ποσό: μετράει μόνο καθαρό σύνολο σε ευρώ («120 ευρώ για δύο ώρες»).
  // Τιμή ανά ώρα («δύο ώρες προς 30 ευρώ») δεν πολλαπλασιάζεται μόνη της: ρωτάμε.
  const time = laborTime(tokens);
  if(time){
    const e = tokens.findIndex(t => /€$/.test(t) || /^(ευρω|eur)/.test(t));
    const sum = k => { const n = /^\d/.test(tokens[k] || '') ? k : isWordNumber(tokens[k] || '') ? numAt(tokens, k, {money: true})?.end : null;
      return n != null && (/€$/.test(tokens[n]) || /^(€|ευρω|eur)/.test(tokens[n + 1] || '')); };
    // Τιμή μονάδας: «προς/από/επί 30 ευρώ», «την ώρα», «κάθε μέρα», «30 ευρώ ώρα», «το ένα», «επί 2 μέρες». Όχι «από Δευτέρα», «από 15 Μαρτίου».
    const rate = tokens.some((t, i) => { const next = tokens[i + 1] || '';
      return /^(ανα|x|χ)$/.test(t) || (/^(προσ|απο|επι)$/.test(t) && sum(i + 1)) || (t === 'επι' && DURATION.test(tokens[i + 2] || ''))
        || (/^(την|τη|το|η|καθε)$/.test(t) && (DURATION.test(next) || (/^(καθ)?ενα$/.test(next) && i + 2 >= tokens.length))) || (/(€|^ευρω)$/.test(t) && DURATION.test(next)); });
    if(e < 0 || rate) return {ask: time};
    const from = /^(€|ευρω|eur)/.test(tokens[e]) ? e - 1 : e;
    return laborAmount(tokens.slice(numStart(tokens, from), e + 1)) || {ask: time};
  }
  for(let i = 0; i < tokens.length; i++){
    const t = tokens[i].replace(/€$/, ''), euro = /€$/.test(tokens[i]) || /^(€|ευρω|eur)/.test(tokens[i + 1] || '');
    if(/^\d[\d.,]*$/.test(t)){
      const r = parseAmount(euro && /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
      return r.error ? {ask: `${t}${euro ? ' ευρώ' : ''}`} : {cents: toCents(r.value)};
    }
    const a = isWordNumber(tokens[i]) && numAt(tokens, i, {money: true});
    if(a) return {cents: Math.round(a.n * 100)};
  }
  return null;
}
/** Τι ειπώθηκε για την εργασία. {cents}: καθαρό σύνολο. {ask: [από, ως]}: λόγια που ΔΕΝ είναι σύνολο («12 ευρώ το μέτρο», «40 με 50 ευρώ», «100 ευρώ με ΦΠΑ»,
 *  «80 ευρώ 90 ευρώ»): έμπαινε σιωπηλά ο πρώτος αριθμός, τώρα ρωτάμε. null: δεν ειπώθηκε ποσό, ή η φράση έχει και υλικό (items). */
function laborSaid(t, items = []){
  if(laborTime(t)) return items.some(Boolean) ? null : laborAmount(t);
  const sums = [];
  for(let i = 0; i < t.length; i++){
    const a = sumAt(t, i); if(!a) continue;
    const w = t[a.to + 1] || '', other = /^υλικ/.test(w) || (w === 'εργασια' && numAt(t, i, {money: true})?.n >= 10);      // «υλικά 120 εργασία 80»: δύο ποσά· «μπάνιο 2 εργασία 80»: ένα
    const count = !other && (NOISE.test(w) || (isContent(w) && /(α|εσ|οι|ουσ|ων)$/.test(w)));      // «δύο άτομα», «15 Μαρτίου»: όχι ποσό
    if(a.euro || !(unitOf(w) || count || /^(ενα|μια|ενασ|εναν)$/.test(t.slice(i, a.to + 1).join(' ')))) sums.push(a);
    i = a.to;
  }
  const first = sums[0], last = sums.at(-1); if(!first) return null;
  const vat = t.findIndex(w => VAT.test(w)), plus = vat > 0 && t.slice(Math.max(0, vat - 2), vat).some(w => /^(χωρισ|συν|πλεον|εκτοσ|\+)$/.test(w));
  const word = t.findIndex(w => /^εργασι/.test(w)), per = perUnit(t, last.to + 1, items) ?? (word >= 0 && word < first.from && /^(το|η|ανα|καθε)$/.test(t[word + 1]) ? perUnit(t, word + 1, items) : null);
  if(items.some((it, k) => it && k !== per?.end)) return null;
  if(sums.length === 2 && last.from === first.to + 1 && !first.euro && /^\d{1,3}$/.test(t[first.from]) && /^\d{3}€?$/.test(t[last.from])) return {cents: Number(t[first.from] + t[last.from].slice(0, 3)) * 100};      // «1 200 ευρώ»
  if(sums.length > 1) return {ask: [first.from, last.to]};
  if(vat >= 0 && !plus) return {ask: [Math.min(first.from, vat), Math.max(last.to, vat)]};
  const sum = laborAmount(t.slice(first.from, first.to + 1));
  if(!per || !sum?.cents) return sum;
  return {ask: [Math.min(first.from, word >= 0 && per.end < first.from ? word + 1 : first.from), Math.max(first.to, per.end)]};
}
const sizeIn = l => l.sizeCheck?.said ?? l.name.match(/Φ\d+|\d+×\d+/)?.[0];
/** Τι σωλήνας είναι η γραμμή: «χαλκού», «αποχέτευσης PVC», «πολυστρωματικός»· '' αν δεν το ξέρουμε ακόμα (ρωτά και δεν ειπώθηκε υλικό). */
function pipeKind(l){
  const asks = l.flag || l.sizeCheck, one = l.options && new Set(l.options.map(o => o.family)).size === 1;
  return (asks ? (one ? l.options[0].label : '') : l.name.replace(/^Σωλήνας /, '')).replace(/ (Φ\d+|1\/2")$/, '');
}
/** Εξάρτημα σωλήνα που ο κατάλογος έχει μόνο πολυστρωματικό: «Γωνία χαλκού Φ22», γραμμή εκτός καταλόγου. Ποσότητα και τιμή όπως ειπώθηκαν. */
function partOf(l, item, kind, size){
  const name = [item.name.replace(/ πολυστρωματικ\S+$/, ''), kind, size].filter(Boolean).join(' '), q = l.quoted;
  return {id:'unknown', name, said: name, unit: l.unit, qty: l.qty, mat:0, lab:0, unknown:true, keep:true, qtyCheck: l.qtyCheck, ...(l.qtyWhy && {qtyWhy: l.qtyWhy, qtyWord: l.qtyWord, qtyMissing: l.qtyMissing}),
    ...(q?.cents ? !q.vat && (l.qty === 1 || q.per === 'unit') ? {price: q.cents} : {heard: `${fmtNum(q.cents / 100)}€`} : l.heard && {heard: l.heard})};
}
/** Φράση που λέει μόνο ένα ποσό, ίσως με λέξη διόρθωσης: «90 ευρώ», «όχι 90», «μάλλον 14 ευρώ το μέτρο» → το ποσό (sumAt)· αλλιώς null. */
function onlySum(t, corrWord){
  let sum = null;
  for(let i = 0; i < t.length; i++){
    if(corrWord(t[i], i) || FILLER.has(t[i]) || LABOR_FILL.test(t[i]) || /^(ειναι|κανει)$/.test(t[i])) continue;
    const a = sumAt(t, i); if(!a || sum) return null;
    sum = a; i = (a.euro && perUnit(t, a.to + 1)?.end) || a.to;
  }
  return sum;
}

// Γενική πτώση (ουδ./θηλ./πληθ.): «μπάνιου», «μπάνιων», «κουζίνας», «κουζινών».
const GENITIVE = /(ου|ων|ασ|ησ)$/;
const isContent = t => /\p{L}{2,}/u.test(t) && !STOP.has(t) && !FILLER.has(t) && !ASK_WORDS.has(t) && !CORR.has(t) && !NEG.has(t) &&
  !NOISE.test(t) && toNumber(t) == null && !unitOf(t);
/** Φράση χωρίς υλικό που περιγράφει τη δουλειά: λέξη εργασίας («ανακαίνιση»), ή χώρος που δεν προσδιορίζει
 *  σε γενική ένα ουσιαστικό πριν από αυτόν («καθρέφτης μπάνιου» είναι προϊόν, «μπάνιο ξενώνα» τίτλος). */
function isTitle(seg){
  const toks = scrub(seg).split(/\s+/).map(wordTok).filter(Boolean);
  if(hasAny(toks, WORK_WORDS)) return true;
  const r = toks.findIndex(t => hasAny([t], ROOM_WORDS));
  return r >= 0 && !(GENITIVE.test(toks[r]) && toks.slice(0, r).some(isContent));
}

/** Γραμμή για υλικό του καταλόγου (π.χ. όταν ο χρήστης διάλεξε «Ντουζιέρα» αντί για «σετ ντους»). */
export const lineFor = (id, qty) => makeLine(CATALOG.find(c => c.id === id), qty, []);

// ── Καθάρισμα εξόδου LLM / σημειώσεων πριν την ανάλυση ──
const HEADER_WORDS = new Set(['υλικο','υλικα','ποσοτητα','ποσοτ','μοναδα','περιγραφη','τιμη','κωδικοσ','ποσο','αα','item','items','qty','quantity','description','unit','price']);
const PREAMBLE = /(οριστε|ακολουθ|παρακατω|διαβασα|μεταγραφ|σημειωσεισ που|here (are|is)|following|below)/;

function cleanText(text){
  return text.split('\n').map(line => {
    if(/^\s*\|?\s*:?-{2,}/.test(line)) return '';                                // γραμμή διαχωρισμού markdown πίνακα
    line = line.replace(/\|/g, ' ').replace(/[*_#`]+/g, ' ')                       // κελιά πίνακα, **έντονα**, # τίτλοι
               .replace(/^[ \t]*(?:\d{1,2}[.)]|[-•–·])[ \t]+/, '');                 // αρίθμηση/κουκκίδες λίστας
    const n = norm(line).trim();
    if(/^καμια σημειωση\.?$/.test(n)) return '';
    const words = n.split(/\s+/).filter(Boolean);
    if(words.length && words.every(w => HEADER_WORDS.has(w.replace(/[^\p{L}]/gu, '')))) return '';   // επικεφαλίδα πίνακα
    if(/:\s*$/.test(n) && !/\d/.test(n) && PREAMBLE.test(n)) return '';           // «Ορίστε οι σημειώσεις:»
    return line;
  }).join('\n').replace(ABBR, (_, pre, ab) => pre + ab.replace(/[.\s]/g, '') + ' ');
}

/**
 * Υλικό από υπολογισμό (catalog per): πηγή × κατανάλωση + φύρα, σε ολόκληρες συσκευασίες.
 * Κατανάλωση: αυτή που έγραψε ο χρήστης (calc.rate), αλλιώς του τύπου κάθε γραμμής-πηγής (use) σταθμισμένη με τις
 * ποσότητες, αλλιώς του καταλόγου. Πηγές που περιμένουν ποσότητα (δεν ειπώθηκε / φαίνεται λάθος) δεν μετράνε.
 * @returns {{src, srcUnit, rate, waste, pack, unit, qty}}
 */
export function calcParts(line, lines){
  const c = line.calc;
  const src = lines.filter(l => l.id === c.from && !l.qtyMissing && !l.qtyCheck && l.qty > 0);
  const total = src.reduce((s, l) => s + l.qty, 0);
  const rate = c.rate ?? (total ? Math.round(src.reduce((s, l) => s + l.qty * (l.use?.[line.id] ?? c.defRate), 0) / total * 100) / 100 : c.defRate);
  const need = total * rate * (1 + c.waste / 100) / c.pack;
  const qty = total > 0 ? Math.max(1, Math.ceil(Math.round(need * 1e6) / 1e6)) : 0;
  return {src: total, srcUnit: c.srcUnit, rate, waste: c.waste, pack: c.pack, unit: c.unit, qty};
}

/** «22 600 1000», «22/600x1000», «είκοσι δύο εξακόσια χίλια»: ένα μέγεθος, {label: '22/600/1000', end}. Ήταν 22 καλοριφέρ. */
function panelAt(t, i){
  const n = []; let k = i;
  while(k < t.length && n.length < 3){
    if(/^\d+([/xχ×*.]\d+)+$/.test(t[k])){ n.push(...t[k].split(/[/xχ×*.]/).map(Number)); k++; continue; }
    if(n.length && DIM_SEP.has(t[k])){ k++; continue; }
    const a = numAt(t, k); if(!a) break;
    n.push(a.n); k = a.end + 1;
  }
  return n.length === 3 && [10, 11, 20, 21, 22, 30, 33].includes(n[0]) && n[1] >= 200 && n[1] <= 900 && n[2] >= 300 && n[2] <= 3000 ? {label: n.join('/'), end: k - 1} : null;
}
/** Ποσά που η ομιλία σπάει στο «και»: «εβδομήντα πέντε και μισό μέτρα» → «75,5 μέτρα», «εξήντα δύο ευρώ και ενενήντα λεπτά» → «62,90 ευρώ».
 *  Χωρίς αυτό το «και» χώριζε τη φράση, και έμενε 0,5 μέτρο ή 62 ευρώ. Όχι σε ώρα («στις δέκα και μισή») και σε ίντσες («και μισή ίντσα»). */
function joinSpoken(text){
  return text.split('\n').map(line => {
    const w = line.split(/\s+/).filter(Boolean), bare = x => norm(x).replace(/^[«'("]+/, ''), t = w.map(bare), clean = x => (x || '').replace(/[»'").,;:!?]+$/, '');
    /** Ο ακέραιος που τελειώνει στη θέση e: {from, n}. */
    const upTo = e => {
      if(e < 0) return null;
      const d = t[e].replace(/€$/, '').replace(/^(\d{1,3})((?:\.\d{3})+)$/, (_, a, b) => a + b.replace(/\./g, ''));
      if(/^\d{1,6}$/.test(d)) return {from: e, n: +d};
      if(!isWordNumber(t[e]) && !/^χιλιαδεσ$/.test(t[e])) return null;
      const from = isWordNumber(t[e]) ? numStart(t, e) : e - 1, a = numAt(t, from, {money: true});
      return a?.end === e && Number.isInteger(a.n) ? {from, n: a.n} : null;
    };
    if(/πανελ|καλοριφερ|σωμα|θερμαντικ/.test(norm(line))) for(let i = 0; i < w.length; i++){ const p = panelAt(t.map(clean), i); if(p){ const x = p.label + w[p.end].slice(clean(w[p.end]).length); w.splice(i, p.end + 1 - i, x); t.splice(i, p.end + 1 - i, bare(x)); } }
    // «λεκάνη x2», «2 x λεκάνη»: δύο, όπως το «λεκάνη επί δύο». Το «80 x80» μένει διάσταση.
    for(let i = 0; i < w.length; i++){
      if(/^[xχ×*]\d{1,3}$/.test(clean(t[i])) && i && !/\d$/.test(t[i - 1])){ w[i] = w[i].slice(1); t[i] = t[i].slice(1); }
      else if(/^[xχ×*]$/.test(t[i]) && /^\d{1,3}$/.test(t[i - 1] || '') && t[i + 1] && !/^\d/.test(t[i + 1]) && !isWordNumber(clean(t[i + 1]))){ w.splice(i, 1); t.splice(i, 1); }
    }
    // «μια εικοσαριά πρίζες», «καμιά δεκαριά μέτρα»: πλήθος. Χωρίς το «μια» («δύο εικοσάρια ρακόρ») είναι μέγεθος.
    for(let i = 1; i < w.length; i++) if(/^(καμ+)?ια$|^μια$/.test(t[i - 1]) && /αρια$/.test(t[i])){ const n = ariNumber(t[i].slice(0, -4)); if(n >= 10){ w.splice(i - 1, 2, String(n)); t.splice(i - 1, 2, String(n)); } }
    for(let i = 1; i < w.length; i++){
      const and = /^(και|κι)$/.test(t[i]);
      if(and && /^μισ(ο|η|α|οσ)$/.test(clean(t[i + 1]))){
        const a = upTo(i - 1);
        if(!a || /€$/.test(t[i - 1]) || /^ιντσ/.test(t[i + 2] || '') || /^(στισ|στη|στην|τισ|κατα|ωρα|μετα|πριν)$/.test(t[a.from - 1] || '')) continue;
        const tail = w[i + 1].slice(clean(w[i + 1]).length); w.splice(a.from, i + 2 - a.from, `${a.n},5${tail}`); t.splice(a.from, i + 2 - a.from, bare(`${a.n},5${tail}`)); i = a.from; continue;
      }
      // … ευρώ (και) … λεπτά
      const euro = EURO.test(t[i]) ? upTo(i - 1) : /^\d[\d.]*€$/.test(t[i]) ? upTo(i) : null; if(!euro) continue;
      const m = /^(και|κι)$/.test(t[i + 1] || '') ? i + 2 : i + 1, c = t[m] && numAt(t, m, {money: true});
      if(!c || !Number.isInteger(c.n) || c.n < 1 || c.n > 99 || !/^(λεπτ(α|ο|ων)|σεντσ?)$/.test(clean(t[c.end + 1]))) continue;
      const last = w[c.end + 1], tail = last.slice(clean(last).length), sum = [`${euro.n},${String(c.n).padStart(2, '0')}`, 'ευρώ' + tail];
      w.splice(euro.from, c.end + 2 - euro.from, ...sum); t.splice(euro.from, c.end + 2 - euro.from, ...sum.map(bare)); i = euro.from + 1;
    }
    return w.join(' ');
  }).join('\n');
}

export function parse(text){
  text = spreadWork(joinSpoken(cleanText(text)));
  const lines = [], unknown = [], works = [];
  // lastSum: πού μπήκε το τελευταίο ποσό, για το «…εργασία 80 ευρώ, όχι, 90»: {labor} | {line} (τιμή υλικού) | {entry} (εργασία ή είδος εκτός καταλόγου), και said.
  let title = '', correcting = false, lastLine = null, prevCorr = false, labor = null, lastSum = null;
  const priced = entry => { const t = cleanTokens(entry.seg), m = moneyIn(t); return m.length === 1 ? {entry, said: entry.seg.split(/\s+/).slice(m[0].from, m[0].to + 1).join(' ')} : null; };
  for(const {seg: rawSeg, out} of joinPauses(text.split(SPLIT)).flatMap(splitCorrection).flatMap(splitLabor).flatMap(splitWork).flatMap(splitOut)){
    const seg = rawSeg.trim();
    if(!seg) continue;
    if(out){ const entry = {seg, sure: true}; unknown.push(entry); lastSum = priced(entry); lastLine = null; prevCorr = false; continue; }
    // Η κάθετος χωρίζει λέξεις, εκτός από ίντσες («3/4»).
    const bare = w => norm(w).replace(/[«»'()]/g, '').replace(/"(?!$)/g, '');
    const words = seg.split(/[\s\-–—]+/).flatMap(w => /^\d\/\d{1,2}"?$/.test(w) || PANEL.test(w) ? [w] : w.split('/')).filter(bare), tokens = words.map(bare);
    /** Τα λόγια όπως γράφτηκαν, με τους τόνους τους, από τη λέξη a ως τη b. */
    const spoken = (a, b) => { let to = 0, from = 0; for(let k = 0; k <= b; k++){ const at = seg.indexOf(words[k], to); if(k === a) from = at; to = at + words[k].length; } return seg.slice(from, to).replace(/[.,;:!?]+$/, ''); };
    const cp = corrPhraseAt(tokens), corrWord = (t, k) => CORR.has(t) || (cp >= 0 && k >= cp && k < cp + CORR_PHRASE.length);
    const corrHere = tokens.some(t => CORR_EXPLICIT.has(t)) || cp >= 0, corrNear = corrHere || prevCorr, corrLast = CORR_EXPLICIT.has(tokens.at(-1));      // «…80 ευρώ όχι, 90»
    // «Εργασία 1.200 ευρώ»: ποσό για την εργασία της δουλειάς — όχι γραμμή υλικού.
    const candidates = tokens.map((_, k) => findItem(tokens, k)), sum = lastSum && onlySum(tokens, corrWord);
    const euros = c => `${fmtNum(c / 100)} ευρώ`;
    const setLabor = a => {
      const n = typeof a.ask === 'string' ? a.ask.split(' ').length : 0, at = n ? tokens.findIndex((_, k) => tokens.slice(k, k + n).join(' ') === a.ask) : -1;
      labor = Array.isArray(a.ask) ? {...a, ask: spoken(...a.ask)} : at < 0 ? a : {ask: spoken(at, at + n - 1)};
      lastSum = {labor: true, said: labor.ask ?? euros(labor.cents)}; correcting = false; prevCorr = corrLast;
    };
    // Το ποσό διορθώνεται: «εργασία 80 ευρώ, όχι, 90» έμενε 80. Χωρίς λέξη διόρθωσης («80 ευρώ. 90 ευρώ.») δεν ξέρουμε ποιο ισχύει: ρωτάμε.
    if(sum){
      const said = spoken(sum.from, sum.to), n = numAt(tokens, sum.from, {money: true})?.n, fix = corrNear && (sum.euro || (!lastSum.line && (n == null || n >= 10)));
      if(fix || sum.euro || (corrNear && lastSum.labor)){
        const {line, entry} = lastSum;
        if(lastSum.labor){ if(fix) setLabor(laborSaid(tokens)); else labor = {ask: `${lastSum.said}, ${said}`}; }
        else if(line && fix) line.quoted = {...line.quoted, cents: moneyIn(tokens)[0]?.cents ?? null, per: perWhat(tokens.slice(sum.to + 1)) || line.quoted.per};
        else if(line){ delete line.quoted; line.heard = `${lastSum.said}, ${said}`; }
        else if(fix) entry.seg = entry.seg.replace(lastSum.said, sum.euro ? said : said + ' ευρώ');
        else entry.heard = `${lastSum.said}, ${said}`;
        lastSum.said = fix ? said + (sum.euro ? '' : ' ευρώ') : `${lastSum.said}, ${said}`; correcting = prevCorr = false;
        continue;
      }
    }
    if(!tokens.every((t, k) => corrWord(t, k) || FILLER.has(t) || NEG.has(t) || TALK.has(t))) lastSum = null;
    if(tokens.some(t => t.startsWith('εργασ')) && !workAt(cleanTokens(seg))){
      const a = laborSaid(tokens, candidates);
      if(a && candidates.every(c => !c || lines.some(l => l.id === c.id))){
        const before = labor && !corrNear ? labor.ask ?? euros(labor.cents) : '';      // «εργασία 80 ευρώ, εργασία 40 ευρώ»: έμενε μόνο το 40
        setLabor(a);
        if(before) labor = {ask: `${before}, ${lastSum.said}`};
        continue;
      }
    }
    const job = workAt(cleanTokens(seg));
    if(job){
      const on = job.item >= 0 ? findItem(cleanTokens(seg), job.item) : null, paid = tokens.some(t => EURO.test(t) || MONEY.test(t));
      const alone = !on && job.at === tokens.length - 1 && candidates.some(c => c && c.id !== 'demolition');      // «θερμοσίφωνας επισκευή»
      // Πλακάκια, σοβάδες: το «ξήλωμα» του καταλόγου. Με τετραγωνικά δικό τους, δική του τιμή.
      const catalog = on && TEAR.test(cleanTokens(seg)[job.at]) && TEAR_OFF.has(on.id) && !tokens.some((t, k) => toNumber(t, tokens[k + 1]) != null);
      // «Επισκευή λεκάνης», «επισκευή διαρροής»: γραμμή, όχι τίτλος. Τίτλος μένει μόνο για χώρο («επισκευή κουζίνας»).
      const thing = !candidates.some(Boolean) && !hasAny(tokens, ROOM_WORDS) && scrub(seg).split(/\s+/).map(wordTok).some((w, k, all) => k > all.findIndex(x => SERVICE.test(x)) && isContent(w));
      if((on || alone || thing || (paid && !candidates.some(Boolean))) && !catalog){
        if(!tokens.slice(0, job.at).some(t => NEG.has(t))){ const entry = {seg, at: lines.length}; works.push(entry); lastSum = priced(entry); }
        prevCorr = corrLast; lastLine = null;
        continue;
      }
      if(catalog) for(let k = 0; k < candidates.length; k++) if(candidates[k] && candidates[k].id !== 'demolition') candidates[k] = undefined;
    }
    // «φλάντζα λεκάνης», «διακόπτη στον νιπτήρα»: μόνο η φλάντζα και ο διακόπτης.
    const whose = job ? [] : candidates.flatMap((it, k) => { const own = it && headOf(tokens, candidates, k); return own ? [{k, it, head: own.head}] : []; });
    for(const {k} of whose) candidates[k] = undefined;
    candidates.forEach((c, k) => { if(c?.id === 'pipe' && MULTILAYER.test(tokens[k]) && candidates[k + 1]?.sameAs?.[0] === 'pipe') candidates[k] = undefined; });      // «πολυστρωματικές γωνίες»: όχι και σωλήνας
    // «έπιπλο με δύο πόρτες», «καμπίνα με συρόμενη πόρτα»: η πόρτα είναι δική τους.
    const ownPart = new Set();
    candidates.forEach((c, k) => { const m = c?.partWith ? tokens.lastIndexOf('με', k) : -1, whole = m > 0 ? candidates.slice(0, m).findLast(Boolean) : null; if(whole && c.partWith.includes(whole.id) && !candidates.slice(m, k).some(Boolean)) for(let j = m; j <= k; j++) ownPart.add(j); });
    const gone = swapped(tokens, candidates);
    if(gone >= 0){ const id = candidates[gone].id; candidates.forEach((c, k) => { if(c?.id === id) candidates[k] = undefined; }); }
    let pending = null, pendingAt = -1, found = 0, lastNum = -2;
    // Η σκέτη «μισή» αφορά διάσταση σε εξάρτημα με σπείρωμα, εκτός αν ακολουθεί μονάδα ποσότητας.
    const attr = attributes(tokens, k => (candidates.slice(0, k).findLast(Boolean) ?? candidates.slice(k + 1).find(Boolean))?.inch, candidates.some(c => c?.id === 'manifold'));
    // «βαλβίδα ασφαλείας ογδοντάρη θερμοσίφωνα»: το 80 είναι του θερμοσίφωνα, που δεν αγοράζεται.
    if(whose.length) attr.sizes = attr.sizes.filter(d => !whose.some(w => d.kind === 'ari' && w.it.id !== 'pipe' && d.at === w.k - 1 && candidates[w.head] && nextsSize(tokens, d, w.head, w.k, candidates[w.head], w.it)));
    // Τα ποσά δεν είναι ποτέ ποσότητα: το «εξήντα πέντε ευρώ» γινόταν 65 τεμάχια.
    const money = moneyIn(tokens), notPrice = tokens.some(t => NOT_PRICE.test(t));
    for(const m of money) for(let k = m.from; k <= (perUnit(tokens, m.to + 1)?.end ?? m.to); k++) attr.at.add(k);
    const used = new Set([...attr.at, ...ownPart]), seen = new Set(), saidQty = new Map(), inclQty = new Set();
    const items = candidates.map((item, k) => used.has(k) ? null : item);
    // Υλικό που το περιέχει ήδη άλλο υλικό της ίδιας φράσης («νιπτήρας με έπιπλο») δεν χρεώνεται χωριστά.
    const included = new Set(items.flatMap((it, k) =>
      it && !tokens.slice(Math.max(0, k - 3), k).some(t => NEG.has(t)) ? it.includes || [] : []));
    // …και ό,τι λέγεται μετά από αυτό αφορά το ολόκληρο: «έπιπλο με νιπτήρα 60 εκατοστά», «νιπτήρας 60 με έπιπλο» είναι έπιπλο 60.
    const nextOf = i => items.findIndex((it, k) => k > i && it && it !== items[i] && !included.has(it.id));
    items.forEach((it, p) => {
      if(!it || !included.has(it.id)) return;
      const size = bareSize(items.find(w => w?.includes?.includes(it.id)), tokens, p, k => used.has(k) || !!items[k], nextOf(p) < 0, toNumber(tokens[p - 1] || '') != null);
      if(size){ attr.sizes.push({...size.size, at: size.from}); for(let k = size.from; k <= size.end; k++) used.add(k); }
    });
    // Μέγεθος για το υλικό στη θέση i: όσα ειπώθηκαν μέχρι το επόμενο υλικό, αλλιώς από το προηγούμενο ως εδώ, αλλιώς μετά από όσα περιέχει.
    const sizesFor = (i, list) => {
      const prev = items.findLastIndex((_, k) => k < i && apart(k, i)), next = items.findIndex((_, k) => k > i && apart(i, k));
      const until = end => list.filter(d => d.at > i && (end < 0 || d.at < end)), mine = end => until(end).filter(d => end < 0 || !ofNext(d, i, end)), after = mine(next);
      const its = d => prev >= 0 && takesSize(items[prev], d) && (!takesSize(items[i], d) || counted(d.at, i) || (d.kind === 'ari' && !included.has(items[prev].id) && !ofNext(d, prev, i)));      // «σωλήνα φι 20 ένα σπιράλ»: το Φ20 του σωλήνα
      const before = after.length ? [] : list.filter(d => d.at < i && d.at > prev && !d.taken && !its(d)).reverse();
      return after.length ? after : before.length ? before : items[next]?.id === 'pipe' && (items[i].sameAs || !items[i].options) ? until(next) : mine(nextOf(i));      // «τρεις γωνίες εικοσάρι σωλήνα»: Φ20 και οι γωνίες
    };
    /** Μέγεθος ανάμεσα στα είδη p και n: «γωνίες δεκαεξάρες δέκα μέτρα εικοσάρι σωλήνα», «έναν νιπτήρα έναν ογδοντάρη θερμοσίφωνα». Ο αριθμός ανάμεσα τα χωρίζει. */
    const counted = (a, b) => tokens.some((t, k) => k > a && k < b && !attr.at.has(k) && toNumber(t) != null);
    const apart = (a, b) => !!items[a] && !!items[b] && (items[a] !== items[b] || counted(a, b));      // «έναν νιπτήρα πενηντάρη έναν νιπτήρα εξηντάρη»: δύο διαφορετικοί
    const ofNext = (d, p, n) => { const left = counted(p, d.at); return takesSize(items[p], d) && left !== counted(d.at, n) ? left && takesSize(items[n], d) : nextsSize(tokens, d, p, n, items[p], items[n]); };
    /** Λέξεις δίπλα στο είδος («διπλός νεροχύτης», «νεροχύτης ανοξείδωτος διπλός»), όχι όσες ανήκουν σε άλλο είδος ή αριθμό. */
    const nearTo = i => {
      const stop = k => !tokens[k] || items[k] || toNumber(tokens[k]) != null, out = [], has = (it, w) => !!it.options?.some(o => hasAny([w], [...(o.kw || []), ...(o.near || [])])),
        ofNext = (k, a, b) => agrees(tokens[k], tokens[b]) && !(agrees(tokens[k], tokens[a]) && has(items[a], tokens[k]));      // «πόρτα διπλό νεροχύτη»: του νεροχύτη
      let end = i + 1; while(end <= i + 3 && !stop(end)) end++;
      for(let k = i + 1; k < end; k++) if(!(items[end] && ofNext(k, i, end))) out.push(tokens[k]);
      let k = i - 1; while(k >= i - 3 && !stop(k)) k--;
      for(let j = k + 1; j < i; j++) if(!items[k] || ofNext(j, k, i)) out.push(tokens[j]);
      return out;
    };
    if(tokens.some(corrWord)) correcting = true;
    // Λέξη που μοιάζει με ποσότητα αλλά δεν διαβάστηκε (για το υλικό χωρίς ποσότητα της φράσης).
    const unread = tokens.find((t, k) => !used.has(k) && isNumberish(t) && !(/^χιλιαδ/.test(t) && toNumber(tokens[k - 1] || '') != null));
    prevCorr = corrHere;
    for(let i = 0; i < tokens.length; i++){
      if(used.has(i)) continue;
      // «δύο χιλιάδες», «τρεις χιλιάδες πεντακόσια» (ήταν σιωπηλά 2).
      if(/^χιλιαδ/.test(tokens[i]) && lastNum === i - 1 && pending != null && pending < 1000){ pending *= 1000; lastNum = i; continue; }
      const n = toNumber(tokens[i], tokens[i + 1]);
      if(n != null){
        // Σύνθετοι αριθμοί μόνο από διαδοχικές λέξεις: «εκατόν είκοσι πέντε» → 125 (όχι «12 5»).
        const joinable = lastNum === i - 1 && isWordNumber(tokens[i]) && (isWordNumber(tokens[i - 1]) || /^χιλιαδ/.test(tokens[i - 1])) && pending != null;
        if(joinable && pending % 1000 === 0 && n >= 100 && n < 1000) pending += n;     // «χίλια διακόσια» (ήταν σιωπηλά 200)
        else if(joinable && pending % 100 === 0 && n < 100) pending += n;
        else if(joinable && pending >= 20 && pending % 10 === 0 && n < 10) pending += n;
        else { pending = n; pendingAt = i; }
        lastNum = i;
        continue;
      }
      const item = items[i];
      if(!item) continue;
      // Άρνηση λίγο πριν το υλικό, χωρίς αριθμό ανάμεσα → το υλικό ΔΕΝ μπαίνει (και βγαίνει αν είχε μπει).
      const negated = pending == null && tokens.slice(Math.max(0, i - 3), i).some(t => NEG.has(t));
      if(negated){
        found++;
        for(let k = lines.length - 1; k >= 0; k--) if(lines[k].id === item.id){ if(lines[k] === lastLine) lastLine = null; lines.splice(k, 1); }
        continue;
      }
      if(included.has(item.id)){
        // «δύο νιπτήρες με έπιπλο»: η ποσότητα δεν μεταφέρεται σιωπηλά στο έπιπλο — θα ζητηθεί.
        if(pending != null) inclQty.add(item.id);
        found++; pending = null; continue;
      }
      // Δεύτερη λέξη για το ίδιο υλικό στην ίδια φράση («2 κάδοι μπάζα») — όχι νέα γραμμή.
      if(pending == null && seen.has(item.id)) continue;
      seen.add(item.id);
      found++;
      const size = bareSize(item, tokens, i, k => used.has(k) || !!items[k], !items.some((it, k) => k > i && it && it !== item), pending != null);
      if(size) for(let k = size.from; k <= size.end; k++) used.add(k);
      // Ειπώθηκε μονάδα αμέσως μετά τον αριθμό («δέκα μέτρα», «σωλήνας 12 μ.»);
      let unitSaid = pending != null && unitOf(tokens[lastNum + 1] || '');
      // Ποσότητα μετά το υλικό («σωλήνας 12 μέτρα»): ψάχνουμε μέχρι το επόμενο υλικό.
      if(pending == null){
        for(let j = i + 1, end = nextOf(i); j < (end < 0 ? tokens.length : end); j++){
          if(used.has(j)) continue;
          // Και σύνθετος αριθμός από λέξεις («αρμόστοκος είκοσι εννέα σακιά» = 29· ήταν σιωπηλά 20).
          const a = numAt(tokens, j);
          if(a && countsNext(tokens, items, used, i, j, a)) break;
          if(a){ pending = a.n; unitSaid = unitOf(tokens[a.end + 1] || ''); for(let k = j; k <= a.end; k++) used.add(k); break; }
        }
      }
      const qtyMissing = pending == null;
      saidQty.set(item, saidQty.get(item) || !qtyMissing);
      if(unitSaid === 'ζεύγος' && item.unit === 'τεμ.' && pending != null) pending *= 2;
      const metres = unitSaid === 'μ.' || unitSaid === 'τ.μ.';      // «νεροχύτης 1,20», «τεφλόν 12 μέτρα»: δεν είναι πόσα
      const broken = item.unit === 'τεμ.' && pending != null && (metres || !Number.isInteger(pending)) ? fmtNum(pending) + (metres ? ` ${unitSaid}` : '') : '';
      const mention = qtyMissing || broken ? null : pending;
      const qty = broken ? 1 : pending ?? 1;
      pending = null;
      const mine = size ? [size.size] : sizesFor(i, attr.sizes);
      const after = items.findIndex((_, k) => k > i && apart(i, k));
      for(const d of mine) if(d.at > i && !['diameter', 'inch'].includes(d.kind) && item.options && usesSize(item.options, d) && !(after >= 0 && d.at < after && ofNext(d, i, after))) d.taken = true;      // όχι και του επόμενου
      const line = makeLine(item, qty, tokens, qtyMissing, item.sizeInName
        ? {dim: sizesFor(i, attr.sizes.filter(d => d.kind === 'dim'))[0]?.label}
        : item.inch && !item.options
          ? {dim: sizesFor(i, attr.sizes.filter(d => takesSize(item, d))).map(d => d.kind === 'ari' ? `Φ${d.label}` : d.label).join(' → ')}
          : {sizes: mine, near: nearTo(i)});
      line.mentions = [mention];
      if(item.sameAs && nearTo(i).some(w => MULTILAYER.test(w))) line.kindSaid = true;
      // Η τιμή του: το ποσό ανάμεσα σε αυτό και στο επόμενο είδος. Ένα και καθαρό, αλλιώς μόνο το λέμε (heard) και δεν αλλάζουμε τίποτα.
      const until = nextOf(i), own = money.filter(m => m.from > i && (until < 0 || m.from < until));
      if(own.length === 1 && own[0].cents > 0 && !notPrice) line.quoted = {cents: own[0].cents, per: perWhat(tokens.slice(own[0].to + 1)), vat: tokens.slice(own[0].to + 1, until < 0 ? undefined : until).some((t, k, a) => VAT.test(t) && a[k - 1] !== 'χωρισ')};
      else if(own.length) line.heard = own.map(m => tokens.slice(m.from, m.to + 1).join(' ').replace(/ ?(ευρω|eur|euro)$/, '€')).join(', ');
      // «τρία καλώδια»: αριθμός χωρίς μονάδα σε είδος που μετριέται σε μ./τ.μ. — κρατάμε τον αριθμό, ρωτάμε.
      if(!qtyMissing && !unitSaid && NEEDS_UNIT.has(line.unit)) line.qtyWhy = 'unit';
      // «εικοσιπεν μέτρα»: ποσότητα που δεν διαβάστηκε — ποτέ σιωπηλά 1, ούτε σε τεμάχια.
      const odd = sizesFor(i, attr.sizes).find(d => d.of && !takesSize(item, d));
      if(odd) Object.assign(line, {qtyWhy: 'corr', qtyWord: `των ${odd.label}`});      // «δύο πρίζες των 3»: δεν ξέρουμε τι είναι το 3
      if(broken || (qtyMissing && unread)){ Object.assign(line, {qtyMissing: true, qtyWhy: 'unread', qtyWord: broken || unread}); }
      checkQty(line);
      if(line.quoted) lastSum = {line, said: spoken(own[0].from, own[0].to)};
      const same = lines.find(l => l.id === line.id && (l.name === line.name || correcting) && (!l.flag || correcting && l.sizeCheck) && !line.flag &&
        (correcting || (!l.sizeCheck && !line.sizeCheck)));
      if(same && correcting){
        // Διόρθωση: η νέα αναφορά αντικαθιστά την παλιά (ποσότητα και τύπο).
        Object.assign(same, {...line, qtyMissing: line.qtyMissing, sizeCheck: line.sizeCheck, qtyWhy: line.qtyWhy, qtyWord: line.qtyWord});
        correcting = false;
        lastLine = same;
      } else if(same){
        // Ίδιο υλικό ξανά: αθροίζεται, αλλά η γραμμή θα ρωτήσει (dupAsk) — όχι σιωπηλά διπλό.
        // Ποσότητα που έλειπε (προσωρινό 1) δεν μπαίνει στο άθροισμα.
        same.qty = same.qtyMissing && MEASURED.has(same.unit) ? qty : same.qty + qty;
        same.mentions.push(mention);
        // «…και μια λεκάνη ακόμα / επιπλέον / άλλη»: ρητή πρόσθεση — όχι ερώτηση «Το είπες δύο φορές».
        if(!tokens.some(t => MORE.has(t))) same.unsure = true;
        if(!qtyMissing) same.qtyMissing = false;
        checkQty(same);
        lastLine = same;
      } else {
        lines.push(line);
        if(correcting) correcting = false;
        lastLine = line;
      }
    }
    // Αριθμός που δεν ανήκει πουθενά («πέντε διακόπτες τρεις», «δύο πρίζες. Τρεις.») χανόταν σιωπηλά: ρωτάμε.
    const askQty = word => { if(!lastLine.qtyMissing && pending !== lastLine.qty && !lastLine.name.split(/[^\d,]+/).includes(fmtNum(pending))) checkQty(Object.assign(lastLine, {qtyWhy: 'corr', qtyWord: word})); };      // το «16» στο «ασφάλεια 16A» το γράφει ήδη το όνομα
    if(found && pending != null && lastLine?.mentions?.at(-1) != null) askQty(spoken(pendingAt, lastNum));
    for(const [item, said] of saidQty) if(!said && item.includes?.some(id => inclQty.has(id))){
      const l = lines.find(l => l.id === item.id);
      if(l) l.qtyMissing = true;
    }
    // Διόρθωση χωρίς επανάληψη υλικού («12 μέτρα σωλήνα, όχι, τελικά 15 μέτρα»): η νέα ποσότητα αντικαθιστά
    // εκείνη του ΑΜΕΣΩΣ προηγούμενου υλικού μόνο αν (α) υπάρχει ρητή λέξη διόρθωσης σε αυτή ή την προηγούμενη
    // φράση, (β) η φράση έχει μόνο ποσότητα/μονάδα/λέξεις διόρθωσης, (γ) η μονάδα είναι ρητά ίδια — χωρίς μονάδα
    // μόνο για τεμάχια. Αλλιώς ισχύει ό,τι πριν (η ποσότητα φαίνεται ως γραμμή για έλεγχο).
    // Ίδιοι κανόνες χωρίς λέξη διόρθωσης όταν η ποσότητα ΕΛΕΙΠΕ («πλακάκι 30 επί 60, δεκαπέντε τετραγωνικά»),
    // αλλά τότε μόνο με ρητά ίδια μονάδα.
    // Με ρητή διόρθωση («όχι, δώδεκα», «συγγνώμη δώδεκα», «θέλω να πω δώδεκα») ο σκέτος αριθμός παίρνει τη μονάδα
    // της γραμμής. «Όχι» + τον ΙΔΙΟ αριθμό («…, όχι δέκα») είναι άρνηση, όχι νέα ποσότητα: τίποτα δεν αλλάζει.
    const onlyCorrection = tokens.every((t, k) => toNumber(t) != null || unitOf(t) || corrWord(t, k) || FILLER.has(t));
    if(!found && pending != null && lastLine && (corrNear || lastLine.qtyMissing || lastLine.mentions?.at(-1) == null)){
      const numIdx = tokens.map((t, k) => toNumber(t) != null ? k : -1).filter(k => k >= 0);
      const units = tokens.map(unitOf).filter(Boolean);
      const oneNumber = numIdx.length && numIdx[numIdx.length - 1] - numIdx[0] + 1 === numIdx.length;
      const unitOk = units.length ? units.every(u => u === lastLine.unit) : corrNear;
      // Σκέτος αριθμός χωρίς μονάδα αλλάζει μόνο ποσότητα που ΕΙΠΩΘΗΚΕ: «θερμοσίφωνας 80 λίτρα όχι 120» είναι
      // μέγεθος, όχι 120 τεμάχια — ρωτάμε.
      const implicit = !units.length && !lastLine.qtyMissing && lastLine.mentions?.[0] == null;
      if(onlyCorrection && oneNumber && unitOk && !implicit){
        if(!(NEG.has(tokens[numIdx[0] - 1]) && pending === lastLine.qty)){
          Object.assign(lastLine, {qty: pending, qtyMissing: false, qtyWhy: undefined, qtyWord: undefined}); lastLine.mentions = [pending]; checkQty(lastLine);
        }
        continue;
      }
      // «12 μέτρα σωλήνα, όχι 15 τεμάχια»: διόρθωση με άλλη μονάδα — δεν αλλάζουμε μόνοι μας, η γραμμή ρωτάει.
      if(onlyCorrection && oneNumber && corrNear){
        Object.assign(lastLine, {qtyWhy: 'corr', qtyWord: seg.replace(/[.,;:!?]+$/, '')}); checkQty(lastLine);
        continue;
      }
    }
    // «όχι δέκα, …», «συγγνώμη, δεκαπέντε» χωρίς υλικό: διόρθωση ή άρνηση — ποτέ γραμμή «Όχι».
    if(!found && onlyCorrection && tokens.some(corrWord)) continue;
    if(found) continue;
    if(tokens.every(t => FILLER.has(t) || CORR.has(t) || NEG.has(t) || TALK.has(t))) continue;   // «όχι, συγγνώμη», «λοιπόν»
    const onlyQty = tokens.every(t => toNumber(t) != null || unitOf(t));
    if(onlyQty && lastLine && pending != null && (Number.isInteger(pending) || tokens.some(unitOf))) askQty(spoken(0, tokens.length - 1));
    if(!title && pending == null && !tokens.some(t => ORDINAL.test(t)) && isTitle(seg)) title = scrub(seg).replace(/[.,;:!?]+$/, '');
    else if(!onlyQty && (tokens.length >= 2 || pending != null || tokens[0].length >= 2)){ const entry = {seg}; unknown.push(entry); lastSum = priced(entry); }
  }

  // Υλικά που βγαίνουν από υπολογισμό (κόλλα, αρμόστοκος από τα πλακάκια), αν δεν ειπώθηκαν: προτείνονται για έλεγχο.
  for(const item of CATALOG.filter(c => c.per && !lines.some(l => l.id === c.id) && lines.some(l => l.id === c.per.from))){
    const {from, rate, unit, waste, pack} = item.per;
    const line = {...makeLine(item, 0, []), suggest: true,
      calc: {from, defRate: rate, rate: null, unit, waste, pack, srcUnit: CATALOG.find(c => c.id === from).unit}};
    line.qty = calcParts(line, lines).qty;
    lines.push(line);
  }
  // Εξαρτήματα χωρίς διάμετρο: του σωλήνα της προσφοράς (και καμπίνα στη διάσταση της ντουζιέρας), αν είναι ένας (αλλιώς η προεπιλογή — ορατή στην κάρτα).
  lines.forEach((l, i) => {
    const item = CATALOG.find(c => c.id === l.id);
    if(!item?.sameAs) return;
    const [from, kind] = item.sameAs, all = lines.filter(x => x.id === from), sizes = list => [...new Set(list.map(sizeIn).filter(Boolean))];
    // «Χαλκοσωλήνα και δύο γωνίες»: χωρίς πολυστρωματικό σωλήνα στην προσφορά, οι γωνίες είναι χαλκού. Δεν τις έχουμε, άρα ζητούν τιμή.
    if(!l.kindSaid && all.length && all.every(x => pipeKind(x) && !pipeKind(x).includes(kind)) && (!l.typeSaid || sizes(all).includes(sizeIn(l)))){
      const host = pipeKind(lines.slice(0, i).findLast(x => x.id === from) ?? all[0]), its = sizes(all.filter(x => pipeKind(x) === host));
      lines[i] = partOf(l, item, host, l.typeSaid || l.sizeCheck ? sizeIn(l) : its.length === 1 ? its[0] : '');
      return;
    }
    if(l.typeSaid || l.flag) return;
    const dia = sizes(all.filter(x => x.name.includes(kind))), o = dia.length === 1 && item.options.find(o => o.label === dia[0]);
    if(o) Object.assign(l, l.pick(o));
  });
  // Το ίδιο υλικό ειπώθηκε πάνω από μία φορά: «Το είπες δύο φορές: 1 ή 2;» (επιλογές: κάθε αναφορά και το σύνολο).
  for(const l of lines){
    const said = (l.mentions || []).map(m => m ?? (l.unit === 'τεμ.' ? 1 : null)).filter(m => m != null);
    if(said.length < 2 || !l.unsure) continue;
    const sum = Math.round(said.reduce((a, b) => a + b, 0) * 1000) / 1000;
    l.dupAsk = {times: l.mentions.length, opts: [...new Set([...said, sum])].sort((a, b) => a - b)};
    l.qty = sum;
  }
  const two = (line, heard) => heard ? {...line, price: undefined, heard} : line;      // «ξεβούλωμα λεκάνης 60 ευρώ. 70 ευρώ.»
  for(const w of works.reverse()) lines.splice(Math.min(w.at, lines.length), 0, two(workLine(w.seg), w.heard));      // στη σειρά που ειπώθηκαν
  for(const {seg, sure, heard} of unknown) lines.push(two(pricedUnknown(seg, sure), heard));
  // «Ξεβούλωμα λεκάνης, εργασία 70 ευρώ»: το ποσό είναι αυτής της δουλειάς. Αλλιώς το γράφει ξανά στη γραμμή, και χρεώνεται δύο φορές.
  const [only] = lines;
  if(lines.length === 1 && only.work && only.qty === 1 && only.price == null && !only.heard && labor?.cents){ only.price = labor.cents; labor = null; }

  return {title: title ? title[0].toLowerCase() + title.slice(1) : '', lines, labor};
}
