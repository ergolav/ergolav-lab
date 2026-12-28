// Μετατρέπει ελεύθερη ομιλία («δώδεκα μέτρα σωλήνα και μια λεκάνη…») ή σημειώσεις σε γραμμές προσφοράς.
import { CATALOG, WORK_WORDS, ROOM_WORDS } from './catalog.js';
import { parseAmount, toCents } from './number.js';

export const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ');
// Φωνητική μορφή: ανοχή στα συνηθισμένα ορθογραφικά (σολήνας/σωλήνας, λεκανι/λεκάνη, κολα/κόλλα).
export const phon = t => t.replace(/ει|οι/g, 'ι').replace(/αι/g, 'ε').replace(/[ηυ]/g, 'ι').replace(/ω/g, 'ο');

// Greeklish → ελληνικά («dwdeka metra swlina» → «δωδεκα μετρα σωλινα»).
const GL = [['th','θ'],['ch','χ'],['ps','ψ'],['ks','ξ'],['ou','ου'],['mp','μπ'],['a','α'],['b','μπ'],['c','κ'],['d','δ'],['e','ε'],
  ['f','φ'],['g','γ'],['h','η'],['i','ι'],['j','τζ'],['k','κ'],['l','λ'],['m','μ'],['n','ν'],['o','ο'],['p','π'],['q','κ'],['r','ρ'],
  ['s','σ'],['t','τ'],['u','ου'],['v','β'],['w','ω'],['x','χ'],['y','υ'],['z','ζ']];
const isLatin = t => /^[a-z]+$/.test(t);
const g = t => isLatin(t) ? greek(t) : t;          // greeklish token → ελληνικά (τα αγγλικά keywords ελέγχονται πρώτα)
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
const CORR = new Set(['οχι','συγγνωμη','συγνωμη','λαθοσ','τελικα','διορθωση','ενοω','δηλαδη']);
// Ρητές λέξεις διόρθωσης για ποσότητα ΧΩΡΙΣ επανάληψη υλικού («όχι, τελικά 15 μέτρα»).
const CORR_EXPLICIT = new Set(['οχι','τελικα','συγγνωμη','συγνωμη','διορθωση']);
// Λέξεις γεμίσματος — μια φράση μόνο από αυτές δεν είναι υλικό.
const FILLER = new Set(['λοιπον','εεε','εε','εμ','οκ','οκει','ναι','καλα','και','ρε','που','λεμε','ας','πουμε','τελοσ','παντων','αυτα','αυτο','ετσι']);

// Λόγια της κουβέντας: μόνα τους δεν είναι είδος («Και μετά.», «εντάξει», «αυτό ήταν», «τίποτα άλλο»). Με κάτι δίπλα δεν μετράνε.
const TALK = new Set(['μετα','υστερα','επειτα','επισησ','τωρα','ενταξει','ωραια','τιποτα','αλλο','αλλα','ηταν','ειναι','τελειωσα','τελειωσαμε','ετοιμο','ετοιμοσ','πεσ','γραψε','βαλε','σημειωσε','ακου','οριστε',
  'ευχαριστω','εντωμεταξυ','αρα','οποτε','μαλιστα','σωστα','για','να','δω','δουμε','περιμενε','μισο','λεπτο','κι','το','τα','τι','αυτη','αυτοσ','εδω','εκει','ακομα','ακομη','επιπλεον']);

function numberWord(t){
  if(UNITS[t] ?? TEENS[t] ?? TENS[t] ?? HUNDREDS[t] ?? FRAC[t] ?? EN_NUM[t]) return UNITS[t] ?? TEENS[t] ?? TENS[t] ?? HUNDREDS[t] ?? FRAC[t] ?? EN_NUM[t];
  // Μία λέξη 21–99: «εικοσιπέντε», «σαρανταεφτά», «ενενηνταεννιά» (ήταν σιωπηλά 1 / «δεν είπες ποσότητα»).
  for(const [k, v] of Object.entries(TENS)) if(t.startsWith(k) && UNITS[t.slice(k.length)]) return v + UNITS[t.slice(k.length)];
  // «δυόμισι», «τρεισήμισι», «εναμισι» → +0.5
  const m = t.match(/^(.+?)η?μισ[ιηυ]$/);
  if(m){ const base = UNITS[m[1]] ?? TEENS[m[1]]; if(base) return base + 0.5; }
  return null;
}

/** Αριθμός από token· null για ό,τι δεν είναι ποσότητα (τιμές €, ώρες, τηλέφωνα). */
function toNumber(tok, next = ''){
  if(/[€%:]/.test(tok) || /^(€|ευρω|eur|%)/.test(next)) return null;            // τιμή / ποσοστό / ώρα
  const d = tok.match(/^(\d+(?:[.,]\d+)?)/);
  if(d){
    if(d[1].replace(/\D/g, '').length >= 5) return null;                         // τηλέφωνο, κωδικός
    return parseFloat(d[1].replace(',', '.'));
  }
  return numberWord(tok) ?? (isLatin(tok) ? numberWord(greek(tok)) : null);
}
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
// «δέκα μέτρα σωλήνα, όχι δώδεκα». Μόνο αν μετά έρχεται σκέτη ποσότητα (αριθμός/μονάδα) — «…όχι τρεις λεκάνες» μένει όπως είναι.
function splitCorrection(seg){
  const words = seg.split(/\s+/), toks = words.map(w => norm(w).replace(/[«»'()".,;:!?]/g, ''));
  for(let k = 1; k < toks.length; k++){
    const phrase = CORR_PHRASE.every((w, j) => new RegExp(`^(${w})$`).test(toks[k + j] || ''));
    if(!CORR_EXPLICIT.has(toks[k]) && !phrase) continue;
    const tail = toks.slice(k + (phrase ? CORR_PHRASE.length : 1));
    if(!tail.some(t => toNumber(t) != null)) continue;
    if(!tail.every(t => toNumber(t) != null || unitOf(t) || CORR.has(t) || FILLER.has(t))) continue;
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
const SIZE_UNIT = {λιτρα:['vol','λ.',1], λιτρων:['vol','λ.',1], λ:['vol','λ.',1], εκατοστα:['len','εκ.',1], εκ:['len','εκ.',1], ποντουσ:['len','εκ.',1],
  χιλιοστα:['len','χιλ.',0.1], χιλ:['len','χιλ.',0.1], ιντσα:['inch','"',1], ιντσεσ:['inch','"',1], ιντσασ:['inch','"',1], χερι:['coat','χέρι',1], χερια:['coat','χέρια',1],
  θεσεων:['slot','θέσεων',1], θεσεισ:['slot','θέσεων',1], αμπερ:['amp','A',1],
  εξοδων:['out','εξόδων',1], εξοδουσ:['out','εξόδων',1], εξοδοι:['out','εξόδων',1], γουρνα:['bowl','γούρνα',1], γουρνεσ:['bowl','γούρνες',1], γουρνων:['bowl','γούρνες',1]};
const fmtNum = n => String(n).replace('.', ',');
const dimSize = (at, a, b) => ({at, kind:'dim', v:[a, b].sort((x, y) => x - y), label:`${fmtNum(a)}×${fmtNum(b)}`});
const DIA_WORDS = {δεκαπενταρ:15, δεκαεξαρ:16, εικοσαρ:20, πενηνταρ:50, εκατοδεκαρ:110};
const SIZE_GENITIVE = {τριων:3, τεσσαρων:4, τεσσερων:4};
const diameter = (at, value) => ({at, kind: 'diameter', v: [value], label: `Φ${value}`});

/** Θέσεις των tokens που είναι χαρακτηριστικά (δεν γίνονται ποσότητα) και τα μεγέθη που ειπώθηκαν. */
function attributes(tokens, inchNear = () => false){
  const at = new Set(), sizes = [];
  for(let i = 0; i < tokens.length; i++){
    const token = tokens[i], next = tokens[i + 1] || '';
    const metric = token.match(/^(?:[φf])(\d+)$|^(\d+)αρ(?:ι|α|ια|εσ|ιου)$/);
    const word = token.match(/^(.+αρ)(?:ι|α|ια|εσ|ιου)$/)?.[1];
    if(metric || Object.hasOwn(DIA_WORDS, word)){
      at.add(i); sizes.push(diameter(i, metric ? Number(metric[1] ?? metric[2]) : DIA_WORDS[word])); continue;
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
    const u = SIZE_UNIT[(tokens[a.end + 1] || '').replace(/\.$/, '')];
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

/** Μεγέθη ενός τύπου του καταλόγου, από την ετικέτα του («100 λ.», «80×120», «4 εξόδων», «1½ γούρνα») και τη διατομή (sec). */
const OPT_SIZES = new Map();
function optSizes(o){
  if(!OPT_SIZES.has(o)) OPT_SIZES.set(o, [...attributes(norm(o.label.replace('½', ',5')).split(/\s+/)).sizes,
    ...(o.sec ? [{kind: 'sec', v: [o.sec]}] : [])]);
  return OPT_SIZES.get(o);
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

function findItem(tokens, i){
  let before = i - 1;
  while(QUALIFIER_LINK.has(tokens[before])) before--;
  const tok = phon(g(tokens[i])), prev = phon(g(tokens[i - 1] || '')), prevContent = phon(g(tokens[before] || ''));
  const next = [tokens[i+1], tokens[i+2]].filter(Boolean).map(t => phon(g(t)));
  const en = isLatin(tokens[i]) ? tokens[i] : null;
  if(PAIRS.some(([a, b]) => prev.startsWith(a) && tok.startsWith(b))) return undefined;
  let all;                                                                   // όλη η φράση, για keywords με context
  const inPhrase = need => (all ??= tokens.map(t => [t, phon(g(t))])).some(forms => need.some(w => forms.some(t => t.startsWith(w))));
  return CATALOG.find(c => {
    const p = PH.get(c);
    const hit = (en && c.en?.includes(en)) || p.kw.some(([a, b]) => tok.startsWith(a) && (!b || (next[0] || '').startsWith(b)) &&
      (!p.ctx.has(a) || inPhrase(p.ctx.get(a))));
    return hit && !p.not.some(w => tok.startsWith(w)) && !p.after.some(k => prev.startsWith(k) || prevContent.startsWith(k)) &&
      !p.before.some(k => next.some(n => n.startsWith(k)));
  });
}

const hasAny = (tokens, kws) => tokens.some(t => kws.some(k => t.startsWith(k) || phon(g(t)).startsWith(phon(k))));

// Λογικά όρια ποσότητας ανά μονάδα· πάνω από αυτά η γραμμή ζητάει επιβεβαίωση.
const QTY_LIMIT = {'τεμ.':30, 'μ.':300, 'τ.μ.':200, 'σακί':60, 'κάδος':10, 'κατ.':3, 'kg':500, 'λ.':500};
// Μονάδες όπου η ποσότητα δεν «εννοείται» 1 — αν δεν ειπώθηκε, τη ζητάμε.
const MEASURED = new Set(['μ.', 'τ.μ.', 'σακί', 'kg', 'λ.', 'κάδος']);

// qtyWhy: λόγος ελέγχου πέρα από το όριο — 'unit' (αριθμός χωρίς μονάδα), 'unread' (ποσότητα που δεν διαβάστηκε).
function checkQty(line){
  line.qtyCheck = line.qty > (QTY_LIMIT[line.unit] ?? 100) || !!line.qtyWhy;
  return line;
}

function makeLine(item, qty, tokens, qtyMissing, {dim, said} = {}){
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
    const said0 = options.find(o => hasAny(tokens, o.kw));
    let picked = said0 ?? (family ? options.find(o => o.defaultForFamily) ?? options[0] : fallback);
    line.typeSaid = !!said0;
    if(picked && !fits(picked)) picked = undefined;
    // Μέγεθος που ειπώθηκε: μπαίνει ο τύπος με αυτό το μέγεθος, χωρίς ερώτηση. Αν δεν υπάρχει στον κατάλογο,
    // η γραμμή ρωτάει (τα δύο πιο κοντινά ή «Άλλο μέγεθος») — όχι σιωπηλά άλλο είδος.
    if(said?.millimetres != null && options.some(o => optSizes(o).some(s => s.kind === 'diameter'))) said = diameter(said.at, said.millimetres);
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
const UNIT_WORDS = [[/^(μ|μετρ|μετ|m|meters?|metres?)$|^μετρ/, 'μ.'], [/^(τμ|τετραγων|sqm|m2)/, 'τ.μ.'], [/^(τεμ|pcs|pieces?)/, 'τεμ.'], [/^σακ/, 'σακί'],
  [/^(κιλ|kg)/, 'kg'], [/^λιτ/, 'λ.'], [/^κουτ/, 'κουτί'], [/^(ζευγ|ζευγαρ)/, 'ζεύγος']];
const unitOf = tok => UNIT_WORDS.find(([re]) => re.test(tok))?.[1];
const wordTok = w => norm(w).replace(/[«»"'().,;:!?]/g, '');

// Λέξεις που δεν κάνουν μια φράση υλικό: άρθρα/προθέσεις, και ό,τι δείχνει ώρα, ημέρα, ποσό, τηλέφωνο, διεύθυνση,
// πρόσωπο («στις 10 το πρωί», «σε 3 μέρες», «οδός Ερμού 25», «κύριος Νικολάου»).
const STOP = new Set(['για','τον','την','τη','το','τα','του','τησ','των','στο','στη','στην','στον','στα','στουσ','στισ','σε','με','απο',
  'ο','η','οι','ενα','ενασ','μια','θα','να','πιο','ακομα','ακομη','ολα','ολο','αλλο','αλλα','που','πωσ','οτι','κι']);
const NOISE = /^(ωρα|ωρεσ|ωρων|πρωι|απογευμ|βραδ|μεσημερ|λεπτ(?:α|ο|ων)$|μερα$|μερασ$|μερεσ|ημερ(?:α|ασ|εσ|ων)$|εβδομαδ|μηνα|μηνεσ|τηλ$|τηλεφων|κινητ(?:ο|ου|α|ων)$|οδοσ|οδο$|λεωφ|οροφο|οροφων$|κυρι|ευρω|eur|φπα|ποσοστ|εργασ|αυριο|σημερα|μεθαυριο|χθεσ|δευτερα$|δευτερασ$|τριτη|τεταρτη|πεμπτ|παρασκευ|σαββατ|κυριακ|ιανουαρ|φεβρουαρ|μαρτι(?:ο|ου|οσ)$|μαρτη$|απριλ|μαιου|μαιοσ|ιουν|ιουλ|αυγουστ|σεπτεμβρ|οκτωβρ|νοεμβρ|δεκεμβρ)/;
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
function unknownLine(raw){
  const seg = scrub(raw);
  let qty = null, unit = '';
  const words = seg.split(/\s+/), toks = words.map(wordTok);
  let past = -1;                                                               // ως πού φτάνει ο αριθμός που διαβάστηκε
  const rest = words.filter((w, k) => {
    if(k <= past) return false;
    const t = toks[k];
    // Ολόκληρος ο αριθμός («πενήντα δύο τετραγωνικά σοβά» ήταν 50 «Δύο σοβά»). Τα «10 βατ» μένουν στο όνομα.
    const n = /^\d+(?:[.,]\d+)?$/.test(t) || isWordNumber(t) || isLatin(t) ? numAt(toks, k) : null;
    if(n && qty == null && !SPEC.test(toks[n.end + 1] || '')){ qty = n.n; past = n.end; return false; }
    const u = t.length <= 12 && unitOf(t);
    if(u && !unit && qty != null){ unit = u; return false; }
    return true;
  });
  while(rest.length && (TALK.has(wordTok(rest[0])) || ASK_WORDS.has(wordTok(rest[0])) || FILLER.has(wordTok(rest[0])) || STOP.has(wordTok(rest[0])) || CORR.has(wordTok(rest[0])))) rest.shift();
  const name = rest.join(' ').replace(/^[\s,.:-]+|[\s,.:;-]+$/g, '');
  const nouns = rest.map(wordTok).filter(t => /\p{L}{2,}/u.test(t) && !STOP.has(t) && !FILLER.has(t) && !CORR.has(t) && !NEG.has(t) && !ASK_WORDS.has(t));
  // «όχι σίτες», «χωρίς ντουλάπι»: άρνηση — όχι προϊόν. Το «όχι» δεν γίνεται ποτέ όνομα είδους.
  const keep = nouns.length > 0 && !toks.some(t => NOISE.test(t)) && !NEG.has(toks.find(Boolean) || '');
  // Δεν μπαίνει, αλλά έχει αριθμό και λέξη που δεν είναι ώρα, μέρα ή διεύθυνση («προκαταβολή 50 ευρώ»): η οθόνη το λέει, δεν το χάνει σιωπηλά.
  const lost = !keep && !toks.some(t => /^(οδοσ|οδο$|λεωφ|τηλ|κινητ)/.test(t)) && toks.some(t => toNumber(t) != null || MONEY.test(t) || EURO.test(t)) && nouns.some(t => !NOISE.test(t) && toNumber(t) == null && !EURO.test(t) && !MONEY.test(t));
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
/** Όλη η φράση είναι ΜΟΝΟ για την εργασία: ένα ποσό με «ευρώ» ή/και μια διάρκεια. Οτιδήποτε άλλο (αριθμός χωρίς «ευρώ»,
 *  «20 τετραγωνικά», «Φ20», «κουζίνας», «μαζί», «και υλικά», δεύτερο ποσό) → false, και η φράση δεν κόβεται. */
function onlyLabor(tokens){
  const timed = !!laborTime(tokens);
  let sums = 0;
  for(let i = 0; i < tokens.length; i++){
    const t = tokens[i];
    if(/^εργασια(σ)?$/.test(t) || LABOR_FILL.test(t)) continue;
    if(MONEY.test(t)){ sums++; continue; }
    if(timed && PER.test(t)){ if(DURATION.test(tokens[i + 1] || '')) i++; continue; }      // «την ώρα»: θα ρωτήσουμε
    const end = /^\d[\d.,]*$/.test(t) ? i : isWordNumber(t) ? numAt(tokens, i, {money: true})?.end : null;
    if(end == null) return false;
    if(EURO.test(tokens[end + 1] || '')) sums++; else if(!DURATION.test(tokens[end + 1] || '')) return false;
    i = end + 1;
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
  if(!head.some((_, i) => findItem(head, i)) || tail.some((_, i) => findItem(tail, i)) || !onlyLabor(tail) || !laborAmount(tail)) return [seg];
  return [raw.slice(0, at).join(' '), raw.slice(at).join(' ')];
}

// ── Εργασία πάνω σε κάτι που υπάρχει ήδη: «ξεβούλωμα λεκάνης», «επισκευή θερμοσίφωνα», «ξήλωμα νιπτήρα» ──
// Δεν χρεώνει ΚΑΙΝΟΥΡΓΙΟ είδος: γίνεται γραμμή εργασίας με το όνομα που ειπώθηκε, και την τιμή την γράφει ο τεχνικός.
// Όχι η «αλλαγή» και η «αντικατάσταση»: εκεί μπαίνει καινούργιο.
const SERVICE = /^(ξεβουλω|ξεβουλον|βουλωμεν|βουλωσ|αποφραξ|αποφρασ|ξεφραξ|επισκευ|επιδιορθω|μερεμετ|καθαρισ|καθαριζ|συντηρησ|σερβισ$|ελεγχο|ελεγχω|ελεγξ|ρυθμιση$|μετακιν|σταζει$|σταζουν$)/;
const TEAR = /^(ξηλω|αποξηλω|καθαιρεσ|απεγκαταστασ|ξεμοντ)/, TEAR_OFF = new Set(['tile', 'screed', 'plaster', 'drywall', 'waterproof']);
const GEN_END = /(ου|ησ|ων)$/;                  // «διακόπτης ελέγχου», «υλικά καθαρισμού»: προσδιορίζει, δεν είναι η εργασία
const FITS = /^(με|μαζι|συν|βαλ|βαζ|τοποθετ|εγκαταστ|αλλαγ|αλλαζ|αλλαξ|αντικατ|νεο|νεα|νεασ|νεου|καινουρ)/;      // από εδώ και πέρα μπαίνει κάτι
const cleanTokens = seg => norm(seg).split(/\s+/).map(t => t.replace(/[«»'()"]/g, '').replace(/[.,;:!?]+$/, ''));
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
const MASC = /(ηρασ|ωνασ|ακασ|ηνασ|υτησ|πτησ|ητησ|ατησ)$/, MASC_GEN = /(ηρα|ωνα|ακα|ηνα|υτη|πτη)$/;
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
// ── Παύση ──
// Η φωνή βάζει τελεία ή κόμμα όπου σταματά ο τεχνικός: «Ένας πίνακας. 36.», «Θερμοσίφωνας. 120 λίτρα.», «Ξεβούλωμα λεκάνης. 80 ευρώ.» Ο αριθμός ήταν
// μόνος του, χανόταν σιωπηλά, και έμπαινε το συνηθισμένο μέγεθος. Ό,τι δεν στέκεται μόνο του ενώνεται με αυτό που αφορά. Ποσότητα με μονάδα
// («Σωλήνας. 12 μέτρα.») και διορθώσεις («…, όχι, δώδεκα») τις χειρίζεται ήδη το parse: δεν τις αγγίζουμε.
function joinPauses(segs){
  const out = [], list = segs.map(s => (s || '').trim()).filter(Boolean);
  const plain = t => t.every(w => !CORR.has(w) && !NEG.has(w)), itemsOf = t => t.map((_, k) => findItem(t, k)), number = (t, k) => numAt(t, k, {money: true});
  for(let i = 0; i < list.length; i++){
    const t = cleanTokens(list[i]).filter(Boolean), prev = out.at(-1), p = prev ? cleanTokens(prev).filter(Boolean) : [];
    const a = number(t, 0), rest = a ? t.slice(a.end + 1) : [], join = () => { out[out.length - 1] = prev.replace(/[.,;:!?]+$/, '') + ' ' + list[i]; };
    if(t.length && plain(t) && plain(p)){
      const money = MONEY.test(t[0]) ? t.slice(1) : a && EURO.test(rest[0] || '') ? rest.slice(1) : null;
      if(money && money.every(w => /^(με|χωρισ|συν|φπα|το|η|την|ο|ενα|μια|ενασ|καθε|μετρο|κομματι|τεμαχιο|ολα|ολεσ|μαζι)$/.test(w)) && (workAt(p) || (p.length === 1 && /^εργασια$/.test(p[0])) || p.some((_, k) => findItem(p, k)) || p.some(isContent)) && !p.some(w => EURO.test(w) || MONEY.test(w))){ join(); continue; }
      if(a && (!rest.length || (rest.length === 1 && SIZE_UNIT[rest[0]]))){
        const items = itemsOf(p), k = items.findLastIndex(Boolean), said = k >= 0 && p.some((_, j) => number(p, j)), sized = attributes(p).sizes.length > 0;
        if(k >= 0 && !sized && (rest.length || sizeAfter(items[k], p[k], a.n, true, said))){ join(); continue; }
        if(k >= 0 && !said && !rest.length && items[k].unit === 'τεμ.'){ join(); continue; }      // «Πρίζες. 5.» Όχι σε μέτρα: εκεί ρωτάμε
        const next = list[i + 1] && cleanTokens(list[i + 1]).filter(Boolean);
        if(!rest.length && next && findItem(next, 0) && !next.some((_, j) => number(next, j))){ list[i + 1] = `${list[i]} ${list[i + 1]}`; continue; }      // «Δύο. Πρίζες.»
      }
      // Μία λέξη σε γενική: «Ανεμιστήρας. Οροφής.», «Ξεβούλωμα. Λεκάνης.» Οι αρσενικές ονομαστικές («διακόπτης», «πίνακας») είναι νέο είδος.
      const last = p.at(-1) || '', work = SERVICE.test(last) || TEAR.test(last);
      if(t.length === 1 && !a && p.length && (work ? /(ησ|ασ|ου|ων)$/.test(t[0]) || MASC_GEN.test(t[0]) : /([^τ]ησ|ου|ων)$/.test(t[0])) && !MASC.test(t[0]) && isContent(t[0]) && isContent(last)){ join(); continue; }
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
  return /^((το|τη|την|η|ο|ανα|καθε) )?(ενα|μια|ενασ|καθε|καθενα|κομματι|τεμαχιο|μετρο|τετραγωνικο|σακι|κιλο|εκαστ)/.test(w) ? 'unit' : /^((και )?(ολα|ολεσ|ολοι|μαζι|συνολο|συνολικα)|και (τα|οι|τισ|τουσ) )/.test(w) ? 'total' : '';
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
function pricedUnknown(seg){
  const raw = seg.split(/\s+/).filter(Boolean), t = cleanTokens(seg), m = moneyIn(t);
  if(m.length !== 1 || m[0].cents == null || t.some(w => NOT_PRICE.test(w))) return unknownLine(seg);
  const per = perWhat(t.slice(m[0].to + 1)), line = unknownLine(raw.slice(0, m[0].from).join(' '));
  if(!line.keep || !line.name) return unknownLine(seg);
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
  const known = item.options.flatMap(optSizes).find(s => s.v.length === 1 && ['slot', 'vol', 'len', 'amp', 'out'].includes(s.kind) && s.v[0] === n);
  if(known) return known;
  const s = item.options.flatMap(optSizes).find(s => s.v.length === 1 && ['slot', 'vol', 'len'].includes(s.kind));
  return alone && s && n >= 5 ? {kind: s.kind, v: [n], label: `${fmtNum(n)} ${{slot: 'θέσεων', vol: 'λ.', len: 'εκ.'}[s.kind]}`} : null;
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
  let title = '', correcting = false, lastLine = null, prevCorr = false, labor = null;
  for(const rawSeg of joinPauses(text.split(SPLIT)).flatMap(splitCorrection).flatMap(splitLabor).flatMap(splitWork)){
    const seg = rawSeg.trim();
    if(!seg) continue;
    // Η κάθετος χωρίζει λέξεις, εκτός από ίντσες («3/4»).
    const tokens = norm(seg).split(/[\s\-–—]+/).flatMap(t => /^\d\/\d{1,2}"?$/.test(t) ? [t] : t.split('/'))
      .map(t => t.replace(/[«»'()]/g, '').replace(/"(?!$)/g, '')).filter(Boolean);
    // «Εργασία 1.200 ευρώ»: ποσό για την εργασία της δουλειάς — όχι γραμμή υλικού.
    const candidates = tokens.map((_, k) => findItem(tokens, k));
    if(tokens.some(t => t.startsWith('εργασ')) && !candidates.some(Boolean) && !workAt(cleanTokens(seg))){
      const a = laborAmount(tokens);
      if(a){
        // Διάρκεια: στην ερώτηση δείχνουμε τις λέξεις όπως γράφτηκαν, με τους τόνους τους.
        const raw = seg.split(/\s+/), at = raw.findIndex((_, k) => a.ask && norm(raw.slice(k, k + 2).join(' ')).replace(/[.,;:!?]+$/, '') === a.ask);
        labor = at < 0 ? a : {ask: raw.slice(at, at + 2).join(' ').replace(/[.,;:!?]+$/, '')};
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
        if(!tokens.slice(0, job.at).some(t => NEG.has(t))) works.push({seg, at: lines.length});
        prevCorr = false; lastLine = null;
        continue;
      }
      if(catalog) for(let k = 0; k < candidates.length; k++) if(candidates[k] && candidates[k].id !== 'demolition') candidates[k] = undefined;
    }
    const gone = swapped(tokens, candidates);
    if(gone >= 0){ const id = candidates[gone].id; candidates.forEach((c, k) => { if(c?.id === id) candidates[k] = undefined; }); }
    let pending = null, pendingAt = -1, found = 0, lastNum = -2;
    // Η σκέτη «μισή» αφορά διάσταση σε εξάρτημα με σπείρωμα, εκτός αν ακολουθεί μονάδα ποσότητας.
    const attr = attributes(tokens, k => (candidates.slice(0, k).findLast(Boolean) ?? candidates.slice(k + 1).find(Boolean))?.inch);
    // Τα ποσά δεν είναι ποτέ ποσότητα: το «εξήντα πέντε ευρώ» γινόταν 65 τεμάχια.
    const money = moneyIn(tokens), notPrice = tokens.some(t => NOT_PRICE.test(t));
    for(const m of money) for(let k = m.from; k <= m.to; k++) attr.at.add(k);
    const used = new Set(attr.at), seen = new Set(), saidQty = new Map(), inclQty = new Set();
    const items = candidates.map((item, k) => used.has(k) ? null : item);
    // Υλικό που το περιέχει ήδη άλλο υλικό της ίδιας φράσης («νιπτήρας με έπιπλο») δεν χρεώνεται χωριστά.
    const included = new Set(items.flatMap((it, k) =>
      it && !tokens.slice(Math.max(0, k - 3), k).some(t => NEG.has(t)) ? it.includes || [] : []));
    // Μέγεθος για το υλικό στη θέση i: όσα ειπώθηκαν μέχρι το επόμενο υλικό, αλλιώς από το προηγούμενο ως εδώ.
    const sizesFor = (i, list) => {
      const prev = items.findLastIndex((it, k) => it && it !== items[i] && k < i), next = items.findIndex((it, k) => it && it !== items[i] && k > i);
      const after = list.filter(d => d.at > i && (next < 0 || d.at < next));
      return after.length ? after : list.filter(d => d.at < i && d.at > prev).reverse();
    };
    const cp = corrPhraseAt(tokens), corrWord = (t, k) => CORR.has(t) || (cp >= 0 && k >= cp && k < cp + CORR_PHRASE.length);
    if(tokens.some(corrWord)) correcting = true;
    const corrHere = tokens.some(t => CORR_EXPLICIT.has(t)) || cp >= 0, corrNear = corrHere || prevCorr;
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
      // Διατομή που λέγεται σκέτη αμέσως μετά («καλώδιο 2,5»): τύπος, όχι ποσότητα — μόνο αν υπάρχει ακριβώς στον κατάλογο
      // και δεν ακολουθεί μονάδα ποσότητας («καλώδιο 4 μέτρα» = 4 μ.).
      let bare;
      const bn = used.has(i + 1) || !tokens[i + 1] ? null : toNumber(tokens[i + 1], tokens[i + 2]);
      if(bn != null && !unitOf(tokens[i + 2] || '') && item.options?.some(o => o.sec === bn)){
        bare = {kind: 'sec', v: [bn], label: fmtNum(bn)};
        used.add(i + 1);
      } else if(bn != null && !unitOf(tokens[i + 2] || '') && !SIZE_UNIT[tokens[i + 2]]){
        const more = items.some((it, k) => k > i + 1 && it && it !== item);
        bare = sizeAfter(item, tokens[i], bn, !more, pending != null) ?? undefined;
        if(bare) used.add(i + 1);
      }
      // Ειπώθηκε μονάδα αμέσως μετά τον αριθμό («δέκα μέτρα», «σωλήνας 12 μ.»);
      let unitSaid = pending != null && !!unitOf(tokens[lastNum + 1] || '');
      // Ποσότητα μετά το υλικό («σωλήνας 12 μέτρα»): ψάχνουμε μέχρι το επόμενο υλικό.
      if(pending == null){
        for(let j = i + 1; j < tokens.length && (!items[j] || items[j] === item); j++){
          if(used.has(j)) continue;
          // Και σύνθετος αριθμός από λέξεις («αρμόστοκος είκοσι εννέα σακιά» = 29· ήταν σιωπηλά 20).
          const a = numAt(tokens, j);
          if(a){ pending = a.n; unitSaid = !!unitOf(tokens[a.end + 1] || ''); for(let k = j; k <= a.end; k++) used.add(k); break; }
        }
      }
      const qtyMissing = pending == null;
      saidQty.set(item, saidQty.get(item) || !qtyMissing);
      const mention = qtyMissing ? null : pending;
      const qty = pending ?? 1;
      pending = null;
      const line = makeLine(item, qty, tokens, qtyMissing, item.sizeInName
        ? {dim: sizesFor(i, attr.sizes.filter(d => d.kind === 'dim'))[0]?.label}
        : item.inch && !item.options
          ? {dim: sizesFor(i, attr.sizes.filter(d => ['inch', 'diameter'].includes(d.kind))).map(d => d.label).join(' → ')}
          : {said: bare ?? sizesFor(i, attr.sizes)[0]});
      line.mentions = [mention];
      // Η τιμή του: το ποσό ανάμεσα σε αυτό και στο επόμενο είδος. Ένα και καθαρό, αλλιώς μόνο το λέμε (heard) και δεν αλλάζουμε τίποτα.
      const until = items.findIndex((it, k) => k > i && it && it !== item), own = money.filter(m => m.from > i && (until < 0 || m.from < until));
      if(own.length === 1 && own[0].cents > 0 && !notPrice) line.quoted = {cents: own[0].cents, per: perWhat(tokens.slice(own[0].to + 1)), vat: tokens.slice(own[0].to + 1, until < 0 ? undefined : until).some((t, k, a) => VAT.test(t) && a[k - 1] !== 'χωρισ')};
      else if(own.length) line.heard = own.map(m => tokens.slice(m.from, m.to + 1).join(' ').replace(/ ?(ευρω|eur|euro)$/, '€')).join(', ');
      // «τρία καλώδια»: αριθμός χωρίς μονάδα σε είδος που μετριέται σε μ./τ.μ. — κρατάμε τον αριθμό, ρωτάμε.
      if(!qtyMissing && !unitSaid && NEEDS_UNIT.has(line.unit)) line.qtyWhy = 'unit';
      // «εικοσιπεν μέτρα»: ποσότητα που δεν διαβάστηκε — ποτέ σιωπηλά 1, ούτε σε τεμάχια.
      if(qtyMissing && unread){ Object.assign(line, {qtyMissing: true, qtyWhy: 'unread', qtyWord: unread}); }
      checkQty(line);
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
    if(!found && pending != null && lastLine && (corrNear || lastLine.qtyMissing)){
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
    if(!title && pending == null && isTitle(seg)) title = scrub(seg).replace(/[.,;:!?]+$/, '');
    else if(!onlyQty && (tokens.length >= 2 || pending != null || tokens[0].length >= 2)) unknown.push(seg);
  }

  // Υλικά που βγαίνουν από υπολογισμό (κόλλα, αρμόστοκος από τα πλακάκια), αν δεν ειπώθηκαν: προτείνονται για έλεγχο.
  for(const item of CATALOG.filter(c => c.per && !lines.some(l => l.id === c.id) && lines.some(l => l.id === c.per.from))){
    const {from, rate, unit, waste, pack} = item.per;
    const line = {...makeLine(item, 0, []), suggest: true,
      calc: {from, defRate: rate, rate: null, unit, waste, pack, srcUnit: CATALOG.find(c => c.id === from).unit}};
    line.qty = calcParts(line, lines).qty;
    lines.push(line);
  }
  // Εξαρτήματα χωρίς διάμετρο: του σωλήνα της προσφοράς, αν είναι ένας (αλλιώς η προεπιλογή — ορατή στην κάρτα).
  for(const l of lines){
    const item = CATALOG.find(c => c.id === l.id);
    if(!item?.sameAs || l.typeSaid || l.flag) continue;
    const [from, kind] = item.sameAs;
    const dia = [...new Set(lines.filter(x => x.id === from && x.name.includes(kind)).map(x => x.name.match(/Φ\d+/)?.[0]).filter(Boolean))];
    const o = dia.length === 1 && item.options.find(o => o.label === dia[0]);
    if(o) Object.assign(l, l.pick(o));
  }
  // Το ίδιο υλικό ειπώθηκε πάνω από μία φορά: «Το είπες δύο φορές: 1 ή 2;» (επιλογές: κάθε αναφορά και το σύνολο).
  for(const l of lines){
    const said = (l.mentions || []).map(m => m ?? (l.unit === 'τεμ.' ? 1 : null)).filter(m => m != null);
    if(said.length < 2 || !l.unsure) continue;
    const sum = Math.round(said.reduce((a, b) => a + b, 0) * 1000) / 1000;
    l.dupAsk = {times: l.mentions.length, opts: [...new Set([...said, sum])].sort((a, b) => a - b)};
    l.qty = sum;
  }
  for(const w of works.reverse()) lines.splice(Math.min(w.at, lines.length), 0, workLine(w.seg));      // στη σειρά που ειπώθηκαν
  for(const u of unknown) lines.push(pricedUnknown(u));

  return {title: title ? title[0].toLowerCase() + title.slice(1) : '', lines, labor};
}
