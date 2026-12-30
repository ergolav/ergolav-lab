// Να μην τρέχει μέσα σε ξένο iframe (clickjacking — η CSP μέσω <meta> δεν υποστηρίζει frame-ancestors).
if(window.top !== window.self){
  document.body.innerHTML = '<p style="padding:24px;font:17px system-ui">Η εφαρμογή ανοίγει μόνο απευθείας, όχι μέσα σε άλλη σελίδα.</p>';
  throw new Error('framed');
}
import { parse, calcParts, lineFor, forTrade } from './parse.js';
import { createMic, micSupported, VOICE_OFFLINE } from './mic.js';
import { readNotes, shrink, getKey, setKey, forgetKey, canRememberKey, isKeyRemembered, keyProvider } from './photo.js';
import { makePdf, shareFiles, download } from './share.js';
import { mountInstallation } from './installation-ui.js';
let installationPanel=null;
import { mountAnalysis } from './analysis-ui.js';
let analysisPanel = null;
import { parseAmount, toCents, formatEur, formatQty } from './number.js';
import { tiers, priceKey, history, remember, ageLabel, isStale, ageDays, loadAll } from './prices.js';
import { registerCustom, migrateCustom, refFor, refStatus, enoughSources, offersFor, createPriceSync, priceDate, ownPrice, CHECK_DAYS } from './price-watch.js';
import { loadProfile, saveProfile, initials, takeQuoteNo, lastQuoteNo, getLogo } from './profile.js';
import { fitImage } from './image.js';
import { dressUp, isHoliday } from './holiday.js';
import { saveWork, readWork, dropWork, packLine, unpackLine } from './unfinished.js';
import { listQuotes, getQuote, saveQuote, updateQuote, migrateQuotes, ensureIds, newId, setViewer, claimUnowned, signQuote, linkQuote } from './history.js';
import { createQuoteSync } from './sync.js';
import { createSettingsSync, claimDevice, unsure, answer, wipeAccountData, pendingCount as settingsPending, loadVat, saveVat, SYNCED_KEYS } from './settings-sync.js';
import { mountWhen } from './when-ui.js';
import { mountCalendar } from './calendar-ui.js';
import { mountAccount } from './account-ui.js';
import { mountProductCatalog } from './product-catalog-ui.js';
import { makeSignature, signatureState, acceptanceHtml, signedWhen } from './signature.js';
import { mountSignaturePad } from './signature-ui.js';
import { mountClients } from './clients-ui.js';
import { setViewer as setClientViewer, claimUnowned as claimClients, getClient, listClients, clientOwners, saveClient } from './clients.js';
import { setViewer as setLocationViewer, claimUnowned as claimLocations, migrateLegacy, repairOwners, deleteLocationsOf, listLocations,
  getLocation, placeText } from './locations.js';
import { syncLocations, pendingCount as locationsPending } from './locations-sync.js';
import { createGeocoder, typeahead } from './geocode.js';
import { mountAddressBox, searchDown, markSearch, areaOf } from './address-box.js';
import { mountLocations } from './locations-ui.js';
import { recipient, recipientHtml, techContact, signsHtml, titleCase } from './pdf-parts.js';
import { getStamp, setStamp, setViewer as setStampViewer } from './stamp.js';
import { suggest as suggestClients } from './clients.js';
import { getTerms, depositHtml, footHtml, setViewer as setTermsViewer } from './terms.js';
import { dayPlan } from './day-map.js';
import { setViewer as setExpenseViewer } from './expenses.js';
import { localData, deviceOnly, eraseLocal, sharedWith, staysShared } from './device-data.js';
import { getWorkArea, reference, setCity, setShop, setViewer as setAreaViewer } from './work-area.js';
import { findCities, exactCity, cityById, CITIES } from './cities.js';
import { mountMapSection } from './map-section.js';
import { messageFor, CREDIT_HTML } from './geocode.js';
import { syncClients, pendingCount as clientsPending } from './clients-sync.js';
import * as market from './market-prices.js';
import { authGate, storedSession, cameBack } from './account.js';
import { registerSW, takeDraft, SW_ENABLED } from './offline.js';
import { mountPhoneBack } from './phone-back.js';
import { watchNet, online, probe, onNet, NO_NET } from './net.js';
import * as CONFIG from './config.js';
import { isTeam, flagsFor, pilotFor, playFor, introFor, outsideFor, visionFor } from './team.js';
import { trialFor, joined, invited, lastDay, inviteUrl } from './trial.js';
import { record } from './consent.js';
import { setMetering } from './allaxe-store.js';
import { mountHelp } from './help.js';
// Κατάλογος προϊόντων: κρυφός μέχρι τις άδειες προμηθευτών (src/config.js). Μόνο το true τον ανοίγει.
const PRODUCT_CATALOG_ENABLED = CONFIG.PRODUCT_CATALOG_ENABLED === true;
// Γύρισε από το Google σε άλλη έκδοση από αυτήν που έφυγε: συνεχίζει στη δική του. Από το /app/ αλλάζει σελίδα, και εδώ δεν τρέχει τίποτα άλλο.
const cameFrom = cameBack();
if(cameFrom && CONFIG.INTERNAL_BUILD !== true){ location.replace(cameFrom); await new Promise(() => {}); }
if(cameFrom) window.history.replaceState(window.history.state, '', cameFrom);
// Εσωτερική έκδοση /max/ (docs/max.md, src/team.js): η ομάδα βλέπει τους διακόπτες του MAX_FLAGS. Αποφασίζεται στο
// άνοιγμα από την αποθηκευμένη συνεδρία· στη σύνδεση/αποσύνδεση η σελίδα ξαναφορτώνει. Στο /app/ πάντα false.
const pilotOwner = CONFIG.INTERNAL_BUILD === true && storedSession()?.user;
const TEAM = CONFIG.INTERNAL_BUILD === true && await isTeam(storedSession()?.user?.email);
// Δοκιμή με υδραυλικούς (src/trial.js, docs/pilot.md): με πρόσκληση, η νέα έκδοση και εκτός ομάδας. ENDED: πέρασε η ημερομηνία, βλέπει μόνο ό,τι έχει φτιάξει.
const trial = await trialFor({team: TEAM, search: location.search, user: storedSession()?.user});
const TRIAL = !!trial.state, ENDED = trial.state === 'over';
// Όποιος είναι στη δοκιμή δεν μετριέται, ούτε στη νέα έκδοση ούτε στο /app/ (legal/trial.html).
if(TRIAL || invited(storedSession()?.user)) setMetering(false);
// Αιτήματα με τη βάση (REQUESTS_ENABLED). Στο /max/ ισχύει και πριν από τη σύνδεση, που δεν ξέρουμε ακόμα αν είναι της ομάδας. Στη δοκιμή ποτέ.
const LIVE = CONFIG.INTERNAL_BUILD === true && !TRIAL && (CONFIG.REQUESTS_ENABLED === true || CONFIG.MAX_FLAGS.REQUESTS_ENABLED === true);
// Έφυγε για το Google αλλά αυτό δεν είναι επιστροφή (?code, ?error, ή «πίσω» μέσα σε 2′ χωρίς σύνδεση): το αίτημα που περίμενε σβήνει.
if(LIVE) try {
  const at = +sessionStorage.getItem('ergolav.play.return'), age = Date.now() - at, back = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  if(at && !(age < 30 * 60e3 && /[?&](code|error)=/.test(location.search)) && !(back && age < 2 * 60e3 && !storedSession())) sessionStorage.removeItem('ergolav.play.return');
} catch { /* ιδιωτική περιήγηση */ }
const vision = visionFor(TEAM, location.search);
const roleModule = vision.roles ? await import('./max-roles.js' + new URL(import.meta.url).search) : null;
const networkModule = vision.network ? await import('./max-network-ui.js' + new URL(import.meta.url).search) : null;
const clubModule = vision.club ? await import('./max-club.js' + new URL(import.meta.url).search) : null;
const PLAY = TRIAL ? !!storedSession() : TEAM && playFor(TEAM, location.search);
const contactEnabled = TEAM && !PLAY && CONFIG.MAX_FLAGS.CONTACT_ENABLED === true &&
  !new URLSearchParams(location.search).getAll('pilot').includes('1');
let roles, club;
const PILOT = PLAY || (TEAM && pilotFor(TEAM, location.search));
const INTRO = TRIAL ? authGate().locked : introFor(authGate().locked, location.search);
const OUTSIDE = !TRIAL && outsideFor(TEAM, !!storedSession(), location.search);
// Ξεκινούν μαζί με το επόμενο, αντί να περιμένει το ένα το άλλο: σε αργό δίκτυο κάθε αναμονή φαίνεται. Αν κάτι λείψει, το λέει το await πιο κάτω.
for(const f of [TRIAL && './play-trial.js', PILOT && './pilot-sends.js']) if(f) void import(f + new URL(import.meta.url).search).catch(() => {});
const playModule = PLAY || INTRO ? await import('./play-preview.js' + new URL(import.meta.url).search) : null;
const outsideModule = OUTSIDE ? await import('./play-outside.js' + new URL(import.meta.url).search) : null;
const trialModule = TRIAL ? await import('./play-trial.js' + new URL(import.meta.url).search) : null;
// Έγραψε αίτημα και περίμενε τη σύνδεση; Το κοιτάμε πριν σβηστεί, πιο κάτω.
const unsent = OUTSIDE && (() => { try { return JSON.parse(sessionStorage.getItem('ergolav.play.draft')).uid === pilotOwner.id; } catch { return false; } })();
// Κανένα αίτημα, στοιχείο ή φωτογραφία της προεπισκόπησης δεν μένει στην καρτέλα όταν ανοίγει σελίδα που δεν την έχει (/app/, απλό /max/,
// ή λογαριασμός εκτός ομάδας). Για όποιον δεν την άνοιξε ποτέ, δεν υπάρχει τίποτα να σβηστεί.
if(!playModule) try { for(const k of Object.keys(sessionStorage)) if(k.startsWith('ergolav.play.') && k !== 'ergolav.play.seen') sessionStorage.removeItem(k); } catch { /* ιδιωτική περιήγηση */ }
playModule?.dropUnowned();      // αντιγραμμένη ή επαναφερμένη καρτέλα: αίτημα χωρίς λογαριασμό δεν το παίρνει κανείς
playModule?.ownTab(storedSession()?.user?.id);      // άλλος λογαριασμός στην ίδια καρτέλα: τίποτα από τον προηγούμενο
if(LIVE) try { sessionStorage.removeItem('ergolav.play.return'); } catch { /* τίποτα */ }
let play = null, playHome = null;
let jumped = null;            // πάτησε ειδοποίηση ενώ έκανε κάτι άλλο: {back, writing, unsaved}, πού γυρίζει με το «Πίσω» (openJob)
let moving = false;           // μόλις συνδέθηκε λογαριασμός με άλλες οθόνες από αυτής της σελίδας: ως το ξαναφόρτωμα δεν ανοίγει καμία
let reloading = false;        // η σελίδα ξαναφορτώνει ήδη: το «πίσω» του κινητού δεν αγγίζει το ιστορικό (src/phone-back.js)
function reload(){ reloading = true; location.reload(); }
// Ο λογαριασμός φορτώνει λίγο μετά τη σελίδα: περιμένουμε, αντί να πούμε «χωρίς σύνδεση».
const PHOTOS = LIVE && (CONFIG.REQUEST_PHOTOS_ENABLED === true || CONFIG.MAX_FLAGS.REQUEST_PHOTOS_ENABLED === true);
const getDb = async () => {
  if(!online()) await probe();      // απέτυχε πριν λίγο: πρώτα κοιτά αν γύρισε το σήμα, ώστε το «Δοκίμασε ξανά» να δοκιμάζει
  for(let i = 0; i < 40 && online(); i++){ const db = await authUi?.db?.(); if(db) return db; await new Promise(r => setTimeout(r, 250)); }
  return null;
};
// Ειδοποιήσεις για νέα αιτήματα (REQUEST_PUSH_ENABLED, docs/push.md). Και στο απλό /max/, ώστε η αποσύνδεση από εκεί να τις σταματά.
// updates: και οι προσωπικές, δηλαδή απάντηση, επιλογή, προσφορά (REQUEST_UPDATES_ENABLED).
const PUSH = LIVE && SW_ENABLED && (CONFIG.REQUEST_PUSH_ENABLED === true || CONFIG.MAX_FLAGS.REQUEST_PUSH_ENABLED === true);
const push = PUSH ? (await import('./push.js' + new URL(import.meta.url).search)).createPush({user: () => storedSession()?.user?.id ?? null, db: getDb,
  url: CONFIG.SUPABASE_URL, anonKey: CONFIG.SUPABASE_ANON_KEY, updates: CONFIG.REQUEST_UPDATES_ENABLED === true || CONFIG.MAX_FLAGS.REQUEST_UPDATES_ENABLED === true}) : null;
// Πάτημα σε ειδοποίηση πριν ετοιμαστεί η σελίδα: περιμένει, όπως και το ?job= της διεύθυνσης. openMine: δικό του αίτημα, στην πλευρά του πελάτη.
let openJob = id => push.keep(id), openMine = id => push.keep(id, 'mine');
if(push){
  if(!storedSession()) void push.leave('gone');      // ποτέ ειδοποιήσεις σε συσκευή χωρίς λογαριασμό
  push.arrive();
  navigator.serviceWorker?.addEventListener('message', e => { if(typeof e.data?.job === 'string') void openJob(e.data.job); else if(typeof e.data?.mine === 'string') void openMine(e.data.mine); });
}
const live = LIVE ? playModule?.createLive({photos: PHOTOS, safety: CONFIG.REQUEST_SAFETY_ENABLED === true || CONFIG.MAX_FLAGS.REQUEST_SAFETY_ENABLED === true, current: () => storedSession()?.user?.id, getDb, announce: push && ((...what) => push.announce(...what))}) ?? null : null;
// Η δημόσια εφαρμογή δεν εισάγει τα modules του τεστ. Κρατάμε το ?v του Pages.
const [jobsModule, sendsModule] = PILOT || vision.workbench ? await Promise.all([
  PLAY ? null : import('./pilot-jobs-ui.js' + new URL(import.meta.url).search),      // «Εργασίες και εισπράξεις»: όχι στη νέα έκδοση
  PILOT ? import('./pilot-sends.js' + new URL(import.meta.url).search) : null
]) : [];
const FLAGS = TRIAL && PLAY ? {...CONFIG, ...CONFIG.TRIAL_FLAGS} : PILOT && !PLAY ? {...flagsFor(TEAM), MAP_ENABLED: false} : flagsFor(TEAM);
// Demo (src/config.js): γραμμή «Δοκιμαστική έκδοση» και χωρίς ονόματα καταστημάτων. Μόνο το false τα βγάζει.
const DEMO_MODE = FLAGS.DEMO_MODE !== false;
// Προσφορές, πελάτες, υπογραφές και τιμές στον λογαριασμό (docs/sync.md). Για την ομάδα ανοιχτό στο /max/, κλειστό στο /app/.
const QUOTES_SYNC_ENABLED = FLAGS.QUOTES_SYNC_ENABLED === true;
// Η συσκευή περνά στον συνδεδεμένο πριν διαβαστεί οτιδήποτε: ποτέ στοιχεία ή τιμές του προηγούμενου στην οθόνη, και τα δικά του γυρίζουν αμέσως.
// Και στο /app/: έχει την ίδια μνήμη, και στέλνει ήδη τα «δικά σου» υλικά.
const claimFor = uid => uid ? claimDevice(uid, {shared: sharedWith(uid).length > 0}) : 'none';
claimFor(storedSession()?.user?.id);
const PRICE_COMPARE_ENABLED = CONFIG.PRICE_COMPARE_ENABLED === true;      // από το CONFIG και όχι από το FLAGS: ούτε για την ομάδα
// Υπογραφή πελάτη (src/config.js, src/signature.js): μόνο Pro/Max — στο demo (δωρεάν) δεν φαίνεται τίποτα.
const SIGNATURE_ENABLED = FLAGS.SIGNATURE_ENABLED === true && !DEMO_MODE;
// Καρτέλα πελάτη (src/config.js, src/clients-ui.js): μόνο Pro/Max — στο demo (δωρεάν) δεν φαίνεται τίποτα.
const CLIENTS_ENABLED = FLAGS.CLIENTS_ENABLED === true && !DEMO_MODE;
// Χάρτης και τοποθεσίες πελατών (src/locations.js, src/map-ui.js): μόνο Pro/Max, και μόνο μαζί με την καρτέλα πελάτη
// (οι τοποθεσίες ανήκουν σε πελάτη). Κλειστό: ούτε η βιβλιοθήκη του χάρτη, ούτε tiles, ούτε αναζήτηση διεύθυνσης.
const MAP_ENABLED = FLAGS.MAP_ENABLED === true && CLIENTS_ENABLED;
// Οι θέσεις στον χάρτη και οι σημειώσεις πρόσβασης μένουν στη συσκευή, και με ανοιχτό συγχρονισμό, μέχρι να το αποφασίσει ο Άγγελος.
const LOCATIONS_SYNC = MAP_ENABLED && FLAGS.LOCATIONS_SYNC_ENABLED === true;
// «Τι χρεώνουν οι άλλοι» (src/market-prices.js): μόνο Pro/Max, μόνο με λογαριασμό. ΚΛΕΙΣΤΟ μέχρι το «ναι» του Άγγελου (νομικός έλεγχος).
const MARKET_PRICES_ENABLED = FLAGS.MARKET_PRICES_ENABLED === true && !DEMO_MODE;
import { guardStorage, askPersist } from './storage-guard.js';
import { mountOfflineUi, iosBrowser } from './offline-ui.js';
import { esc } from './html.js';
import { installMonitor, keepErrors } from './monitor.js';

// ─── Χωρίς σήμα (docs/offline.md): σήμα, γεμάτη μνήμη και ενδείξεις επάνω — πριν από οτιδήποτε άλλο ───
watchNet();
const offlineUi = mountOfflineUi();
// Σφάλματα της εφαρμογής στο Sentry, μόνο με SENTRY_DSN και χωρίς στοιχεία προσώπων (src/monitor.js).
const BUILD = document.getElementById('build')?.textContent || 'dev';
const monitor = installMonitor({dsn: CONFIG.SENTRY_DSN, release: BUILD}), errors = keepErrors({release: BUILD});
mountHelp({build: BUILD, view: () => trial.state ? 'δοκιμή' : TEAM ? 'ομάδα' : ''});
// Αποτυχία συγχρονισμού ΜΕ σήμα → ένα event στο Sentry (docs/monitoring.md §4): μόνο ποιο κομμάτι και ο κωδικός του
// σφάλματος (π.χ. «quotes PGRST301»), ποτέ δεδομένα. Μία φορά ανά κομμάτι σε κάθε άνοιγμα της εφαρμογής.
const reported = new Set();
const syncFailed = part => e => {
  if(reported.has(part)) return;
  reported.add(part);
  const code = String(e?.code || e?.status || (/timeout/i.test(e?.message || '') ? 'timeout' : 'network')).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20);
  for(const m of [monitor, errors]) m?.report?.({name: 'SyncError', message: `${part} ${code}`});
};
// onWrite: αλλαγή σε ρύθμιση/μνήμη του λογαριασμού → γύρος συγχρονισμού σε λίγο (μόνο με τον συγχρονισμό ανοιχτό).
guardStorage({onFull: () => offlineUi.full(), onWrite: key => { if(SYNCED_KEYS.includes(key)) settingsSync?.changed(); }});

// Πιλοτικό: δεν στέλνουμε φωτογραφίες σε τρίτους. Με true ξανανοίγει η ροή φωτογραφίας (κουμπί, κάλυψη, key).
const PHOTO_ENABLED = false;
// «Περισσότερες λεπτομέρειες για τις εργασίες; / Ανάλυση εργασιών με AI» (με τις φωτογραφίες εργασίας): κρυφή.
// Ο κώδικας (installation-ui.js, server) μένει για μελλοντική χρήση· ανάβει μόνο σε δοκιμές (ergolav.aiAnalysis = '1').
const AI_ANALYSIS_ENABLED = (() => { try { return localStorage.getItem('ergolav.aiAnalysis') === '1'; } catch { return false; } })();

const SAMPLE = 'Ανακαίνιση μπάνιου. Δώδεκα μέτρα σωλήνα πολυστρωματικό, μια μπαταρία νιπτήρα, λεκάνη κρεμαστή με καζανάκι εντοιχισμού, και δώδεκα τετραγωνικά πλακάκι τοίχου.';
const BARS = 18;

let LINES = [], TITLE = 'εργασίες';
// Εργασία: ΜΙΑ τιμή για όλη τη δουλειά (λεπτά). null = αυτόματη πρόταση από τον κατάλογο· αριθμός = ό,τι έγραψε ο τεχνίτης.
let LABOR = null, laborBad = false;
// Εργασία από τη φωνή («εργασία 1.200 ευρώ»): voice = το ποσό που ακούστηκε (λεπτά) για την ένδειξη «από τη φωνή — έλεγξε»·
// ask = ακούστηκε ποσό αλλά είναι ασαφές («1.5 ευρώ») — δεν μπαίνει, το κουμπί κλειδώνει μέχρι να γραφτεί.
let laborVoice = null, laborAsk = null;
const eur = c => (c/100).toLocaleString('el-GR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
const fmtQty = formatQty;   // ίδια ακρίβεια (3 δεκαδικά) με την είσοδο της ποσότητας
const $ = id => document.getElementById(id);
let started = 0, checkedCount = 0, lastText = '', listenFrom = 'start';   // listenFrom: από πού ήρθε στο κείμενο

// Υποχρεωτικός λογαριασμός: χωρίς συνεδρία ΚΑΜΙΑ οθόνη εκτός από τη σύνδεση — από οπουδήποτε κι αν ζητηθεί
// (κουμπί, «‹ Πίσω», αλλαγή της διεύθυνσης). Αποφασίζεται αμέσως, χωρίς δίκτυο (account.js · authGate).
let authLocked = authGate().locked, authUi = null;
const AUTH_OPEN = new Set(['s-login']);
function show(id, step){
  // Κρυφός κατάλογος: η οθόνη δεν ανοίγει από ΚΑΝΕΝΑΝ δρόμο (κουμπί, «Πίσω», επιστροφή μετά τη σύνδεση).
  if(id === 's-product-catalog' && !PRODUCT_CATALOG_ENABLED){ id = 's-start'; step = 'Νέα προσφορά'; }
  if(authLocked && !AUTH_OPEN.has(id)){ id = 's-login'; step = 'Σύνδεση'; }
  // Εκτός από τις οθόνες του λογαριασμού, οι άλλες αυτής της σελίδας είναι της παλιάς έκδοσης.
  else if((moving || OUTSIDE) && !['s-login', 's-account', 's-pchoice'].includes(id)) [id, step] = moving ? ['s-login', 'Σύνδεση'] : ['s-outside', 'Δοκιμή'];
  if(id === 's-start') setTimeout(() => askWhose(), 0);
  if(ENDED && ['s-start', 's-listen', 's-lines'].includes(id)) [id, step] = ['s-start', 'Αρχική'];      // η δοκιμή τελείωσε: καμία νέα προσφορά, από οπουδήποτε
  if(MAP_ENABLED && id !== 's-map') window.speechSynthesis?.cancel();      // ο βοηθός του Χάρτη σταματά να μιλά σε κάθε άλλη οθόνη
  document.querySelectorAll('.screen').forEach(s=>s.classList.toggle('on', s.id===id));
  // Η «Αναίρεση» αφορά μόνο την οθόνη ελέγχου: σε άλλη οθόνη (π.χ. PDF που ήδη φτιάχτηκε) δεν μένει.
  if(id !== 's-lines') $('toast').hidden = true;
  if(id === 's-account'){ techAccount(); mktAccount(); }
  $('step').textContent = step;
  window.scrollTo({top:0});
  syncBack(id);
  playHome?.at?.(id); play?.at?.(id);
  if(id === 's-start') offerWork();
  // Πάτησε ειδοποίηση και έπρεπε πρώτα να συνδεθεί: το αίτημα ανοίγει στην πρώτη οθόνη μετά.
  if(playHome && !authLocked && PROFILE && push?.waits() && !['s-login', 's-account', 's-pchoice', 's-profile'].includes(id)) queueMicrotask(() => push.waits() && openJob(push.take()));
  // Δικό του αίτημα: ο πελάτης δεν έχει στοιχεία επιχείρησης, άρα δεν τα περιμένουμε.
  if(playHome && !authLocked && push?.waits('mine') && !['s-login', 's-account', 's-pchoice'].includes(id)) queueMicrotask(() => push.waits('mine') && openMine(push.take()));
}
// «Πίσω» πάνω αριστερά: παντού εκτός από την αρχική — και την πρώτη φόρμα στοιχείων, όταν δεν υπάρχει πού να γυρίσει.
function syncBack(id){
  $('navBack').hidden = (vision.roles && id === 's-roles') || (play && id === (TRIAL ? 's-welcome' : 's-roles')) || ['s-start', 's-outside'].includes(id) || (id === 's-profile' && !PROFILE && !profileBack) || ((authUi ? !authUi.canBack(id) : id === 's-login') && !(play && authLocked && id === 's-login'));
  // Με «‹ Πίσω» η κεφαλίδα στενεύει: σε μικρή οθόνη το κουμπί λογαριασμού γίνεται μόνο εικονίδιο.
  document.querySelector('header').classList.toggle('has-back', !$('navBack').hidden);
}
function cta(label, fn, disabled, note){
  if(authLocked) label = null;            // στην οθόνη σύνδεσης κανένα κουμπί της εφαρμογής
  $('cta').hidden = !label;
  if(!label) return;
  const b = $('ctaBtn'); b.textContent = label; b.disabled = !!disabled; b.onclick = fn;
  const n = $('ctaNote'); n.hidden = !note; n.textContent = note||'';
}
function notice(msg){ $('notice').hidden = !msg; $('notice').textContent = msg || ''; }

// ─── 0 : στοιχεία επιχείρησης — μία φορά, μετά από την κεφαλίδα ─────
// Αριθμός προσφοράς: δίνεται στο πρώτο PDF αυτής της προσφοράς (νέο PDF της ίδιας προσφοράς κρατά τον ίδιο).
// quoteId: το σταθερό id (uuid) της προσφοράς που φτιάχνεται — ίδιο σε κάθε νέο PDF της και σε κάθε κινητό (docs/sync.md).
let PROFILE = loadProfile(), quoteNo = null, quoteId = null, profileBack = null;
let quoteSync = null;      // ο συγχρονισμός των προσφορών· στήνεται μετά τον λογαριασμό (πιο κάτω)
let quoteTools = null;     // διόρθωση, αντιγραφή και όροι της νέας έκδοσης (src/play-quotes.js)
let settingsSync = null;   // ρυθμίσεις και μνήμη του τεχνίτη (ΦΠΑ, τιμές, αναλύσεις)· επίσης πιο κάτω
// Λογότυπο: id αποθηκευμένου ή (μόνο στη μνήμη, αν η συσκευή δεν το χώρεσε) data URL· αλλιώς τα αρχικά.
const logoSrc = v => typeof v === 'string' && v.startsWith('data:image/') ? v : getLogo(v);
const logoHtml = (name, logo) => { const src = logoSrc(logo); return src ? `<img src="${esc(src)}" alt="">` : esc(initials(name)); };
function renderBrand(){
  const p = authLocked ? null : PROFILE;      // κλειδωμένη: κανένα στοιχείο της επιχείρησης στην κεφαλίδα
  // Γιορτές: το χριστουγεννιάτικο σήμα στη θέση των αρχικών (ή του κενού). Όποιος έχει δικό του λογότυπο, το κρατά.
  const mark = dressUp(), festive = !!mark && !logoSrc(p?.logo);
  $('brandLogo').innerHTML = festive ? `<img src="${mark}" alt="">` : p ? logoHtml(p.name, p.logo) : '';
  $('brandLogo').hidden = !p && !festive;
  $('brandName').textContent = p?.name || 'ergolav';
  $('brandTrade').textContent = p?.trade || '';
}
// back: τι γίνεται μετά την αποθήκευση (null = αρχική οθόνη).
function openProfile(back){
  profileBack = back;
  const p = PROFILE || {};
  $('pfName').value = p.name || ''; $('pfTrade').value = p.trade || ''; $('pfPhone').value = p.phone || '';
  pfLogo = p.logo || ''; syncLogoPreview();
  if(MAP_ENABLED) openProfileArea();
  if(SIGNATURE_ENABLED){ pfStamp = getStamp(); syncStampPreview(); }
  $('pfError').hidden = true;
  $('pfRules').hidden = !PROFILE;
  show('s-profile', 'Τα στοιχεία σου');
  cta(null);
}
// Λογότυπο στη φόρμα: '' = κανένα, id = το αποθηκευμένο, data URL = νέα εικόνα (μικραίνει στο κινητό, χωρίς EXIF).
let pfLogo = '';
function syncLogoPreview(){
  $('pfLogoPreview').innerHTML = logoHtml($('pfName').value || '?', pfLogo);
  $('pfLogoRemove').hidden = !pfLogo;
  $('pfLogoPick').textContent = pfLogo ? 'Άλλαξε εικόνα' : 'Διάλεξε εικόνα';
}
$('pfLogoPick').onclick = () => $('pfLogoInput').click();
$('pfLogoInput').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if(!file) return;
  try {
    pfLogo = (await fitImage(file, {max: 320, type: file.type === 'image/png' ? 'image/png' : 'image/jpeg', quality: 0.85})).url;
    $('pfError').hidden = true;
  } catch(err) { $('pfError').hidden = false; $('pfError').textContent = err.message; }
  syncLogoPreview();
};
$('pfLogoRemove').onclick = () => { pfLogo = ''; syncLogoPreview(); };
// Υπογραφή/σφραγίδα του τεχνικού (SIGNATURE_ENABLED): μία φορά εδώ, σε κάθε PDF κάτω αριστερά.
let pfStamp = '';
function syncStampPreview(){
  $('pfStampWrap').hidden = false;
  $('pfStampPreview').innerHTML = pfStamp ? `<img src="${esc(pfStamp)}" alt="Η υπογραφή σου">` : '<small class="hint">Καμία</small>';
  $('pfStampRemove').hidden = !pfStamp;
  $('pfStampPick').textContent = pfStamp ? 'Άλλαξε εικόνα' : 'Διάλεξε εικόνα';
}
if(SIGNATURE_ENABLED){
  $('pfStampPick').onclick = () => $('pfStampInput').click();
  $('pfStampInput').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if(!file) return;
    try { pfStamp = (await fitImage(file, {max: 480, type: 'image/png'})).url; $('pfError').hidden = true; }
    catch(err){ $('pfError').hidden = false; $('pfError').textContent = err.message; }
    syncStampPreview();
  };
  $('pfStampRemove').onclick = () => { pfStamp = ''; syncStampPreview(); };
}
$('pfName').addEventListener('input', () => { if(!pfLogo) syncLogoPreview(); });
$('pfSave').onclick = () => {
  // Πόλη (MAP_ENABLED): υποχρεωτική, πριν αποθηκευτεί οτιδήποτε.
  if(MAP_ENABLED && !pfCity) pfCity = exactCity($('pfCity').value)?.id ?? null;
  if(MAP_ENABLED && !pfCity){ $('pfError').hidden = false; $('pfError').textContent = $('pfCity').value.trim() ? 'Πάτα την πόλη σου στη λίστα, ή την πιο κοντινή.' : 'Γράψε την πόλη όπου δουλεύεις.'; $('pfCity').focus(); return; }
  const r = saveProfile({name: $('pfName').value, trade: $('pfTrade').value, phone: $('pfPhone').value, logo: pfLogo});
  if(r.error){
    $('pfError').hidden = false; $('pfError').textContent = r.error;
    $({name: 'pfName', phone: 'pfPhone', logo: 'pfLogoPick'}[r.field]).focus();
    return;
  }
  PROFILE = r.profile;
  if(MAP_ENABLED){ setCity(pfCity); setShop(pfShop); }
  if(SIGNATURE_ENABLED && !setStamp(pfStamp)){ $('pfError').hidden = false; $('pfError').textContent = 'Η υπογραφή είναι πολύ μεγάλη ή δεν είναι PNG/JPEG. Διάλεξε μικρότερη εικόνα.'; return; }
  account.profileSaved();      // συνδεδεμένος: τα στοιχεία ανεβαίνουν και στον λογαριασμό (χωρίς ίντερνετ: αργότερα)
  // Η συσκευή δεν χώρεσε το λογότυπο: ισχύει τώρα (μόνο στη μνήμη) και το λέμε.
  if(r.logoLost) PROFILE.logo = pfLogo;
  renderBrand();
  const back = profileBack; profileBack = null;
  if(back) back();
  else { show('s-start', 'Νέα προσφορά'); cta(null); }
  // Η συσκευή δεν τα κράτησε (π.χ. ιδιωτική περιήγηση): ισχύουν τώρα, θα ζητηθούν ξανά — το λέμε, δεν το κρύβουμε.
  if(!r.saved) $('micNote').textContent = 'Τα στοιχεία σου δεν αποθηκεύτηκαν σε αυτή τη συσκευή — ισχύουν μόνο μέχρι να κλείσει η σελίδα.';
  else if(r.logoLost) $('micNote').textContent = 'Το λογότυπο δεν χώρεσε στη μνήμη της συσκευής — ισχύει μόνο μέχρι να κλείσει η σελίδα.';
};
// «Θυμήσου πού είμαι»: συνάρτηση που γυρίζει στην τρέχουσα οθόνη, όπως ήταν (κεφαλίδα → στοιχεία, λογαριασμός).
// Το PDF και η ανάλυση ξαναφτιάχνονται, γιατί η κεφαλίδα τους έχει τα στοιχεία της επιχείρησης.
function returnHere(){
  const cur = document.querySelector('.screen.on')?.id;
  // Από τη φόρμα στοιχείων: αν στο μεταξύ ήρθαν στοιχεία (π.χ. από τον λογαριασμό), στην αρχική.
  if(cur === 's-profile'){ const back = profileBack; return () => back ? openProfile(back) : PROFILE ? toStart() : openProfile(null); }
  const step = $('step').textContent, c = {hidden: $('cta').hidden, label: $('ctaBtn').textContent, fn: $('ctaBtn').onclick,
    disabled: $('ctaBtn').disabled, note: $('ctaNote').hidden ? '' : $('ctaNote').textContent};
  return () => {
    if(cur === 's-pdf') return SHOWN?.fromHistory ? openSaved(SHOWN.no) : buildPdf();
    if(cur === 's-analysis'){ buildPdf(); return analysisPanel.open(); }
    show(cur, step);
    if(c.hidden) cta(null); else cta(c.label, c.fn, c.disabled, c.note);
  };
}
// Πάτημα στην κεφαλίδα → ίδια φόρμα· μετά επιστροφή εκεί που ήταν (το PDF ξαναφτιάχνεται με τα νέα στοιχεία).
$('brand').onclick = () => {
  const cur = document.querySelector('.screen.on')?.id;
  if(vision.roles && ['s-roles','s-requester'].includes(cur)) return;
  if(cur === 's-profile' || mic.listening || authLocked) return;
  openProfile(returnHere());
};

// ─── 2 : ακρόαση σε πραγματικό χρόνο ────────────────────────
const wave = $('wave'), transcript = $('transcript');
for(let i=0;i<BARS;i++){ const b=document.createElement('i'); b.style.animationDelay=(i*0.06)+'s'; wave.appendChild(b); }

const mic = createMic({
  bars: BARS,
  onText(fin, interim){
    if(!mic.listening && !interim) return;
    transcript.innerHTML = esc(fin) + (interim ? ` <span class="interim">${esc(interim)}</span>` : '') + '<span class="caret"></span>';
    renderChips(fin + ' ' + interim);
  },
  onLevels(levels){
    const bars = wave.children;
    for(let i=0;i<bars.length;i++) bars[i].style.height = (8 + levels[i]*52) + 'px';
  },
  onError(msg){ if(msg === VOICE_OFFLINE) probe(); review(transcript.textContent, msg); },
});

function renderChips(text){
  const box = $('chips');
  // Κρατάμε τα τσιπάκια που υπάρχουν ήδη, ώστε να «σκάνε» μόνο τα καινούρια.
  const old = new Map([...box.children].map(c => [c.textContent, c]));
  // Ό,τι δεν είναι στον κατάλογο φαίνεται κι αυτό, ως «θέλει έλεγχο» (θα χρειαστεί τιμή) — ποτέ σιωπηλά χαμένο.
  let parsed;
  try { parsed = parse(text); forTrade(parsed.lines, PROFILE?.trade); } catch { return; }          // τα τσιπάκια είναι βοήθεια· το σφάλμα φαίνεται στο «Βγάλε τιμές»
  const next = parsed.lines.filter(l => (!l.unknown || l.keep) && !l.suggest).map(l => {
    const q = l.flag || l.sizeCheck || l.unknown;
    const label = `${fmtQty(l.qty)} ${l.unit} ${l.name}${q ? ' ?' : ''}`;
    let c = old.get(label);
    if(!c){ c = document.createElement('span'); c.className = 'chip' + (q ? ' q' : ''); c.textContent = label; }
    return c;
  });
  box.replaceChildren(...next);
}

async function startListening(initial = ''){
  if(!started) started = Date.now();
  if(!micSupported){
    review(initial, 'Αυτός ο browser δεν έχει αναγνώριση φωνής. Γράψε τι χρειάζεται — ή άνοιξέ το σε Chrome ή Safari.');
    return;
  }
  // Η αναγνώριση φωνής του browser θέλει συνήθως internet: χωρίς σήμα, κατευθείαν στο κείμενο (ο parser είναι τοπικός).
  if(!online()) return review(initial, VOICE_OFFLINE);
  show('s-listen','Ακούω');
  notice('');
  $('shot').hidden = true;
  wave.hidden = false; wave.classList.remove('live');
  [...wave.children].forEach(b => b.style.height = '');
  $('listenAlt').hidden = true;
  $('listenLabel').textContent = 'Ακούω… μίλα φυσικά, πάτα «Τέλος» όταν τελειώσεις — ή άγγιξε το κείμενο για να γράψεις';
  transcript.contentEditable = 'false';
  transcript.innerHTML = esc(initial) + '<span class="caret"></span>';
  renderChips(initial);
  cta('Τέλος', finishListening);
  try {
    const live = await mic.start(initial);
    if(mic.listening) wave.classList.toggle('live', live);
  } catch {
    review(initial, 'Δεν μπόρεσα να ξεκινήσω το μικρόφωνο.');
  }
}

// Άγγιγμα στο κείμενο όσο ακούει = θέλει να γράψει ή να διορθώσει: σταματά το μικρόφωνο και δίνει το πληκτρολόγιο.
// (Το κείμενο ξαναγράφεται σε κάθε αποτέλεσμα φωνής, γι' αυτό δεν γίνεται να γράφεις την ώρα που ακούει.)
function focusEnd(el){
  el.focus();
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
transcript.addEventListener('pointerdown', async () => { if(mic.listening){ await finishListening(); focusEnd(transcript); } });
$('editText').onclick = () => { listenFrom = 'lines'; review(lastText); focusEnd(transcript); };

async function finishListening(){
  cta('Τελειώνω…', null, true);
  $('listenLabel').textContent = 'Τελειώνω…';
  review(await mic.stop());
}

function review(text, msg){
  if(mic.listening) mic.stop();
  show('s-listen','Διόρθωση');
  notice(msg);
  wave.hidden = true;
  $('listenLabel').textContent = text ? 'Αν κάτι ακούστηκε λάθος, πάτα πάνω στο κείμενο και διόρθωσέ το.' : '';
  transcript.contentEditable = 'true';
  transcript.textContent = (text || '').trim();
  $('listenAlt').hidden = false;
  $('resume').hidden = !micSupported;
  $('sample').hidden = !!text;
  $('changeKey').hidden = true;
  const sync = () => {
    const t = transcript.textContent.trim();
    renderChips(t);
    $('sample').hidden = !!t;
    cta('Βγάλε τιμές', () => buildLines(transcript.textContent), !t);
  };
  transcript.oninput = sync;
  sync();
  if(!text) transcript.focus();
}

$('mic').onclick = () => { listenFrom = 'start'; startListening(); };
$('resume').onclick = () => startListening(transcript.textContent.trim());
$('sample').onclick = () => { transcript.textContent = SAMPLE; transcript.oninput(); };
if(!micSupported) $('micNote').textContent = 'Ο browser σου δεν έχει αναγνώριση φωνής — θα μπορείς να το γράψεις.';

// «Πότε πας;» κάτω από τον πελάτη: προεπιλογή «Σήμερα», τίποτα να πατήσει όποιος δεν θέλει. Το «σήμερα» προχωρά τα
// μεσάνυχτα ή όταν ξανανοίξει το κινητό άλλη μέρα (μόνο όσο φαίνεται η αρχική οθόνη).
const when = DEMO_MODE
  ? {value: () => ({scheduled_date: null, scheduled_time: null, duration_days: 1}), refresh(){}}
  : mountWhen($('when'));
document.addEventListener('visibilitychange', () => {
  if(document.hidden) return;
  when.refresh();
  if(isHoliday() !== document.documentElement.classList.contains('holiday')) renderBrand();      // τέλειωσαν οι γιορτές όσο έμενε ανοιχτή
});
setInterval(() => when.refresh(), 30000);

// Πρώτη φορά (δεν υπάρχουν αποθηκευμένα στοιχεία): «Τα στοιχεία σου» πριν από το μικρόφωνο. Μετά, ποτέ ξανά.
renderBrand();
if(!vision.roles){
  if(!PROFILE) openProfile(null);
  else show('s-start', 'Νέα προσφορά');
}

// ─── Φωτογραφία σημειώσεων → κατευθείαν στην προσφορά ──────
const shot = $('shot');
let pendingPhoto = null;

$('photo').hidden = !PHOTO_ENABLED;
$('photo').onclick = () => { if(!PHOTO_ENABLED) return; if(!online()){ $('micNote').textContent = NO_NET; return; } getKey() ? $('photoInput').click() : openKey(); };
$('photoInput').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if(!file || !PHOTO_ENABLED) return;
  started = Date.now();
  let img;
  try {
    img = await shrink(file);
  } catch {
    review('', 'Δεν μπόρεσα να ανοίξω τη φωτογραφία.');
    return;
  }
  openRedact(img);
};

// ─── Πριν σταλεί: κάλυψη προσωπικών στοιχείων πάνω στη φωτογραφία ──
// Ό,τι καλυφθεί γίνεται μαύρο ΠΑΝΩ στην εικόνα που στέλνεται (δεν στέλνεται το πρωτότυπο).
const rc = $('redactCanvas'), rctx = rc.getContext('2d');
let rImg = null, rects = [], drag = null;
function drawRedact(){
  if(!rImg) return;
  rctx.drawImage(rImg, 0, 0, rc.width, rc.height);
  rctx.fillStyle = '#000';
  for(const r of drag ? [...rects, drag] : rects) rctx.fillRect(r.x, r.y, r.w, r.h);
}
const rPoint = e => { const b = rc.getBoundingClientRect(); return {x: (e.clientX - b.left) * rc.width / b.width, y: (e.clientY - b.top) * rc.height / b.height}; };
rc.addEventListener('pointerdown', e => { rc.setPointerCapture(e.pointerId); const p = rPoint(e); drag = {x0: p.x, y0: p.y, x: p.x, y: p.y, w: 0, h: 0}; });
rc.addEventListener('pointermove', e => {
  if(!drag) return;
  const p = rPoint(e);
  Object.assign(drag, {x: Math.min(drag.x0, p.x), y: Math.min(drag.y0, p.y), w: Math.abs(p.x - drag.x0), h: Math.abs(p.y - drag.y0)});
  drawRedact();
});
const endDrag = () => { if(drag && drag.w > 6 && drag.h > 6) rects.push({x: drag.x, y: drag.y, w: drag.w, h: drag.h}); drag = null; drawRedact(); };
rc.addEventListener('pointerup', endDrag);
rc.addEventListener('pointercancel', endDrag);
$('redactUndo').onclick = () => { rects.pop(); drawRedact(); };
$('redactCancel').onclick = () => { rImg = null; show('s-start', 'Νέα προσφορά'); cta(null); };

async function openRedact(img){
  rImg = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = img.url; });
  rc.width = rImg.width; rc.height = rImg.height; rects = []; drag = null;
  drawRedact();
  const prov = keyProvider(getKey());
  $('privacyNote').textContent = prov === 'anthropic'
    ? 'Θα σταλεί στην Anthropic (Claude) για ανάγνωση. Η Anthropic δεν χρησιμοποιεί τα δεδομένα του API για εκπαίδευση μοντέλων.'
    : 'Θα σταλεί στη Google (Gemini) για ανάγνωση. Στο δωρεάν επίπεδο η Google μπορεί να τη χρησιμοποιήσει για βελτίωση των υπηρεσιών της και να τη δουν άνθρωποι — κάλυψε ό,τι προσωπικό.';
  show('s-redact', 'Απόρρητο');
  cta('Στείλε για ανάγνωση', () => {
    const url = rc.toDataURL('image/jpeg', 0.85);
    pendingPhoto = {url, data: url.split(',')[1]};
    rImg = null;
    readPhoto(pendingPhoto);
  });
}

async function readPhoto(img){
  if(!PHOTO_ENABLED) return;
  show('s-listen','Διαβάζω');
  notice(''); wave.hidden = true; $('listenAlt').hidden = true; $('chips').replaceChildren();
  shot.src = img.url; shot.hidden = false; shot.classList.add('reading');
  transcript.contentEditable = 'false';
  transcript.innerHTML = '<span class="caret"></span>';
  cta('Διαβάζω…', null, true);
  $('listenLabel').textContent = 'Διαβάζω τις σημειώσεις σου…';
  try {
    let warning = '';
    const text = await readNotes(img.data, {onStatus: s => $('listenLabel').textContent = s, onWarning: w => warning = w});
    pendingPhoto = null;
    shot.classList.remove('reading');
    review(text, warning);
    buildLines(text, warning);
  } catch (err) {
    shot.classList.remove('reading');
    const msg = err.message === 'NO_KEY' ? '' : err.message;
    // Κρατάμε τη φωτογραφία: με άλλο key ξαναδιαβάζεται χωρίς νέα λήψη.
    review('', msg && msg + ' Μπορείς και να γράψεις τι λένε οι σημειώσεις.');
    $('changeKey').hidden = false;
    if(!getKey()) openKey(msg);
  }
}

$('changeKey').onclick = () => openKey();
// Πάντα διαθέσιμη πρόσβαση στο key (αλλαγή/διαγραφή), ακόμα κι όταν η φωτογραφία ανοίγει κατευθείαν την κάμερα.
const syncKeyUi = () => { $('keySettings').hidden = !PHOTO_ENABLED || !getKey(); };
$('keySettings').onclick = () => openKey();
syncKeyUi();

function openKey(msg){
  if(!PHOTO_ENABLED) return;
  $('keyError').hidden = !msg; $('keyError').textContent = msg || '';
  $('keyInput').value = '';
  $('keyInput').type = 'password'; $('keyShow').textContent = 'Εμφάνιση'; $('keyShow').setAttribute('aria-pressed', 'false');
  const can = canRememberKey();
  $('keyRemember').checked = can && isKeyRemembered();
  $('keyRemember').disabled = !can;
  $('rememberNote').textContent = can
    ? 'Αν το τσεκάρεις, μένει σε αυτό το κινητό μέχρι να πατήσεις «Ξέχασε το key». Όποιος έχει το κινητό μπορεί να το χρησιμοποιήσει. Αλλιώς ξεχνιέται όταν κλείσει η σελίδα.'
    : 'Σε αυτή τη διεύθυνση δοκιμών το key δεν αποθηκεύεται ποτέ (το domain το μοιράζονται και άλλες σελίδες). Ξεχνιέται όταν κλείσει η σελίδα.';
  $('keyForget').hidden = !getKey();
  $('veil').classList.add('on'); $('keySheet').classList.add('on');
  setTimeout(() => $('keyInput').focus(), 250);
}
function closeKey(){ $('veil').classList.remove('on'); $('keySheet').classList.remove('on'); }
$('keyCancel').onclick = closeKey;
$('keyShow').onclick = () => {
  const show = $('keyInput').type === 'password';
  $('keyInput').type = show ? 'text' : 'password';
  $('keyShow').textContent = show ? 'Απόκρυψη' : 'Εμφάνιση';
  $('keyShow').setAttribute('aria-pressed', String(show));
};
$('keyForget').onclick = () => { forgetKey(); pendingPhoto = null; closeKey(); syncKeyUi(); $('micNote').textContent = 'Το key σβήστηκε από αυτή τη συσκευή.'; };
$('keySave').onclick = () => {
  const k = $('keyInput').value.trim();
  if(!k) return;
  setKey(k, {remember: $('keyRemember').checked}); closeKey(); syncKeyUi();
  // Αν μια φωτογραφία περίμενε το κλειδί, τη διαβάζουμε τώρα· αλλιώς ανοίγει η κάμερα.
  if(pendingPhoto) readPhoto(pendingPhoto);
  else $('photoInput').click();
};

// ─── 3 : γραμμές ─────────────────────────────────────────────
// Πεδίο αριθμού με ζωντανή επιβεβαίωση: κάτω από το πεδίο φαίνεται πώς διαβάστηκε ο αριθμός
// («= 1.234,50 €») ή γιατί δεν διαβάζεται. Επιστρέφει συνάρτηση που δίνει {value} ή {error}.
function numField(el, key, {optional = false, ...opts}, fmt){
  const input = el.querySelector(`[data-p="${key}"]`), out = el.querySelector(`[data-o="${key}"]`);
  const read = () => {
    const raw = input.value.trim();
    if(!raw && optional) return {value: 0, empty: true};
    return parseAmount(raw, opts);
  };
  const show = (force) => {
    const r = read();
    const quiet = !force && !input.value.trim();
    out.textContent = quiet || r.empty ? '' : r.error ? r.error : `= ${fmt(r.value)}`;
    out.classList.toggle('err', !quiet && !!r.error);
  };
  input.addEventListener('input', () => show());
  show();
  return () => { const r = read(); show(true); if(r.error) input.focus(); return r; };
}
function showFieldError(el, key, msg){
  const out = el.querySelector(`[data-o="${key}"]`);
  out.textContent = msg; out.classList.add('err');
  el.querySelector(`[data-p="${key}"]`).focus();
}

// Κάθε γραμμή δείχνει μόνο υλικό (στρογγυλοποιημένο ανά γραμμή, όπως στα σύνολα — το PDF «βγάζει» στο λεπτό).
// Η εργασία είναι μία τιμή για όλη τη δουλειά (LABOR) και δεν ανήκει σε γραμμή.
const matOf = l => Math.round(l.qty * l.mat);
// Γραμμή εκτός καταλόγου χωρίς τιμή (needsPrice): εκκρεμότητα, δεν μπαίνει σε σύνολα/PDF.
const needsPrice = l => l.added && l.tier !== 'custom';
const okLines = () => LINES.filter(l=>!l.flag && !l.suggest && !needsQty(l) && !l.sizeCheck && !l.unknown && !l.dupAsk && !needsPrice(l) && l.qty > 0);
// Πρόταση εργασίας από τον κατάλογο: Σ qty × εργασία του είδους, για τις γραμμές χωρίς εκκρεμότητα.
const autoLabor = () => okLines().reduce((s,l)=>s+Math.round(l.qty*l.lab),0);
const needsQty = l => l.qtyMissing || l.qtyCheck;
const qtyAsk = l =>
  l.qtyWhy === 'unread' ? `Δεν κατάλαβα την ποσότητα («${esc(l.qtyWord)}») — γράψε πόσα (${esc(l.unit)}):`
  : l.qtyWhy === 'unit' ? `Είπες ${fmtQty(l.qty)} χωρίς μονάδα — είναι ${fmtQty(l.qty)} ${esc(l.unit)};`
  : l.qtyWhy === 'corr' ? `Είπες «${esc(l.qtyWord)}» — έλεγξε την ποσότητα (${esc(l.unit)}):`
  : l.qtyMissing ? `Δεν είπες ποσότητα (${esc(l.unit)}) — γράψε πόσα:` : `${fmtQty(l.qty)} ${esc(l.unit)}; Φαίνεται πολύ — έλεγξε την ποσότητα:`;
// Μονάδες για υλικό εκτός καταλόγου (ό,τι ειπώθηκε, αλλιώς τεμ.).
const UNITS = ['τεμ.', 'μ.', 'τ.μ.', 'σακί', 'kg', 'λ.', 'κουτί', 'ζεύγος', 'κατ.'];
// Ανοιχτό πεδίο (τιμή, ποσότητα, περιγραφή) ή άκυρη κατανάλωση = η γραμμή δεν έχει ελεγχθεί ακόμα.
// Ποσότητα 0 δεν μπαίνει ποτέ στο PDF: κλειδώνει μέχρι να διορθωθεί ή να αφαιρεθεί η γραμμή.
function unresolved(){ return LINES.filter(l=>l.flag || l.suggest || needsQty(l) || l.sizeCheck || l.unknown || l.dupAsk || l.priceAsk || needsPrice(l) || !(l.qty > 0) || l.customOpen || l.qtyOpen || l.descOpen || l.calcBad).length; }

// Αφαίρεση γραμμής με «Αναίρεση» για λίγα δευτερόλεπτα.
let undoTimer = 0;
function removeLine(l){
  const at = LINES.indexOf(l);
  LINES = LINES.filter(x => x !== l); checkedCount++;
  renderLines();
  const t = $('toast');
  t.innerHTML = `Αφαιρέθηκε: ${esc(l.desc || l.name)} <button class="linkbtn" data-a="undo">Αναίρεση</button>`;
  t.hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { t.hidden = true; }, 6000);
  t.querySelector('[data-a="undo"]').onclick = () => {
    clearTimeout(undoTimer); t.hidden = true;
    LINES.splice(Math.min(at, LINES.length), 0, l);
    renderLines();
  };
}
// Τύπος που διάλεξε για γραμμή που ρωτούσε: αν υπάρχει ήδη γραμμή με τον ίδιο κωδικό, δεν μένουν σιωπηλά δύο —
// ενώνονται σε μία που ρωτάει «Το είπες δύο φορές».
function mergeSameCode(l){
  const o = l.code && LINES.find(x => x !== l && x.code === l.code && !x.unknown);
  if(!o) return;
  const opts = [...new Set([o.qty, l.qty, o.qty + l.qty])].sort((a, b) => a - b);
  Object.assign(o, {qty: o.qty + l.qty, dupAsk: {times: 2, opts}});
  LINES = LINES.filter(x => x !== l);
}

// Υλικό από υπολογισμό: «15 τ.μ. × 5 kg/τ.μ. + 10% φύρα = 4 σακιά».
const unitTxt = (q, u) => u === 'σακί' && q !== 1 ? 'σακιά' : u;
const calcText = c => `${fmtQty(c.src)} ${c.srcUnit} × ${fmtQty(c.rate)} ${c.unit}/${c.srcUnit} + ${fmtQty(c.waste)}% φύρα = ${fmtQty(c.qty)} ${unitTxt(c.qty, 'σακί')}`;
const numText = v => String(v).replace('.', ',');

let WORK_IDS = [];
function buildLines(text, warning){
  lastText = text;                         // για «Διόρθωσε το κείμενο» από την οθόνη ελέγχου
  let r;
  try { r = parse(text); forTrade(r.lines, PROFILE?.trade); }
  catch {
    // Ποτέ σιωπηλό πάγωμα: το κείμενο μένει, ο χρήστης ξέρει τι να κάνει.
    notice('Κάτι πήγε στραβά με την ανάλυση αυτού του κειμένου. Άλλαξε λίγο τη φράση (π.χ. γράψε «30 επί 60») και πάτα ξανά «Βγάλε τιμές».');
    return;
  }
  const lost = r.lines.filter(l => l.unknown && l.lost).map(l => `«${l.said}»`);
  const said = [warning, lost.length && `Δεν ${lost.length === 1 ? 'μπήκε' : 'μπήκαν'} στην προσφορά: ${lost.join(', ')}. Αν είναι υλικό, διόρθωσε το κείμενο.`].filter(Boolean).join(' ');
  $('linesNotice').hidden = !said; $('linesNotice').textContent = said;
  // Υλικά εκτός καταλόγου: φράση με ποσότητα + ουσιαστικό γίνεται κάρτα για απόφαση (ποτέ σιωπηλά χαμένο υλικό).
  // Ό,τι δεν είναι υλικό (τηλέφωνο, όνομα, ώρα, ποσό σε ευρώ, φράση χωρίς ποσότητα) δεν γίνεται κάρτα.
  // Υλικό εκτός καταλόγου = κανονική γραμμή προϊόντος χωρίς τιμή (added): τιμή με το χέρι ή «Σβήσε».
  const found = r.lines.filter(l => !l.unknown || l.keep).map(l => !l.unknown ? l :
    ownSuggest(Object.assign(l, {unknown: false, added: true, code: '', mat: 0, lab: 0, customOpen: true},
      l.work ? {customDraft: '0', labDraft: l.price ? centsText(l.price) : ''} : l.price ? {customDraft: centsText(l.price)} : null)));      // εργασία («ξεβούλωμα λεκάνης 80 ευρώ»): υλικό 0, το ποσό στην εργασία
  if(!found.length){
    notice('Δεν βρήκα κανένα υλικό. Πες ή γράψε π.χ. «δέκα μέτρα σωλήνα».');
    return;
  }
  WORK_IDS = found.map(l => l.id); found.forEach((l, i) => { l.n0 = i; });      // για τη μισή προσφορά (src/unfinished.js)
  found.forEach(applySaid);
  LINES = found; TITLE = r.title || 'εργασίες';
  // Νέα ανάλυση = νέα εργασία: ό,τι ειπώθηκε («εργασία 1.200 ευρώ»), αλλιώς η πρόταση του καταλόγου.
  LABOR = r.labor?.cents ?? null; laborVoice = LABOR; laborAsk = r.labor?.ask ?? null; laborBad = false;
  show('s-lines','Έλεγχος');
  priceSync()?.then(r => { if(r && $('s-lines').classList.contains('on')) renderLines(); });
  techSync(); techAskShow();
  renderLines();
}
// Τιμή που είπε για υλικό του καταλόγου («μπαταρία νιπτήρα 60 ευρώ»): μπαίνει αντί για του καταλόγου, και η κάρτα το γράφει. Με πλήθος, χωρίς
// «η μία» ή «όλα μαζί», ρωτάμε. Με ΦΠΑ: οι τιμές εδώ είναι χωρίς, άρα δείχνουμε το καθαρό και το κρατά ο ίδιος. Αν η γραμμή ρωτά ακόμα τον
// τύπο ή την ποσότητα, περιμένει να απαντηθεί.
function applySaid(l){
  if(!l.quoted || l.flag || l.sizeCheck || l.dupAsk || needsQty(l) || l.priceAsk) return;
  const {cents, per, vat} = l.quoted;
  if(l.qty !== 1 && !per){ l.priceAsk = cents; return; }
  const unit = per === 'total' ? cents / l.qty : cents;
  l.quoted = null; l.saidCents = cents; l.matBase ??= l.mat;
  if(vat || !Number.isInteger(unit)) Object.assign(l, {customOpen: true, customDraft: centsText(Math.round(unit / (vat ? 1 + vatRate / 100 : 1))), saidVat: !!vat});
  else Object.assign(l, {mat: unit, tier: 'custom', customOpen: false, customDraft: '', ownAt: null});
}
function renderLines(){
  LINES.forEach(applySaid);
  club?.invalidate();
  mktWant();
  // Υλικά από υπολογισμό (κόλλα, αρμόστοκος) ακολουθούν την πηγή τους, εκτός αν ο χρήστης έγραψε δική του ποσότητα.
  // Πρόταση που υπήρχε μόνο λόγω της πηγής της (κόλλα για πλακάκια): αν η πηγή σβήστηκε, φεύγει κι αυτή.
  // Αν την είχε κρατήσει ο χρήστης, μένει (με «Ποσότητα 0» θα κλειδώσει, για να την αφαιρέσει ο ίδιος).
  LINES = LINES.filter(l => !(l.suggest && l.calc && !LINES.some(x => x.id === l.calc.from)));
  for(const l of LINES) if(l.calc && !l.manual) l.qty = calcParts(l, LINES).qty;
  const box = $('lines'); box.innerHTML = '';
  LINES.forEach((l,i)=>{
    const el = document.createElement('div');
    // Κάθε γραμμή που περιμένει απόφαση φαίνεται («θέλει έλεγχο»): ό,τι κλειδώνει το κουμπί, χρωματίζεται.
    el.className = 'ln' + ((l.flag||l.suggest||needsQty(l)||l.sizeCheck||l.dupAsk||l.priceAsk||l.choose||needsPrice(l)||!(l.qty > 0))?' flag':'');
    el.style.animationDelay = (i*0.07)+'s';
    if(l.choose){
      el.innerHTML = `
        <div class="ln-top"><span class="ln-name">${fmtQty(l.qty)} ${esc(l.unit)} — «ντους»</span></div>
        <div class="ask">${esc(l.name)}</div>
        <div class="sug-act">${l.choose.map((c, j) => `<button data-c="${j}">${esc(c.name)}</button>`).join('')}</div>`;
      el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
        const n = Object.assign(lineFor(l.choose[+b.dataset.c].id, l.qty), {n0: l.n0});
        LINES[LINES.indexOf(l)] = n;
        mergeSameCode(n); checkedCount++; renderLines();
      });
    } else if(l.dupAsk){
      const u = esc(l.unit), times = l.dupAsk.times === 2 ? 'δύο' : l.dupAsk.times;
      el.innerHTML = `
        <div class="ln-top"><span class="ln-name">${esc(l.name)}</span></div>
        <div class="ask">Το είπες ${times} φορές: ${l.dupAsk.opts.map(fmtQty).join(' ή ')};</div>
        <div class="sug-act">${l.dupAsk.opts.map((q, j) => `<button data-q="${j}">${fmtQty(q)} ${u}</button>`).join('')}</div>`;
      el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
        Object.assign(l, {qty: l.dupAsk.opts[+b.dataset.q], dupAsk: null}); checkedCount++; renderLines();
      });
    } else if(l.flag && !l.sizeCheck){      // μέγεθος που δεν έχουμε («θερμοσίφωνας 90 λίτρα»): η κάρτα με το «Είπες 90 λ.», πιο κάτω
      el.innerHTML = `
        <div class="ln-top"><span class="ln-name">${fmtQty(l.qty)} ${esc(l.unit)} ${esc(l.name)}</span></div>
        <div class="ask">Δεν είπες ποιο. Διάλεξε:</div>
        <div class="opts">${l.options.map((o,j)=>`
          <button class="opt" data-j="${j}"><span>${esc(o.label)}</span><span class="num">${eur(o.mat)}/${esc(l.unit)}</span></button>`).join('')}
        </div>`;
      el.querySelectorAll('.opt').forEach(b=>b.onclick=()=>{
        Object.assign(l, l.pick(l.options[+b.dataset.j]));
        l.flag = false; checkedCount++;
        mergeSameCode(l);
        renderLines();
      });
    } else if(l.suggest){
      el.innerHTML = `
        <div class="ln-top"><span class="ln-name">${fmtQty(l.qty)} ${esc(l.unit)} ${esc(l.name)}</span><span class="ln-sum num">${eur(matOf(l))}</span></div>
        ${l.calc ? `<div class="calc">${esc(calcText(calcParts(l, LINES)))}</div>` : ''}
        <div class="ask">Δεν το είπες, αλλά χρειάζεται για τα πλακάκια. Το κρατάς;</div>
        <div class="sug-act"><button data-a="keep">Ναι, πρόσθεσέ το</button><button data-a="drop">Όχι</button></div>`;
      el.querySelector('[data-a="keep"]').onclick=()=>{ l.suggest=false; checkedCount++; renderLines(); };
      el.querySelector('[data-a="drop"]').onclick=()=>{ LINES = LINES.filter(x=>x!==l); checkedCount++; renderLines(); };
    } else if(needsQty(l)){
      // Ο λόγος του ελέγχου, με τα λόγια του τεχνίτη: αριθμός χωρίς μονάδα, ποσότητα που δεν διαβάστηκε, διόρθωση με άλλη μονάδα.
      // Ποσότητα που δεν ειπώθηκε ή φαίνεται παράλογη (π.χ. 999, τιμή που διαβάστηκε ως ποσότητα): επιβεβαίωση.
      el.innerHTML = `
        <div class="ln-top"><span class="ln-name">${esc(l.name)}</span></div>
        <div class="ask">${qtyAsk(l)}</div>
        <div class="prices"><label>Ποσότητα (${esc(l.unit)})<input inputmode="decimal" data-p="qty" value="${l.qtyMissing ? '' : String(l.qty).replace('.', ',')}" placeholder="0"><small class="parsed" data-o="qty"></small></label></div>
        <div class="sug-act"><button data-a="ok">Εντάξει</button><button data-a="drop">Βγάλ' το</button></div>`;
      const readQty = numField(el, 'qty', {maxDecimals: 3}, v => `${formatQty(v)} ${l.unit}`);
      el.querySelector('[data-a="ok"]').onclick=()=>{
        const r = readQty();
        if(r.error) return;
        const q = r.value;
        Object.assign(l, {qty: q, qtyMissing: false, qtyCheck: false, qtyWhy: null, qtyWord: null});
        checkedCount++; renderLines();
      };
      el.querySelector('[data-a="drop"]').onclick=()=>{ LINES = LINES.filter(x=>x!==l); checkedCount++; renderLines(); };
    } else {
      if(l.matBase == null) l.matBase = l.mat;                 // η τιμή καταλόγου μένει σταθερή, ώστε οι προτάσεις να μη μετακινούνται
      const T = tiers(l.matBase), cur = l.customOpen ? 'custom' : (l.tier ?? 'normal');
      const key = priceKey(l), hist = T || l.added ? history(key) : [];
      const per = esc(l.unit);
      const sc = l.sizeCheck, c = l.calc && calcParts(l, LINES);
      el.innerHTML = `
        <div class="ln-top"><span class="ln-name">${esc(l.desc || l.name)}</span><span class="ln-sum num">${l.mat > 0 ? eur(matOf(l)) : 'στην εργασία'}</span></div>
        <div class="ln-meta">${l.desc ? `${esc(l.name)} · ` : ''}${esc(l.code)} <button class="linkbtn" data-a="desc-edit">Άλλαξε περιγραφή</button>${l.added ? ` <button class="linkbtn" data-a="remove-line">Σβήσε</button>` : ''}</div>
        ${needsPrice(l) ? `<div class="ask">${l.work ? l.labDraft ? 'Είναι εργασία — έλεγξε το ποσό και κράτα το' : 'Είναι εργασία — γράψε πόσο τη χρεώνεις' : l.customDraft ? 'Δεν είναι στον κατάλογο — έλεγξε την τιμή που είπες και κράτα την' : 'Δεν είναι στον κατάλογο — βάλε τιμή ή σβήσ\' το'}</div>` : ''}
        ${l.priceAsk ? `<div class="ask">Είπες ${eur(l.priceAsk)}. Για ${l.unit === 'τεμ.' ? 'το ένα' : `κάθε ${per}`} ή για όλα;</div>
        <div class="sug-act"><button data-said="unit">${l.unit === 'τεμ.' ? 'Το ένα' : `Κάθε ${per}`}</button><button data-said="total">Για όλα</button></div>` : ''}
        ${l.saidCents && l.tier === 'custom' && !l.customOpen ? '<p class="hint">Η τιμή που είπες.</p>' : ''}
        ${l.saidCents && l.customOpen && l.saidVat ? `<div class="ask">Είπες ${eur(l.saidCents)} με ΦΠΑ. Εδώ οι τιμές είναι χωρίς: έλεγξε το ποσό και κράτα το.</div>` : ''}
        ${l.heard ? `<p class="hint">Άκουσα και «${esc(l.heard)}», αλλά δεν το έβαλα πουθενά. Έλεγξε την τιμή.</p>` : ''}
        ${mktHtml(l)}
        ${l.ownAt && l.tier === 'custom' && !l.customOpen ? ownHtml(l) : ''}
        ${l.added && l.lab > 0 && !l.customOpen ? `<p class="hint">Εργασία: ${fmtQty(l.qty)} × ${eur(l.lab)} = ${eur(Math.round(l.qty * l.lab))} · μπαίνει στην «Εργασία για όλη τη δουλειά»${LABOR != null ? ' (εκεί έχεις γράψει δικό σου ποσό· δες την πρόταση)' : ''}</p>` : ''}
        ${l.descOpen ? `
        <div class="prices"><label>Περιγραφή στο PDF<input data-p="desc" maxlength="120" autocomplete="off" value="${esc(l.desc || l.name)}"></label></div>
        <p class="hint">Αλλάζει μόνο το κείμενο· τιμή και κωδικός μένουν ίδια.</p>
        <div class="sug-act"><button data-a="desc-keep">Κράτα την</button><button data-a="desc-cancel">Άκυρο</button></div>` : ''}
        ${sc ? `
        <div class="ask">Είπες ${esc(sc.said)} — ο κατάλογος έχει ${esc(sc.near.map(o => o.label).join(' ή ').replace(/\.$/, ''))}. Διάλεξε:</div>
        <div class="sug-act">${sc.near.map(o => `<button data-near="${l.options.indexOf(o)}">${esc(o.label)}</button>`).join('')}<button data-a="size-other">Άλλο μέγεθος (${esc(sc.said)})</button></div>`
        : l.options ? `
        <div class="types" role="group" aria-label="Τύπος">${l.options.map((o, j) => `
          <button class="tp${o.code === l.code ? ' on' : ''}" data-opt="${j}" aria-pressed="${o.code === l.code}">${esc(o.label)}</button>`).join('')}
        </div>` : ''}
        ${l.qtyOpen ? `
        <div class="prices"><label>Ποσότητα (${per})<input inputmode="decimal" data-p="eqty" value="${numText(l.qty)}"><small class="parsed" data-o="eqty"></small></label></div>
        <div class="sug-act"><button data-a="qty-keep">Κράτα την</button><button data-a="qty-cancel">Άκυρο</button></div>` : `
        <div class="ln-row">
          <div class="qty">${l.qty <= 1 ? `<button class="rm" data-a="remove">Αφαίρεση</button>` : `<button aria-label="Λιγότερα" data-d="-1">−</button>`}<button class="qv num" data-a="qty-edit" aria-label="Γράψε ποσότητα">${fmtQty(l.qty)} ${per}</button><button aria-label="Περισσότερα" data-d="1">+</button></div>
          ${l.added ? `<label class="unit">Μονάδα <select data-p="unit">${UNITS.map(u => `<option${u === l.unit ? ' selected' : ''}>${u}</option>`).join('')}</select></label>` : ''}
        </div>`}
        ${c ? `
        <div class="calc" data-calc>${esc(calcText(c))}</div>
        <div class="prices">
          <label>${esc(c.unit)}/${esc(c.srcUnit)}<input inputmode="decimal" data-p="rate" value="${numText(c.rate)}"><small class="parsed" data-o="rate"></small></label>
          <label>Φύρα %<input inputmode="decimal" data-p="waste" value="${numText(c.waste)}"><small class="parsed" data-o="waste"></small></label>
        </div>
        ${l.manual ? `<p class="hint">Δική σου ποσότητα · <button class="linkbtn" data-a="calc-reset">επαναφορά στον υπολογισμό</button></p>` : ''}` : ''}
        ${l.qty > 0 ? '' : `<div class="ask">Ποσότητα 0 — δεν μπαίνει στο PDF. Γράψε ποσότητα ή αφαίρεσε τη γραμμή.</div>`}
        ${T || l.added || l.sizeSaid ? `
        <div class="tiers" role="group" aria-label="${l.work ? 'Εργασία' : 'Τιμή υλικού'} ανά ${per}" ${l.work && l.customOpen ? 'hidden' : ''}>
          ${(l.sizeSaid || l.added ? [] : [['eco', 'Οικονομική'], ['normal', 'Κανονική'], ['premium', 'Ακριβή']]).map(([t, n]) => `
          <button class="tier${cur === t ? ' on' : ''}" data-t="${t}" aria-pressed="${cur === t}"><span>${n}</span><span class="num">${eur(T[t])}<small>/${per}</small></span></button>`).join('')}
          <button class="tier${cur === 'custom' || l.tier === 'custom' ? ' on' : ''}" data-t="custom" aria-pressed="${cur === 'custom'}"><span>${l.work ? 'Εργασία' : 'Άλλη τιμή'}</span><span class="num">${l.tier === 'custom' && !l.customOpen ? `${eur(l.work ? l.lab : l.mat)}<small>/${per}</small>` : '…'}</span></button>
        </div>
        ${l.customOpen ? `
        <div class="custom">
          <div class="prices"><label ${l.work ? 'hidden' : ''}>Τιμή υλικού € ανά ${per}<input inputmode="decimal" data-p="cmat" placeholder="0,00" value="${esc(l.customDraft || (l.added && l.tier === 'custom' ? centsText(l.mat) : ''))}"><small class="parsed" data-o="cmat"></small></label>
            ${l.added ? `<label>${l.work ? `Πόσο τη χρεώνεις; € ανά ${per}` : `Εργασία € ανά ${per} <span class="for">(προαιρετικό)</span>`}<input inputmode="decimal" data-p="clab" placeholder="0,00" value="${esc(l.labDraft ?? (l.lab ? centsText(l.lab) : ''))}"><small class="parsed" data-o="clab"></small></label>` : ''}</div>
          <div class="hist" data-hist ${hist.length && !l.customDraft ? '' : 'hidden'}>${hist.map(h => `
            <button class="hi" data-c="${h.c}"><span class="num">${eur(h.c)}</span><span>${ageLabel(h.at)}${(CONFIG.MATERIALS_V2_ENABLED ? ageDays(h.at) > CHECK_DAYS : isStale(h.at)) ? ' · <b>έλεγξε αν άλλαξε</b>' : ''}</span></button>`).join('')}
          </div>
          <div class="sug-act"><button data-a="keep">Κράτα την</button><button data-a="cancel">Άκυρο</button></div>
        </div>` : ''}${refHtml(l, key, per)}${techHtml(l, per)}` : ''}`;
      // Τύπος/μέγεθος: αλλάζει όνομα, κωδικό και τιμή καταλόγου (οι προτάσεις ξαναϋπολογίζονται· η δική του
      // τιμή για αυτόν τον κωδικό φαίνεται στο «Άλλη τιμή», όχι αυτόματα). Η δική του περιγραφή σβήνει: θα έλεγε άλλο είδος.
      const choose = o => {
        Object.assign(l, l.pick(o), {matBase: null, tier: 'normal', customOpen: false, customDraft: '', sizeSaid: null, sizeCheck: null, flag: false, desc: null});
        checkedCount++; renderLines();
      };
      el.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => choose(l.options[+b.dataset.opt]));
      bindRef(el, l, key);
      el.querySelectorAll('[data-said]').forEach(b => b.onclick = () => { l.quoted.per = b.dataset.said; l.priceAsk = null; checkedCount++; renderLines(); });
      el.querySelectorAll('[data-near]').forEach(b => b.onclick = () => choose(l.options[+b.dataset.near]));
      // Άλλο μέγεθος = άλλο είδος: παίρνει το μέγεθος που ειπώθηκε, χωρίς κωδικό καταλόγου, και η τιμή γράφεται με το χέρι
      // (οι προτάσεις τιμής του καταλόγου κρύβονται — είναι για άλλο μέγεθος).
      if(sc) el.querySelector('[data-a="size-other"]').onclick = () => {
        Object.assign(l, {flag: false, sizeSaid: {name: l.name, code: l.code, sizeCheck: sc, flag: l.flag},
          name: `${l.base} ${sc.said}`, code: '', sizeCheck: null, desc: null, customOpen: true, focusCustom: true});
        checkedCount++; renderLines();
      };
      // Ποσότητα: −/+ ή γραμμένη (ίδια αυστηρή ανάγνωση με τις τιμές). Σε υλικό από υπολογισμό = δική του ποσότητα.
      // Στο ελάχιστο το − γίνεται «Αφαίρεση» (με αναίρεση) — η γραμμή δεν μένει ποτέ σιωπηλά με 0.
      el.querySelector('[data-a="remove"]')?.addEventListener('click', () => removeLine(l));
      el.querySelector('[data-a="remove-line"]')?.addEventListener('click', () => removeLine(l));
      el.querySelector('[data-p="unit"]')?.addEventListener('change', e => { l.unit = e.target.value; renderLines(); });
      el.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{
        l.qty = Math.max(0, Math.round((l.qty + (+b.dataset.d))*100)/100);
        if(l.calc) l.manual = true;
        renderLines();
      });
      if(l.qtyOpen){
        const readQ = numField(el, 'eqty', {maxDecimals: 3}, v => `${formatQty(v)} ${l.unit}`);
        el.querySelector('[data-a="qty-keep"]').onclick = () => {
          const r = readQ();
          if(r.error) return;
          Object.assign(l, {qty: r.value, qtyOpen: false});
          if(l.calc) l.manual = true;
          checkedCount++; renderLines();
        };
        el.querySelector('[data-a="qty-cancel"]').onclick = () => { l.qtyOpen = false; renderLines(); };
        setTimeout(() => el.querySelector('[data-p="eqty"]').focus(), 0);
      } else el.querySelector('[data-a="qty-edit"]').onclick = () => { l.qtyOpen = true; renderLines(); };
      // Περιγραφή: ελεύθερο κείμενο για το PDF (π.χ. μάρκα). Δεν αλλάζει τιμή ούτε κωδικό· κενό = του καταλόγου.
      el.querySelector('[data-a="desc-edit"]').onclick = () => { l.descOpen = true; renderLines(); };
      if(l.descOpen){
        const input = el.querySelector('[data-p="desc"]');
        el.querySelector('[data-a="desc-keep"]').onclick = () => {
          const t = input.value.trim().replace(/\s+/g, ' ');
          Object.assign(l, {desc: t && t !== l.name ? t : null, descOpen: false});
          renderLines();
        };
        el.querySelector('[data-a="desc-cancel"]').onclick = () => { l.descOpen = false; renderLines(); };
        setTimeout(() => input.focus(), 0);
      }
      // Κατανάλωση και φύρα: άκυρη τιμή κλειδώνει το κουμπί (ποτέ σιωπηλά λάθος ποσότητα)· έγκυρη ενημερώνει αμέσως.
      if(c){
        const reads = {rate: numField(el, 'rate', {}, v => `${formatQty(v)} ${c.unit}/${c.srcUnit}`),
                       waste: numField(el, 'waste', {allowZero: true, maxDecimals: 1}, v => `${formatQty(v)}%`)};
        const bad = {};
        for(const k of ['rate', 'waste']) el.querySelector(`[data-p="${k}"]`).addEventListener('input', () => {
          const r = reads[k]();
          bad[k] = !!r.error;
          l.calcBad = bad.rate || bad.waste;
          if(!r.error){
            l.calc[k] = r.value;
            const n = calcParts(l, LINES);
            if(!l.manual) l.qty = n.qty;
            el.querySelector('[data-calc]').textContent = calcText(n);
            el.querySelector('[data-a="qty-edit"]').textContent = `${fmtQty(l.qty)} ${l.unit}`;
            el.querySelector('.ln-sum').textContent = l.mat > 0 ? eur(matOf(l)) : 'στην εργασία';
            renderLabor(); renderTotals();
          }
          refreshCta();
        });
        const reset = el.querySelector('[data-a="calc-reset"]');
        if(reset) reset.onclick = () => { l.manual = false; renderLines(); };
      }
      el.querySelectorAll('.tier').forEach(b=>b.onclick=()=>{
        const t = b.dataset.t;
        if(t === 'custom'){ l.customOpen = true; l.focusCustom = true; renderLines(); return; }
        Object.assign(l, {tier: t, mat: T[t], customOpen: false, customDraft: ''});
        renderLines();
      });
      if(l.customOpen){
        const input = el.querySelector('[data-p="cmat"]'), histBox = el.querySelector('[data-hist]');
        // Εκτός καταλόγου: 0 μόνο αν το γράψει ρητά (= «στην εργασία»).
        const readC = numField(el, 'cmat', {allowZero: !!l.added}, v => v === 0 ? '0,00 € — στην εργασία' : `${formatEur(v)} ανά ${l.unit}`);
        // Οι αποθηκευμένες τιμές φαίνονται μόνο όσο το πεδίο είναι άδειο· ποτέ δεν μπαίνουν μόνες τους.
        input.addEventListener('input', () => { l.customDraft = input.value; histBox.hidden = !!input.value || !hist.length; });
        histBox.querySelectorAll('.hi').forEach(h => h.onclick = () => {
          input.value = centsText(+h.dataset.c);
          input.dispatchEvent(new Event('input', {bubbles: true}));
          input.focus();
        });
        // Εκτός καταλόγου: προαιρετική εργασία ανά μονάδα → × ποσότητα στην πρόταση της «Εργασίας για όλη τη δουλειά»
        // (αλλιώς χρέωνε λιγότερα χωρίς να το καταλάβει). Δικό του χειροκίνητο ποσό εργασίας δεν αλλάζει.
        const readL = l.added && numField(el, 'clab', {optional: !l.work, allowZero: true}, v => `${formatEur(v)} ανά ${l.unit}`);
        el.querySelector('[data-p="clab"]')?.addEventListener('input', e => { l.labDraft = e.target.value; });
        el.querySelector('[data-a="keep"]').onclick = () => {
          const r = readC();
          if(r.error) return;
          const rl = readL ? readL() : {value: 0, empty: true};
          if(rl.error) return;
          const cents = toCents(r.value);
          if(readL) Object.assign(l, {lab: toCents(rl.value), labDraft: undefined});
          Object.assign(l, {mat: cents, tier: 'custom', customOpen: false, customDraft: '', ownAt: null});
          remember(key, cents);
          if(l.added){ registerCustom(l, key); priceSync(true); }   // εκτός καταλόγου → αυτόματα στον εβδομαδιαίο έλεγχο τιμών
          techAfterKeep(l, cents);                                    // TECH_PRICES_ENABLED: μόνο με συγκατάθεση
          checkedCount++; renderLines();
        };
        el.querySelector('[data-a="cancel"]').onclick = () => {
          Object.assign(l, {customOpen: false, customDraft: '', labDraft: undefined});
          // «Βάλε 120 λ.» χωρίς δική του τιμή → πίσω στην ερώτηση (ποτέ όνομα 120 λ. με τιμή του 80 λ.).
          if(l.sizeSaid && l.tier !== 'custom'){ Object.assign(l, l.sizeSaid); l.sizeSaid = null; }
          renderLines();
        };
        if(l.focusCustom){ l.focusCustom = false; setTimeout(() => (l.work ? el.querySelector('[data-p="clab"]') : input).focus(), 0); }
      }
    }
    box.appendChild(el);
  });
  renderLabor();
  renderTotals();
  refreshCta();
}
function refreshCta(){
  const left = unresolved();
  cta('Έλεγξα, φτιάξε την προσφορά', buildPdf, left>0 || laborBad,
      left>0 ? (left===1 ? 'Μένει 1 γραμμή να ελέγξεις' : `Μένουν ${left} γραμμές να ελέγξεις`) : laborBad ? (laborAsk ? 'Γράψε το ποσό της εργασίας' : 'Διόρθωσε την εργασία') : '');
}
// Εργασία για όλη τη δουλειά: ΕΝΑ πεδίο, σε δικό του container (το re-render των συνόλων δεν χαλάει το focus την ώρα
// που γράφει). Προσυμπληρωμένο με την πρόταση του καταλόγου· ό,τι γράψει ο τεχνίτης μένει (δεν αλλάζει μόνο του
// όταν αλλάξουν ποσότητες — η πρόταση φαίνεται από κάτω για σύγκριση).
const centsText = c => { const t = (c / 100).toFixed(2).replace('.', ','); return t.replace(/,00$/, ''); };
// ΦΠΑ: τον συντελεστή τον ΕΠΙΛΕΓΕΙ ο τεχνίτης (προτίμηση συσκευής, προεπιλογή 24%). Η εφαρμογή δεν προτείνει
// και δεν ελέγχει ποιος ισχύει (εξαρτάται από τόπο, είδος εργασίας, προϋποθέσεις)· ευθύνη τεχνίτη/λογιστή.
// Πηγές για τους αριθμούς: docs/SOURCES.md.
const VAT_RATES = [24, 17, 13, 9, 6, 4, 0].map(r => [r, `${r}%`]);
// Ο ΦΠΑ ζει στο src/settings-sync.js (με την ώρα της αλλαγής, για τον συγχρονισμό· ίδια λίστα συντελεστών).
let vatRate = loadVat();
// Μόνο συντελεστής της λίστας: οτιδήποτε άλλο (π.χ. 7,25 από πειραγμένο <option>) αγνοείται.
const isVat = v => VAT_RATES.some(([r]) => r === v);
function setVat(v){ if(!isVat(v)) return false; vatRate = v; saveVat(v); return true; }

function renderLabor(){
  const box = $('laborBox'), auto = autoLabor();
  laborBad = !!laborAsk;                                     // ασαφές ποσό από τη φωνή: κλειδωμένο μέχρι να γραφτεί
  box.innerHTML = `
    <div class="prices"><label>Εργασία για όλη τη δουλειά €<input inputmode="decimal" data-p="labor" value="${laborAsk ? '' : centsText(LABOR ?? auto)}" placeholder="0"><small class="parsed" data-o="labor"></small></label></div>
    <div class="hint" data-hint></div>`;
  const hint = box.querySelector('[data-hint]');
  const syncHint = () => {
    const voice = laborVoice != null && LABOR === laborVoice ? '<span class="voice">από τη φωνή — έλεγξε</span> · ' : '';
    hint.innerHTML = laborAsk ? `<span class="voice">Άκουσα εργασία «${esc(laborAsk)}» — δεν είναι σαφές ποσό. Γράψε το ποσό.</span>`
      : LABOR != null && LABOR !== auto ? `${voice}Πρόταση καταλόγου: ${eur(auto)} <button class="linkbtn" data-a="auto">Χρησιμοποίησέ την</button>` : voice;
    const b = hint.querySelector('[data-a="auto"]');
    if(b) b.onclick = () => { LABOR = null; laborAsk = null; renderLabor(); renderTotals(); refreshCta(); };
  };
  const read = numField(box, 'labor', {allowZero: true}, formatEur);   // αυστηρή ανάγνωση: «1.500» μπλοκάρει
  box.querySelector('[data-p="labor"]').addEventListener('input', () => {
    const r = read();
    if(r.error){ laborBad = true; refreshCta(); return; }   // η τελευταία έγκυρη τιμή μένει, το κουμπί κλειδώνει
    laborBad = false; laborAsk = null; LABOR = toCents(r.value);
    syncHint(); renderTotals(); refreshCta();
  });
  syncHint();
}

function sums(){
  const mat = okLines().reduce((s,l)=>s+matOf(l),0);
  const lab = LABOR ?? autoLabor();
  const net = mat+lab, vat = Math.round(net * (isVat(vatRate) ? vatRate : 24) / 100);
  return {mat,lab,net,vat,total:net+vat};
}
function renderTotals(){
  const s = sums();
  $('totals').innerHTML = `
    <div class="t"><span>Υλικά</span><span class="num">${eur(s.mat)}</span></div>
    <div class="t"><span>Εργασία</span><span class="num">${eur(s.lab)}</span></div>
    <div class="t"><span>ΦΠΑ ${vatRate}%</span><span class="num">${eur(s.vat)}</span></div>
    <div class="t big"><span>Σύνολο</span><span class="num">${eur(s.total)}</span></div>
    <label class="vat">Συντελεστής ΦΠΑ
      <select id="vatRate">${VAT_RATES.map(([r, t]) => `<option value="${r}"${r === vatRate ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <p class="privacy">Η εφαρμογή δεν ελέγχει ποιος συντελεστής ΦΠΑ ισχύει. Τον επιλέγεις εσύ, με ευθύνη δική σου ή του λογιστή σου.</p>`;
  $('vatRate').onchange = e => { setVat(Number(e.target.value)); renderTotals(); };   // άκυρο → ξαναφτιάχνεται με τον ισχύοντα
}

// ─── Μισή προσφορά (src/unfinished.js): ό,τι γράφεται μένει στη συσκευή μέχρι το PDF, και η αρχική το προσφέρει ξανά ───
function workUid(){ return authUi?.userId?.() ?? storedSession()?.user?.id ?? null; }
let lastWork = '';
function keepWork(){
  const cur = document.querySelector('.screen.on')?.id;
  if(authLocked || OUTSIDE || quoteNo != null || !['s-listen', 's-lines'].includes(cur) || document.body.hidden) return;
  const fields = {client: $('client').value, phone: $('clientPhone').value, address: $('clientAddress').value};
  const w = cur === 's-listen' ? {...fields, screen: cur, text: transcript.textContent} : {...fields, screen: cur, text: lastText, ids: WORK_IDS, lines: LINES.map(packLine), labor: {LABOR, laborVoice, laborAsk}};
  const now = JSON.stringify(w); if(now === lastWork) return;
  if(saveWork(workUid(), w)) lastWork = now;
}
setInterval(keepWork, 2000);
window.addEventListener('pagehide', keepWork);
document.addEventListener('visibilitychange', () => { if(document.hidden) keepWork(); });
function resumeWork(w){
  $('client').value = w.client; $('clientPhone').value = w.phone; $('clientAddress').value = w.address;
  if(w.screen === 's-listen' || !w.lines) return review(w.text, '');
  buildLines(w.text);
  // Νέα έκδοση που διαβάζει αλλιώς το ίδιο κείμενο: μένει το κείμενο, και οι τιμές ελέγχονται από την αρχή. Ποτέ τιμή σε λάθος γραμμή.
  if(w.ids.join() !== WORK_IDS.join() || !w.lines.length) return;
  const base = LINES;
  LINES = w.lines.map(s => unpackLine(base[s.n0]?.id === s.id ? base[s.n0] : lineFor(s.id, s.qty), s));
  if(w.labor) ({LABOR = null, laborVoice = null, laborAsk = null} = w.labor);
  renderLines();
}
function offerWork(){
  const box = $('workBox'), w = authLocked || OUTSIDE || ENDED || !PROFILE ? null : readWork(workUid());
  box.hidden = !w; if(!w) return;
  $('workText').textContent = [w.client, w.text.replace(/\s+/g, ' ').trim()].filter(Boolean).join(': ');
  $('workGo').onclick = () => { const now = readWork(workUid()); box.hidden = true; if(!now) return; quoteNo = quoteId = null; resumeWork(now); };
  $('workDrop').onclick = () => { dropWork(workUid()); lastWork = ''; box.hidden = true; };
}

// ─── 4 : PDF ─────────────────────────────────────────────────
// Η προσφορά που φαίνεται στην προεπισκόπηση (και στέλνεται): στιγμιότυπο, ίδιο με αυτό που μπαίνει στο ιστορικό,
// ώστε από το ιστορικό να ξαναβγαίνει ακριβώς το PDF που πήρε ο πελάτης.
let SHOWN = null;
// Ημερομηνία (δεν τυπώνεται στο PDF): ό,τι έδειχνε το «Πότε πας;» όταν έφυγε από την αρχική οθόνη. Κατάσταση: «Πρόχειρη»
// μέχρι να σταλεί· νέο PDF της ίδιας προσφοράς κρατά την κατάσταση που είχε.
// Οι γραμμές του PDF. Με MARKET_PRICES_ENABLED και ΔΙΚΗ του εργασία: και το είδος του καταλόγου με την εργασία της γραμμής
// (για τα ανώνυμα στατιστικά· στο PDF δεν φαίνονται). Χωρίς το flag: ακριβώς όπως πριν.
function quoteRows(){
  const lines = okLines(), shares = MARKET_PRICES_ENABLED ? market.laborShares(lines, LABOR) : [];
  return lines.map((l, i) => {
    const row = {name: l.desc || l.name, qty: l.qty, unit: l.unit, mat: matOf(l)};
    return MARKET_PRICES_ENABLED ? market.withLabor(row, shares[i]) : row;
  });
}
// Τα στοιχεία της επιχείρησης όπως μπαίνουν σε κάθε προσφορά.
const quoteProfile = () => ({name: PROFILE.name, trade: PROFILE.trade, phone: PROFILE.phone, ...(PROFILE.logo && {logo: PROFILE.logo})});
function quoteData(){
  return {id: quoteId, no: quoteNo, at: Date.now(), title: TITLE, client: $('client').value.trim(), vatRate, sum: sums(),
    rows: quoteRows(),
    profile: quoteProfile(), ...(PLAY && getTerms() && {terms: getTerms()}),      // «Οι όροι μου»: μόνο στη νέα έκδοση
    ...when.value(), status: getQuote(quoteId)?.status ?? 'draft',
    // Η υπογραφή μένει με την προσφορά: αν άλλαξε το περιεχόμενο, το αποτύπωμα δεν ταιριάζει πια → «άκυρη».
    ...(SIGNATURE_ENABLED && getQuote(quoteId)?.signature && {signature: getQuote(quoteId).signature})};
}
// Κεφαλίδα του PDF (λογότυπο, στοιχεία, αριθμός, ημερομηνία): ίδια στην προσφορά και στην ανάλυση εργασιών.
function pdfHead(q){
  const p = q.profile;
  const contact = techContact(p);          // ΜΟΝΟ το τηλέφωνο του τεχνικού (του πελάτη πάει στο «Προς»)
  return `
    <div class="pdf-head">
      <div style="display:flex;gap:10px;align-items:center"><div class="logo${logoSrc(p.logo) ? ' pic' : ''}">${logoHtml(p.name, p.logo)}</div>
        <div><b>${esc(p.name)}</b>${p.trade ? `<div style="color:#5E646B;font-size:12px">${esc(p.trade)}</div>` : ''}${contact ? `<div style="color:#5E646B;font-size:12px">${esc(contact)}</div>` : ''}</div></div>
      <div style="text-align:right;color:#5E646B;font-size:12px">Αρ. <span class="qno">${q.no}</span><br>${new Date(q.at).toLocaleDateString('el-GR')}</div>
    </div>`;
}
function pdfBody(q){
  const s = q.sum;
  return `<h2>Προσφορά: ${esc(q.title)}</h2>
    <div class="who">${recipientHtml(q, recipientCtx(q))}</div>
    <table>
      <tr><th>Περιγραφή</th><th class="r">Υλικό</th></tr>
      ${q.rows.map(r=>`<tr><td>${esc(r.name)}<div class="q">${fmtQty(r.qty)} ${esc(r.unit)}</div></td><td class="num">${r.mat > 0 ? eur(r.mat) : 'στην εργασία'}</td></tr>`).join('')}
    </table>
    <div class="sum num">
      <div><span>Υλικά</span><span>${eur(s.mat)}</span></div>
      <div><span>Εργασία</span><span>${eur(s.lab)}</span></div>
      <div><span>Καθαρή αξία</span><span>${eur(s.net)}</span></div>
      <div><span>ΦΠΑ ${q.vatRate}%</span><span>${eur(s.vat)}</span></div>
      <div class="g"><span>Σύνολο</span><span>${eur(s.total)}</span></div>
      ${depositHtml(q.terms, s.total, eur)}
    </div>
    <p class="foot">${footHtml(q.terms)}</p>`;
}
function renderPdf(q){
  $('pdf').innerHTML = `${pdfHead(q)}
    ${pdfBody(q)}
    ${SIGNATURE_ENABLED ? signsHtml({stamp: getStamp(), techName: q.profile.name, acceptance: acceptanceHtml(q, eur)}) : ''}`;
  syncSign();
}
// Ο πελάτης και η τοποθεσία της προσφοράς (μόνο με τα αντίστοιχα flags) για το «Προς» και την υπογραφή.
const recipientCtx = q => ({client: CLIENTS_ENABLED && q.client_id ? getClient(q.client_id) : null,
  location: MAP_ENABLED && q.location_id ? getLocation(q.location_id) : null});
// ─── Υπογραφή πελάτη (SIGNATURE_ENABLED): κάρτα κάτω από την προεπισκόπηση + πεδίο πλήρους οθόνης ───
const signPad = SIGNATURE_ENABLED ? mountSignaturePad({onSave: ({png, name}) => {
  const r = makeSignature(SHOWN, {png, name});
  if(r.error) return r.error;
  if(SHOWN.unsaved || !signQuote(SHOWN.id ?? SHOWN.no, r.signature)) return 'Δεν αποθηκεύτηκε σε αυτή τη συσκευή.';
  SHOWN.signature = r.signature;
  quoteSync?.changed(SHOWN.id);
  renderPdf(SHOWN);
  preparePdf();                       // το PDF ξαναφτιάχνεται με την «Αποδοχή»
}}) : null;
function syncSign(){
  const box = $('signEntry');
  box.hidden = !signPad || !SHOWN;
  if(box.hidden) return;
  const st = signatureState(SHOWN), s = SHOWN.signature;
  $('signState').innerHTML = SHOWN.unsaved ? 'Η προσφορά δεν αποθηκεύτηκε σε αυτή τη συσκευή· δεν μπορεί να υπογραφεί.'
    : st === 'valid' ? `Υπέγραψε: <b>${esc(s.name)}</b>, ${esc(signedWhen(s.at))}. Μπαίνει στο PDF («Αποδοχή»).`
    : st === 'changed' ? `<span class="bad">Υπογραφή άκυρη – η προσφορά άλλαξε.</span> Χρειάζεται νέα υπογραφή.`
    : 'Ο πελάτης υπογράφει στο κινητό σου ότι αποδέχεται την προσφορά.';
  $('signOpen').disabled = !!SHOWN.unsaved;
  $('signOpen').textContent = st ? '✍️ Νέα υπογραφή πελάτη' : '✍️ Υπογραφή πελάτη';
}
// Το όνομα του πελάτη της προσφοράς μπαίνει έτοιμο (με κεφαλαίο πρώτο γράμμα)· ο πελάτης το διορθώνει αν θέλει.
$('signOpen').onclick = () => { if(signPad && SHOWN && !SHOWN.unsaved) signPad.open(SHOWN, eur, {name: titleCase(recipient(SHOWN, recipientCtx(SHOWN)).name)}); };
// Νέα προσφορά → PDF, και μπαίνει (ή ενημερώνεται, ίδιος αριθμός) στο ιστορικό.
function buildPdf(){
  companionFile=null;shareSelection=[];
  installationPanel?.reset();
  analysisPanel?.reset();
  // Χωρίς στοιχεία επιχείρησης δεν βγαίνει PDF: πρώτα η φόρμα, μετά το PDF.
  if(!PROFILE) return openProfile(buildPdf);
  if(clientsUi?.ask(buildPdf)) return;      // ίδιο όνομα με άλλον πελάτη: πρώτα ρωτά
  if(playHome?.closed?.(quoteId)) quoteNo = quoteId = null;      // ο πελάτης την έχει αποδεχτεί: δεν γράφουμε από πάνω
  if(quoteNo == null){ quoteNo = takeQuoteNo(); quoteId = newId(); }
  // Καρτέλα πελάτη: ο πελάτης της προσφοράς (νέος, αν δεν υπάρχει) και τα στοιχεία του μπαίνουν στην προσφορά.
  SHOWN = {...quoteData(), ...(clientsUi?.commit() ?? {})};
  SHOWN.unsaved = !saveQuote(SHOWN);
  if(!SHOWN.unsaved) dropWork(workUid());      // είναι πια στις προσφορές
  playHome?.quoted(SHOWN);
  if(!SHOWN.unsaved) quoteSync?.changed(quoteId);   // ανεβαίνει στον λογαριασμό στο παρασκήνιο
  if(!SHOWN.unsaved) askPersist();           // μία φορά: «μη σβήνεις τα δεδομένα» (docs/offline.md)
  show('s-pdf','Προεπισκόπηση');
  pdfMode(false);
  renderPdf(SHOWN);
  preparePdf();
  clientsUi?.refresh();
}
// Προσφορά από το ιστορικό: ίδιο PDF (ίδιος αριθμός, ημερομηνία, στοιχεία), για να το ξαναδεί ή να το ξαναστείλει.
// Η «Ανάλυση εργασιών με AI» αφορά την προσφορά που φτιάχνεται τώρα, γι' αυτό εδώ δεν εμφανίζεται.
// key: το id της προσφοράς (ή ο αριθμός, για ό,τι δεν έχει ακόμα id).
function openSaved(key){
  const q = getQuote(key);
  if(!q) return calendar.open();
  companionFile=null;shareSelection=[];
  installationPanel?.reset();
  analysisPanel?.reset();
  SHOWN = {...q, fromHistory: true};
  playHome?.shown?.(SHOWN);
  show('s-pdf', `Προσφορά ${q.no}`);
  pdfMode(true);
  renderPdf(SHOWN);
  preparePdf();
}
function pdfMode(fromHistory){
  $('histBack').hidden = !fromHistory;
  // Καρτέλα πελάτη: από την προσφορά στον πελάτη της (μόνο αν υπάρχει ακόμα στη συσκευή).
  $('clientCardOpen').hidden = !clientsUi || !getClient(SHOWN?.client_id);
  if(quoteTools){ $('pdfActs').hidden = $('pdfCopy').hidden = !fromHistory || ENDED; $('pdfActs').innerHTML = toolButtons(SHOWN); }
  $('pdfTitle').textContent = fromHistory ? `Προσφορά Αρ. ${SHOWN.no}` : 'Έτοιμη για τον πελάτη';
  document.querySelector('#s-pdf .installation-entry').hidden = fromHistory || !AI_ANALYSIS_ENABLED;
  // Η ανάλυση εργασιών βγαίνει από τις γραμμές της προσφοράς που φτιάχνεται τώρα (το ιστορικό κρατά μόνο το PDF).
  $('anEntry').hidden = fromHistory;
  if(!fromHistory) analysisPanel.refreshEntry();
}

// ─── Ημερολόγιο (πρώην ιστορικό): οι προσφορές της συσκευής στη μέρα που πάει ο τεχνίτης ───
// Οι παλιές προσφορές (πριν από το ημερολόγιο) μπαίνουν στη μέρα δημιουργίας τους· αντίγραφο πρώτα, μία φορά.
// ── Τιμές προμηθευτών (εβδομαδιαίος έλεγχος, src/price-watch.js): μόνο ενημέρωση· ο τεχνίτης αποφασίζει ──
// Με τον συγχρονισμό του λογαριασμού, οι δικές του τιμές κατεβαίνουν και σε άλλη συσκευή (pullOwn), και χωρίς MATERIALS_V2.
const priceSync = createPriceSync(() => authUi?.db?.() ?? null, {own: QUOTES_SYNC_ENABLED});
migrateCustom(loadAll());
// MATERIALS_V2: είδος εκτός καταλόγου που έχει ξαναγράψει με δική του τιμή → η τιμή του προτείνεται αυτόματα (με την
// ημερομηνία της)· αλλάζει με «Άλλη τιμή». Χωρίς το flag: όπως πριν (κενό πεδίο, οι παλιές τιμές ως κουμπιά).
function ownSuggest(l){
  if(!CONFIG.MATERIALS_V2_ENABLED) return l;
  const own = ownPrice(priceKey(l));
  return own ? Object.assign(l, {mat: own.cents, lab: own.lab, tier: 'custom', customOpen: false, ownAt: own.at}) : l;
}
function ownHtml(l){
  const d = priceDate(l.ownAt);
  return d ? `<p class="hint">Η δική σου τιμή · ${esc(d.text)}${d.check ? ' · <b class="chk">έλεγξέ την</b>' : ''}</p>` : '';
}
/** Γραμμή κατάστασης της τιμής προμηθευτών· με MATERIALS_V2: «τιμή από …» και «έλεγξέ την» μετά από 30 ημέρες. */
function refLine(r, status){
  const d = CONFIG.MATERIALS_V2_ENABLED && r?.cents > 0 ? priceDate(r.at) : null;
  if(!d) return status ? esc(status) : '';
  const how = `${r.n} καταστήματα`;
  return `${esc(d.text)} · ${esc(how)}${d.check ? ' · <b class="chk">έλεγξέ την</b>' : ''}`;
}
// MATERIALS_V2: τιμές των λιστών υλικών (src/material-prices.json) για γραμμές εκτός καταλόγου. Φορτώνονται ΜΟΝΟ με το flag
// (δυναμικό import + fetch, έξω από το precache)· χωρίς το flag δεν κατεβαίνει τίποτα. Ίδια μονάδα με τη γραμμή, αλλιώς τίποτα.
let materialPrices = null, materialLookup = null;
if(CONFIG.MATERIALS_V2_ENABLED){
  Promise.all([import('./material-prices.js'), fetch('src/material-prices.json').then(r => r.ok ? r.json() : null)])
    .then(([m, data]) => { materialLookup = m.materialRefFor; materialPrices = data; if($('s-lines').classList.contains('on')) renderLines(); })
    .catch(() => {});
}
function refOf(l, key){
  const r = refFor(key);
  if(enoughSources(r)) return r;
  if(!l.added || !materialLookup || !materialPrices) return null;
  const m = materialLookup(materialPrices, `${l.desc || l.name} ${l.said || ''}`);
  return m && m.unit === l.unit && enoughSources(m) ? m : null;
}
// ── Τιμές από τεχνικούς (TECH_PRICES_ENABLED, docs/technician-prices.md) ──
// Χωρίς το flag: τίποτα δεν φορτώνεται, τίποτα δεν φαίνεται, τίποτα δεν στέλνεται. Με το flag: μόνο συνδεδεμένοι, μόνο με
// ρητή συγκατάθεση (ερώτηση μία φορά, τη 2η «δική μου τιμή» σε υλικό της λίστας· διακόπτης στον λογαριασμό).
var tech = null, techKeys = null, techBusy = null;     // var: η show() μπορεί να κληθεί πριν από αυτή τη γραμμή
if(CONFIG.TECH_PRICES_ENABLED){
  Promise.all([import('./tech-prices.js'), fetch('src/material-keys.json').then(r => r.ok ? r.json() : null)])
    .then(([m, keys]) => { tech = m; techKeys = keys; bindTech(); techSync(); })
    .catch(() => {});
}
const signedIn = () => !!authUi?.userId?.();
const techKeyOf = l => tech && techKeys ? tech.matchVariant(techKeys, `${l.desc || l.name} ${l.said || ''}`, l.unit) : null;
function techStat(l){ if(!tech || !signedIn()) return null; const k = techKeyOf(l); return k ? tech.statFor(k) : null; }
function techSync(){
  if(!tech) return null;
  if(!signedIn()){ tech.forgetStats(); return null; }          // χωρίς λογαριασμό δεν φαίνονται οι μέσες τιμές
  if(techBusy || !online()) return techBusy;
  techBusy = (async () => {
    try { const db = await authUi.db(); if(db){ await tech.pullConsent(db); await tech.flush(db); await tech.pullStats(db); } }
    catch {} finally { techBusy = null; }
    if($('s-lines').classList.contains('on')) renderLines();
  })();
  return techBusy;
}
function techAfterKeep(l, cents){
  if(!tech) return;
  const key = techKeyOf(l);
  if(!key) return;
  tech.noteKeep(); tech.enqueue(key, l.unit, cents);
  techSync(); techAskShow();
}
function techAskShow(){
  if(!tech) return;
  $('techAsk').hidden = !(signedIn() && tech.shouldAsk(tech.load()));
}
function techHtml(l, per){
  const st = techStat(l);
  if(!st) return '';
  const when = st.at ? new Date(st.at).toLocaleDateString('el-GR', {month: 'numeric', year: 'numeric'}) : '';
  return `<div class="refp tech"><div class="refp-top"><span>Μέση τιμή από τεχνικούς</span><span class="num"><b>${eur(st.cents)}</b><small>/${per} χωρίς ΦΠΑ</small></span></div>
    <small class="refp-st">${esc(tech.BAND_TEXT[st.band] || '')}${st.region ? ' · ' + esc(tech.regionName(st.region)) : ''}${when ? ' · τιμή από ' + esc(when) : ''}</small>
    <div class="refp-act">${l.tier === 'custom' && l.mat === st.cents ? '<small>Τη χρησιμοποιείς σε αυτή τη γραμμή.</small>' : '<button class="linkbtn" data-a="tech-use">Βάλ’ αυτή την τιμή</button>'}</div></div>`;
}
// ── «Τι χρεώνουν οι άλλοι» (MARKET_PRICES_ENABLED): εύρος εργασίας κάτω από κάθε γραμμή του καταλόγου ──
// Μόνο συνδεδεμένοι με περιφέρεια· το εύρος το βγάζει η βάση (≥ 5 τεχνικοί). Χωρίς το flag: καμία κλήση, τίποτα δεν φαίνεται.
var mktCache = null, mktPrefs = null, mktUser = null;   // var: η show()/renderLines() μπορεί να κληθούν πριν από αυτή τη γραμμή
function mktReady(){
  const uid = MARKET_PRICES_ENABLED ? authUi?.userId?.() : null;
  if(!uid) return null;
  if(uid !== mktUser){ mktUser = uid; mktCache = null; mktPrefs = null; }        // άλλος λογαριασμός: τίποτα από τον προηγούμενο
  return mktCache ??= market.createMarketPrices({getDb: () => authUi.db(),
    onUpdate: () => { if($('s-lines').classList.contains('on')) renderLines(); }});
}
function mktWant(){ const m = mktReady(); if(m && online()) m.want(LINES.filter(l => !l.added).map(l => l.id)); }
function mktHtml(l){
  const r = !l.added && mktReady()?.get(l.id);
  return r ? `<p class="hint mkt">${esc(market.rangeText(r, l.unit))}</p>` : '';
}
async function mktAccount(){
  const box = $('mktBox');
  box.hidden = !mktReady();
  if(box.hidden) return;
  const sel = $('mktRegion');
  if(sel.options.length === 1) for(const [code, name] of market.REGIONS) sel.add(new Option(name, code));
  $('mktText').textContent = market.PREFS_TEXT;
  const paint = p => { $('mktOn').checked = p.participate; sel.value = p.region || '';
    $('mktStatus').textContent = p.region ? '' : 'Διάλεξε περιφέρεια για να βλέπεις τις τιμές της περιοχής σου.'; };
  paint(mktPrefs ?? market.DEFAULT_PREFS);
  try { const db = await authUi.db(); if(db){ mktPrefs = await market.loadPrefs(db); paint(mktPrefs); } } catch {}
  const save = async () => {
    const next = {participate: $('mktOn').checked, region: sel.value || null};
    $('mktStatus').textContent = 'Αποθήκευση…';
    try {
      const db = await authUi.db(); if(!db) throw new Error('offline');
      mktPrefs = await market.savePrefs(db, next); mktCache?.forget(); paint(mktPrefs);
      $('mktStatus').textContent = next.participate ? 'Αποθηκεύτηκε.' : 'Αποθηκεύτηκε. Η εργασία σου δεν μετράει πια στα στατιστικά.';
    } catch { paint(mktPrefs ?? market.DEFAULT_PREFS); $('mktStatus').textContent = 'Δεν έγινε: χρειάζεται σήμα και σύνδεση.'; }
  };
  $('mktOn').onchange = save; sel.onchange = save;
}
function techAccount(){
  const box = $('techBox');
  box.hidden = !(tech && signedIn());
  if(box.hidden) return;
  const s = tech.load(), sel = $('techRegion');
  $('techTitle').textContent = 'Τιμές από τεχνικούς';
  $('techText').textContent = tech.CONSENT_TEXT.body;
  $('techOn').checked = s.consent === true;
  if(sel.options.length === 1) for(const [code, name] of tech.REGIONS) sel.add(new Option(name, code));
  sel.value = s.region || '';
  $('techRegionWrap').hidden = s.consent !== true;
  $('techStatus').textContent = '';
}
let techBound = false;
function bindTech(){
  if(techBound) return; techBound = true;
  $('techAskTitle').textContent = tech.CONSENT_TEXT.title;
  $('techAskText').textContent = tech.CONSENT_TEXT.body;
  const consent = async (on, region) => {
    if(!online()) throw new Error('offline');
    const db = await authUi.db(); if(!db) throw new Error('signed-out');
    await tech.setConsent(db, on, region);
  };
  $('techYes').onclick = async () => {
    try {
      await consent(true, null);
      // οι δικές του τιμές αυτής της προσφοράς (όχι οι «Βάλ’ αυτή την τιμή») μπαίνουν τώρα στην ουρά
      for(const l of LINES) if(l.tier === 'custom' && l.mat > 0 && !l.ownAt){ const k = techKeyOf(l); if(k) tech.enqueue(k, l.unit, l.mat); }
      $('techAsk').hidden = true; techSync();
    } catch { $('techAskText').textContent = 'Δεν αποθηκεύτηκε (χρειάζεται σήμα και σύνδεση). Θα σε ξαναρωτήσουμε.'; }
  };
  $('techNo').onclick = () => { tech.decline(); $('techAsk').hidden = true; };
  $('techOn').onchange = async () => {
    const on = $('techOn').checked;
    $('techStatus').textContent = on ? 'Αποθήκευση…' : 'Σβήνονται οι τιμές που έστειλες…';
    try {
      await consent(on, on ? $('techRegion').value || null : null);
      $('techStatus').textContent = on ? 'Ενεργό. Ευχαριστούμε!' : 'Έκλεισε. Όλες οι τιμές που έστειλες σβήστηκαν.';
      $('techRegionWrap').hidden = !on;
    } catch { $('techOn').checked = !on; $('techStatus').textContent = 'Δεν έγινε: χρειάζεται σήμα και σύνδεση.'; }
  };
  $('techRegion').onchange = async () => {
    try { await consent(true, $('techRegion').value || null); $('techStatus').textContent = 'Η περιφέρεια αποθηκεύτηκε.'; }
    catch { $('techStatus').textContent = 'Δεν έγινε: χρειάζεται σήμα και σύνδεση.'; }
  };
}
function refHtml(l, key, per){
  const r = refOf(l, key), status = refStatus(r), line = refLine(r, status);
  if(!r || (!status && !(r.cents > 0))) return '';
  const using = l.tier === 'custom' && l.mat === r.cents;
  return `<div class="refp">${r.cents > 0 ? `<div class="refp-top"><span>Ενδεικτική τιμή αγοράς${r.label ? ' <small>(λίστα υλικών)</small>' : ''}</span><span class="num"><b>${eur(r.cents)}</b><small>/${per} χωρίς ΦΠΑ</small></span></div>` : ''}
    ${line ? `<small class="refp-st">${line}</small>` : ''}
    ${r.cents > 0 ? '<small class="refp-st">Χωρίς μεταφορικά και εκπτώσεις. Δεν είναι προσφορά καταστήματος.</small>' : ''}
    ${r.cents > 0 ? `<div class="refp-act">${using ? '<small>Τη χρησιμοποιείς σε αυτή τη γραμμή.</small>' : '<button class="linkbtn" data-a="ref-use">Βάλ’ αυτή την τιμή</button>'}${r.id && PRICE_COMPARE_ENABLED && !DEMO_MODE ? '<button class="linkbtn" data-a="ref-more" aria-expanded="false">Σύγκριση</button>' : ''}</div><div class="refp-list" hidden></div>` : ''}</div>`;
}
function bindRef(el, l, key){
  const tu = el.querySelector('[data-a="tech-use"]'), ts = tu && techStat(l);
  if(tu && ts) tu.onclick = () => {                  // η μέση τιμή ΔΕΝ ξαναστέλνεται ως «δική του» (δεν περνά από το «Κράτα την»)
    Object.assign(l, {mat: ts.cents, tier: 'custom', customOpen: false, customDraft: '', ownAt: null});
    remember(key, ts.cents);
    checkedCount++; renderLines();
  };
  const r = refOf(l, key);
  const use = el.querySelector('[data-a="ref-use"]'), more = el.querySelector('[data-a="ref-more"]');
  if(use) use.onclick = () => {
    Object.assign(l, {mat: r.cents, tier: 'custom', customOpen: false, customDraft: '', ownAt: null});
    remember(key, r.cents);
    if(l.added) registerCustom(l, key);
    checkedCount++; renderLines();
  };
  if(more) more.onclick = async () => {
    const box = el.querySelector('.refp-list'), open = box.hidden;
    box.hidden = !open; more.setAttribute('aria-expanded', String(open));
    if(!open || box.dataset.loaded) return;
    if(!online()){ box.textContent = NO_NET; return; }
    box.textContent = 'Φορτώνω…';
    try {
      const db = await authUi?.db?.();
      const list = db ? await offersFor(db, r.id) : [];
      box.dataset.loaded = '1';
      box.innerHTML = list.length ? `<ul>${list.map(o => `<li><span><b>${esc(o.supplier_id)}</b> · <a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">${esc(o.name)}</a>${o.promo ? ' <small>(ήταν σε προσφορά· μετρά η κανονική τιμή)</small>' : ''}</span><span class="num">${eur(o.unit_cents)}<small>/${esc(l.unit)}</small></span></li>`).join('')}</ul><small>Κανονικές τιμές, ανά μονάδα, χωρίς ΦΠΑ. Η εικόνα κάθε προμηθευτή: ${list[0] ? new Date(list[0].retrieved_at).toLocaleDateString('el-GR') : ''}.</small>`
        : db ? 'Δεν υπάρχουν τιμές για σύγκριση αυτή τη στιγμή.' : 'Η σύγκριση θέλει σύνδεση στον λογαριασμό.';
    } catch { box.textContent = 'Δεν φόρτωσε η σύγκριση. Δοκίμασε ξανά με σήμα.'; delete box.dataset.loaded; }
  };
}
priceSync();
migrateQuotes();
ensureIds();          // σταθερό id σε κάθε αποθηκευμένη προσφορά (μία φορά· docs/sync.md)
const syncHistoryButton = () => {
  const n = listQuotes().length;
  $('startNav').hidden = !PILOT && !n;
  $('quotesOpen').textContent = `📋 Προσφορές (${n})`;
};
// histReturn: πού γυρίζει το «←» του PDF (ημερολόγιο, ή η καρτέλα πελάτη από όπου άνοιξε).
let histReturn = null;
const calendar = mountCalendar({show, cta, onOpen: key => { histReturn = null; $('histBack').textContent = PLAY || calendar.view === 'list' ? '← Προσφορές' : '← Ημερολόγιο'; openSaved(key); }, onNew: () => fresh(),
  onChange: () => { syncHistoryButton(); quoteSync?.changed(); clientsUi?.refresh(); },
  hub: PLAY ? playModule.quotesHub() : null, tools: PLAY && !ENDED ? {buttons: toolButtons, open: key => { histReturn = null; quoteTools.open(key, false, () => calendar.open({reset: false})); }, save: (key, b) => saveQuotePdf(key, b)} : null, dayMap: MAP_ENABLED ? (el, jobs, day) => renderDayMap(el, jobs, day) : null});
$('historyOpen').onclick = () => { if(!DEMO_MODE) calendar.open({view: 'month'}); };
$('quotesOpen').onclick = () => { if(!DEMO_MODE) calendar.open({view: PLAY ? 'month' : 'list'}); };
$('statsOpen').onclick = () => { if(!DEMO_MODE) calendar.open({view: 'stats'}); };
$('histBack').onclick = () => histReturn ? histReturn() : calendar.open({reset: false});     // πίσω εκεί που ήταν (μήνας, μέρα, προβολή)
// ─── Καρτέλα πελάτη (CLIENTS_ENABLED, μόνο Pro/Max): με το flag κλειστό δεν στήνεται τίποτα ───
// Ο geocoder στήνεται λίγο πιο κάτω· η φόρμα της προσφοράς τον ζητά μόνο όταν γράψει ο τεχνικός.
const lateGeocoder = {search: (...a) => geocoder ? geocoder.search(...a) : Promise.reject(new Error('signed_out'))};
const clientsUi = CLIENTS_ENABLED ? mountClients({show, cta, showEmpty: PILOT, quotes: () => listQuotes(), home: () => toStart(),
  onChange: () => quoteSync?.changed(),
  ...(MAP_ENABLED && {onCard: id => locationsUi?.render(id), locationFor: (c, address, pick) => locationsUi?.forQuote(c, address, pick) ?? null,
    addressBox: (input, box) => mountAddressBox({input, box, geocoder: lateGeocoder, bias: () => reference(), online}),
    onDeleted: id => deleteLocationsOf(id)}),
  ...(PILOT && {onDeleted: id => deleteLocationsOf(id)}),
  onOpenQuote: key => {
    const back = document.querySelector('.screen.on')?.id === 's-client' ? 'card' : 'home';
    const id = SHOWN?.client_id;
    openSaved(key);
    const cid = SHOWN?.client_id ?? id;
    histReturn = back === 'card' && cid ? () => clientsUi.openCard(cid) : () => toStart();
    $('histBack').textContent = back === 'card' ? '← Πελάτης' : '← Αρχική';
  }}) : null;
$('clientCardOpen').onclick = () => { const id = SHOWN?.client_id, from = SHOWN; if(id) clientsUi?.openCard(id, () => from?.fromHistory ? openSaved(from.id ?? from.no) : (show('s-pdf', 'Προεπισκόπηση'), pdfMode(false), renderPdf(SHOWN), quoteCta())); };
$('histNew').onclick = () => fresh();
// ─── Νέα έκδοση: διόρθωση και αντιγραφή αποθηκευμένης προσφοράς, και «Οι όροι μου» (src/play-quotes.js) ───
// Όποια έχει αποδεχτεί ο πελάτης μέσα από την εφαρμογή δεν αλλάζει.
function toolButtons(q, attr = ''){
  const {PEN, DOWN} = playModule, fixed = !!playHome?.closed?.(q.id);
  return `${fixed ? '' : `<button type="button" class="ghost" data-a="edit" ${attr}>${PEN}Διόρθωση</button>`}<button type="button" class="ghost" data-a="pdf" ${attr}>${DOWN}Κατέβασε PDF</button>`;
}
const paperHtml = q => pdfHead(q) + pdfBody(q) + (SIGNATURE_ENABLED ? signsHtml({stamp: getStamp(), techName: q.profile.name, acceptance: acceptanceHtml(q, eur)}) : '');
/** Κατεβάζει το PDF μιας αποθηκευμένης προσφοράς στη συσκευή, χωρίς να αλλάξει οθόνη. Δεν τη σημειώνει ως σταλμένη. */
async function saveQuotePdf(key, button){
  const q = getQuote(key), html = button.innerHTML;
  if(!q) return quoteTools.say('Η προσφορά δεν υπάρχει πια σε αυτή τη συσκευή.');
  button.disabled = true; button.textContent = 'Ετοιμάζω…';
  try {
    // Στην οθόνη του PDF το αρχείο φτιάχνεται ήδη, για την αποστολή.
    const shown = onPdfScreen() && SHOWN?.id === q.id, el = document.createElement('div');
    el.className = 'pdf'; el.innerHTML = paperHtml(q);
    const file = shown && (pdfFile || await pdfWait) || await makePdf(el, pdfName(q));
    if(authLocked) return;
    download(file);
    quoteTools.say(`Κατέβηκε το ${file.name}. Θα το βρεις στις «Λήψεις».`);
  } catch(e) { quoteTools.say(e.message || 'Δεν έγινε το PDF. Δοκίμασε ξανά.'); }
  finally { button.disabled = false; button.innerHTML = html; }
}
if(PLAY){
  quoteTools = playModule.mountQuoteTools({show, cta, eur, get: getQuote, save: saveQuote, newId, number: () => lastQuoteNo() + 1, taken: takeQuoteNo, locked: q => !!playHome?.closed?.(q.id),
    profile: quoteProfile, client: (name, next) => clientsUi ? clientsUi.forCopy(name, next) : next(() => ({})),
    done: (q, copy) => {
      // Ήταν η προσφορά που έφτιαχνε πριν λίγο; Το επόμενο PDF από εκείνες τις γραμμές παίρνει νέο αριθμό, δεν γράφει πάνω στη διόρθωση.
      if(q.id && q.id === quoteId) quoteNo = quoteId = null;
      if(copy || !histReturn){ histReturn = null; $('histBack').textContent = '← Προσφορές'; }
      quoteSync?.changed(q.id); syncHistoryButton();
      openSaved(q.id ?? q.no);
    },
    gone: () => calendar.open({reset: false}), home: () => toStart(),
    last: () => listQuotes()[0] ?? {no: 1, at: Date.now(), title: 'εργασίες', client: 'Μαρία Δοκιμή', vatRate: 24, profile: quoteProfile(),
      rows: [{name: 'Μπαταρία νιπτήρα αναμεικτική', qty: 1, unit: 'τεμ.', mat: 6400}], sum: {mat: 6400, lab: 8000, net: 14400, vat: 3456, total: 17856}},
    preview: q => pdfHead(q) + pdfBody(q)});
  const acts = document.createElement('div');
  acts.id = 'pdfActs'; acts.hidden = true;
  $('pdf').before(acts);
  const same = document.createElement('button');
  same.type = 'button'; same.id = 'pdfCopy'; same.className = 'linkbtn'; same.hidden = true;
  same.textContent = 'Φτιάξε ίδια προσφορά για νέο πελάτη';
  $('pdf').after(same);
  const tool = copy => { const key = SHOWN?.id ?? SHOWN?.no; quoteTools.open(key, copy, () => openSaved(key)); };
  acts.onclick = e => { const b = e.target.closest('button'); if(b?.dataset.a === 'edit') tool(false); else if(b) void saveQuotePdf(SHOWN?.id ?? SHOWN?.no, b); };
  same.onclick = () => tool(true);
  const row = document.createElement('div');
  row.className = 'alt'; row.hidden = ENDED;
  row.innerHTML = '<button class="ghost" id="termsOpen" type="button">📝 Οι όροι μου</button>';
  $('startGrid').append(row);
  $('termsOpen').onclick = () => PROFILE ? quoteTools.terms() : openProfile(() => quoteTools.terms());
}
syncHistoryButton();

// ─── Χάρτης και τοποθεσίες (MAP_ENABLED): με το flag κλειστό ΤΙΠΟΤΑ από εδώ δεν τρέχει ───
// Αναζήτηση διεύθυνσης ΜΟΝΟ μέσω της Edge Function «geocode» (χρειάζεται σύνδεση)· ο χάρτης φορτώνεται
// μόνο όταν ανοίξει (import του src/map-ui.js). Χωρίς σήμα: λίστα και πλοήγηση κανονικά, χωρίς χάρτη, χωρίς σφάλμα.
const loadMap = () => import('./map-ui.js' + new URL(import.meta.url).search);      // ίδια έκδοση με την εφαρμογή (?v του Pages)
var locationsUi = null, geocoder = null;      // var: η show()/clientsUi μπορεί να τα ζητήσουν πριν από αυτή τη γραμμή
let mapSoon = 0;
if(MAP_ENABLED){
  geocoder = createGeocoder({session: async () => {
    const db = await authUi?.db?.();
    if(!db) return null;
    const {data} = await db.client.auth.getSession();
    return {url: CONFIG.SUPABASE_URL, anonKey: CONFIG.SUPABASE_ANON_KEY, token: data?.session?.access_token};
  }});
  locationsUi = mountLocations({geocoder, fix: openMapFix, getClient, saveClient, online, bias: () => reference(),
    onChange: () => { quoteSync?.changed(); if(document.querySelector('.screen.on')?.id === 's-history') calendar.open({reset: false}); clearTimeout(mapSoon); mapSoon = setTimeout(() => mapSection?.refresh(), 60); }});
  mapSection = mountMapSection({show, cta, quotes: () => listQuotes(), clients: () => listClients(),
    deps: {getLocation, locationsOf: id => listLocations(id), getClient}, city: () => reference(), shop: () => getWorkArea().shop,
    askCity, mapUi: () => loadMap(), navigate: i => i.loc ? locationsUi.navigate(i.loc) : locationsUi.navigateText(i.address), navigateDay: r => locationsUi.navigateDay(r),
    placeJob(i, fields, name){
      if(!getQuote(i.q.id ?? i.q.no)) return false;      // δεν είναι (πια) του συνδεδεμένου
      const r = locationsUi.placeJob(i.q, i.loc, fields, name);
      if(!r || ((r.location_id !== i.q.location_id || r.client_id !== i.q.client_id) && !linkQuote(i.q.id ?? i.q.no, r))) return false;
      clientsUi?.refresh(); quoteSync?.changed();
      return true;
    },
    fixOnMap: openJobFix, geocoder,
    schedule: (id, patch) => { const ok = !!updateQuote(id, patch); if(ok){ syncHistoryButton(); quoteSync?.changed(); } return ok; },
    fix: (loc, then) => openMapFix(loc, {onSaved: then}), online, onNet,
    openBase: then => openBase({shop: getWorkArea().shop, city: reference(), save: s => { const ok = setShop(s); if(!ok) alert('Δεν αποθηκεύτηκε σε αυτή τη συσκευή.'); then(ok && !!s); }}),
    openClient: (id, back, q) => id ? clientsUi.openCard(id, back) : q && openSaved(q.id ?? q.no)});
  $('mapOpenRow').hidden = false;
  $('mapOpen').onclick = () => mapSection.open();
  // Αρχική: 2 στήλες· με μονό αριθμό κουμπιών, το τελευταίο πιάνει όλο το πλάτος (inline: πάνω από τους κανόνες CSS).
  const syncGrid = () => {
    const btns = [...document.querySelectorAll('#startGrid > div:not([hidden]) > .ghost')].filter(b => !b.hidden);
    btns.forEach((b, i) => { b.style.gridColumn = btns.length % 2 && i === btns.length - 1 ? '1 / -1' : 'auto'; });
  };
  new MutationObserver(syncGrid).observe($('startGrid'), {attributes: true, subtree: true, attributeFilter: ['hidden']});
  syncGrid();
}
var mapSection;      // ΧΩΡΙΣ αρχική τιμή: το ορίζει το if(MAP_ENABLED) πιο πάνω (ένα «= null» εδώ θα το μηδένιζε)

// Προτάσεις πόλης. Δεν βρέθηκε: το λέει και δίνει όλες, ώστε να διαλέξει την πιο κοντινή. Ποτέ άδεια λίστα.
function cityList(q){
  const found = findCities(q), none = !found.length;
  return (none ? '<p class="hint">Δεν τη βρήκα. Διάλεξε την πιο κοντινή σου πόλη.</p>' : '') + (none ? [...CITIES].sort((a, b) => a.name.localeCompare(b.name, 'el')) : found)
    .map(c => `<button type="button" class="sug" data-city="${esc(c.id)}">${esc(c.via ? `${c.via}, ${c.name}` : c.name)}</button>`).join('');
}
// «Σε ποια πόλη δουλεύεις;» — μία φορά στο άνοιγμα του Χάρτη (χωρίς πόλη), ή από το «Αλλαγή πόλης».
function askCity(onDone){
  const box = $('cityAsk');
  const list = () => {
    $('caList').innerHTML = cityList($('caInput').value);
  };
  box.hidden = false; $('caInput').value = ''; list();
  $('caInput').oninput = list;
  $('caList').onclick = e => {
    const id = e.target.closest('[data-city]')?.dataset.city;
    if(!id || !setCity(id)) return;
    box.hidden = true; onDone?.();
  };
  $('caLater').onclick = () => { box.hidden = true; };
}

// Πόλη και συνεργείο στο «Τα στοιχεία σου» (MAP_ENABLED).
var pfCity = null, pfShop = null, shopTa = null;      // var: η φόρμα στοιχείων μπορεί να ανοίξει πριν από αυτή τη γραμμή
function openProfileArea(){
  const a = getWorkArea();
  pfCity = a.city?.id ?? null; pfShop = a.shop;
  $('pfAreaWrap').hidden = false;
  $('pfCity').value = a.city?.name ?? '';
  $('pfShop').value = a.shop ? [a.shop.address, a.shop.area].filter(Boolean).join(', ') : '';
  $('pfCitySug').hidden = true; $('pfShopSug').hidden = true;
  syncBaseHint();
}
function syncBaseHint(){
  $('pfShopHint').textContent = pfShop && !$('pfShop').value ? 'Η βάση σου είναι σημειωμένη στον χάρτη. Τη βλέπεις μόνο εσύ.' : 'Άφησέ το κενό αν δουλεύεις χωρίς μαγαζί.';
  $('pfBaseMap').textContent = pfShop ? 'Άλλαξέ τη στον χάρτη' : 'Βάλε τη στον χάρτη';
}
if(MAP_ENABLED){
  $('pfBaseMap').onclick = () => openBase({shop: pfShop, city: cityById(pfCity) ?? reference(), save: s => {
    pfShop = s; shopTa?.cancel(); $('pfShopSug').hidden = true;
    $('pfShop').value = s ? [s.address, s.area].filter(Boolean).join(', ') : '';
    syncBaseHint();
  }});
  const citySug = () => {
    $('pfCitySug').hidden = false;
    $('pfCitySug').innerHTML = cityList($('pfCity').value);
  };
  $('pfCity').addEventListener('input', () => { pfCity = null; citySug(); });
  $('pfCity').addEventListener('focus', citySug);
  $('pfCitySug').addEventListener('pointerdown', e => e.preventDefault());
  $('pfCitySug').addEventListener('click', e => {
    const c = cityById(e.target.closest('[data-city]')?.dataset.city);
    if(!c) return;
    pfCity = c.id; $('pfCity').value = c.name; $('pfCitySug').hidden = true; $('pfError').hidden = true;
  });
  shopTa = geocoder ? typeahead({geocoder, bias: () => cityById(pfCity) ?? reference(),
    onResults(list){
      $('pfShopSug').hidden = !list.length;
      $('pfShopSug').innerHTML = list.map((r, i) => `<button type="button" class="sug" data-r="${i}">${esc(r.label)}</button>`).join('') + (list.length ? CREDIT_HTML : '');
      $('pfShopSug').querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
        const r = list[+b.dataset.r];
        pfShop = {address: [r.street, r.housenumber].filter(Boolean).join(' ') || r.label, area: areaOf(r), lat: r.lat, lng: r.lng};
        $('pfShop').value = r.label; $('pfShopSug').hidden = true;
        $('pfShopHint').textContent = 'Η θέση του συνεργείου βρέθηκε: θα φαίνεται στον χάρτη.';
      });
    },
    onError(code){ markSearch(code); $('pfShopSug').hidden = true; $('pfShopHint').textContent = searchDown() ? 'Πάτα «Βάλε τη στον χάρτη» για να δείξεις το σημείο.' : messageFor(code); },
  }) : null;
  $('pfShop').addEventListener('input', () => {
    pfShop = null;
    if(!$('pfShop').value.trim()){ $('pfShopHint').textContent = 'Άφησέ το κενό αν δουλεύεις χωρίς μαγαζί.'; shopTa?.cancel(); $('pfShopSug').hidden = true; return; }
    shopTa ? shopTa.input($('pfShop').value) : ($('pfShopHint').textContent = messageFor('signed_out'));
  });
  $('pfShopSug').addEventListener('pointerdown', e => e.preventDefault());
}
const noSearch = {input(){}, cancel(){}};
async function openMapFix(loc, {onSaved} = {}){
  if(!loc) return;
  const map = await loadMap().catch(() => null);
  if(!map || !online()) return void alertNoMap();
  const c = getClient(loc.client_id);
  try {
    await map.openFix($('mapFix'), {
      title: [c?.name, loc.label].filter(Boolean).join(' · ') || 'Διόρθωση θέσης',
      text: placeText(loc), loc, city: reference(),
      typeahead: opts => geocoder ? typeahead({geocoder, bias: () => reference(), ...opts}) : {input(){ opts.onError?.('signed_out'); }, cancel(){}},
      onSave: ({lat, lng, result}) => {
        if(result) locationsUi.choose(loc.id, result); else locationsUi.setPosition(loc.id, {lat, lng});
        onSaved?.();
      },
    });
  } catch { $('mapFix').hidden = true; document.documentElement.classList.remove('fix-open'); alertNoMap(); }
}
/** «Δείξε στον χάρτη» από το φύλλο του Χάρτη: το σταυρόνημα, πριν υπάρξει τοποθεσία. at: η θέση του κινητού ή null. */
async function openJobFix(i, {at, text, onSaved, onCancel}){
  const map = await loadMap().catch(() => null);
  if(!map || !online()){ alertNoMap(); return onCancel(); }
  let saved = null;
  try {
    await map.openFix($('mapFix'), {title: 'Πού είναι η δουλειά;', text, loc: at ? {geo_status: 'confirmed', ...at} : i.loc, city: reference(),
      typeahead: opts => typeahead({geocoder: lateGeocoder, bias: () => reference(), ...opts}),
      onSave: ({lat, lng}) => { saved = {lat, lng, geo_status: 'confirmed'}; }, onClose: () => saved ? onSaved(saved) : onCancel()});
  } catch { $('mapFix').hidden = true; document.documentElement.classList.remove('fix-open'); alertNoMap(); onCancel(); }
}
/** «Πού είναι η βάση σου;»: από τον Χάρτη ή από τα «Τα στοιχεία σου». save(shop) ή save(null) όταν τη βγάζει. */
async function openBase({shop, city, save}){
  const map = await loadMap().catch(() => null);
  if(!map || !online()) return void alertNoMap();
  try {
    await map.openFix($('mapFix'), {
      title: 'Πού είναι η βάση σου;', text: shop ? [shop.address, shop.area].filter(Boolean).join(', ') : '',
      loc: shop ? {geo_status: 'confirmed', lat: shop.lat, lng: shop.lng} : null, city, base: {kind: shop?.kind}, onNone: shop ? () => save(null) : null,
      typeahead: opts => geocoder ? typeahead({geocoder, bias: () => city, ...opts}) : {input(){ opts.onError?.('signed_out'); }, cancel(){}},
      // Άλλαξε μόνο το «Συνεργείο / Σπίτι»: το ίδιο σημείο κρατά και τη διεύθυνσή του.
      onSave: ({lat, lng, result, kind}) => save(!result && shop && Math.abs(lat - shop.lat) < 2e-5 && Math.abs(lng - shop.lng) < 2e-5 ? {...shop, kind}
        : {address: result ? [result.street, result.housenumber].filter(Boolean).join(' ') || result.label : '', area: result ? areaOf(result) : '', lat, lng, kind}),
    });
  } catch { $('mapFix').hidden = true; document.documentElement.classList.remove('fix-open'); alertNoMap(); }
}
function alertNoMap(){ alert('Ο χάρτης θέλει σήμα. Η λίστα και η πλοήγηση δουλεύουν κανονικά.'); }

// Χάρτης ημέρας στο Ημερολόγιο: πινέζες με τη σειρά της ώρας, κάρτα στο πάτημα, και από κάτω όσες θέλουν διόρθωση.
let dayMapHandle = null, dayMapGen = 0;
function renderDayMap(el, jobs, day){
  const gen = ++dayMapGen;
  dayMapHandle?.destroy(); dayMapHandle = null;
  const plan = dayPlan(jobs, day, {getLocation, locationsOf: id => listLocations(id)});
  const row = i => `<div class="day-item"><span><b>${i.n}.</b> ${i.time ? `${esc(i.time)} · ` : ''}${esc(i.name)}<small class="hint" style="display:block">${esc(i.place || 'Χωρίς διεύθυνση')}</small></span>
    <button type="button" class="ghost" data-fix-q="${esc(i.q.id || String(i.q.no))}">${i.loc ? 'Διόρθωση' : 'Άνοιξε'}</button></div>`;
  el.innerHTML = `${plan.pins.length ? '<div class="day-map" data-daymap></div>' : '<p class="privacy">Καμία δουλειά της μέρας δεν έχει θέση στον χάρτη ακόμα.</p>'}
    <div class="day-card" data-daycard></div>
    <div class="day-list">
      ${plan.needsChoice.length ? `<h3>Χρειάζεται επιλογή περιοχής (${plan.needsChoice.length})</h3>${plan.needsChoice.map(row).join('')}` : ''}
      ${plan.noPlace.length ? `<h3>Χωρίς θέση (${plan.noPlace.length})</h3>${plan.noPlace.map(row).join('')}` : ''}
    </div>`;
  const byKey = new Map([...plan.pins, ...plan.needsChoice, ...plan.noPlace].map(i => [i.q.id || String(i.q.no), i]));
  el.querySelectorAll('[data-fix-q]').forEach(b => b.onclick = () => {
    const i = byKey.get(b.dataset.fixQ);
    if(i?.loc) openMapFix(i.loc, {onSaved: () => calendar.open({reset: false})});
    else if(i?.q.client_id) clientsUi.openCard(i.q.client_id, () => calendar.open({reset: false}));
    else if(i) openSaved(i.q.id ?? i.q.no);
  });
  const card = el.querySelector('[data-daycard]');
  const showCard = items => {
    card.innerHTML = items.map(i => `<div class="card"><b>${i.n}. ${i.time ? esc(i.time) + ' · ' : ''}${esc(i.name)}</b>
      <div>${esc(i.place)}</div><small class="hint" style="display:block">${esc(i.q.title || '')} · Αρ. ${i.q.no}</small>
      ${i.loc?.access_notes ? `<small class="loc-notes">🔑 ${esc(i.loc.access_notes)}</small>` : ''}
      <div class="nav-row"><button type="button" class="ghost" data-nav="${esc(i.loc.id)}">🧭 Πλοήγηση</button>
        <button type="button" class="ghost" data-fix="${esc(i.loc.id)}">Διόρθωση θέσης</button></div></div>`).join('');
    card.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => locationsUi.navigate(getLocation(b.dataset.nav)));
    card.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => openMapFix(getLocation(b.dataset.fix), {onSaved: () => calendar.open({reset: false})}));
    card.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  };
  const box = el.querySelector('[data-daymap]');
  if(!box) return;
  if(!online()){ box.outerHTML = '<p class="privacy">Ο χάρτης θέλει σήμα· η λίστα και η πλοήγηση δουλεύουν κανονικά.</p>'; return; }
  loadMap().then(m => m.dayMap(box, plan.pins, {onPick: showCard, city: reference(), shop: getWorkArea().shop})).then(h => { if(gen === dayMapGen && box.isConnected) dayMapHandle = h; else h.destroy(); })
    .catch(() => { box.outerHTML = '<p class="privacy">Ο χάρτης δεν φόρτωσε τώρα· η λίστα και η πλοήγηση δουλεύουν κανονικά.</p>'; });
}

// ─── 5 : αποστολή ────────────────────────────────────────────
// Το PDF φτιάχνεται μόλις ανοίξει η προεπισκόπηση, ώστε το «Στείλε» να ανοίγει αμέσως το μενού
// κοινοποίησης (οι browsers το επιτρέπουν μόνο αμέσως μετά από πάτημα).
let pdfFile = null,companionFile=null,shareSelection=[];
// pdfWait: το PDF της προσφοράς που ετοιμάζεται (η ανάλυση εργασιών περιμένει και αυτό πριν το «Στείλε και τα δύο»).
let pdfWait = null;
const quoteFile = () => (pdfWait || Promise.resolve()).then(() => pdfFile, () => null);
// Όνομα αρχείου με λατινικούς: κάποιοι browsers απορρίπτουν ελληνικά ονόματα στο κατέβασμα.
const GR = {α:'a',β:'v',γ:'g',δ:'d',ε:'e',ζ:'z',η:'i',θ:'th',ι:'i',κ:'k',λ:'l',μ:'m',ν:'n',ξ:'x',ο:'o',π:'p',
  ρ:'r',σ:'s',ς:'s',τ:'t',υ:'y',φ:'f',χ:'ch',ψ:'ps',ω:'o'};
const greeklish = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/ου/g, 'ou').replace(/Ου/g, 'Ou').replace(/ΟΥ/g, 'OU')
  .replace(/./g, c => { const l = c.toLowerCase(), t = GR[l]; return t ? (c === l ? t : t[0].toUpperCase() + t.slice(1)) : c; });
// Όνομα, κείμενο και αριθμός από την προσφορά που φαίνεται (νέα ή από το ιστορικό).
const clientName = (q = SHOWN) => (q?.client || '').split(',')[0].trim() || 'Πελάτης';
const pdfName = q => `Prosfora-${q.no}-${greeklish(clientName(q))}`.replace(/[^\w.-]+/g, '-').replace(/-+$/, '') + '.pdf';
const shareText = () =>
  `Καλησπέρα σας, σας στέλνω την προσφορά για ${SHOWN.title}. Σύνολο ${eur(SHOWN.sum.total)} με ΦΠΑ.`;

async function preparePdf(){
  pdfFile = null;
  cta('Ετοιμάζω το PDF…', null, true);
  const job = pdfWait = makePdf($('pdf'), pdfName(SHOWN));
  try {
    const file = await job;
    if(pdfWait !== job) return;
    pdfFile = file;
    if(onPdfScreen()) quoteCta();
  } catch (e) {
    if(pdfWait !== job) return;
    pdfWait = null;
    if(onPdfScreen()) cta('Δοκίμασε ξανά', preparePdf, false, e.message || 'Δεν έγινε το PDF.');
  }
}
const onPdfScreen = () => $('s-pdf').classList.contains('on');
function quoteCta(){
  if(!pdfFile) return pdfWait ? cta('Ετοιμάζω το PDF…', null, true) : preparePdf();
  // Η συσκευή δεν κράτησε την προσφορά (π.χ. ιδιωτική περιήγηση): το λέμε, δεν το κρύβουμε.
  cta(companionFile?'Στείλε και τα δύο PDF':SHOWN.fromHistory?'Στείλε ξανά στον πελάτη':'Στείλε στον πελάτη', sendPdf, false,
    SHOWN.unsaved ? 'Δεν αποθηκεύτηκε στο ιστορικό αυτής της συσκευής.' : '');
}

// Στάλθηκε: η «Πρόχειρη» γίνεται «Στάλθηκε». Ποτέ δεν πειράζει «Κλείστηκε»/«Χάθηκε» (ξαναστάλθηκε μια παλιά).
function markSent(){
  const key = SHOWN?.id ?? SHOWN?.no;
  if(SHOWN?.unsaved || getQuote(key)?.status !== 'draft') return true;
  if(updateQuote(key, {status: 'sent'})){ SHOWN.status = 'sent'; quoteSync?.changed(SHOWN.id); return true; }
  return false;
}
async function sendPdf(){
  if(!pdfFile)return;
  if(PILOT && !samePilotAccount()) return;
  // Χωρίς πελάτη («Προς: —»): πρώτα πρόταση να διαλέξει (μόνο σε νέα προσφορά· μια παλιά ξαναστέλνεται όπως ήταν).
  if(CLIENTS_ENABLED && !SHOWN.fromHistory && !noClientOk && !recipient(SHOWN, recipientCtx(SHOWN)).name) return askClient();
  noClientOk = false;
  shareSelection=companionFile?[pdfFile,companionFile]:[pdfFile];
  const extra=shareSelection.length===2;
  const sending = SHOWN, originScreen = PILOT && document.querySelector('.screen.on');
  const res=await shareFiles(shareSelection,{title:`Προσφορά ${SHOWN.no} — ${clientName()}`,text:shareText()+(extra?' Μαζί επισυνάπτεται η αναλυτική περιγραφή εργασιών.':'')});
  if(PILOT){
    if(sending !== SHOWN || !samePilotAccount() || authLocked || !originScreen?.classList.contains('on')) return;
    if(res === 'shared') return done('Κοινοποίηση PDF', 'Επιβεβαίωσε μόνο αν το έστειλες στον πελάτη.');
  }
  if(res==='shared'){SHOWN.sent=true;markSent();done('Στάλθηκε',extra?`Η προσφορά και η ανάλυση εργασιών έφυγαν μαζί για ${clientName()}.`:`Η προσφορά έφυγε για ${clientName()}.`);}
  else if(res==='unsupported')openSheet();
}

// «Η προσφορά δεν έχει πελάτη»: διάλεξε από τους πελάτες σου (ή γράψε όνομα) και το PDF ξαναφτιάχνεται· ή «Στείλε χωρίς».
let noClientOk = false;
function askClient(){
  const box = $('noClientAsk');
  box.hidden = false;
  $('ncInput').value = '';
  renderNc();
  $('ncInput').focus();
}
function renderNc(){
  const q = $('ncInput').value.trim();
  const list = q ? suggestClients(q, listQuotes()) : [];
  $('ncList').innerHTML = list.map(x => `<button type="button" class="sug" data-nc="${esc(x.client.id)}"><b>${esc(x.client.name)}</b>${esc(x.text.slice(x.client.name.length))}</button>`).join('');
  $('ncUse').hidden = !q;
}
function useClient(set){
  $('noClientAsk').hidden = true;
  set();
  buildPdf();               // ίδια προσφορά (ίδιος αριθμός), τώρα με πελάτη στο «Προς»
}
if(CLIENTS_ENABLED){
  $('ncInput').addEventListener('input', renderNc);
  $('ncList').addEventListener('click', e => { const id = e.target.closest('[data-nc]')?.dataset.nc; if(id) useClient(() => clientsUi.choose(id)); });
  $('ncUse').onclick = () => { const v = $('ncInput').value.trim(); if(v) useClient(() => { $('client').value = v; }); };
  $('ncSkip').onclick = () => { $('noClientAsk').hidden = true; noClientOk = true; sendPdf(); };
}
function openSheet(){
 const extra=shareSelection.length===2;
 $('shareSheetTitle').textContent=extra?'Αποστολή δύο PDF στον πελάτη':'Αποστολή PDF στον πελάτη';
 $('shareSheetNote').textContent=extra?'Αυτός ο browser δεν στέλνει και τα δύο αρχεία απευθείας. Κατέβασέ τα και επισύναψε και τα δύο στο ίδιο μήνυμα.':'Αυτός ο browser δεν στέλνει αρχεία απευθείας. Κατέβασε το PDF και επισύναψέ το στο μήνυμα.';
 $('shareDownloadLabel').textContent=extra?'Κατέβασμα και των δύο PDF':'Κατέβασμα PDF';
 $('shareSeparateDownloads').hidden=!extra;
 $('veil').classList.add('on');$('sheet').classList.add('on');
}
function closeSheet(){ $('veil').classList.remove('on'); $('sheet').classList.remove('on'); }
$('veil').onclick = () => { closeSheet(); closeKey(); };
document.querySelectorAll('[data-send]').forEach(b => b.onclick = () => {
  closeSheet();
  const files=shareSelection.length?shareSelection:[pdfFile],extra=files.length===2;
  const how = b.dataset.send, text = encodeURIComponent(shareText()+(extra?' Επισυνάπτω και την αναλυτική περιγραφή εργασιών.':''));
  files.forEach(download);
  if(!PILOT){ SHOWN.sent = true; markSent(); }   // κατέβηκε για να σταλεί (Viber, WhatsApp, email ή με το χέρι): δεν μαθαίνουμε αν έφυγε, το θεωρούμε σταλμένο
  // Χωρίς σήμα το wa.me (ιστοσελίδα) δεν ανοίγει: κατευθείαν η εφαρμογή του WhatsApp.
  if(how === 'whatsapp'){ if(online()) window.open(`https://wa.me/?text=${text}`, '_blank'); else location.href = `whatsapp://send?text=${text}`; }
  if(how === 'viber') location.href = `viber://forward?text=${text}`;
  if(how === 'email') location.href = `mailto:?subject=${encodeURIComponent(pdfFile.name.replace(/\.pdf$/, ''))}&body=${text}`;
  done(extra?'Τα δύο PDF ετοιμάστηκαν για λήψη':'Το PDF κατέβηκε',extra?'Επισύναψε την προσφορά και την ανάλυση στο ίδιο μήνυμα. Αν ο browser μπλοκάρει τη δεύτερη λήψη, πάτησε αποστολή ξανά και κατέβασέ τα ένα-ένα.':how==='download'?'Βρίσκεται στις Λήψεις. Στείλε το στον πελάτη από όποια εφαρμογή θέλεις.':'Επισύναψε το PDF από τις Λήψεις στο μήνυμα που άνοιξε.');
});

function done(title, text){
  $('doneTitle').textContent = title;
  $('sentTo').textContent = text;
  const secs = Math.max(1, Math.round((Date.now()-started)/1000));
  $('elapsed').textContent = PILOT && (!started || SHOWN.fromHistory) ? '—' : secs < 60 ? `${secs} δευτ.` : `${Math.floor(secs/60)}′ ${secs%60}″`;
  $('checked').textContent = checkedCount;
  sends?.prompt(SHOWN.unsaved ? null : SHOWN.id);
  show('s-done','Έτοιμο');
  cta(null);
}
$('resend').onclick = () => { if(pdfFile) sendPdf(); };
$('again').onclick = () => fresh();

$('downloadOfferOnly').onclick=()=>{if(pdfFile)download(pdfFile)};
$('downloadAnalysisOnly').onclick=()=>{if(companionFile)download(companionFile)};
installationPanel=mountInstallation(()=>({number:quoteNo,lines:okLines().map(l=>({desc:l.desc,name:l.name,qty:l.qty,unit:l.unit}))}),{onReady:file=>{companionFile=file;analysisPanel?.detach();if(pdfFile)cta('Στείλε και τα δύο PDF',sendPdf)},onDiscard:()=>{companionFile=null;if(pdfFile)cta('Στείλε στον πελάτη',sendPdf)},onShare:sendPdf});

// Ανάλυση εργασιών (δεύτερο PDF) από τις έτοιμες αναλύσεις, με «Άλλαξέ το» και «Οι κανόνες μου».
analysisPanel = mountAnalysis({
  show, cta,
  quote: () => ({id: SHOWN.id, no: SHOWN.no, at: SHOWN.at, client: SHOWN.client, profile: SHOWN.profile, lines: okLines(), status: getQuote(SHOWN.id ?? SHOWN.no)?.status ?? SHOWN.status, voice: lastText}),
  head: () => pdfHead(SHOWN),
  fileName: () => `Analysi-Ergasion-${SHOWN.no}-${greeklish(clientName())}`.replace(/[^\w.-]+/g, '-').replace(/-+$/, '') + '.pdf',
  quoteFile,
  onReady: file => { companionFile = file; installationPanel?.reset(); },
  onDiscard: () => { companionFile = null; if(onPdfScreen()) quoteCta(); },
  onSend: sendPdf,
  onBack: () => { show('s-pdf', 'Προεπισκόπηση'); analysisPanel.refreshEntry(); quoteCta(); },
  db: () => authUi?.db?.() ?? null,
});
const syncRulesButton = () => {
  const n = analysisPanel.rulesCount();
  $('rulesOpen').hidden = !n;
  $('rulesOpen').textContent = `Οι κανόνες μου (${n})`;
};
$('rulesOpen').onclick = () => analysisPanel.openRules(() => { show('s-start', 'Νέα προσφορά'); cta(null); syncRulesButton(); });
$('pfRules').onclick = () => analysisPanel.openRules(() => show('s-profile', 'Τα στοιχεία σου'));
syncRulesButton();

// ─── Λογαριασμός (μόνο με AUTH_ENABLED στο src/config.js· αλλιώς τίποτα δεν αλλάζει) ───
function samePilotAccount(){
  const user = storedSession()?.user;
  return !!user && user.id === pilotOwner.id && user.email === pilotOwner.email;
}
function pilotViewer(){
  const uid = pilotOwner?.id;
  return !authLocked && samePilotAccount() && uid && authUi?.userId?.() === uid ? uid : null;
}
const jobs = jobsModule?.mountJobs({viewer:pilotViewer,quotes:listQuotes,getQuote,show,cta,eur,
  preview:vision.workbench, savings:clubModule?.savings});
if(vision.workbench) document.documentElement.classList.add('max-workbench');
const sends = PILOT ? sendsModule.mountSends({
  viewer: pilotViewer,
  current: id => SHOWN?.id === id && !!getQuote(id),
  mark: markSent, play: PLAY, trial: TRIAL
}) : null;
const account = authUi = mountAccount({show, cta, reload, here: returnHere, home: () => toStart(), busy: () => mic.listening,
  needProfile: () => openProfile(null), leaving: push?.leave,
  // Η συσκευή περνά στον λογαριασμό που συνδέθηκε ΠΡΙΝ από τον έλεγχο των στοιχείων: αν τα τοπικά ήταν άλλου, σβήνονται.
  // moving: η οδηγία του iPhone φαίνεται μία φορά μόνο, άρα περιμένει την επόμενη σελίδα.
  onLogin: async () => { const own = ownDevice(account.userId?.()); if(own === 'full') return own; viewerChanged('login'); syncAccount(); moving = await teamRecheck(); if(!moving) offlineUi.iosHint(); if(!moving && !own) return 'hold'; return moving; },
  // Κάθε κλήση στη βάση (συγχρονισμοί, τιμές, κατάλογος) περνά από εδώ: ποτέ δεδομένα άλλου λογαριασμού προς τα πάνω.
  onDb: uid => ownDevice(uid),
  quotes: QUOTES_SYNC_ENABLED ? {
    pending: () => { const uid = account.userId?.(); return (quoteSync?.pending() ?? 0) + (uid ? settingsPending(uid) + (CLIENTS_ENABLED ? clientsPending(uid) : 0) + (LOCATIONS_SYNC ? locationsPending(uid) : 0) : 0); },
    localOnly: () => deviceOnly(account.userId?.()),
    flush: () => syncAccount({full: true}),
    // Το eraseLocal παίρνει και όσα ζουν μόνο στη συσκευή (έξοδα, σφραγίδα, βάση, σημειώσεις, μισή προσφορά).
    wipe: uid => { wipeAccountData(uid); const ok = eraseLocal(uid); refreshAccountData(); return ok; },
  } : null,
  local: {data: localData, erase: eraseLocal, shared: staysShared},
  onLockChange: v => { authLocked = v; renderBrand(); viewerChanged(); if(v) teamRecheck().then(other => other && reload()); },
  onProfileChange: () => {
    PROFILE = loadProfile();
    renderBrand();
    // Πρώτο άνοιγμα σε νέο κινητό: η φόρμα στοιχείων δεν χρειάζεται πια.
    if(document.querySelector('.screen.on')?.id === 's-profile' && PROFILE && !profileBack) toStart();
  }});

// /max/: άλλαξε ο λογαριασμός (σύνδεση, αποσύνδεση). true αν μαζί άλλαξε και το τι βλέπει: η σελίδα πρέπει να ξαναφορτώσει με τους σωστούς
// διακόπτες. Στην αποσύνδεση αμέσως, στη σύνδεση μόλις ταιριάξουν τα στοιχεία του (src/account-ui.js · enter).
async function teamRecheck(){
  if(CONFIG.INTERNAL_BUILD !== true) return false;
  return await isTeam(storedSession()?.user?.email) !== TEAM || (storedSession() ? INTRO : OUTSIDE || (TRIAL && PLAY));
}

// ─── Κοινή συσκευή (εύρημα H4): κάθε λογαριασμός βλέπει μόνο τις δικές του προσφορές ───
// Ο συνδεδεμένος: από τη βιβλιοθήκη, ή (στο άνοιγμα, πριν φορτώσει) από την αποθηκευμένη συνεδρία. Όσες προσφορές δεν
// ανήκουν σε κανέναν (πριν από τους λογαριασμούς) τις παίρνει ο πρώτος που συνδέεται. Χωρίς λογαριασμό: όλες, όπως πριν.
// authUi (όχι account): το onLockChange μπορεί να κληθεί μέσα στο mountAccount, πριν οριστεί το account.
// Αιτήματα με τη βάση: ποιος είναι συνδεδεμένος ΤΩΡΑ σε αυτή τη συσκευή (και από άλλη καρτέλα). Άλλος από πριν: όλα κρύβονται
// αμέσως και η σελίδα ξεκινά από την αρχή, ώστε τίποτα του προηγούμενου να μη μείνει στην οθόνη ή στη μνήμη.
// how: 'login' = συνδέθηκε ΕΔΩ, άρα το αίτημα που περίμενε είναι δικό του. 'other' = από άλλη καρτέλα, άρα δεν είναι. 'boot' = στο άνοιγμα.
function liveViewer(how = ''){
  if(!live) return null;
  const me = storedSession()?.user?.id ?? null, before = live.user();
  const restart = () => { document.body.hidden = true; location.reload(); };
  if(before){
    live.setUser(me);
    if(before !== me) restart();
  } else if(me){
    if(how === 'login'){ live.setUser(me); playModule.claimDraft(me); }
    else if(how === 'boot'){ playModule.dropUnclaimed(); live.setUser(me); playModule.claimDraft(me); }
    else if(how === 'other'){ playModule.dropUnclaimed(); restart(); }
    else {
      // Ή μόλις συνδέεται εδώ (ακολουθεί το 'login'), ή άλλη καρτέλα και χάθηκε η ειδοποίηση (παγωμένη σελίδα στο iPhone).
      if(!authUi?.userId?.()) setTimeout(() => { if(!live.user() && storedSession() && !authUi?.userId?.()) liveViewer('other'); }, 1000);
      return null;
    }
  }
  return document.hidden || document.body.hidden ? null : me;
}
var mapUid;      // ποιος ήταν συνδεδεμένος την τελευταία φορά
function viewerChanged(how = ''){
  playModule?.ownTab(authUi?.userId?.() ?? storedSession()?.user?.id);
  liveViewer(how);
  sends?.reset();
  jobs?.reset();
  // Ανοιχτό σταυρόνημα (βάση, θέση πελάτη) με άλλον λογαριασμό: κλείνει χωρίς να γράψει.
  const who = authUi?.userId?.() ?? storedSession()?.user?.id ?? null;
  if(MAP_ENABLED && mapUid !== undefined && who !== mapUid && !$('mapFix').hidden){ mapSection?.leave(); $('mapFix').querySelector('[data-fix-cancel]').click(); }
  mapUid = who;
  if(MAP_ENABLED && document.querySelector('.screen.on')?.id === 's-map'){ mapSection?.leave(); queueMicrotask(() => mapSection?.open()); }      // άλλος λογαριασμός: τίποτα από τον προηγούμενο στην οθόνη
  if(!authUi?.enabled) return;
  const uid = authUi.userId?.() ?? storedSession()?.user?.id ?? null;
  // Οι διευθύνσεις που υπήρχαν → τοποθεσίες «χωρίς θέση», ΜΟΝΟ του συνδεδεμένου.
  if(uid){ claimUnowned(uid); if(CLIENTS_ENABLED) claimClients(uid); if(MAP_ENABLED){ claimLocations(uid); repairOwners(clientOwners()); migrateLegacy(listClients()); } }
  syncHistoryButton();
  clientsUi?.refresh();
  offerWork();      // άλλος λογαριασμός: ποτέ η μισή προσφορά του προηγούμενου
}
if(account.enabled){
  setViewer(() => account.userId?.() ?? storedSession()?.user?.id ?? null);
  if(CLIENTS_ENABLED) setClientViewer(() => account.userId?.() ?? storedSession()?.user?.id ?? null);
  if(MAP_ENABLED || PILOT){ setLocationViewer(() => account.userId?.() ?? storedSession()?.user?.id ?? null); setAreaViewer(() => account.userId?.() ?? storedSession()?.user?.id ?? null); }
  setExpenseViewer(() => account.userId?.() ?? storedSession()?.user?.id ?? null);
  setTermsViewer(() => account.userId?.() ?? storedSession()?.user?.id ?? null);
  if(SIGNATURE_ENABLED) setStampViewer(() => account.userId?.() ?? storedSession()?.user?.id ?? null);
  viewerChanged('boot');
} else if(MAP_ENABLED) migrateLegacy(listClients());      // χωρίς λογαριασμούς (τεστ)

// ─── Συγχρονισμός προσφορών (Φάση 3, μόνο με QUOTES_SYNC_ENABLED· docs/sync.md) ───
// Η οθόνη διαβάζει πάντα το localStorage· εδώ μόνο το παρασκήνιο: στο άνοιγμα, όταν γυρίσει το σήμα, όταν ο τεχνίτης
// ξαναγυρίσει στην εφαρμογή, και λίγο μετά από κάθε αλλαγή. Χωρίς σήμα ή χωρίς σύνδεση: τίποτα.
// Τα δεδομένα της συσκευής άλλαξαν «από κάτω» (ήρθαν από τον λογαριασμό, ή σβήστηκαν): οι οθόνες ξαναδιαβάζουν.
function refreshAccountData(){
  PROFILE = loadProfile();
  vatRate = loadVat();
  renderBrand();
  syncHistoryButton();
  syncRulesButton();
  clientsUi?.refresh();
}
/** true = μπορεί να μιλήσει με τον λογαριασμό. 'full' = δεν χωρά δεύτερος λογαριασμός: βγαίνει, χωρίς να δει ή να στείλει τίποτα του πρώτου. */
function ownDevice(uid){
  const r = claimFor(uid); if(r === 'full'){ account.noRoom(); return 'full'; }
  if(r === 'hold'){ offlineUi.full(); return false; }      // μπαίνει, αλλά τίποτα δεν ανεβαίνει μέχρι να κάνει χώρο
  if(r === 'reset') refreshAccountData(); askWhose(); return true;
}
// Τιμές από πριν, σε κινητό με δύο λογαριασμούς: δεν ξέρουμε ποιανού είναι, άρα δεν ανεβαίνουν πριν απαντήσει. Μία ερώτηση ανά λογαριασμό.
function askWhose(){
  const uid = authUi?.userId?.() ?? storedSession()?.user?.id, box = $('whoseAsk');
  if(!unsure(uid) || box.open || document.querySelector('dialog[open]') || document.querySelector('.screen.on')?.id !== 's-start') return;
  const say = mine => { box.close(); answer(authUi?.userId?.() ?? storedSession()?.user?.id, mine); if(mine){ refreshAccountData(); settingsSync?.changed(); } };
  $('whoseYes').onclick = () => say(true); $('whoseNo').onclick = () => say(false);
  box.showModal();
}

if(QUOTES_SYNC_ENABLED) $('acctWhere').textContent = 'Οι προσφορές, οι πελάτες και οι τιμές σου αποθηκεύονται στον λογαριασμό σου. Τα βρίσκεις σε κάθε κινητό όπου συνδέεσαι.';
quoteSync = QUOTES_SYNC_ENABLED && account.enabled ? createQuoteSync({
  getDb: () => account.db(),
  userId: () => account.userId?.() ?? null,
  onState: st => {
    const el = $('syncState');
    el.hidden = st === 'off';
    el.dataset.state = st;
    el.textContent = st === 'ok' ? '✓ Συγχρονίστηκε' : 'Θα συγχρονιστεί όταν έχεις σήμα';
  },
  onError: syncFailed('quotes'),
  signatureColumns: SIGNATURE_ENABLED,      // η υπογραφή στις δικές της στήλες (μόνο ο ιδιοκτήτης, RLS του quotes)
  // Καρτέλα πελάτη: οι πελάτες ανεβαίνουν ΠΡΙΝ από τις προσφορές τους, και η προσφορά κρατά τον πελάτη της (client_id).
  before: CLIENTS_ENABLED ? async db => { const r = await syncClients(db); if(r.refused) syncFailed('clients')(r.refused); if(LOCATIONS_SYNC) await syncLocations(db); } : null, clientColumn: CLIENTS_ENABLED,
  locationColumn: LOCATIONS_SYNC,             // η τοποθεσία της προσφοράς (location_id), μετά τους πελάτες και τις τοποθεσίες
  onPulled: () => {
    clientsUi?.refresh();
    syncHistoryButton();
    if(document.querySelector('.screen.on')?.id === 's-history') calendar.open({reset: false});
  },
}) : null;
settingsSync = QUOTES_SYNC_ENABLED && account.enabled ? createSettingsSync({getDb: () => account.db(), onPulled: () => refreshAccountData(), onError: syncFailed('settings')}) : null;

/**
 * Ένας γύρος για ΟΛΑ τα δεδομένα του λογαριασμού: προσφορές (πρώτα, ώστε οι αναλύσεις ανά προσφορά να βρίσκουν την
 * προσφορά τους), ρυθμίσεις, στοιχεία επιχείρησης, κανόνες «Άλλαξέ το», δικές του τιμές. true = όλα ολοκληρώθηκαν
 * (άρα ό,τι είναι στη συσκευή είναι και στον λογαριασμό)· false = κάτι δεν έγινε (χωρίς σήμα, σφάλμα).
 */
// full: κανόνες και δικές του τιμές τώρα (αποσύνδεση)· αλλιώς ακολουθούν τον δικό τους ρυθμό (1′ και 6 ώρες).
async function syncAccount({full = false} = {}){
  if(!quoteSync || (account.userId?.() && ownDevice(account.userId()) !== true)) return false;
  const q = await quoteSync.run();
  const st = await settingsSync.run();
  const pr = await account.refreshProfile();
  if(pr.action === 'downloaded') refreshAccountData();
  const rules = analysisPanel?.syncNow ? await analysisPanel.syncNow(full) : true;
  const prices = full ? await priceSync(true) : true;
  return !!q && !!st && !st.skipped && !pr.error && !pr.unresolved && (!full || rules !== null) && !!prices;
}
if(account.userId?.()) ownDevice(account.userId());
if(quoteSync){
  quoteSync.settle();
  syncAccount();
  onNet(on => { if(on) syncAccount(); });
  // Στο άνοιγμα της εφαρμογής φέρνει τα νέα· όταν ο τεχνίτης φεύγει (κινητό στην τσέπη, άλλη εφαρμογή) ανεβάζει ό,τι άλλαξε.
  document.addEventListener('visibilitychange', () => syncAccount());
}

// ─── «Πίσω»: μία οθόνη πίσω, χωρίς να χαθεί τίποτα ───────────
// Στις οθόνες που έχουν ήδη δικό τους «← Πίσω» κάνει ακριβώς το ίδιο. Από το PDF πίσω στον έλεγχο, οι γραμμές μένουν
// όπως τις άφησε (καμία νέα ανάλυση). Από το κείμενο πάντα στην αρχική. Κείμενο που θα σβηνόταν: ερώτηση.
// Με το flag κλειστό ο κατάλογος δεν στήνεται καν: κανένα fetch του src/product-catalog.json.gz.
const productCatalog = PRODUCT_CATALOG_ENABLED ? mountProductCatalog({screen: $('s-product-catalog'), db: () => authUi?.db() ?? null}) : null;
$('productCatalogRow').hidden = $('productCatalogOpen').hidden = !productCatalog;
$('demoBar').hidden = !DEMO_MODE;
// Έχει πρόσκληση για τη νέα έκδοση και άνοιξε το /app/ (παλιό εικονίδιο ή σύνδεσμος): εκεί δεν φαίνονται οι προσφορές του. Του δείχνει τον δρόμο.
if(CONFIG.INTERNAL_BUILD !== true && invited(storedSession()?.user)) $('demoBar').insertAdjacentHTML('beforeend', '<a class="linkbtn" href="../max/?preview=play">Άνοιξε τη νέα έκδοση</a>');
// Εσωτερική έκδοση /max/ (docs/max.md): η ίδια μπάρα, με άλλο κείμενο, για να ξέρουμε πάντα σε ποια έκδοση είμαστε.
if(TEAM){
  $('demoBar').textContent = '🔧 Εσωτερική έκδοση (max): μόνο για την ομάδα';
  $('demoBar').hidden = false;
  // Η πρώτη οθόνη («Τι θες να κάνεις;») είναι ίδια με της νέας έκδοσης, το μέσα όχι: από εδώ περνά στη νέα. Εκεί, και στο pilot, η μπάρα ξαναγράφεται πιο κάτω.
  $('demoBar').insertAdjacentHTML('beforeend', '<a class="linkbtn" href="?preview=play">Άνοιξε τη νέα έκδοση</a>');
}
if(PILOT){
  // Το /app/ και το Max έχουν κοινό origin. Αν αλλάξει λογαριασμός σε άλλη καρτέλα,
  // κλείνουμε αμέσως την παλιά προβολή πριν αξιολογηθεί ξανά η πρόσβαση.
  const checkSession = () => {
    if(samePilotAccount()) return;
    document.body.hidden = true;
    jobs?.reset();
    sends.reset();
    location.reload();
  };
  window.addEventListener('storage', checkSession);
  window.addEventListener('pageshow', checkSession);
  document.addEventListener('visibilitychange', checkSession);
  checkSession();
  $('demoBar').textContent = 'Max · Πιλοτική δοκιμή ομάδας';
  $('historyOpen').hidden = $('statsOpen').hidden = true;
  document.documentElement.classList.add('max-pilot');
  const grid = $('startGrid');
  const start = $('s-start');
  start.prepend(grid);
  start.querySelector('h1').textContent = 'Νέα προσφορά';
  start.querySelector('.lede').textContent = 'Η υπηρεσία φωνής του browser μετατρέπει την ομιλία σε κείμενο. Μην υπαγορεύεις στοιχεία πελάτη.';
  const type = document.createElement('button');
  type.type = 'button';
  type.className = 'ghost';
  type.id = 'pilotType';
  type.textContent = 'Γράψε την προσφορά';
  type.onclick = () => { if(!started) started = Date.now(); listenFrom = 'start'; review(''); };
  const micRow = start.querySelector('.mic-wrap');
  $('clientMore').before(micRow);
  $('mic').after(type);
  if(!micSupported) start.querySelector('.mic-hint').textContent = 'Χωρίς μικρόφωνο';
  if(PLAY) playHome = playModule.mountPlay({type, choose: () => play.choose(), see: (id, back) => play.see(id, back), show, cta, home: () => toStart(), profile: () => PROFILE, quotes: () => authLocked ? [] : listQuotes(), eur, live, push, busy: () => mic.listening, requests: !TRIAL,
    mayLeave: () => !jumped?.writing || confirm('Έχεις μισή προσφορά ανοιχτή. Αν φτιάξεις νέα, θα σβηστεί. Συνέχεια;'),
    accept: (id, back) => {
      // back: ο πελάτης αποδέχτηκε αυτήν που του είχε σταλεί, και στο μεταξύ εδώ άλλαξε → ισχύει εκείνη.
      const ok = back ? saveQuote({...getQuote(id), ...back, status: 'won'}) : updateQuote(id, {status: 'won'});
      if(ok && back && SHOWN?.id === id && document.querySelector('.screen.on')?.id === 's-pdf') openSaved(id);
      return ok;
    },
    // Αν ήρθε στο αίτημα από ειδοποίηση ενώ έφτιαχνε άλλη προσφορά, εκείνη μένει όπως ήταν.
    openQuote: (id, back) => { const was = SHOWN; openSaved(id); histReturn = () => { SHOWN = was; back(); }; $('histBack').textContent = '← Αίτημα'; },
    markSent: id => { if(getQuote(id)?.status === 'draft' && updateQuote(id, {status: 'sent'}) && SHOWN?.id === id) SHOWN.status = 'sent'; },
    // Στάλθηκε: στην αρχική, καθαρή και με νέο αριθμό. Όχι αν στο μεταξύ έκανε κάτι άλλο, ή αν έχει αφήσει άλλη προσφορά που θα χανόταν.
    leavePdf: (id, before) => {
      if(document.querySelector('.screen.on')?.id !== 's-pdf' || SHOWN?.id !== id || over() || jumped?.writing || jumped?.unsaved) return;
      before(); fresh();
    },
    newClient: () => {
      // Με τη βάση, νέα προσφορά: ποτέ πάνω σε αυτήν που είναι ανοιχτή. false = ο τεχνικός δεν θέλει να χάσει μια μη αποθηκευμένη.
      if(live){ if(!leaveOk()) return false; leaving = false; quoteNo = null; quoteId = null; SHOWN = null; }
      clientsUi?.fromRequest();
    }});
}
if(TRIAL && PLAY && ENDED) trialModule.closeHome(lastDay());
// Το «Δημιουργία λογαριασμού» δεν κάνει τίποτα όταν είναι ήδη διαλεγμένο (πίσω και ξανά): ανοίγουμε εμείς την οθόνη.
function openLogin(){ $(ENDED ? 'tabIn' : 'tabUp').click(); if(document.querySelector('.screen.on')?.id !== 's-login'){ show('s-login', 'Σύνδεση'); cta(null); } }
// Ποιος δέχτηκε τους όρους της δοκιμής, πότε και ποια έκδοση (src/consent.js). Ό,τι δεν γίνει τώρα, γίνεται στο επόμενο άνοιγμα.
function recordTerms(){ if(PLAY && trial.state === 'open') void record(getDb, storedSession()?.user?.id || ''); }
if(PLAY || INTRO){
  for(const id of ['s-roles', 's-welcome', 's-wait']) AUTH_OPEN.add(id);
  const begin = () => {
    if(authLocked) return openLogin();     // πρώτα διάλεξε και είδε τι κάνει, μετά λογαριασμός
    if(TRIAL) recordTerms();
    PROFILE ? toStart() : openProfile(null);
  };
  play = TRIAL ? trialModule.mountInvite({show, cta, begin, over: ENDED, until: lastDay(), url: inviteUrl(trial.code), uid: () => storedSession()?.user?.id || ''})
    : playModule.mountIntro({show, cta, eur, live, bell: () => playHome?.bell?.() || '', seen: push?.updates ? id => void push.clear('mine', id) : undefined, login: () => openLogin(), begin});
  // «Προσθήκη στην οθόνη Αφετηρίας» από εδώ: το εικονίδιο ανοίγει την προεπισκόπηση, όχι το απλό Max. Στο iPhone ειδοποιήσεις έρχονται μόνο έτσι.
  // Στο iPhone το εικονίδιο έχει δική του, άδεια μνήμη: με πρόσκληση, κρατά τη διεύθυνση όπως είναι τώρα, μαζί με τον κωδικό της.
  const keepUrl = TRIAL && iosBrowser() && !/[?&](code|error)=/.test(location.search);
  if(keepUrl) window.history.replaceState(window.history.state, '', inviteUrl(trial.code) + location.hash);
  if(push || TRIAL) document.querySelector('link[rel=manifest]').href = keepUrl ? 'manifest-trial.webmanifest' : 'manifest-play.webmanifest';
}
if(OUTSIDE){
  outsideModule.mountOutside({show, cta, email: pilotOwner.email, unsent, change: account.change});
  // Άλλαξε λογαριασμό σε άλλη καρτέλα: ίσως ο καινούργιος είναι στη δοκιμή.
  const checkAccount = () => { if(!samePilotAccount()) reload(); };
  window.addEventListener('storage', checkAccount);
  window.addEventListener('pageshow', checkAccount);
  document.addEventListener('visibilitychange', checkAccount);
}
document.documentElement.classList.toggle('demo-basic', DEMO_MODE);
$('productCatalogOpen').onclick = () => {
  if(!productCatalog) return;
  show('s-product-catalog', 'Κατάλογος');
  cta(null);
  if(!authLocked) void productCatalog.open();
};
function toStart(){ jumped = histReturn = null; $('histBack').textContent = '← Προσφορές'; playHome?.refresh(); show('s-start', 'Νέα προσφορά'); cta(null); when.refresh(); syncHistoryButton(); clientsUi?.refresh(); }
function toLines(){ show('s-lines', 'Έλεγχος'); renderLines(); }
async function goBack(){
  const cur = document.querySelector('.screen.on')?.id;
  if(signPad && !$('signPad').hidden) return signPad.close();     // ανοιχτό πεδίο υπογραφής: κλείνει, τίποτα άλλο
  if(MAP_ENABLED && $('goAsk').open) return $('goAsk').close();
  if(MAP_ENABLED && !$('mapFix').hidden) return $('mapFix').querySelector('[data-fix-cancel]').click();   // διόρθωση θέσης: Άκυρο
  if(MAP_ENABLED && !$('cityAsk').hidden){ $('cityAsk').hidden = true; return; }
  if(playHome && cur === 's-ads') return playHome.adsBack(jumped?.back);
  if(play && ['s-wait', 's-welcome'].includes(cur)) return play.back(cur);
  if(contactEnabled && cur === 's-contact') return toStart();
  if(vision.club && cur === 's-club') return toStart();
  if(vision.network && cur === 's-network') return toStart();
  if(roles && cur === 's-requester') return roles.choose();
  if(jobs && cur === 's-jobs'){ if(!jobs.back()) toStart(); return; }
  if(cur === 's-map'){ if(mapSection?.back()) return; mapSection?.leave(); return toStart(); }
  if(play && authLocked && cur === 's-login' && !account.canBack(cur)) return play.choose();
  if(account.back()) return;      // οθόνες λογαριασμού
  if(clientsUi?.back()) return;   // πελάτες, καρτέλα πελάτη
  if(quoteTools?.back()) return;  // διόρθωση, αντίγραφο, όροι
  if(cur === 's-listen'){
    const t = (mic.listening ? await mic.stop() : transcript.textContent || '').trim();
    // Πάντα στην αρχική με το μικρόφωνο — όχι ξανά στον έλεγχο. Αν έχει ήδη βγει PDF (έχει αριθμό, ίσως και στάλθηκε),
    // η αρχική ανοίγει ως ΝΕΑ προσφορά: αλλιώς η επόμενη υπαγόρευση θα έπαιρνε τον ίδιο αριθμό και θα έσβηνε την
    // προηγούμενη από το ιστορικό. Ερώτηση μόνο για κείμενο που δεν έχει γίνει ακόμα προσφορά.
    if(quoteNo != null) return fresh();
    if(t && listenFrom !== 'lines' && !confirm('Πίσω στην αρχή; Το κείμενο που έγραψες θα σβηστεί.')) return review(t);
    return toStart();
  }
  if(cur === 's-redact') return $('redactCancel').click();
  if(cur === 's-lines'){ listenFrom = 'lines'; return review(lastText); }
  if(cur === 's-pdf') return SHOWN?.fromHistory ? $('histBack').click() : toLines();
  if(cur === 's-done'){
    if(SHOWN?.fromHistory) return openSaved(SHOWN.no);
    show('s-pdf', 'Προεπισκόπηση'); pdfMode(false); renderPdf(SHOWN); return quoteCta();
  }
  if(cur === 's-analysis') return $('anBack').click();
  if(cur === 's-rules') return $('rulesBack').click();
  if(cur === 's-history' || cur === 's-product-catalog') return toStart();
  if(cur === 's-profile'){
    const back = profileBack; profileBack = null;
    if(!PROFILE) return back ? toLines() : undefined;     // χωρίς στοιχεία δεν βγαίνει PDF: πίσω στον έλεγχο
    return back ? back() : toStart();
  }
}
$('navBack').onclick = goBack;
syncBack(document.querySelector('.screen.on')?.id);

// ─── Χωρίς σήμα (src/offline.js): service worker και νέα έκδοση μόνο με «Ανανέωση», που σώζει πρώτα το πρόχειρο ───
// Πρόχειρο = κείμενο + πελάτης της προσφοράς που γράφεται. Αφού βγει PDF, η προσφορά είναι ήδη στο ιστορικό.
registerSW({bar: $('updateBar'), onReady: () => offlineUi.ready(), canLeave: () => leaveOk() && (quoteTools?.leaveOk() ?? true) && (reloading = true), draft: () => {
  const cur = document.querySelector('.screen.on')?.id;
  if(authLocked || quoteNo != null || !['s-listen', 's-lines'].includes(cur)) return null;
  return {screen: cur, client: $('client').value, text: cur === 's-listen' ? transcript.textContent : lastText};
}});
const draft = authLocked || OUTSIDE || ENDED ? null : takeDraft();      // εκτός δοκιμής: το πρόχειρο περιμένει το /app/, στην ίδια καρτέλα
if((vision.roles || vision.club || vision.workbench || contactEnabled) && pilotOwner && !authLocked){
  roles = roleModule?.mountRoles({show,cta,networkModule,
    connection:{uid:pilotOwner.id,url:CONFIG.SUPABASE_URL,db:()=>account.db(),current:()=>!authLocked && samePilotAccount(),requests:LIVE},
    technician:()=>PROFILE ? toStart() : openProfile(null)});
  club = clubModule?.mountClub({show,cta,profile:()=>PROFILE,uid:pilotOwner.id,
    current:()=>!authLocked && samePilotAccount(),eur,lines:okLines});
  if(contactEnabled){
    const entry=document.createElement('button');
    entry.id='contactOpen';
    entry.className='ghost';
    entry.type='button';
    entry.textContent='Κάρτα και αξιολογήσεις';
    $('startGrid').append(entry);
    entry.onclick=async()=>{
      entry.disabled=true;
      try{
        const {openContact}=await import('./max-contact.js' + new URL(import.meta.url).search);
        if($('s-start').classList.contains('on') && pilotViewer()) openContact({show,cta,profile:PROFILE,uid:pilotOwner.id,current:pilotViewer});
      } catch {
        entry.textContent='Η κάρτα δεν άνοιξε · Δοκίμασε ξανά';
      } finally { entry.disabled=false; }
    };
  }
  if(!draft) roles?.choose();
  const checkOwner = () => {
    if(samePilotAccount()) return;
    document.body.hidden = true;
    location.reload();
  };
  window.addEventListener('storage',checkOwner);
  window.addEventListener('pageshow',checkOwner);
  document.addEventListener('visibilitychange',checkOwner);
}
// ─── Από ειδοποίηση κατευθείαν στο αίτημα (docs/push.md). Ό,τι έκανε εκείνη την ώρα μένει, και το πρώτο «Πίσω» τον γυρίζει εκεί ───
if(push && playHome){
  const cur = () => document.querySelector('.screen.on')?.id;
  const settle = async () => { if(mic.listening) await finishListening(); for(let i = 0; i < 5 && over(); i++) closeOver(); };
  openJob = async id => {
    if(authLocked || !PROFILE || ['s-login', 's-pchoice'].includes(cur())) return push.keep(id);
    await settle();
    if(!['s-ads', 's-start'].includes(cur())){
      const here = returnHere(), writing = quoteNo == null && (cur() === 's-lines' || (cur() === 's-listen' && !!transcript.textContent.trim()));
      jumped = {writing, unsaved: atRisk(), back(){ jumped = null; here(); }};
    }
    playHome.openJob(id);
  };
  // Από την επιλογή ρόλου, ή τη φόρμα στοιχείων που ένας πελάτης δεν χρειάζεται, το «Πίσω» πάει στην επιλογή ρόλου.
  openMine = async id => {
    if(authLocked || ['s-login', 's-pchoice'].includes(cur())) return push.keep(id, 'mine');
    await settle();
    play.see(id, cur() === 's-wait' ? undefined : ['s-roles', 's-welcome'].includes(cur()) || (cur() === 's-profile' && !PROFILE) ? null : returnHere());
  };
}
// Επιστροφή από Google ή σύνδεσμο email (?code, ?error): η σύνδεση συνεχίζει χωρίς να ξαναρωτήσουμε.
if(playHome?.sentHome && !authLocked && !push?.waits() && !push?.waits('mine')) { /* μόλις έστειλε προσφορά: στην αρχική του τεχνικού */ }
else if(play && !draft && !authLocked && play.resume()) { /* το αίτημα που περίμενε τη σύνδεση */ }
else if(playHome && !draft && !authLocked && PROFILE && push?.waits()) void openJob(push.take());
else if(playHome && !draft && !authLocked && push?.waits('mine')) void openMine(push.take());
// Αποσυνδεμένος πελάτης από ειδοποίηση: μένει στη σύνδεση, και μετά ανοίγει το αίτημά του.
else if(play && !draft && authLocked && push?.waits('mine')){ if(!account.notice && !/[?&](code|error)=/.test(location.search)){ $('lgStatus').textContent = 'Συνδέσου για να δεις το αίτημά σου.'; $('lgStatus').hidden = false; } }
else if(play && !draft && (authLocked ? !account.notice && !/[?&](code|error)=/.test(location.search) : play.pending())) play.choose();
const kept = draft && readWork(workUid());
if(kept && kept.text.trim() === draft.text.trim() && kept.lines && draft.screen === 's-lines') resumeWork(kept);      // μαζί με τις τιμές που είχε διαλέξει
else if(draft){
  $('client').value = draft.client;
  if(draft.screen === 's-lines') buildLines(draft.text);
  else review(draft.text, 'Η εφαρμογή ενημερώθηκε. Το κείμενό σου είναι εδώ.');
}

// Γεμάτη μνήμη (QuotaExceededError): η προσφορά που δεν αποθηκεύτηκε μένει στη μνήμη μέχρι να σταλεί — καμία
// επαναφόρτωση δεν τη σβήνει χωρίς ερώτηση.
const atRisk = () => !!SHOWN && SHOWN.unsaved && !SHOWN.sent && !SHOWN.fromHistory;
let leaving = false;          // ο τεχνίτης απάντησε ήδη «Συνέχεια»: όχι δεύτερη ερώτηση από τον browser
function leaveOk(){
  if(!atRisk()) return true;
  return leaving = confirm('Η προσφορά δεν αποθηκεύτηκε στο κινητό (γέμισε η μνήμη) και δεν έχει σταλεί. Αν συνεχίσεις, θα χαθεί. Συνέχεια;');
}
function fresh(){ if(leaveOk()) reload(); }
window.addEventListener('beforeunload', e => { if(atRisk() && !leaving){ e.preventDefault(); e.returnValue = ''; } });
// ─── «Πίσω» του κινητού (src/phone-back.js): ό,τι κάνει το ‹, και πρώτα κλείνει ό,τι είναι ανοιχτό από πάνω ───
// Με επιλογή ρόλου η πρώτη οθόνη είναι εκείνη: από την αρχική ή τη φόρμα στοιχείων, όπου δεν υπάρχει ‹, γυρίζει εκεί.
function over(){ return [...document.querySelectorAll('dialog[open]')].pop() || document.querySelector('.sheet.on') || ['signPad', 'mapFix', 'cityAsk'].map($).find(e => e && !e.hidden); }
function closeOver(){
  const o = over();
  if(o.matches('dialog')){ if(o.dispatchEvent(new Event('cancel', {cancelable: true}))) o.close(); }
  else if(o.matches('.sheet')) $('veil').click();
  else return goBack();
}
const chooser = () => $('navBack').hidden && !authLocked && !TRIAL && (play || roles);
mountPhoneBack({
  place(){
    const s = document.querySelector('.screen.on'), o = over(), m = mapSection?.state;
    return [s?.id, $('step').textContent, s?.querySelector('h1,h2')?.textContent, o && (o.id || o.className), m?.full, m?.everyone].join('|');
  },
  atTop(){
    const id = document.querySelector('.screen.on')?.id;
    return !over() && (['s-roles', 's-pchoice'].includes(id) || ($('navBack').hidden && !chooser()));
  },
  back: () => over() ? closeOver() : chooser() ? chooser().choose() : goBack(),
  leaving: () => reloading
});
// Ο λογαριασμός θυμάται την πρόσκληση: ανοίγει και σε άλλο κινητό, ή στο εικονίδιο του iPhone, χωρίς τον σύνδεσμο. Ό,τι δεν γίνει τώρα (χωρίς
// σήμα), γίνεται στο επόμενο άνοιγμα. Έτσι ξέρουμε και πόσοι μπήκαν στη δοκιμή (docs/pilot.md).
if(PLAY && trial.state === 'open' && joined(storedSession()?.user) !== trial.code)
  void getDb().then(db => db?.userId === pilotOwner.id && db.client.auth.updateUser({data: {trial: trial.code}})).catch(() => {});
recordTerms();
// Συνδεδεμένος από πριν (πριν υπάρξει η οδηγία): μία φορά και σε αυτόν, στο Safari του iPhone.
if(!authLocked && !OUTSIDE && !ENDED && account.enabled && authGate().required) offlineUi.iosHint();
// Αιτήματα με τη βάση: στο άνοιγμα, όταν η σελίδα ξαναγίνεται ορατή, και κάθε 10″ όσο είναι ανοιχτή η σχετική οθόνη. Στην αρχική του
// τεχνικού κάθε 30″: ένα νέο αίτημα φαίνεται στο κουμπί «Δουλειές κοντά σου» χωρίς να φύγει και να ξαναγυρίσει.
if(live){
  const on = () => document.querySelector('.screen.on')?.id;
  let beat = 0;
  void live.refresh();
  document.addEventListener('visibilitychange', () => { if(liveViewer()) void live.refresh(); });
  // Μόνο όταν αλλάζει η ίδια η σύνδεση: άλλες εγγραφές από άλλη καρτέλα δεν διακόπτουν κάποιον που συνδέεται εδώ.
  window.addEventListener('storage', e => { if(e.key === null || /^sb-.+-auth-token$/.test(e.key)) liveViewer('other'); });
  setInterval(() => { beat++; if(liveViewer() && (on() === 's-ads' || (on() === 's-wait' && play.polling()) || (on() === 's-start' && beat % 3 === 0 && !document.hidden))) void live.refresh(); }, 10000);
}
