# Migrations: dev και prod

Δύο projects στη Supabase, και τα δύο στη Φρανκφούρτη (EU):

| Περιβάλλον | Project | Για τι |
|---|---|---|
| **prod** | `myyecdraxrkkwojppglb` | Η εφαρμογή στο `ergolav.github.io/ergolav-lab/`, πραγματικοί χρήστες |
| **dev** | `ergolav-dev` (`xykffuqjeruljtwpbrdf`) | Δοκιμές: κάθε migration, κάθε αλλαγή κλειδιών ή ρυθμίσεων |

## Κανόνας: πρώτα dev, μετά prod

Από 27/11/2026 κάθε αλλαγή στη βάση ακολουθεί αυτή τη σειρά:

1. Νέο αρχείο στο `supabase/migrations/` (ξανατρέξιμο: `if not exists`, `create or replace`, `drop policy if exists`).
2. Νέα γραμμή στον πίνακα παρακάτω και στο `supabase/tests/migration-status.sql`. Το `npm test`
   (`test/migrations-table.test.js`) αποτυγχάνει αν λείπει κάποια από τις δύο.
3. Τοπικά, αν υπάρχει PostgreSQL: `bash supabase/tests/run-local.sh` → όλα τα `… OK` και στο τέλος `MIGRATIONS OK`.
4. **dev:** SQL Editor → η migration → Run. Μετά τα tests της στο ίδιο SQL Editor (`supabase/tests/*-rls.sql`), που
   πρέπει να δώσουν `… OK`, και το `migration-status.sql`. Στη στήλη **dev** μπαίνει ✓.
5. Review του PR και merge.
6. **prod**, μόνο με «ναι» του Άγγελου: τα ίδια βήματα με το 4. Στη στήλη **prod** μπαίνει ✓, με νέο PR για τον πίνακα.

Οι ρυθμίσεις του dashboard (Auth, SMTP, Rate Limits, κλειδιά, Edge Functions) αλλάζουν κι αυτές πρώτα στο dev.

## Πίνακας

✓ = εφαρμόστηκε, ✗ = δεν εφαρμόστηκε, ? = δεν έχει ελεγχθεί. Η αλήθεια βγαίνει από το `supabase/tests/migration-status.sql`
(μόνο ανάγνωση), που τρέχει σε κάθε project.

| # | Migration | Τι κάνει | Tests | dev | prod | Σημείωση |
|---|---|---|---|---|---|---|
| 1 | `20261116000000_auth_profiles` | Στοιχεία επιχείρησης (`profiles`), bucket λογότυπου | `rls.sql` | ✓ | ✓ | Η σύνδεση και τα στοιχεία δουλεύουν στην παραγωγή |
| 2 | `20261117000000_has_password` | `has_password()` για λογαριασμούς Google | `rls.sql` | ✓ | ✓ | |
| 3 | `20261118000000_allaxe_bot` | Κανόνες/βιβλιοθήκη «Άλλαξέ το», είδη που λείπουν, μετρήσεις | `rls.sql` | ✓ | ✓ | Στις 18/11 δεν είχε τρέξει |
| 4 | `20261119000000_bot_metrics_strict` | Αυστηρό σχήμα για τις ανώνυμες μετρήσεις | `rls.sql` | ✓ | ✓ | Μετά την 3 |
| 5 | `20261120000000_price_monitoring` | Προμηθευτές, προσφορές, ιστορικό τιμών, `user_products` | `price-rls.sql` | ✓ | ✓ | Το workflow τιμών γράφει στο `supplier_offers` |
| 6 | `20261121000000_price_service_role_grants` | Δικαιώματα της εβδομαδιαίας ενημέρωσης | `price-rls.sql` | ✓ | ✓ | Χωρίς αυτήν το workflow σταματούσε πριν το `supplier_offers` |
| 7 | `20261123000000_quotes` | Προσφορές στον λογαριασμό (συγχρονισμός, PR #27) | `quotes-rls.sql` | ✓ | ✓ | Εφαρμόστηκε 27/11: QUOTES RLS OK σε dev και prod |
| 8 | `20261125000000_tech_prices` | «Τιμές από τεχνικούς» | `tech-prices-rls.sql` | ✓ | ✗ | Θέλει το `tech_price_pepper` στο Vault πριν· το flag μένει κλειστό |
| 9 | `20261126000000_product_catalog_prices` | Επαληθευμένες τιμές καταλόγου ανά προμηθευτή | `product-catalog-prices-rls.sql` | ✓ | ✓ | PR #40–#43 |
| 10 | `20261127000000_product_catalog_prices_report_read` | Ανάγνωση των προηγούμενων τιμών από την εβδομαδιαία εργασία | `product-catalog-prices-rls.sql` | ✓ | ✓ | Μετά την 9 |
| 11 | `20261201000000_definer_grants` | SECURITY DEFINER: `handle_new_user` χωρίς εκτέλεση από το API· `has_password`, `bump_missing_item` μόνο authenticated· σχόλια στους πίνακες μόνο για service_role | `definer-grants.sql` | ✓ | ✓ | Security Advisor 1/12. Dev και prod 1/12: DEFINER GRANTS OK· έφυγαν οι 2 προειδοποιήσεις του `handle_new_user`, μένουν μόνο «authenticated can execute» για `has_password` και `bump_missing_item` (σκόπιμα) |
| 12 | `20261203000000_user_settings` | Ρυθμίσεις και μνήμη του τεχνίτη στον λογαριασμό (ΦΠΑ, μνήμη τιμών, εκδοχές αναλύσεων, κανόνες ύφους, ανάλυση ανά προσφορά) | `settings-rls.sql` | ✓ | ✓ | Συγχρονισμός σε όλες τις συσκευές (`docs/sync-audit.md`). Dev 24/12, prod 25/12: SETTINGS RLS OK. Αναίρεση: `supabase/rollback/20261203000000_user_settings.sql` |
| 13 | `20261218000000_clients` | Καρτέλα πελάτη: πίνακας `clients` (μόνο του τεχνικού, RLS), `quotes.client_id` χωρίς σύνδεση με πελάτη άλλου, καθάρισμα σβησμένων σε 30 μέρες | `clients-rls.sql` | ✓ | ✓ | `CLIENTS_ENABLED` μένει false. Ο συγχρονισμός πελατών θέλει και `QUOTES_SYNC_ENABLED`. Dev 24/12, prod 25/12: CLIENTS RLS OK. Αναίρεση: `supabase/rollback/20261218000000_clients.sql` |
| 14 | `20261218000001_quote_signatures` | Υπογραφή πελάτη: στήλες `signature_png`, `signed_name`, `signed_at`, `signed_hash` στο `quotes` (ίδιο RLS: μόνο ο τεχνικός), όλα μαζί ή κανένα, μόνο PNG ≤ 40.000 χαρακτήρες, καμία σε σβησμένη | `signatures-rls.sql` | ✓ | ✓ | `SIGNATURE_ENABLED` μένει false. Ο συγχρονισμός της υπογραφής θέλει και `QUOTES_SYNC_ENABLED`. Dev 24/12, prod 25/12: SIGNATURES RLS OK. Αναίρεση: `supabase/rollback/20261218000001_quote_signatures.sql` |
| 15 | `20261218000002_market_prices` | «Τι χρεώνουν οι άλλοι»: `market_price_prefs` (μόνο του τεχνικού, RLS) και `market_price_ranges()` (SECURITY DEFINER, μόνο εύρος με ≥ 5 τεχνικούς) | `market-prices.sql` | ✓ | ✗ | `MARKET_PRICES_ENABLED` μένει false μέχρι νομικό έλεγχο και «ναι» του Άγγελου. Θέλει `QUOTES_SYNC_ENABLED`. Dev 24/12: MARKET PRICES OK. Αναίρεση: `supabase/rollback/20261218000002_market_prices.sql` |
| 16 | `20261219000000_client_locations` | Τοποθεσίες πελατών: `client_locations` (μόνο του τεχνικού και σε δικό του πελάτη, RLS), `quotes.location_id`, οι υπάρχουσες διευθύνσεις → τοποθεσίες «χωρίς θέση»· `geocode_cache`/`geocode_usage` μόνο για την Edge Function | `locations-rls.sql` | ✓ | ✓ | **Θέλει πρώτα τη 13** (`clients`): μόνη της σταματά με `relation "public.clients" does not exist`. Σε νέο project: 13 → 16, κάθε αρχείο ολόκληρο. `LOCATIONS_ENABLED` μόνο στο /max/. Η Edge Function `geocode` και το secret `GEOAPIFY_API_KEY` δεν χρησιμοποιούνται από τις 30/12/2026. Dev 24/12, prod 25/12: LOCATIONS RLS OK. Αναίρεση: `supabase/rollback/20261219000000_client_locations.sql` |
| 17 | `20261223000000_job_requests` | Αιτήματα πελατών προς τεχνικούς: `job_requests`, `job_request_contacts` (όνομα και τηλέφωνο: μόνο ο πελάτης και ο τεχνικός που διάλεξε), `job_replies`, `job_quotes`, `job_testers` (ποιοι συμμετέχουν στη δοκιμή). Αλλαγές μόνο από συναρτήσεις | `job-requests-rls.sql` | ✓ | ✓ | Dev και prod 23/12: JOB REQUESTS RLS OK. `REQUESTS_ENABLED` μόνο για την ομάδα στο `/max/?preview=play`. Δεν εξαρτάται από τις 12–16. Το test τρέχει μόνο πριν μπουν αιτήματα. Αναίρεση: `supabase/rollback/20261223000000_job_requests.sql` |
| 18 | `20261224000000_job_photos` | Φωτογραφίες στα αιτήματα: `job_request_photos` (έως 4, ≤ 300 KB, μόνο JPEG χωρίς Exif). Ανοιχτό αίτημα: όποιος το βλέπει. Μετά την επιλογή: μόνο ο πελάτης και ο τεχνικός που διάλεξε. Σβήνονται με το κλείσιμο ή τη λήξη | `job-photos-rls.sql` | ✓ | ✓ | Μετά την 17. Dev και prod: JOB PHOTOS RLS OK. `REQUEST_PHOTOS_ENABLED` μόνο για την ομάδα. Αναίρεση: `supabase/rollback/20261224000000_job_photos.sql` |
| 19 | `20261225000000_job_push` | Ειδοποιήσεις στο κινητό για νέα αιτήματα: `job_push_devices` (ποιες συσκευές είπαν «ναι» και για ποιες ειδικότητες), `job_push_log` (ποιο αίτημα έφυγε, για να μη χτυπήσει δεύτερη φορά). Τους δύο πίνακες τους διαβάζει μόνο η Edge Function `job-push` | `job-push-rls.sql` | ✓ | ✓ | Μετά την 18. Δεν εξαρτάται από τις 12–16. Dev 24/12 και prod 25/12: JOB PUSH RLS OK. Τα βήματα με τη σειρά: `docs/push.md`. `REQUEST_PUSH_ENABLED` μόνο για την ομάδα. Αναίρεση: `supabase/rollback/20261225000000_job_push.sql` |
| 20 | `20261226000000_job_notes` | Προσωπικές ειδοποιήσεις: στον πελάτη για κάθε απάντηση και για την προσφορά, στον τεχνικό όταν τον διαλέξει πελάτης. Μία στήλη στο `job_push_devices` (`mine`: τις θέλει αυτή η συσκευή;) και ο πίνακας `job_notes` (ποια έφυγε, για να μη χτυπήσει δεύτερη φορά), που τον βλέπει μόνο η Edge Function `job-push` | `job-notes-rls.sql` | ✓ | ✓ | Μετά την 19. Μόνο προσθέτει: ό,τι ήταν ανοιχτό δουλεύει όπως πριν. Dev και prod 25/12: JOB NOTES RLS OK. Μετά από αυτήν ξανά deploy η `job-push`, και τελευταίο το `REQUEST_UPDATES_ENABLED`, μόνο για την ομάδα. Τα βήματα με τη σειρά: `docs/push.md`. Αναίρεση: `supabase/rollback/20261226000000_job_notes.sql` |
| 21 | `20261227000000_job_note_won` | Μία προσωπική ειδοποίηση ακόμα: στον τεχνικό, όταν ο πελάτης αποδεχτεί την προσφορά του. Το `job_notes.kind` δέχεται και `won`, και το `job_note_take` ξαναγράφεται ίδιο, με ένα κομμάτι παραπάνω. Κανένα δεδομένο δεν αλλάζει | `job-note-won-rls.sql` | ✓ | ✓ | Μετά την 20. Dev 26/12 και prod 27/12: JOB NOTE WON RLS OK. Μετά από αυτήν ξανά deploy η `job-push`. Δεν έχει δικό της διακόπτη. Αν ξανατρέξει η 20, ξανατρέχει και αυτή. Τα βήματα: `docs/push.md`. Αναίρεση: `supabase/rollback/20261227000000_job_note_won.sql` |
| 22 | `20261228000000_job_safety` | Αναφορά και αποκλεισμός χρήστη στα αιτήματα: `job_reports` (μόνο ο διαχειριστής, `docs/moderation.md`) `job_blocks` και `job_replies_cut` (απαντήσεις που έσβησε αποκλεισμός). Ένα ανοιχτό αίτημα, οι φωτογραφίες και η ειδοποίησή του δεν φτάνουν πια σε όποιον χωρίζει αποκλεισμός. Κανένα αίτημα δεν αλλάζει | `job-safety-rls.sql` | ✓ | ✓ | Μετά την 21. Dev και prod 28/12 (παρακάτω). Αν κάποτε ξανατρέξει η 17 ή η 19, ξανατρέχει και αυτή. `REQUEST_SAFETY_ENABLED`: ανοιχτό μόνο για την ομάδα (`MAX_FLAGS`) |
| 23 | `20261228000001_private_price_sources` | Καταστήματα, προϊόντα και σύνδεσμοι (`supplier_offers`, `suppliers`, `product_catalog_prices`) δεν διαβάζονται πια από λογαριασμούς χρηστών. Η μέση τιμή μόνο από 3 καταστήματα και πάνω. Κανένα δεδομένο δεν σβήνεται | `private-price-sources-rls.sql` | ✓ | ✓ | Μετά την 10. Dev και prod 28/12 (παρακάτω). Αν ξανατρέξει η 5 ή η 9, ξανατρέχει και αυτή. Η εφαρμογή δεν χρειάζεται αλλαγή |
| 24 | `20261229000000_job_trades` | Ανοιχτά αιτήματα, φωτογραφίες και ειδοποιήσεις τους μόνο σε τεχνικούς που ενέκρινε ο διαχειριστής για την ειδικότητα: στήλη `job_testers.trades`. Νέα γραμμή = μόνο πελάτης. Όσοι ήταν ήδη στη λίστα (η ομάδα) μένουν με όλες (`{*}`). Κανένα αίτημα δεν αλλάζει | `job-trades-rls.sql` | ✓ | ✓ | Μετά την 22. Dev και prod 29/12 (παρακάτω). **Πριν μπει οποιοσδήποτε εκτός ομάδας στο `job_testers`.** Αν ξανατρέξει η 17, η 18, η 19 ή η 22, ξανατρέχει και αυτή. Αναίρεση: `supabase/rollback/20261229000000_job_trades.sql` |
| 25 | `20261230000000_legal_acceptances` | Ποιος δέχτηκε τους όρους της δοκιμής, πότε και ποια έκδοση: πίνακας `legal_acceptances`. Χρήστη και ώρα τα βάζει η βάση. Τίποτα δεν αλλάζει ή σβήνεται από την εφαρμογή. Κανένα υπάρχον δεδομένο δεν αλλάζει | `legal-acceptances-rls.sql` | ✓ | ✓ | Dev και prod 30/12, τα έτρεξε ο nikos. Στο dev έτρεξε και το test, OK. Χωρίς αυτήν η εφαρμογή δουλεύει, και στέλνει την αποδοχή στο επόμενο άνοιγμα. Αναίρεση: `supabase/rollback/20261230000000_legal_acceptances.sql` |
| 26 | `20261231000000_trial_join` | «Ψάχνω τεχνικό» για όσους έχουν πρόσκληση: η `job_join()` τους βάζει στο `job_testers` μόνο ως πελάτες, αν ο κωδικός ισχύει και δέχτηκαν τους όρους της 31/12. Πίνακες `job_invites` (αποτυπώματα προσκλήσεων) και `job_joined` (ποιοι μπήκαν έτσι, ώστε όποιον βγάζει ο διαχειριστής να μην ξαναμπαίνει). Κανένας κανόνας ανάγνωσης δεν αλλάζει | `trial-join-rls.sql` | ✓ | ✓ | `TRIAL_REQUESTS_ENABLED`. Dev και prod 2/1/2027 (παρακάτω). Θέλει την 24 και την 25. Χωρίς αυτήν το αίτημα δεν στέλνεται, και το λέει. Αναίρεση: `supabase/rollback/20261231000000_trial_join.sql` |

## Έλεγχος 2/1/2027 (dev και prod)

Η 26 («Ψάχνω τεχνικό» για όσους έχουν πρόσκληση), πρώτα στο dev και μετά στο prod. Πηγή SQL: commit `3ea3bb9`. Και στις δύο βάσεις:
`Success. No rows returned`, `TRIAL JOIN RLS OK`, `DEFINER GRANTS OK`. **dev: 26 true** (όλες), **prod: 24 true** (πριν: 23). Στο prod λείπουν η 8 και η 15.

- Πριν: πρόβα σε τοπική βάση με όλες τις migrations, μαζί με την αναίρεση. **Δεν πάρθηκε νέο αντίγραφο ασφαλείας**: η 26 μόνο προσθέτει, και η
  αναίρεσή της γυρίζει τη βάση όπως ήταν.
- Προστέθηκαν μόνο η `job_join()`, το `job_invites` (οι δύο προσκλήσεις) και το `job_joined` (άδειο). Η συνάρτηση βγήκε ίδια με της πρόβας. Ίδια πριν
  και μετά, και στις δύο βάσεις: οι άλλες συναρτήσεις και τα δικαιώματά τους, οι στήλες, οι περιορισμοί, τα policies, τα triggers και το πλήθος των
  γραμμών σε κάθε πίνακα. Το test δεν άφησε τίποτα πίσω.
- Στο test το SQL Editor προειδοποιεί για «destructive operations»: σβήνει μόνο τον λογαριασμό που έφτιαξε το ίδιο, και στο τέλος τα ακυρώνει όλα.
- Από έξω, χωρίς σύνδεση (prod): `permission denied` στη συνάρτηση και στους δύο πίνακες. Πριν: `Could not find`.
- Από το merge του #180 (30/12) ως εδώ, το «Ψάχνω τεχνικό» ήταν ανοιχτό στην εφαρμογή χωρίς αυτήν: αίτημα με πρόσκληση δεν μπορούσε να σταλεί.
- Το `migration-status.sql` και το `definer-grants.sql` είχαν μείνει χωρίς να τρέξουν μετά τις 22, 23 και 24. Έτρεξαν τώρα: σωστές και αυτές, και η 25.
- Δεν έγινε: αίτημα από αληθινό κινητό με πρόσκληση.
- Αναίρεση, αν χρειαστεί: `supabase/rollback/20261231000000_trial_join.sql`. Δεν έτρεξε.

## Έλεγχος 29/12/2026 (dev και prod)

Η 24 (αιτήματα μόνο σε εγκεκριμένους τεχνικούς). Την έτρεξε η ομάδα από το SQL Editor, πρώτα στο dev και μετά στο prod, από τα αρχεία του `lab` μετά
το #163. Και στις δύο βάσεις: `Success. No rows returned` και `JOB TRADES RLS OK`, όπως τα έστειλε όποιος τα έτρεξε.

- Πριν: πρόβα σε τοπική βάση με όλες τις migrations, μαζί με την αναίρεση.
- Στο prod ήταν 5 λογαριασμοί στο `job_testers`. Όλοι κράτησαν όλες τις ειδικότητες (`{*}`). Αν κάποιος δεν είναι της ομάδας, του παίρνεις την έγκριση
  (`docs/moderation.md`).
- Δεν έγινε: νέο αντίγραφο ασφαλείας δεν αναφέρθηκε, και το `migration-status.sql` και το `definer-grants.sql` δεν έτρεξαν μετά την 24.
- Αναίρεση, αν χρειαστεί: `supabase/rollback/20261229000000_job_trades.sql`. Δεν έτρεξε.

## Έλεγχος 28/12/2026 (dev και prod)

Οι 22 (αναφορά και αποκλεισμός) και 23 (τα καταστήματα δεν διαβάζονται από χρήστες). Τις έτρεξε ο Άγγελος από το SQL Editor, πρώτα στο dev και μετά στο prod.
Πηγή SQL: commit `5ca85e0`, `supabase/run/22-23-1.sql` και `22-23-2.sql`. Και στις δύο βάσεις: `ΜΠΗΚΑΝ 22 ΚΑΙ 23`, `ΟΛΑ ΕΝΤΑΞΕΙ 22 ΚΑΙ 23`.

- Πριν: πρόβα σε τοπική βάση με όλες τις migrations, μαζί με τις αναιρέσεις. Αντίγραφο του prod υπήρχε από την ίδια μέρα (`docs/backup.md`).
- Δεν έγινε: το `migration-status.sql` και το `definer-grants.sql` δεν έτρεξαν στις δύο βάσεις μετά τις 22 και 23.
- Αναίρεση, αν χρειαστεί: τα δύο αρχεία στο `supabase/rollback/`, πρώτα της 23. Δεν έτρεξαν.

## Έλεγχος 27/12/2026 (prod)

Η 21 (ο πελάτης αποδέχτηκε την προσφορά). Πηγή SQL: commit `782951f`, τα ίδια αρχεία που έτρεξαν και στο dev. `JOB NOTE WON RLS OK`,
`JOB NOTES RLS OK`, `JOB PUSH RLS OK`, `DEFINER GRANTS OK`, **prod: 19 true** (πριν: 18). Λείπουν η 8 και η 15.

- Πριν: πρόβα σε τοπική βάση με τις ίδιες 18 migrations, μαζί με την αναίρεση. **Δεν πάρθηκε νέο αντίγραφο ασφαλείας**, με απόφαση της ομάδας:
  η 21 δεν αλλάζει κανένα δεδομένο, και η αναίρεσή της γυρίζει ακριβώς στη μορφή που είχε το prod.
- Άλλαξαν μόνο το `job_note_take` και το `job_notes_kind_check`, και βγήκαν ίδια με του dev. Ίδια πριν και μετά: οι άλλες συναρτήσεις και τα
  δικαιώματά τους, οι άλλοι περιορισμοί, τα policies, τα triggers και οι πίνακες. Τα tests δεν άφησαν τίποτα πίσω.
- Μαζί ανέβηκε η `job-push` (`docs/push.md`, «Ενεργοποίηση της αποδοχής», βήματα 1–4). Τα αρχεία της στο dashboard είναι ίδια με του repo, και
  στα Logs ξεκινά κανονικά.
- Από έξω, χωρίς σύνδεση: `permission denied` στο `job_note_take` και στο `job_notes`, `not_signed_in` από τη `job-push`.
- Δεν έγινε: αληθινή αποστολή. Γίνεται στο βήμα 5, σε αληθινά κινητά.
- Αναίρεση, αν χρειαστεί: `supabase/rollback/20261227000000_job_note_won.sql`. Δεν έτρεξε.

## Έλεγχος 26/12/2026 (dev)

Η 21 (ο πελάτης αποδέχτηκε την προσφορά). Πηγή SQL: commit `782951f`. `JOB NOTE WON RLS OK`, `JOB NOTES RLS OK`, `JOB PUSH RLS OK`,
`DEFINER GRANTS OK`, **dev: 21 true** (πριν: 20). Το prod δεν άλλαξε.

- Πριν: πρόβα σε τοπική βάση, μαζί με την αναίρεση. Μετά έγινε και η πρόβα για το prod, με τις 18 migrations που έχει.
- Άλλαξαν μόνο το `job_note_take` και το `job_notes_kind_check`, και βγήκαν ίδια με της πρόβας. Ίδια πριν και μετά: οι άλλες συναρτήσεις και
  τα δικαιώματά τους, οι άλλοι περιορισμοί, τα policies, τα triggers, οι πίνακες και το πλήθος των γραμμών τους.
- Μαζί ανέβηκε η `job-push` (`docs/push.md`, «Ενεργοποίηση της αποδοχής», βήματα 1–4). Τα αρχεία της στο dashboard είναι ίδια με του repo, και
  στα Logs ξεκινά κανονικά. Χωρίς σύνδεση απαντά 401.
- Δεν έγινε: κλήση από συνδεδεμένο χρήστη και αληθινή αποστολή. Γίνονται στο βήμα 5, σε αληθινά κινητά.

## Έλεγχος 25/12/2026 (dev)

Η 20 (προσωπικές ειδοποιήσεις). Πηγή SQL: commit `b5a7c76`. `JOB NOTES RLS OK`, `JOB PUSH RLS OK`, `DEFINER GRANTS OK`,
**dev: 20 true** (πριν: 19). Το prod δεν άλλαξε.

- Πριν: πρόβα σε τοπική βάση, μία με τις migrations του dev και μία με του prod, μαζί με την αναίρεση. Έδειξε ότι σε project που δίνει μόνο
  του δικαιώματα στο `service_role` το test θα αποτύγχανε. Η migration διορθώθηκε πριν τρέξει οπουδήποτε, και το `run-local.sh` το ελέγχει πια.
- Πριν και μετά ίδια: χρήστες, αιτήματα, απαντήσεις, προσφορές, συσκευές, οι παλιές συναρτήσεις και τα policies.
- Μαζί ανέβηκε η `job-push` (`docs/push.md`, «Ενεργοποίηση των προσωπικών», βήματα 1–4). Τα αρχεία της στο dashboard είναι ίδια με του repo.
- Από έξω, χωρίς σύνδεση: `permission denied` στον νέο πίνακα και στις 3 νέες συναρτήσεις, `not_signed_in` από τη `job-push`.
- Δεν έγινε: κλήση από συνδεδεμένο χρήστη και αληθινή αποστολή. Γίνονται στο βήμα 6, σε αληθινά κινητά.

## Έλεγχος 25/12/2026 (prod)

### Η 19 (ειδοποιήσεις)

Πηγή SQL: commit `d619890`. `JOB PUSH RLS OK`, `DEFINER GRANTS OK`, **prod: 13 true** (πριν: 12).

- Πριν: η ομάδα επιβεβαίωσε το αντίγραφο ασφαλείας, και έγινε πρόβα σε τοπική βάση με τις ίδιες 12 migrations.
- Πριν και μετά ίδια: πλήθος χρηστών, αιτημάτων και απαντήσεων, οι παλιές συναρτήσεις, οι παλιοί πίνακες και τα policies.
- Μαζί μπήκαν το `PUSH_KEY` και οι functions `job-push` και `delete-account` (`docs/push.md`, βήματα 1–5). Η `delete-account` ήταν της 7/12.

### Οι 12, 13, 14 και 16 (ρυθμίσεις, πελάτες, υπογραφές, τοποθεσίες)

Πηγή SQL: commit `c6352ad`, μία τη φορά, καθεμία με το test της: `SETTINGS RLS OK`, `CLIENTS RLS OK`, `SIGNATURES RLS OK`,
`LOCATIONS RLS OK`. Στο τέλος `DEFINER GRANTS OK` και **prod: 17 true**. Λείπουν η 8 (`tech_prices`) και η 15
(`market_prices`, περιμένει τον νομικό έλεγχο).

- Πριν: πρόβα σε τοπική βάση με τις ίδιες 13 migrations, μαζί με την αναίρεση. Οι νυχτερινές εργασίες με απομίμηση του `pg_cron`.
- Πριν και μετά ίδια: ό,τι υπήρχε ήδη (πίνακες, συναρτήσεις, policies, triggers, checks, indexes) και το πλήθος χρηστών,
  προσφορών, αιτημάτων και απαντήσεων.
- Για τους χρήστες δεν αλλάζει τίποτα: το `QUOTES_SYNC_ENABLED` μένει **false** και στο `/app/` και στο `/max/`, οπότε η
  εφαρμογή δεν γράφει στους νέους πίνακες. Είναι άδειοι.
- Από έξω, χωρίς σύνδεση: `permission denied` στους 5 νέους πίνακες, στις νέες στήλες του `quotes` και στις 5 νέες συναρτήσεις.
- Το `pg_cron` καθαρίζει πλέον κάθε νύχτα και τα `ergolav-purge-deleted-clients` (03:27 UTC), `ergolav-purge-deleted-locations`
  (03:33) και `ergolav-purge-geocode-cache` (03:41). Τα δύο παλιά έμειναν ίδια: `ergolav-purge-deleted-quotes` (03:23) και
  `ergolav-purge-job-requests` (03:47).
- Δεν έγιναν τότε: η Edge Function `geocode` και το `GEOAPIFY_API_KEY`. Μπήκαν στο prod στις 29/12/2026 (`docs/geocode-activation.md`).
- Αναίρεση, αν χρειαστεί: 16 → 14 → 13 → 12. Στο prod δεν έτρεξε.

### Η 20 (προσωπικές ειδοποιήσεις)

Πηγή SQL: commit `a699d3d`, τα ίδια αρχεία που έτρεξαν και στο dev. `JOB NOTES RLS OK`, `JOB PUSH RLS OK`, `DEFINER GRANTS OK`,
**prod: 18 true** (πριν: 17). Λείπουν η 8 και η 15.

- Πριν: η ομάδα επιβεβαίωσε το αντίγραφο ασφαλείας, και έγινε πρόβα σε τοπική βάση με τις ίδιες 17 migrations, μαζί με την αναίρεση.
- Πριν και μετά ίδια: χρήστες, στοιχεία επιχείρησης, αιτήματα, απαντήσεις, προσφορές, συσκευές, οι παλιές συναρτήσεις και τα policies.
  Τα tests δεν άφησαν τίποτα πίσω.
- Μαζί ανέβηκε η `job-push` (`docs/push.md`, «Ενεργοποίηση των προσωπικών», βήματα 1–4). Τα αρχεία της στο dashboard είναι ίδια με του repo.
- Από έξω, χωρίς σύνδεση: `permission denied` στον νέο πίνακα, στη νέα στήλη και στις 3 νέες συναρτήσεις, `not_signed_in` από τη `job-push`.
- Δεν έγινε: αληθινή προσωπική ειδοποίηση. Γίνεται στο βήμα 6, σε αληθινά κινητά.
- Αναίρεση, αν χρειαστεί: πρώτα κλείνει το `REQUEST_UPDATES_ENABLED`, μετά `supabase/rollback/20261226000000_job_notes.sql`. Δεν έτρεξε.

## Έλεγχος 24/12/2026 (dev)

Πηγή SQL: commit `9316d64`. Στο dev εφαρμόστηκαν οι 12–16, καθεμία με το test της, και μετά `DEFINER GRANTS OK`.
Το `migration-status.sql` έδωσε **dev: 18 true**. Το prod δεν άλλαξε εκείνη τη μέρα.

- Το `locations-rls.sql` είχε εντολές μόνο για το `psql` (`\set`, `\ir`) και δεν έτρεχε στο SQL Editor. Στο dev έτρεξε με τη
  migration γραμμένη μέσα του. Τώρα το αρχείο τρέχει όπως είναι και στα δύο.
- Αναίρεση των 12–16: με την αντίστροφη σειρά (16 → 12). Σβήνει και τα δεδομένα τους, γι' αυτό πρώτα κλείνει το αντίστοιχο flag.
  Στο dev δεν έτρεξε.
- Το ίδιο βράδυ και η 19, από το commit `d619890`: `JOB PUSH RLS OK`, `DEFINER GRANTS OK`, **dev: 19 true**. Μαζί μπήκαν το `PUSH_KEY` και
  οι functions `job-push` και `delete-account` (`docs/push.md`, βήματα 1–5). Η `delete-account` του dev ήταν ακόμα της 7/12.

## Έλεγχος 27/11/2026

Πηγή SQL: commit `7ce11525e44eef3ddf99d77dc19ea21b238207cd`. Το `migration-status.sql` έδωσε
**dev: 10 true**, **prod: 9 true, tech_prices false**. Ο έλεγχος αφορά τα κύρια αντικείμενα που περιγράφει το script,
όχι πλήρη σύγκριση κάθε ορισμού της βάσης.

- Dev: εφαρμόστηκαν διαδοχικά και οι 10 migrations. Πέρασαν `RLS OK`, `PRICE RLS OK`, `QUOTES RLS OK`,
  `TECH PRICES RLS OK` και `product_catalog_prices: ok`. Το test του Vault χρησιμοποιεί πλέον `vault.create_secret()`.
- Dev: το seed έδωσε 1.767 ενεργές παραλλαγές. Site URL `http://localhost:8087`, redirects `http://localhost:8087/`
  και `http://127.0.0.1:8087/`. Email ενεργό, επιβεβαίωση email ενεργή, OTP 6 ψηφίων / 600 δευτερολέπτων,
  κωδικός 8+ με γράμματα και αριθμούς, απαίτηση τωρινού κωδικού στην αλλαγή. Η αλλαγή email επιβεβαιώνεται μόνο
  στο νέο email, με ρητή έγκριση του Άγγελου. Ενεργές οι ειδοποιήσεις αλλαγής κωδικού και email.
- Prod: εφαρμόστηκε η migration `20261123000000_quotes` αφού πέρασε στο dev. Πέρασαν `QUOTES RLS OK` και `RLS OK`.
- Το `pg_cron` ενεργοποιήθηκε πρώτα στο dev και μετά στο prod. Ο καθαρισμός `ergolav-purge-deleted-quotes`
  είναι ενεργός καθημερινά στις `03:23 UTC` και στα δύο. Στο dev υπάρχει και `ergolav-tech-price-stats`, Δευτέρα `02:41 UTC`.
- Το `QUOTES_SYNC_ENABLED` μένει **false**, μέχρι να ολοκληρωθούν η έγκριση απορρήτου και οι δοκιμές δύο πραγματικών κινητών.
- Η μετάβαση κλειδιών, το μόνιμο `tech_price_pepper` και το λειτουργικό test διαγραφής λογαριασμού παραμένουν εκκρεμή.
  Δεν υπάρχει ακόμα κοινό 1Password. Το dev δεν έχει SMTP: το dashboard απαιτεί SMTP πριν επιτρέψει αλλαγή των email templates,
  οπότε τα ελληνικά templates και η πραγματική παραλαβή email στο dev παραμένουν εκκρεμή.
- Η `delete-account` αναπτύχθηκε πρώτα στο dev και μετά στο prod από τον ίδιο κώδικα του παραπάνω commit,
  με Verify JWT ενεργό και στα δύο. Το POST χωρίς διαπιστευτήρια απορρίφθηκε με 401 και στα δύο.
  Στο prod, POST με το δημόσιο anon key απορρίφθηκε από τον handler με `not_signed_in` και επέστρεψε CORS για
  `https://ergolav.github.io`. Δεν διαγράφηκε λογαριασμός. Αυτό δεν αντικαθιστά το λειτουργικό test με λογαριασμό δοκιμής.

## Στήσιμο του dev (μία φορά)

1. Supabase → **New project** → όνομα `ergolav-dev`, region **Central EU (Frankfurt)**, ίδιο πλάνο με το prod. Ο κωδικός
   της βάσης πηγαίνει **μόνο** στο 1Password (vault ergolav).
2. SQL Editor: οι migrations **με τη σειρά του πίνακα**, μία-μία → Run. Και οι δέκα είναι ξανατρέξιμες.
3. Μετά από κάθε migration, το test της στη στήλη «Tests». Στο τέλος: `migration-status.sql` → όλα `true`.
4. Το μυστικό `tech_price_pepper` στο Vault του **dev** (διαφορετικό από του prod, βλ. `docs/technician-prices.md`),
   μετά το `supabase/seed/tech-price-keys.sql`.
5. Auth όπως στο `docs/AUTH_SETUP.md`: email με κωδικό 6 ψηφίων, κωδικός 8+ με γράμματα και αριθμούς, Site URL
   `http://localhost:8087`. Το Google και το Turnstile στο dev δεν χρειάζονται για τις migrations.
6. `supabase functions deploy delete-account --project-ref <ref του dev>`.
7. Στον πίνακα: η στήλη **dev** με ✓/✗ από το `migration-status.sql`, και το ref του dev στην αρχή αυτής της σελίδας.

Τα κλειδιά του dev είναι **χωριστά** από του prod: ούτε ένα κοινό. Ποτέ στο repo ή σε chat, μόνο στο 1Password
(`docs/security/keys.md`).
