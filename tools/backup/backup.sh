#!/usr/bin/env bash
# Αντίγραφο ασφαλείας της βάσης (Supabase Free: χωρίς αυτόματα backup). Βλ. docs/backup.md.
# Δεδομένα: όλοι οι πίνακες του public, οι χρήστες (auth.users, auth.identities) και τα μεταδεδομένα των αρχείων
# (storage). ΔΕΝ περιέχει τα αρχεία των λογοτύπων (είναι στο storage, όχι στη βάση).
# Η σύνδεση και ο κωδικός κρυπτογράφησης ζητούνται κρυφά: δεν γράφονται στην οθόνη, στο ιστορικό ή σε αρχείο.
# Το αποτέλεσμα είναι ΚΡΥΠΤΟΓΡΑΦΗΜΕΝΟ (περιέχει προσωπικά δεδομένα): <φάκελος>/ergolav-<ref>-<ώρα>.sql.gz.enc + .counts.
# Μόλις ανοίξει το νέο και βρεθεί ολόκληρο, σβήνει μόνο του όσα έχουν κλείσει 23 ημέρες (prune.sh). Αν κάτι πάει στραβά, δεν σβήνει τίποτα.
# Χρήση: bash tools/backup/backup.sh [φάκελος, προεπιλογή ~/ergolav-backups]
# Στα Windows τρέχει μόνο του κάθε εβδομάδα (tools/backup/windows): τότε η σύνδεση και ο κωδικός έρχονται από το ERGOLAV_BACKUP_DB και το ERGOLAV_BACKUP_PASS.
set -euo pipefail
. "$(cd "$(dirname "$0")" && pwd)/prune.sh"
command -v pg_dump >/dev/null && command -v psql >/dev/null || { echo "Λείπουν pg_dump/psql (brew install libpq, βλ. docs/backup.md)"; exit 1; }
out="${1:-$HOME/ergolav-backups}"; mkdir -p "$out"; chmod 700 "$out"
if [ -n "${ERGOLAV_BACKUP_DB:-}" ]; then DB="$ERGOLAV_BACKUP_DB"
else read -r -s -p "Connection string (Session pooler, με τον κωδικό της βάσης): " DB; echo; fi
ref=$(sed -nE 's/.*postgres\.([a-z0-9]{20}).*/\1/p' <<<"$DB"); [ -n "$ref" ] || ref=$(sed -nE 's/.*db\.([a-z0-9]{20})\.supabase\.co.*/\1/p' <<<"$DB")
[ -n "$ref" ] || { echo "Δεν βρέθηκε το ref του project στη διεύθυνση"; exit 1; }
if [ -n "${ERGOLAV_BACKUP_PASS:-}" ]; then PASS="$ERGOLAV_BACKUP_PASS"
else read -r -s -p "Κωδικός κρυπτογράφησης του αντιγράφου (από το Bitwarden): " PASS; echo; fi
unset ERGOLAV_BACKUP_DB ERGOLAV_BACKUP_PASS
export MSYS2_ENV_CONV_EXCL=PASS      # Git Bash: αλλιώς ένας κωδικός που αρχίζει από «/» θα άλλαζε σαν να ήταν διαδρομή
[ ${#PASS} -ge 12 ] || { echo "Ο κωδικός κρυπτογράφησης θέλει τουλάχιστον 12 χαρακτήρες"; exit 1; }
stamp=$(date -u +%Y%m%dT%H%M%SZ); file="$out/ergolav-$ref-$stamp.sql.gz.enc"
# Μέχρι να ελεγχθεί λέγεται .part: αν κλείσει ο υπολογιστής στη μέση, δεν μοιάζει με σωστό αντίγραφο.
part="$file.part"; counts="$part.counts"
t0=$(date +%s)
# Ό,τι κι αν κοπεί στη μέση (σύνδεση, δίσκος, Ctrl+C): το μισό αρχείο φεύγει, ώστε να μη μοιάζει με σωστό αντίγραφο, και κανένα παλιό δεν σβήνεται.
trap 'rm -f "$part" "$counts" "$counts.exact"; echo "ΑΠΕΤΥΧΕ: δεν έγινε νέο αντίγραφο. Τα παλιά είναι όλα στη θέση τους. Ξαναδοκίμασε."' EXIT
TABLES=(-t 'public.*' -t auth.users -t auth.identities -t storage.buckets -t storage.objects)
# Πόσες γραμμές ανά πίνακα: για τον έλεγχο μετά την επαναφορά (χωρίς δεδομένα, μόνο αριθμοί).
psql "$DB" -X -q -t -A -F ' ' -v ON_ERROR_STOP=1 -c "
  select format('%I.%I', schemaname, relname), n_live_tup from pg_stat_user_tables where schemaname = 'public'
  union all select 'auth.users', count(*) from auth.users
  union all select 'auth.identities', count(*) from auth.identities
  union all select 'storage.objects', count(*) from storage.objects order by 1" > "$counts"
# Ακριβείς αριθμοί για το public (το n_live_tup είναι εκτίμηση).
while read -r t _; do [[ $t == public.* ]] && echo "$t $(psql "$DB" -X -q -t -A -c "select count(*) from $t")"; done < "$counts" > "$counts.exact"
grep -v '^public\.' "$counts" >> "$counts.exact"; tr -d '\r' < "$counts.exact" | sort > "$counts"; rm -f "$counts.exact"      # \r: το psql των Windows
PASS="$PASS" OUT="$part" bash -c 'set -o pipefail; pg_dump "$0" --data-only --no-owner --no-privileges "${@}" | gzip -9 | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:PASS > "$OUT"' "$DB" "${TABLES[@]}"
chmod 600 "$part" "$counts"
# Ανοίγει ξανά το αρχείο με τον ίδιο κωδικό και το διαβάζει ως το τέλος: η τελευταία γραμμή του pg_dump υπάρχει μόνο σε ολόκληρο αντίγραφο.
PASS="$PASS" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:PASS < "$part" 2>/dev/null | gunzip 2>/dev/null | tail -n 20 | grep -q '^-- PostgreSQL database dump complete' || { echo "Το νέο αρχείο δεν είναι ολόκληρο."; exit 1; }
grep -Eq '^auth\.users [1-9][0-9]*$' "$counts" || { echo "Το νέο αρχείο δεν έχει κανέναν χρήστη."; exit 1; }
mv -f "$counts" "$file.counts"; mv -f "$part" "$file"
trap - EXIT
t1=$(date +%s)
echo "Αντίγραφο: $file ($(du -h "$file" | cut -f1), $((t1 - t0))″). Γραμμές ανά πίνακα: $file.counts"
echo "Αποθήκευσέ το εκτός του υπολογιστή (κρυπτογραφημένο) και τον κωδικό του στο Bitwarden."
prune_old "$out" "$ref" "$file" || echo "ΠΡΟΣΟΧΗ: τα παλιά αντίγραφα δεν σβήστηκαν όλα. Δες τον φάκελο $out."
