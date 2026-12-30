// Η διεύθυνση της υπηρεσίας «Άλλαξέ το» (worker/, Cloudflare Workers). Μπαίνει εδώ μετά το deploy του worker
// (βλ. worker/README.md). Κενό = η υπηρεσία δεν έχει ρυθμιστεί ακόμα· το «Άλλαξέ το» το λέει στον τεχνίτη.
// Δεν είναι μυστικό: το κλειδί του AI μένει μόνο στον worker, ποτέ στην εφαρμογή.
// ΑΣΦΑΛΕΙΑ: όταν μπει εδώ, η ΑΚΡΙΒΗΣ διεύθυνση (π.χ. https://xxx.ergolav.workers.dev) πρέπει να προστεθεί και στη
// CSP του index.html (connect-src) — ΠΟΤΕ wildcard (https://*.workers.dev): ο καθένας φτιάχνει δωρεάν subdomain
// workers.dev, οπότε το wildcard θα άνοιγε κανάλι εξαγωγής δεδομένων. Το test/account.test.js το ελέγχει.
export const REWRITE_URL = '';

// ── Λογαριασμός (Supabase Free + Google OAuth) — βλ. docs/AUTH_SETUP.md ──
// AUTH_ENABLED = false: η εφαρμογή είναι ακριβώς όπως πριν (ούτε κουμπί, ούτε φόρτωμα του Supabase).
// Το δημόσιο κλειδί (publishable, sb_publishable_…· πριν το παλιό anon JWT) είναι ΔΗΜΟΣΙΟ (το προστατεύει το Row
// Level Security) και επιτρέπεται εδώ. Βλ. docs/security/keys.md, βήμα 5. Το service_role key ΠΟΤΕ
// στην εφαρμογή ή στο git: υπάρχει μόνο στα secrets της Edge Function «delete-account».
// Η διεύθυνση γράφεται ΚΑΙ στη CSP του index.html (connect-src)· το test/account.test.js ελέγχει ότι ταιριάζουν.
export const AUTH_ENABLED = true;
export const SUPABASE_URL = 'https://myyecdraxrkkwojppglb.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_KbRuE69eHGMfBeNH_V12Xw_T2-z3LfX';
// Cloudflare Turnstile (δωρεάν CAPTCHA) στην αποστολή κωδικού email. Το site key είναι δημόσιο· το secret key
// ΜΟΝΟ στο Supabase (Authentication → Attack Protection). Κενό = χωρίς CAPTCHA.
export const TURNSTILE_SITE_KEY = '0x4AAAAAAGEQsmQ8gtAQ0mHi';

// «Άλλαξέ το» χωρίς AI (bot με έτοιμα, εγκεκριμένα κείμενα) — βλ. docs/ALLAXE_BOT.md.
// false: η εφαρμογή είναι ακριβώς όπως πριν. true: η ανάλυση κάθε εργασίας διαλέγεται από επιλογή/κανόνα/φωνή/βασική,
// με ετικέτα μόνο στην οθόνη, και η εφαρμογή ΔΕΝ καλεί ποτέ τον worker (REWRITE_URL) ή οποιοδήποτε AI.
export const ALLAXE_BOT_ENABLED = true;

// Συγχρονισμός με τον λογαριασμό — βλ. docs/sync.md. Από 3/12 ανοίγει ΟΛΑ τα δεδομένα του λογαριασμού, όχι μόνο τις
// προσφορές: ρυθμίσεις, μνήμη τιμών, αναλύσεις (user_settings), στοιχεία επιχείρησης στο παρασκήνιο, σβήσιμο στην αποσύνδεση.
// Θέλει ΚΑΙ τη migration 20261203000000_user_settings.sql (dev και prod) και τους 4 ελέγχους του docs/launch.md.
// false: οι προσφορές μένουν μόνο στη συσκευή, όπως πριν. true ΜΟΝΟ αφού τρέξει στη Supabase η migration
// supabase/migrations/20261123000000_quotes.sql (και ενημερωθεί το Απόρρητο: οι προσφορές ανεβαίνουν στον λογαριασμό).
// 27/11: ξανά false — ο πίνακας quotes δεν υπάρχει ακόμα στο prod (PGRST205). Ανοίγει μόλις τρέξει η migration
// 20261123000000_quotes.sql με «QUOTES RLS OK» και περάσει η δοκιμή του docs/sync-phone-test.md.
// 28/12: ανοιχτός για την ομάδα (MAX_FLAGS). Οι migrations 7, 12, 13, 14 και η delete-account είναι στο prod. Για όλους μένει false μέχρι να
// περάσει η δοκιμή με δύο αληθινά κινητά και να γράφει το Απόρρητο πελάτες, διευθύνσεις και υπογραφές (docs/privacy-sync-draft.md).
export const QUOTES_SYNC_ENABLED = false;

// Νέες λίστες υλικών ανά ειδικότητα (data/materials/*.txt) στην εβδομαδιαία ενημέρωση τιμών — βλ. docs/PRICE_MONITORING.md.
// false: ΑΚΡΙΒΩΣ η σημερινή συμπεριφορά (κανόνες αντιστοίχισης, προμηθευτές, οθόνη τιμών, «Άλλη τιμή»). true: συνώνυμα και
// παραλλαγές των νέων λιστών στο ταίριασμα, Vrontinos με τη διαγραμμένη τιμή ως κανονική και 20 υποκατηγορίες,
// «τιμή από…»/«έλεγξέ την» δίπλα στην τιμή προμηθευτών, και η δική σου τιμή για είδη εκτός καταλόγου προτείνεται αυτόματα.
// Το parser της εφαρμογής (src/parse.js) ΔΕΝ αλλάζει σε καμία περίπτωση.
export const MATERIALS_V2_ENABLED = false;

// «Τιμές από τεχνικούς» — βλ. docs/technician-prices.md. false: τίποτα δεν φορτώνεται, φαίνεται ή στέλνεται.
// true ΜΟΝΟ αφού: (1) τρέξει η migration supabase/migrations/20261125000000_tech_prices.sql, (2) μπει το μυστικό
// «tech_price_pepper» στο Vault, (3) τρέξει το supabase/seed/tech-price-keys.sql, (4) εγκριθούν από τον δικηγόρο και
// μπουν το απόρρητο και οι όροι (προσχέδιο: docs/privacy-tech-prices-draft.md), (5) αναπτυχθεί η νέα delete-account.
export const TECH_PRICES_ENABLED = false;

// «Κατάλογος προϊόντων» (PR #40, 27/11) — βλ. src/product-catalog-ui.js.
// Κρυφό μέχρι να έχουμε άδειες προμηθευτών (απόφαση Άγγελου 3/12). false: το κουμπί δεν φαίνεται, η οθόνη δεν ανοίγει με
// κανέναν τρόπο και το src/product-catalog.json.gz (~3,3 MB) δεν κατεβαίνει ποτέ. Ο κώδικας ΜΕΝΕΙ: true ξανά μόνο με
// προμηθευτές που έχουν δώσει γραπτή άδεια. Τα «📊 Στατιστικά επιχείρησης» δεν επηρεάζονται.
export const PRODUCT_CATALOG_ENABLED = false;
// «Σύγκριση» τιμών με ονόματα καταστημάτων, προϊόντα και συνδέσμους. Απόφαση Άγγελου 28/12: κλειστή για όλους, και για την ομάδα, μέχρι να έχουμε
// γραπτή άδεια από τα καταστήματα (docs/PRICE_MONITORING.md, «Όρια»). ΠΟΤΕ στο MAX_FLAGS.
export const PRICE_COMPARE_ENABLED = false;
// Demo launch στο ergolav.app (7/12, απόφαση Άγγελου): true = η γραμμή «Δοκιμαστική έκδοση: οι τιμές είναι ενδεικτικές»
// πάνω σε κάθε οθόνη, και ΚΑΝΕΝΑ όνομα καταστήματος στην εφαρμογή (κρύβεται η «Σύγκριση» τιμών, που δείχνει κατάστημα
// και σύνδεσμο ανά προϊόν). false μόνο όταν βγει η κανονική έκδοση και έχουμε άδειες από τα καταστήματα.
export const DEMO_MODE = true;
// Χριστουγεννιάτικο λογότυπο μέσα στην εφαρμογή (src/holiday.js): ως και τις 6/1/2027, ώρα Ελλάδας. Μετά γυρίζει μόνο του. Κενό = ποτέ.
export const HOLIDAY_LOGO_UNTIL = '2027-01-07T00:00:00+02:00';
// Καρτέλα πελάτη (src/clients-ui.js): προτάσεις πελατών στο «Πελάτης», τηλέφωνο/διεύθυνση, καρτέλα με τις προσφορές του,
// πλοήγηση με απλό σύνδεσμο Google Maps (κανένα API). Μόνο Pro/Max: στο demo (DEMO_MODE) δεν φαίνεται.
// false: τίποτα δεν φαίνεται και τίποτα δεν αποθηκεύεται. Οι πελάτες μένουν στη συσκευή· ανεβαίνουν στον λογαριασμό
// ΜΟΝΟ με QUOTES_SYNC_ENABLED ΚΑΙ αφού τρέξει η migration 20261218000000_clients.sql (dev, μετά prod) — αλλιώς ο
// συγχρονισμός θα σκόνταφτε στη στήλη quotes.client_id που δεν υπάρχει. Πριν: ενημέρωση του Απορρήτου (πελάτες, διευθύνσεις).
export const CLIENTS_ENABLED = false;
// «Τι χρεώνουν οι άλλοι» (src/market-prices.js): κάτω από κάθε γραμμή εργασίας «Στην περιοχή σου: 45–70 € (από 8 τεχνικούς)».
// Μόνο εύρος, το βγάζει η βάση (≥ 5 τεχνικοί, προσφορές > 30 ημερών, P25–P75 σε 5 €, ανά περιφέρεια, μόνο εργασία).
// ΜΕΝΕΙ false μέχρι το «ναι» του Άγγελου, ΜΕΤΑ από νομικό έλεγχο (GDPR: συμμετοχή ανοιχτή από προεπιλογή· ανταγωνισμός:
// ανταλλαγή πληροφοριών τιμών). true μόνο αφού: τρέξει η 20261218000002_market_prices.sql (dev, μετά prod), είναι ανοιχτό
// το QUOTES_SYNC_ENABLED, μπει στο Απόρρητο, και αναπτυχθεί η νέα delete-account. Μόνο Pro/Max, ποτέ στο demo.
export const MARKET_PRICES_ENABLED = false;
// Χάρτης και τοποθεσίες πελατών (src/locations.js, src/map-ui.js, Edge Function «geocode»): πολλές διευθύνσεις ανά πελάτη,
// αναζήτηση διεύθυνσης (μόνο μέσω της function, με όριο ανά χρήστη), διόρθωση θέσης με σταυρόνημα, χάρτης ημέρας στο
// Ημερολόγιο, πλοήγηση με lat,lng. Χρειάζεται και την καρτέλα πελάτη (CLIENTS_ENABLED). false: δεν φορτώνεται ΤΙΠΟΤΑ από
// τον χάρτη (ούτε η βιβλιοθήκη, ούτε στοιχεία χάρτη) και δεν γίνεται καμία αναζήτηση. Ανοιχτό μόνο στο /max/ (MAX_FLAGS).
// Στοιχεία χάρτη: tiles.openfreemap.org (δωρεάν, χωρίς εγγύηση): ΠΡΙΝ ανοίξει σε όλους, απόφαση για πάροχο (TILES στο src/map-ui.js).
export const MAP_ENABLED = false;
// Θέσεις στον χάρτη και σημειώσεις πρόσβασης στον λογαριασμό (πίνακας client_locations). Κλειστό σε όλους, και στην ομάδα: «οι θέσεις μένουν
// στη συσκευή» (απόφαση Άγγελου). Ανοίγει μόνο με νέα απόφασή του, μαζί με QUOTES_SYNC_ENABLED και MAP_ENABLED.
export const LOCATIONS_SYNC_ENABLED = false;
// Υπογραφή πελάτη (src/signature.js): «Υπογραφή πελάτη» στην προσφορά, υπογραφή με το δάχτυλο, ενότητα «Αποδοχή» στο PDF,
// «άκυρη – η προσφορά άλλαξε» αν αλλάξει μετά. Μόνο Pro/Max: στο demo (DEMO_MODE) δεν φαίνεται. false: τίποτα δεν φαίνεται.
// Η υπογραφή μένει στη συσκευή· ανεβαίνει στον λογαριασμό ΜΟΝΟ με QUOTES_SYNC_ENABLED ΚΑΙ αφού τρέξει η migration
// 20261218000001_quote_signatures.sql (dev, μετά prod). Πριν: ενημέρωση του Απορρήτου (υπογραφές πελατών).
export const SIGNATURE_ENABLED = false;
// Εσωτερική έκδοση «max» (ergolav.app/max/, docs/max.md). Στο repo ΠΑΝΤΑ false· το tools/build-pages.mjs το κάνει true
// μόνο στο αντίγραφο του /max/. Εκεί: η ομάδα (TEAM_EMAIL_HASHES) βλέπει την εφαρμογή με τους διακόπτες του MAX_FLAGS
// και τη μπάρα «Εσωτερική έκδοση»· όλοι οι άλλοι ακριβώς ό,τι και στο /app/. Στο /app/ δεν αλλάζει τίποτα.
export const INTERNAL_BUILD = false;
// Τα «αποτυπώματα» (SHA-256) των email της ομάδας: `node tools/team-hash.mjs`. ΠΟΤΕ email σε καθαρό κείμενο εδώ.
export const TEAM_EMAIL_HASHES = [
  'fd8269c301a2afa75750634437ae3d7e6a7211b5979e6a1d7f9cbe002a0f08e1',
  'e1b65c2fcbfdc5791950d642819126f8094568df0f6b39739a8bb7cd421bec53',
  '4cc1de7ab75f71a1521033a56ca0f12e233e0b1c757fadd688aca3cc98824605',
  'ca7e6787abbf75c7469f4480dc373a0fc89d0534a1195639dc17b7c35888dac9',
  '2bc32197f73b21e8fdaee2126d816202c6136a09ed4bf5d7eb9282243ac3a379',
];
// Δοκιμή με υδραυλικούς (docs/pilot.md, src/trial.js): όποιος έχει τον σύνδεσμο της πρόσκλησης μπαίνει στη νέα έκδοση του /max/, χωρίς να είναι
// της ομάδας. Εδώ μόνο το SHA-256 του κωδικού (tools/trial-invite.mjs), ΠΟΤΕ ο σύνδεσμος. Κενή λίστα = καμία δοκιμή.
export const TRIAL_HASHES = [
  'cb91763f4f19d1bf643bcc018d37948881f672eeadb95cc2be4cf49005bfc990',
  'd90db4c4029b5b80e534fe0589af067d4773798d5b546c590afe25958c2b2a56',
];
// Από τότε δεν φτιάχνονται νέες προσφορές. Όσες έχει ο καθένας, και οι πελάτες του, φαίνονται και στέλνονται όπως πριν.
export const TRIAL_UNTIL = '2027-02-01T00:00:00+02:00';
// Τι βλέπουν: προσφορές, ημερολόγιο, πελάτες, υπογραφή. Όλα αυτά μένουν μόνο στο κινητό τους. ΠΟΤΕ εδώ ό,τι θέλει migration, άδειες
// καταστημάτων ή το νέο Απόρρητο: χάρτης και αιτήματα (REQUEST…) στέλνουν στοιχεία πελατών (docs/privacy-requests-draft.md). Το test/trial.test.js το ελέγχει.
export const TRIAL_FLAGS = {DEMO_MODE: false, CLIENTS_ENABLED: true, SIGNATURE_ENABLED: true};
// Οι διακόπτες που αλλάζουν ΜΟΝΟ για την ομάδα στο /max/. Νέο feature: κλειστό (false) πιο πάνω, ανοιχτό (true) εδώ.
// ΠΟΤΕ εδώ διακόπτης που η migration του δεν έχει ✓ στο prod (docs/migrations.md), π.χ. TECH_PRICES_ENABLED, ή που θέλει άδειες καταστημάτων
// (PRODUCT_CATALOG_ENABLED): το /max/ μιλά με την ΙΔΙΑ Supabase. Το test/max.test.js το ελέγχει.
// Καρτέλα πελάτη και υπογραφή (απόφαση Άγγελου, 18/12): με το QUOTES_SYNC_ENABLED ανεβαίνουν στον λογαριασμό (από 28/12 για την ομάδα).
// Το MARKET_PRICES_ENABLED ΟΧΙ: θέλει migration (και νομικό έλεγχο).
// Χάρτης (απόφαση Άγγελου, 19/12): οι τοποθεσίες μένουν στη συσκευή (χωρίς QUOTES_SYNC_ENABLED)· η αναζήτηση διεύθυνσης
// θέλει τη migration 20261219000000 και την Edge Function «geocode» — χωρίς αυτές απλώς δεν βρίσκει (ο χάρτης δουλεύει).
export const ROLES_ENABLED = false;
export const NETWORK_ENABLED = false;
export const CLUB_ENABLED = false;
export const WORKBENCH_ENABLED = false;
export const CONTACT_ENABLED = false;
// Αιτήματα ανάμεσα σε συσκευές (src/play-request.js: createLive): ο πελάτης στέλνει αίτημα, ο τεχνικός απαντά από άλλο κινητό.
// Θέλει τη migration 20261223000000_job_requests στο prod: έτρεξε 23/12, γι' αυτό είναι ανοιχτό για την ομάδα στο MAX_FLAGS
// (μόνο στο /max/?preview=play, και μόνο για όσους είναι στο job_testers). Κλειστό: η προεπισκόπηση δουλεύει μόνο μέσα στην ίδια καρτέλα και δεν στέλνει τίποτα.
export const REQUESTS_ENABLED = false;
// Φωτογραφίες στα αιτήματα (src/play-photos.js). Μόνο μαζί με το REQUESTS_ENABLED. Η 20261224000000_job_photos έτρεξε στο
// prod, γι' αυτό είναι ανοιχτό για την ομάδα στο MAX_FLAGS. Κλειστό: η φόρμα λέει ότι οι φωτογραφίες δεν στέλνονται ακόμα.
export const REQUEST_PHOTOS_ENABLED = false;
// Ειδοποιήσεις στο κινητό του τεχνικού για νέο αίτημα στην ειδικότητά του (src/push.js, docs/push.md). Μόνο μαζί με το REQUESTS_ENABLED.
// Η 20261225000000_job_push, το κλειδί (tools/push/make-key.mjs) και η Edge Function «job-push» μπήκαν στο prod 25/12, γι' αυτό είναι
// ανοιχτό για την ομάδα στο MAX_FLAGS. Κλειστό: κανένας διακόπτης στην οθόνη, καμία ερώτηση, καμία κλήση.
export const REQUEST_PUSH_ENABLED = false;
// Προσωπικές ειδοποιήσεις (docs/push.md): στον πελάτη για κάθε απάντηση και για την προσφορά, στον τεχνικό όταν τον διαλέξει πελάτης και
// όταν δεχτεί την προσφορά του (αυτή θέλει και την 20261227000000_job_note_won: χωρίς αυτήν απλώς δεν στέλνεται).
// Μόνο μαζί με το REQUEST_PUSH_ENABLED. Η 20261226000000_job_notes και η νέα «job-push» μπήκαν στο prod 25/12, γι' αυτό είναι ανοιχτό
// για την ομάδα στο MAX_FLAGS. Κλειστό: καμία ερώτηση στον πελάτη, κανένας νέος διακόπτης, και οι ειδοποιήσεις για νέα αιτήματα όπως ήταν.
export const REQUEST_UPDATES_ENABLED = false;
// Αναφορά και αποκλεισμός χρήστη στα αιτήματα (src/play-safety.js, docs/moderation.md). Μόνο μαζί με το REQUESTS_ENABLED. Θέλει τη migration
// 20261228000000_job_safety: μπήκε στο prod 28/12, γι' αυτό είναι ανοιχτό για την ομάδα στο MAX_FLAGS. Κλειστό: κανένα κουμπί, καμία κλήση.
// Πρέπει να είναι ανοιχτό πριν ανοίξει το REQUESTS_ENABLED σε όλους (Google Play: αναφορά και αποκλεισμός όπου γράφουν χρήστες).
export const REQUEST_SAFETY_ENABLED = false;
export const MAX_FLAGS = {CONTACT_ENABLED: true, WORKBENCH_ENABLED: true, ROLES_ENABLED: true, NETWORK_ENABLED: true, CLUB_ENABLED: true, DEMO_MODE: false, CLIENTS_ENABLED: true, SIGNATURE_ENABLED: true, MAP_ENABLED: true, REQUESTS_ENABLED: true, REQUEST_PHOTOS_ENABLED: true, REQUEST_PUSH_ENABLED: true, REQUEST_UPDATES_ENABLED: true, REQUEST_SAFETY_ENABLED: true, QUOTES_SYNC_ENABLED: true};
// Αναφορά σφαλμάτων στο Sentry (src/monitor.js, docs/monitoring.md). Κενό = τίποτα δεν στέλνεται. Το DSN είναι δημόσιο.
// Όταν μπει: και το host του (π.χ. https://o123.ingest.de.sentry.io) στο connect-src του index.html και του _headers.
export const SENTRY_DSN = '';
