# Demo launch στο ergolav.app (7/12/2026)

Στόχος: `ergolav.app` → το site, `ergolav.app/app/` → η εφαρμογή. Στη γραμμή διεύθυνσης μόνο `ergolav.app`.

Σειρά: PR → review και δοκιμή στο κινητό (Άγγελος) → «ναι» και merge → τα βήματα 1–7 παρακάτω (Φίλιππος, πρώτα dev,
μετά prod) → λίστα ελέγχου (`docs/launch.md`, «Demo launch: λίστα ελέγχου») → άνοιγμα στους 50, αφού εγκριθεί το Απόρρητο.

## Τι αλλάζει στον κώδικα

| | Πού | Τι κάνει |
|---|---|---|
| Δομή | `tools/build-pages.mjs`, `.github/workflows/pages.yml` | Το `_site` που ανεβαίνει: το site (`landing/`) στη ρίζα, η εφαρμογή στο `app/`. Στο repo η εφαρμογή **μένει στη ρίζα**: όλα της τα paths είναι σχετικά (`./sw.js`, `src/…`, manifest `"./"`), οπότε στο `/app/` δουλεύουν χωρίς αλλαγή, και τα tests, ο server δοκιμών και τα ανοιχτά branches δεν επηρεάζονται |
| Site | `landing/index.html`, `landing.js` | Το site του ergolav.app, με κουμπί «Μπες στην εφαρμογή» (πάνω, στο hero, στο τέλος, στο footer), Όροι και Απόρρητο στο footer |
| Ανακατεύθυνση | `landing/go.js` | Στη ρίζα, πριν φανεί το site: σύνδεση στη συσκευή (`sb-<project>-auth-token`) → `app/`. Δεν φορτώνει τίποτα από την εφαρμογή. `?site` → δείχνει το site και σε συνδεδεμένο |
| PWA | `manifest.webmanifest`, `src/offline.js` (χωρίς αλλαγή) | `start_url`, `scope`, `id` = `"./"` σχετικά με το manifest → **`/app/`**. Ο service worker εγγράφεται ως `./sw.js` με scope `./` → **`/app/`**. Σχετικά και όχι `"/app/"`, γιατί μέχρι το βήμα 6 η εφαρμογή είναι στο `ergolav.github.io/ergolav-lab/app/`, όπου το `"/app/"` θα έδειχνε σε λάθος σελίδα |
| Παλιά κινητά | `landing/sw.js` | Τα κινητά των δοκιμών έχουν service worker στη ρίζα, που σερβίρει την παλιά έκδοση. Ο νέος `sw.js` της ρίζας τον αποσύρει: σβήνει μόνο τις caches της ρίζας, απεγγράφεται, ξαναφορτώνει → site → (συνδεδεμένος) `app/`. Τα δεδομένα της συσκευής μένουν |
| Demo | `src/config.js` (`DEMO_MODE = true`), `index.html`, `src/app.js` | Γραμμή «Δοκιμαστική έκδοση: οι τιμές είναι ενδεικτικές» πάνω σε κάθε οθόνη. Κρύβεται η «Σύγκριση» τιμών, που δείχνει όνομα καταστήματος και σύνδεσμο. Ο κατάλογος μένει κρυφός (#70) |
| Origins | `supabase/functions/delete-account/handler.ts`, `worker/wrangler.toml` | `https://ergolav.app` δεκτό. Τα `github.io` μένουν προς το παρόν |
| CNAME | `landing/CNAME` | `ergolav.app`. Με deploy από GitHub Actions το GitHub το αγνοεί (μετρά η ρύθμιση του βήματος 6), αλλά μένει ως τεκμήριο |

**Τι ΔΕΝ μεταφέρεται:** τα δεδομένα της συσκευής (προσφορές, στοιχεία, τιμές, συνεδρία) ανήκουν στη διεύθυνση
(`ergolav.github.io`). Στο `ergolav.app` ο τεχνικός ξεκινά με άδεια εφαρμογή και συνδέεται ξανά. Ο συγχρονισμός είναι
κλειστός, άρα οι προσφορές της δοκιμής **δεν** έρχονται μαζί. Για τους 50 δεν αλλάζει τίποτα, γιατί ξεκινούν στο
ergolav.app. Για τους testers: πριν το βήμα 6, ό,τι χρειάζονται το στέλνουν ως PDF.

Επίσης στο ergolav.app, επειδή δεν είναι κοινή διεύθυνση όπως το `*.github.io`, ανοίγει το «Να το θυμάται» για τη
φωτογραφία λογοτύπου (`src/photo.js`, README «κοινόχρηστο domain»).

## Βήματα (Φίλιππος· πρώτα dev, μετά prod)

**0. Πριν το merge, στιγμιότυπα.** Cloudflare → ergolav.app → DNS → Records: screenshot όλης της λίστας. Supabase dev
και prod → Authentication → URL Configuration: screenshot. Χρειάζονται για την επιστροφή.

**1. Merge** (Άγγελος, μετά την έγκριση του ruleset). Το `pages.yml` ανεβάζει το νέο `_site`:
- site: `https://ergolav.github.io/ergolav-lab/`
- εφαρμογή: `https://ergolav.github.io/ergolav-lab/app/`

Από εδώ μέχρι το βήμα 6, οι testers ανοίγουν **μία φορά** την παλιά διεύθυνση, ώστε ο παλιός service worker να
αποσυρθεί. Αν ένα κινητό δεν ανοίξει την εφαρμογή πριν το βήμα 6, μένει στην παλιά έκδοση από την cache. Λύση:
Ρυθμίσεις → Safari / Chrome → διαγραφή δεδομένων του `ergolav.github.io`.

**2. Supabase dev**, Authentication → URL Configuration:
- Redirect URLs: πρόσθεσε `https://ergolav.app/app/**`. Έλεγξε ότι υπάρχει και το `https://ergolav.github.io/ergolav-lab/**`
  με `**` στο τέλος, που καλύπτει και το `/app/`. Αλλιώς πρόσθεσε `https://ergolav.github.io/ergolav-lab/app/**`.
- Site URL: `https://ergolav.app/app/`, ως πρόβα του βήματος 7. Τα email μας έχουν κωδικό και όχι link, άρα το Site
  URL μετρά μόνο ως εφεδρική επιστροφή μετά από Google.
- Edge Function: `npx supabase functions deploy delete-account --project-ref xykffuqjeruljtwpbrdf`.
- Δοκιμή: `npm start` → σύνδεση με Google → επιστρέφει στην εφαρμογή.

**3. Cloudflare Turnstile** (dashboard → Turnstile → widget `ergolav` → Hostname Management): πρόσθεσε
`ergolav.app`. Αλλιώς στο ergolav.app δεν δουλεύουν εγγραφή, σύνδεση με κωδικό και «Ξέχασα τον κωδικό».

**4. Supabase prod**, Edge Function: `npx supabase functions deploy delete-account --project-ref myyecdraxrkkwojppglb`.
Redirect URLs: ό,τι και στο 2. Το Site URL αλλάζει στο βήμα 7.

**5. Cloudflare DNS** (ergolav.app):
1. Τι σερβίρει σήμερα τη ρίζα: Workers & Pages → το project με custom domain `ergolav.app` → Custom domains →
   **Remove**. Το project μένει, για την επιστροφή.
2. Επαλήθευση domain στο GitHub, ώστε να μην μπορεί άλλος λογαριασμός να το «πάρει»: GitHub → ergolav (οργανισμός) →
   Settings → Pages → **Add a domain** → `ergolav.app` → μία εγγραφή TXT `_github-pages-challenge-ergolav` → Verify.
3. Εγγραφές της ρίζας, όλες **DNS only** (γκρι σύννεφο, αλλιώς το GitHub δεν βγάζει πιστοποιητικό HTTPS):

   | Τύπος | Όνομα | Τιμή |
   |---|---|---|
   | A | `@` | `185.199.108.153` |
   | A | `@` | `185.199.109.153` |
   | A | `@` | `185.199.110.153` |
   | A | `@` | `185.199.111.153` |
   | AAAA | `@` | `2606:50c0:8000::153` |
   | AAAA | `@` | `2606:50c0:8001::153` |
   | AAAA | `@` | `2606:50c0:8002::153` |
   | AAAA | `@` | `2606:50c0:8003::153` |
   | CNAME | `www` | `ergolav.github.io` |

4. **Μην αγγίξεις** τις εγγραφές του email (Resend): `resend._domainkey.mail` (TXT), `send.mail` και `rsend.mail` (CNAME),
   `_dmarc` (TXT).

**6. GitHub Pages** (repo → Settings → Pages): Custom domain `ergolav.app` → Save → περίμενε «DNS check successful» →
όταν βγει το πιστοποιητικό (λίγα λεπτά έως 1 ώρα) → **Enforce HTTPS** ✓. Από εδώ το GitHub ανακατευθύνει μόνο του το
`ergolav.github.io/ergolav-lab/…` → `ergolav.app/…`, με την ίδια διαδρομή:
- `…/ergolav-lab/app/` → `ergolav.app/app/` ✓ (και τα εικονίδια που μπήκαν μετά το βήμα 1)
- `…/ergolav-lab/` → `ergolav.app/` (το site). Η συνεδρία του github.io δεν περνά, οπότε δείχνει το site με το κουμπί.

**7. Supabase prod**, URL Configuration: Site URL `https://ergolav.app/app/`. Τα github.io στα Redirect URLs μένουν
προς το παρόν.

**8. Λίστα ελέγχου** (`docs/launch.md`, «Demo launch: λίστα ελέγχου»).

Προαιρετικά, όταν βολέψει:
- Google Cloud → OAuth consent screen: Application home page `https://ergolav.app/`, Privacy policy
  `https://ergolav.app/app/legal/privacy.html`, Terms `https://ergolav.app/app/legal/terms.html`, Authorized domain
  `ergolav.app`. Χρειάζεται για το «Publish app».
- Worker «Άλλαξέ το», αν τρέχει: `cd worker && npx wrangler deploy`, για το νέο `ALLOWED_ORIGIN`.

## Πώς γυρνάμε πίσω

Όλα γυρίζουν με τη σειρά από το τέλος, και κάθε βήμα χωριστά.

**Α. Πρόβλημα με το domain** (HTTPS, DNS, κάτι δεν ανοίγει στο ergolav.app), περίπου 10′:
1. GitHub → Settings → Pages → Custom domain → **Remove**. Το site και η εφαρμογή ξαναγυρίζουν στο
   `ergolav.github.io/ergolav-lab/` και `…/app/`, και δουλεύουν, γιατί όλα τα paths είναι σχετικά.
2. Supabase prod → Site URL: `https://ergolav.github.io/ergolav-lab/app/`.
3. Cloudflare: σβήσε τις εγγραφές του βήματος 5.3 και ξαναπρόσθεσε το custom domain στο project του Workers & Pages.
   Το παλιό site ξαναβγαίνει στο ergolav.app. Έλεγχος με το screenshot του βήματος 0.

Όποιος συνδέθηκε στο ergolav.app συνδέεται ξανά στο github.io, γιατί είναι άλλη διεύθυνση.

**Β. Πρόβλημα στον κώδικα** (site, ανακατεύθυνση, εφαρμογή στο /app):
- Πρώτη επιλογή: διόρθωση με νέο PR. Η δομή δουλεύει ίδια σε github.io και ergolav.app.
- Μόνο το site: αν χρειαστεί, το `landing/index.html` γίνεται μία γραμμή που στέλνει στο `app/`. Η εφαρμογή δεν
  επηρεάζεται.
- Η εφαρμογή χαλασμένη στα κινητά: ο διακόπτης ανάγκης του service worker (`docs/offline.md`, «Απενεργοποίηση»)
  δουλεύει και στο `/app/`.
- Revert όλου του PR **όχι** με το κουμπί του GitHub: τα κινητά με την εφαρμογή στο `/app/` θα έμεναν στην
  παλιά cache, γιατί θα έλειπε το `app/sw.js`. Το revert θέλει έναν φρουρό στο `app/sw.js` (ίδιος με τον
  `landing/sw.js`), και αλλάζει workflow, άρα το κάνει ο Άγγελος.

**Γ. Supabase:** Site URL και Redirect URLs πίσω όπως στο screenshot του βήματος 0. Η `delete-account` με το
`https://ergolav.app` στη λίστα δεν πειράζει τίποτα, οπότε μένει.
