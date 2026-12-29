# Εφαρμογή Android (Google Play)

Ο φάκελος `android/` φτιάχνει την εφαρμογή για το Google Play. Ανοίγει το `ergolav.app/max/?preview=play` σε πλήρη οθόνη, μέσα από το Chrome του κινητού
(Trusted Web Activity). Δεν έχει δικό της αντίγραφο της εφαρμογής: **κάθε merge στο `lab` φτάνει και εκεί, χωρίς νέο ανέβασμα στο Play.**

| | |
|---|---|
| Όνομα πακέτου | `app.ergolav`. **Δεν αλλάζει ποτέ** μετά το πρώτο ανέβασμα |
| Android | από 7.0 (24), στόχος Android 16 (36) |
| Άδειες | μόνο ειδοποιήσεις. Μικρόφωνο, κάμερα και τοποθεσία τα ζητά το Chrome |
| Τι ανοίγει | `startPath` και `startUrl` στο `android/app/build.gradle` |

## Ποιος μπορεί να τη χρησιμοποιήσει σήμερα

Μόνο η ομάδα, και όποιος έχει ήδη μπει στη δοκιμή των υδραυλικών (με τις οθόνες της δοκιμής). Κάθε άλλος λογαριασμός βλέπει ότι δεν είναι στη δοκιμή, και αυτό θα έβλεπε
και ο έλεγχος της Google. **Πριν από την κλειστή δοκιμή του Play:**

- [ ] Το νέο Απόρρητο και οι Όροι, εγκεκριμένα από δικηγόρο και δημοσιευμένα (`docs/privacy-requests-draft.md`, `docs/privacy-sync-draft.md`).
- [ ] Οι 4 έλεγχοι του συγχρονισμού (`docs/launch.md`, Σ1–Σ4) και απόφαση για τον πάροχο του χάρτη (`MAP_ENABLED` στο `src/config.js`).
- [ ] Απόφαση πώς ανοίγει η νέα έκδοση σε λογαριασμούς εκτός ομάδας, και στη βάση (`job_testers`).
- [ ] Λογαριασμός για τον έλεγχο της Google, που μπαίνει χωρίς κωδικό στο email.
- [ ] Το `assetlinks.json` (παρακάτω).

## Χτίσιμο

Θέλει JDK 17 ή 21 και Android SDK 36 (`ANDROID_HOME`).

```
cd android
./gradlew assembleDebug     # app/build/outputs/apk/debug/app-debug.apk, για δοκιμή σε κινητό
./gradlew bundleRelease     # app/build/outputs/bundle/release/app-release.aab, για το Play
```

Σε κάθε ανέβασμα στο Play: `versionCode` +1.

## Κλειδί ανεβάσματος

Φτιάχνεται μία φορά, στον υπολογιστή σας. Το αρχείο και ο κωδικός μπαίνουν στο Bitwarden, **ποτέ** στο repo, σε chat ή σε email.

```
keytool -genkeypair -v -keystore ergolav-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
```

Για υπογεγραμμένο `.aab`: `ERGOLAV_KEYSTORE` (πλήρης διαδρομή του αρχείου) και `ERGOLAV_KEYSTORE_PASSWORD` στο περιβάλλον, και μετά `bundleRelease`. Χωρίς αυτά
βγαίνει ανυπόγραφο και το Play δεν το δέχεται.

## Σύνδεση με το ergolav.app

Μέχρι να γίνει, η εφαρμογή δουλεύει αλλά δείχνει πάνω τη γραμμή διεύθυνσης του browser. Μετά το πρώτο ανέβασμα, το Play Console δείχνει το SHA-256 του κλειδιού
υπογραφής **της Google** (App signing key certificate, όχι του κλειδιού ανεβάσματος). Μπαίνει στο `landing/.well-known/assetlinks.json`, με PR:

```json
[{"relation": ["delegate_permission/common.handle_all_urls"],
  "target": {"namespace": "android_app", "package_name": "app.ergolav", "sha256_cert_fingerprints": ["ΑΠΟ ΤΟ PLAY CONSOLE"]}}]
```

Έλεγχος: το `https://ergolav.app/.well-known/assetlinks.json` ανοίγει, και μετά από νέα εγκατάσταση η γραμμή διεύθυνσης δεν φαίνεται.

## Δοκιμή σε κινητό

- [ ] Άνοιγμα από το εικονίδιο, σύνδεση με Google και με email, επιστροφή στην εφαρμογή.
- [ ] Προσφορά με φωνή, αποστολή του PDF στο Viber.
- [ ] Κλείσιμο, πτήση, άνοιγμα ξανά: οι προσφορές είναι εκεί.
- [ ] Αίτημα με φωτογραφία, χάρτης, ειδοποίηση (μετά τη σύνδεση με το ergolav.app γράφει «ergolav», όχι «Chrome»).
- [ ] Διαγραφή λογαριασμού.
