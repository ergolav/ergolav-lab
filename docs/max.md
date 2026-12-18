# Εσωτερική έκδοση «max» — ergolav.app/max/

Η πλήρης εφαρμογή, μόνο για την ομάδα: δοκιμές και νέα features πριν τα δουν οι τεχνίτες.

| | Ποιος | Τι |
|---|---|---|
| `ergolav.app/app/` | οι τεχνίτες (demo) | ό,τι έχει αποφασιστεί να βγει |
| `ergolav.app/max/` | **μόνο η ομάδα** (λογαριασμοί της λίστας) | τα πάντα: ιστορικό, ημερολόγιο, στατιστικά, ανάλυση + ό,τι δοκιμάζουμε |

## Πώς δουλεύει

- Κάθε merge στο `lab` ανεβάζει **και τα δύο** (`.github/workflows/pages.yml` → `tools/build-pages.mjs`).
- Το `/max/` είναι το ίδιο αντίγραφο της εφαρμογής με μία διαφορά: `INTERNAL_BUILD = true` στο `src/config.js` του.
- Στο άνοιγμα, η εφαρμογή κοιτά τον λογαριασμό της συσκευής (`src/team.js`). Αν το email του είναι στη λίστα της
  ομάδας (`TEAM_EMAIL_HASHES`), ισχύουν οι διακόπτες του `MAX_FLAGS` και φαίνεται η μπάρα «🔧 Εσωτερική έκδοση (max)».
  Όλοι οι άλλοι (και χωρίς σύνδεση) βλέπουν **ακριβώς** το demo του `/app/`. Στη σύνδεση/αποσύνδεση η σελίδα
  ξαναφορτώνει μόνη της.
- Στο κινητό εγκαθίσταται ως «ergolav max», χωριστά από το «ergolav», με δικό του service worker και cache.
- **Ίδια Supabase, ίδιοι λογαριασμοί** με το `/app/`: ό,τι κάνεις στο `/max/` γράφεται στον πραγματικό σου λογαριασμό.

## Η λίστα της ομάδας

Τα email **δεν** γράφονται στο repo. Μπαίνει μόνο το «αποτύπωμά» τους (SHA-256):

```
node tools/team-hash.mjs
```

Γράψε ένα email ανά γραμμή και στο τέλος Ctrl+D (Windows: Ctrl+Z και Enter). Βγαίνει έτοιμη η γραμμή
`export const TEAM_EMAIL_HASHES = [...]`: αντικατέστησε με αυτήν την ίδια γραμμή του `src/config.js`, τρέξε
`npm run sw:manifest` και `npm test`, και κάνε PR. Νέο μέλος: ξανά όλα τα email μαζί.

## Νέο feature

1. Στο `src/config.js`: `export const ΝΕΟ_FEATURE = false;` και ο κώδικας το διαβάζει από το `FLAGS` του `src/app.js`
   (όχι κατευθείαν από το `CONFIG`).
2. Στο `MAX_FLAGS` του `src/config.js`: `ΝΕΟ_FEATURE: true` → το βλέπει μόνο η ομάδα στο `/max/`.
3. Έτοιμο: `true` πάνω στο `src/config.js` και βγαίνει από το `MAX_FLAGS` → το βλέπουν όλοι.

**Ποτέ** στο `MAX_FLAGS` διακόπτης που θέλει migration στη Supabase (`QUOTES_SYNC_ENABLED`, `TECH_PRICES_ENABLED`) ή
άδειες καταστημάτων (`PRODUCT_CATALOG_ENABLED`). Το `test/max.test.js` το ελέγχει.

## Google

Για το «Συνέχεια με Google» στο `/max/`: Supabase dev και prod → Authentication → URL Configuration → Redirect URLs →
`https://ergolav.app/max/**`. Η σύνδεση με email και κωδικό δουλεύει χωρίς αυτό.

## Τι προστατεύει και τι όχι

- **Ναι:** όποιος δεν είναι στη λίστα, ακόμα κι αν βρει τη διεύθυνση, βλέπει μόνο το demo. Δεν εμφανίζεται στο Google
  (`noindex`) και δεν υπάρχει σύνδεσμος προς αυτό από πουθενά.
- **Όχι κλειδαριά ασφαλείας:** ο έλεγχος γίνεται στον browser. Κάποιος με τεχνικές γνώσεις μπορεί να τον παρακάμψει
  στον δικό του browser και να δει τις οθόνες, που ούτως ή άλλως υπάρχουν στον κώδικα του repo. Τα αποτυπώματα
  κρύβουν τα email από το μάτι, αλλά όποιος ήδη ξέρει ένα email μπορεί να ελέγξει αν είναι στη λίστα.
- **Δεδομένα:** δεν εξαρτώνται από το `/max/`. Τα προστατεύει η Supabase (σύνδεση + Row Level Security): κανείς δεν
  βλέπει δεδομένα άλλου, όπως και στο `/app/`.

## Αργότερα: Cloudflare Access (πλήρες κλείδωμα, μαζί με τον Φίλιππο)

Σήμερα (18/12) οι εγγραφές DNS του ergolav.app είναι **DNS only**, οπότε το Access δεν εφαρμόζεται. Για να γίνει,
πρέπει να γίνουν Proxied, κάτι που αλλάζει τη διαδρομή όλου του site: **μόνο** μαζί με τον Φίλιππο, σε ήσυχη ώρα.

**0. Έλεγχος.** Cloudflare → ergolav.app → DNS → Records: οι εγγραφές του ergolav.app πρέπει να είναι **Proxied**
(πορτοκαλί σύννεφο). Με «DNS only» το Access ΔΕΝ εφαρμόζεται. Αν αλλάξει σε Proxied: SSL/TLS → Overview → **Full**
(όχι Flexible: βρόχος ανακατευθύνσεων με το GitHub Pages). Μετά: άνοιξε `https://ergolav.app/app/` και έλεγξε ότι
φορτώνει κανονικά.

**1. Εφαρμογή.** Zero Trust → Access → Applications → Add an application → **Self-hosted**:
- Application name: `ergolav max`
- Session duration: `1 month`
- Domain: `ergolav.app`, Path: `max`  (καλύπτει και ό,τι είναι κάτω από το `/max/`)

**2. Πολιτική.** Policy name `Ομάδα`, Action **Allow**, Include → **Emails** → τα email της ομάδας (ένα-ένα, όχι
domain `gmail.com`). Login methods: **One-time PIN**.

**3. Δοκιμή** (σε ανώνυμο παράθυρο):
- `https://ergolav.app/max/` → σελίδα της Cloudflare που ζητά email. Email της λίστας → κωδικός → η εφαρμογή με τη μπάρα «Εσωτερική έκδοση».
- Email εκτός λίστας → δεν μπαίνει.
- `https://ergolav.app/max/src/config.js` → επίσης η σελίδα της Cloudflare (κλειδωμένα και τα αρχεία, όχι μόνο η σελίδα).
- `https://ergolav.app/` και `https://ergolav.app/app/` → όπως πριν, χωρίς σελίδα της Cloudflare.

## Αν δεν έρχονται ενημερώσεις (μόνο με Cloudflare Access)

Το `/max/` δουλεύει και χωρίς σήμα, από την cache. Όταν λήξει η σύνδεση της Cloudflare (1 μήνας), ανοίγει ακόμα, αλλά
δεν φέρνει νέα έκδοση. Λύση: άνοιξε μία φορά `https://ergolav.app/max/sw.js`, δώσε email και κωδικό στη σελίδα της
Cloudflare, και μετά ξανά `https://ergolav.app/max/`.
