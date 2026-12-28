# Σβήνει μόνο του τα παλιά αντίγραφα της βάσης, ώστε κανένα να μην κλείνει 30 ημέρες (το υποσχόμαστε στο /delete-account/). Βλ. docs/backup.md.
# Το καλεί το backup.sh, και μόνο αφού το ΝΕΟ αντίγραφο ανοίξει και βρεθεί ολόκληρο. Δεν τρέχει μόνο του. bash 3.2 (macOS) και Linux.
# Σβήνει ό,τι έχει κλείσει 23 ημέρες: με ένα αντίγραφο την εβδομάδα, κανένα δεν φτάνει τις 30.
PRUNE_DAYS=23

# prune_cut → η ώρα πριν από την οποία ένα αντίγραφο είναι παλιό, γραμμένη όπως στο όνομα των αρχείων. Πρώτα η μορφή του macOS, μετά του Linux.
prune_cut() { date -u -v-${PRUNE_DAYS}d +%Y%m%dT%H%M%SZ 2>/dev/null || date -u -d "$PRUNE_DAYS days ago" +%Y%m%dT%H%M%SZ; }

# prune_old <φάκελος> <ref> <νέο αρχείο>: μόνο αντίγραφα βάσης του ΙΔΙΟΥ project, με ακριβώς τη μορφή ονόματος του backup.sh. Η ηλικία βγαίνει από
# το όνομα (η ημερομηνία του αρχείου αλλάζει με μια αντιγραφή). Ποτέ το νέο, ποτέ σύνδεσμος, ποτέ κάτι άλλο που βρίσκεται στον φάκελο.
prune_old() {
  local dir="$1" ref="$2" new="$3" cut f name day n=0 other=0
  local mine="^ergolav-$ref-([0-9]{8}T[0-9]{6}Z)\.sql\.gz\.enc$" any='^ergolav-(logos-)?[a-z0-9]{20}-([0-9]{8}T[0-9]{6}Z)\.(sql|json)\.gz\.enc$'
  cut=$(prune_cut) || return 1
  [[ $cut =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || return 1
  for f in "$dir"/ergolav-*.gz.enc; do
    name="${f##*/}"
    if [ ! -f "$f" ] || [ -L "$f" ] || [ "$f" = "$new" ]; then continue; fi
    if [[ $name =~ $mine ]]; then
      day="${BASH_REMATCH[1]}"
      if [[ $day < $cut ]]; then
        rm -f -- "$f" "$f.counts" || return 1
        [ $n -gt 0 ] || echo "Σβήστηκαν παλιά αντίγραφα (πάνω από $PRUNE_DAYS ημέρες):"
        echo "  $name"; n=$((n + 1))
      fi
    elif [[ $name =~ $any ]]; then
      if [[ ${BASH_REMATCH[2]} < $cut ]]; then other=$((other + 1)); echo "Παλιό, ΔΕΝ σβήστηκε από εδώ: $name"; fi
    fi
  done
  rm -f -- "$dir/ergolav-$ref-"*.gz.enc.part "$dir/ergolav-$ref-"*.gz.enc.part.counts "$dir/ergolav-$ref-"*.gz.enc.part.counts.exact      # από προσπάθεια που κόπηκε με το ρεύμα
  if [ $n -gt 0 ]; then echo "Αν κρατάς δεύτερο αντίτυπο αλλού (Bitwarden, δίσκος, κοινός φάκελος), σβήσε και εκεί τα ίδια ονόματα."; fi
  if [ $other -gt 0 ]; then echo "Αυτά είναι λογότυπα ή άλλου project: φεύγουν μόλις πάρεις νέο δικό τους αντίγραφο, ή τα σβήνεις με το χέρι."; fi
}
