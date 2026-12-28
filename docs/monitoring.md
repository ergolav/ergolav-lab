# Monitoring (στόχος 15)

## 1. Σφάλματα της εφαρμογής: Sentry, χωρίς στοιχεία προσώπων

Το `src/monitor.js` στέλνει στο Sentry τα σφάλματα JavaScript με απλό `fetch`, χωρίς βιβλιοθήκη, **μόνο όταν** υπάρχει
`SENTRY_DSN` στο `src/config.js`. Σήμερα είναι κενό, άρα δεν στέλνεται τίποτα.

**Στη συσκευή, και χωρίς Sentry:** τα 5 τελευταία σφάλματα μένουν στο κινητό (`ergolav.errors`), περασμένα από το ίδιο φίλτρο.
Δεν φεύγουν μόνα τους. Μπαίνουν στο email που ανοίγει το «Γράψε μας» (Λογαριασμός → «Βοήθεια», `src/help.js`), μαζί με την έκδοση και τη
συσκευή, και ο χρήστης τα βλέπει πριν το στείλει. Όταν η εφαρμογή δεν ανοίγει καθόλου, το λέει το `src/no-start.js`: τι να ενημερώσει, ή να
δοκιμάσει ξανά, με το ίδιο email.

**Τι φεύγει στο Sentry:**
- ο τύπος του σφάλματος
- το καθαρισμένο μήνυμα
- τα σημεία του κώδικα (αρχείο:γραμμή, χωρίς query)
- η έκδοση
- έως 10 σφάλματα ανά άνοιγμα

**Τι δεν φεύγει ποτέ:**
- χρήστης, email, IP
- headers, cookies, localStorage
- κείμενο προσφοράς

Το `scrub()` σβήνει από το μήνυμα κείμενα σε εισαγωγικά, ελληνικές λέξεις, ονόματα, email, τηλέφωνα, αριθμούς και
διευθύνσεις. Ότι δεν περνά τίποτα από αυτά το δείχνει το **`test/monitor.test.js`**, με ονόματα, τηλέφωνα και
διευθύνσεις σε ελληνικά και λατινικά.

**Ενεργοποίηση:**
1. sentry.io → λογαριασμός με **EU data region** (Frankfurt) → New Project → Browser JavaScript → «ergolav».
2. Project Settings → **Security & Privacy**: «Data Scrubber» ✓, «Use Default Scrubbers» ✓, «Prevent Storing of IP
   Addresses» ✓. Είναι δεύτερο δίχτυ, πάνω από το δικό μας φίλτρο.
3. Client Keys (DSN) → το DSN (δημόσιο) μου το στέλνεις και ακολουθεί PR:
   - `SENTRY_DSN` στο `src/config.js`
   - το host του, π.χ. `https://o123.ingest.de.sentry.io`, στο `connect-src` του `index.html` και του `_headers`
   - `npm run sw:manifest`

   Το `test/csp.test.js` και το `test/monitor.test.js` αποτυγχάνουν αν λείπει κάτι από αυτά.
4. Alerts → «A new issue is created» → email και στους δύο.
5. Ενημέρωση του Απορρήτου: «τεχνικά σφάλματα, χωρίς στοιχεία σου, στο Sentry (ΕΕ)».

## 2. Uptime κάθε 5′ με ειδοποίηση στο κινητό

Εξωτερική υπηρεσία, ώστε να μην εξαρτάται από εμάς: UptimeRobot ή Better Stack, και τα δύο δωρεάν για 5′. Το δωρεάν πλάνο του Sentry έχει
κι αυτό έναν uptime monitor ([τιμές](https://sentry.io/pricing/)): με τον λογαριασμό της §1 δεν χρειάζεται άλλη υπηρεσία για το πρώτο βήμα.
Έχει όμως μία θέση, άρα ειδοποιείται ένας.
1. Λογαριασμός (κοινός, με τα στοιχεία στο Bitwarden) → New monitor → **HTTP(s)** →
   `https://ergolav.app/app/`, κάθε **5 λεπτά**, keyword `src/app.js`: η ίδια η εφαρμογή, όχι το site στη ρίζα.
2. Δεύτερος monitor: `https://myyecdraxrkkwojppglb.supabase.co/auth/v1/health`. Αν το ζητά, με header
   `apikey: sb_publishable_…` (δημόσιο). Πιάνει πάγωμα ή πτώση της Supabase.
3. Alert contacts: **εφαρμογή στο κινητό** (push) και email, για Φίλιππο **και** Άγγελο.
4. Δοκιμή: Pause/Resume ή «Test notification» → φτάνει στο κινητό και των δύο.

## 3. Workflow τιμών: κόκκινο όταν αποτυγχάνει, με email

- Το workflow **ήδη** βγαίνει κόκκινο όταν αποτύχει η ενημέρωση (π.χ. το 21000 της 25/11).
- **Email:** ο καθένας στο GitHub → Settings → **Notifications** → **Actions** → ✓ Email, ✓ «Only notify for failed workflows».
  Για scheduled workflows, το GitHub στέλνει σε όποιον άλλαξε τελευταίος το cron του workflow. Αν δεν φτάνει
  σε κάποιον από τους δύο, ο Άγγελος προσθέτει ειδοποίηση μέσα στο workflow. Θέλει αλλαγή στο `.github/workflows/`, που
  κάνει ο ίδιος.
- Ο uptime monitor της §2 **δεν** πιάνει αποτυχίες του workflow, γι' αυτό χρειάζονται και τα email.

## 4. Συγχρονισμός: τι πρέπει να ειδοποιεί (πριν ανοίξει για όλους)

Ο συγχρονισμός αποτυγχάνει **σιωπηλά** για τον τεχνικό (η εφαρμογή δουλεύει τοπικά και ξαναδοκιμάζει), οπότε το πρόβλημα
το μαθαίνουμε μόνο από εδώ. Χωρίς σήμα **δεν** είναι αποτυχία και δεν στέλνεται τίποτα.

| # | Τι | Πώς φτάνει | Ειδοποίηση | Τι σημαίνει / πρώτη κίνηση |
|---|---|---|---|---|
| 1 | `SyncError` από την εφαρμογή | `src/app.js` στέλνει στο Sentry ένα event όταν ένας γύρος αποτύχει **με** σύνδεση: μόνο το κομμάτι (`quotes`, `settings`) και τον κωδικό (π.χ. `PGRST205`, `42501`, `timeout`). Μία φορά ανά κομμάτι σε κάθε άνοιγμα, ποτέ δεδομένα | Sentry → Alerts → «Issue» → `error.type:SyncError` → **πάνω από 5 events σε 1 ώρα** → email Φίλιππο και Άγγελο. Και «A new issue is created» (§1) | `PGRST205`: λείπει πίνακας (migration δεν έτρεξε στο prod). `42501`: RLS/δικαιώματα. `PGRST301`/`401`: λήξη συνεδριών. `timeout`: αργή βάση → Reports → Database |
| 2 | Η Supabase δεν απαντά | Uptime monitor του §2 στο `/auth/v1/health` | Ήδη στο κινητό των δύο (§2) | Status της Supabase· τίποτα δεν χάνεται, οι αλλαγές περιμένουν στις συσκευές |
| 3 | Σφάλματα 5xx στο REST | Supabase → Reports → API → «Error rate»· Log Explorer: `edge_logs` με `request.path` σε `/rest/v1/quotes` ή `/rest/v1/user_settings` και `response.status_code >= 500` | Free: χωρίς αυτόματη ειδοποίηση· **κάθε πρωί** την πρώτη εβδομάδα μετά το άνοιγμα, μετά κάθε Δευτέρα | Ίδια με το 1 |
| 4 | Χώρος της βάσης | `select pg_size_pretty(pg_database_size(current_database()))` (όριο Free 500 MB) και η ειδοποίηση χρήσης της Supabase | Email της Supabase στο 80%· εμείς **στα 400 MB** | Μεγάλα `data`: `select user_id, count(*), sum(pg_column_size(data)) from quotes group by 1 order by 3 desc limit 10` |
| 5 | Ο συγχρονισμός «κόλλησε» για όλους | SQL Editor: `select max(synced_at) from public.quotes union all select max(synced_at) from public.user_settings` | Μέρα εργασίας χωρίς καμία νέα γραμμή ενώ υπάρχουν ενεργοί χρήστες → έλεγχος | Αν το 1 είναι ήσυχο: πρόβλημα στην έκδοση (π.χ. σημαία) → `docs/security/incident.md` |
| 6 | Αποτυχία διαγραφής λογαριασμού | Logs της Edge Function `delete-account`: `quotes_failed`, `user_settings_failed`, `tech_prices_failed` | Supabase → Edge Functions → delete-account → Logs, κάθε Δευτέρα | Ο λογαριασμός **δεν** σβήστηκε (500): ξανά μετά τη διόρθωση |

**Ενεργοποίηση (Φίλιππος):** μετά το DSN του §1, ο κανόνας του #1 στο Sentry· οι αναζητήσεις #3 και #5 αποθηκευμένες στο
SQL Editor / Log Explorer του prod με όνομα «ergolav sync». **Έλεγχος:** στο dev, έκδοση δοκιμής με
`QUOTES_SYNC_ENABLED = true` **πριν** τρέξει η migration 12 → κάθε άνοιγμα δίνει `SyncError settings PGRST205` → email
μέσα σε 5′.

> **Έλεγχος:** _— (ημερομηνία: Sentry test event ✓, uptime ειδοποίηση στο κινητό ✓/✓, email αποτυχίας workflow ✓/✓, SyncError ✓)_
