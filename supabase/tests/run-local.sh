#!/usr/bin/env bash
# Τοπικός έλεγχος της migration και του rls.sql σε προσωρινό PostgreSQL (χωρίς Supabase, χωρίς δίκτυο).
# Θέλει PostgreSQL 15+ (initdb, pg_ctl, psql). Ο φάκελος της βάσης σβήνεται στο τέλος.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
dir="$(mktemp -d)"; port="${PG_PORT:-54329}"
trap '"$bin/pg_ctl" -D "$dir" stop -m fast >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$dir"
run "'$bin/initdb' -D '$dir' -A trust -U postgres >/dev/null"
run "'$bin/pg_ctl' -D '$dir' -o '-p $port -k $dir -c listen_addresses=' -l '$dir/log' start >/dev/null"
psql=("$bin/psql" -h "$dir" -p "$port" -U postgres -v ON_ERROR_STOP=1 -q -X)
"${psql[@]}" -f "$here/local-stub.sql"
"${psql[@]}" -f "$here/../migrations/20261116000000_auth_profiles.sql"
"${psql[@]}" -f "$here/../migrations/20261116000000_auth_profiles.sql"   # ξανατρέξιμο
"${psql[@]}" -f "$here/../migrations/20261117000000_has_password.sql"
"${psql[@]}" -f "$here/../migrations/20261117000000_has_password.sql"   # ξανατρέξιμο
"${psql[@]}" -f "$here/../migrations/20261118000000_allaxe_bot.sql"
"${psql[@]}" -f "$here/../migrations/20261118000000_allaxe_bot.sql"   # ξανατρέξιμο
"${psql[@]}" -f "$here/../migrations/20261119000000_bot_metrics_strict.sql"
"${psql[@]}" -f "$here/../migrations/20261119000000_bot_metrics_strict.sql"   # ξανατρέξιμο
"${psql[@]}" -f "$here/../migrations/20261120000000_price_monitoring.sql"
"${psql[@]}" -f "$here/../migrations/20261120000000_price_monitoring.sql"   # ξανατρέξιμο
"${psql[@]}" -f "$here/../migrations/20261121000000_price_service_role_grants.sql"
"${psql[@]}" -f "$here/../migrations/20261121000000_price_service_role_grants.sql"   # ξανατρέξιμο
"${psql[@]}" -f "$here/../migrations/20261123000000_quotes.sql"
"${psql[@]}" -f "$here/../migrations/20261123000000_quotes.sql"   # ξανατρέξιμο
"${psql[@]}" -f "$here/../migrations/20261125000000_tech_prices.sql"
"${psql[@]}" -f "$here/../migrations/20261125000000_tech_prices.sql"   # ξανατρέξιμο
"${psql[@]}" -f "$here/../seed/tech-price-keys.sql" >/dev/null
"${psql[@]}" -f "$here/../seed/tech-price-keys.sql" >/dev/null   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/rls.sql" | tail -1
"${psql[@]}" -t -A -f "$here/price-rls.sql" | tail -1
"${psql[@]}" -t -A -f "$here/quotes-rls.sql" | tail -1
"${psql[@]}" -t -A -f "$here/tech-prices-rls.sql" | tail -1
"${psql[@]}" -f "$here/../migrations/20261126000000_product_catalog_prices.sql"
"${psql[@]}" -f "$here/../migrations/20261126000000_product_catalog_prices.sql"   # ξανατρέξιμο
"${psql[@]}" -f "$here/../migrations/20261127000000_product_catalog_prices_report_read.sql"
"${psql[@]}" -f "$here/../migrations/20261127000000_product_catalog_prices_report_read.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/product-catalog-prices-rls.sql" | tail -1
"${psql[@]}" -f "$here/../migrations/20261201000000_definer_grants.sql"
"${psql[@]}" -f "$here/../migrations/20261201000000_definer_grants.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/definer-grants.sql" | tail -1
# Το σχήμα πριν από τις 12–16: μετά την αναίρεσή τους πρέπει να είναι ίδιο (οι γραμμές με \ είναι τυχαίες, του pg_dump).
schema() { "$bin/pg_dump" -h "$dir" -p "$port" -U postgres --schema-only -n public | grep -v '^\\' | sort; }      # ταξινομημένο: revoke και grant αλλάζουν τη σειρά των δικαιωμάτων, όχι τα δικαιώματα
schema > "$dir/before.sql"
"${psql[@]}" -f "$here/../migrations/20261203000000_user_settings.sql"
"${psql[@]}" -f "$here/../migrations/20261203000000_user_settings.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/settings-rls.sql" | tail -1
"${psql[@]}" -f "$here/../migrations/20261218000000_clients.sql"
"${psql[@]}" -f "$here/../migrations/20261218000000_clients.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/clients-rls.sql" | tail -1
"${psql[@]}" -f "$here/../migrations/20261218000002_market_prices.sql"
"${psql[@]}" -f "$here/../migrations/20261218000002_market_prices.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/market-prices.sql" | tail -1
"${psql[@]}" -f "$here/../migrations/20261218000001_quote_signatures.sql"
"${psql[@]}" -f "$here/../migrations/20261218000001_quote_signatures.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/signatures-rls.sql" | tail -1
"${psql[@]}" -f "$here/../migrations/20261219000000_client_locations.sql"
"${psql[@]}" -f "$here/../migrations/20261219000000_client_locations.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/locations-rls.sql" | tail -1
# Αναίρεση των 12–16 με την αντίστροφη σειρά, δύο φορές (ξανατρέξιμη)· δεν μένει τίποτα· και ξανά από την αρχή.
if "${psql[@]}" -f "$here/../rollback/20261218000000_clients.sql" >/dev/null 2>&1; then echo "FAIL: πελάτες πριν από τις τοποθεσίες"; exit 1; fi
for again in 1 2; do for m in 20261219000000_client_locations 20261218000002_market_prices 20261218000001_quote_signatures \
  20261218000000_clients 20261203000000_user_settings; do PGOPTIONS='-c client_min_messages=warning' "${psql[@]}" -t -A -f "$here/../rollback/$m.sql" | tail -1; done; done
schema > "$dir/after.sql"
diff "$dir/before.sql" "$dir/after.sql" || { echo "FAIL: η αναίρεση των 12–16 άφησε κάτι"; exit 1; }
for m in 20261203000000_user_settings 20261218000000_clients 20261218000001_quote_signatures 20261218000002_market_prices \
  20261219000000_client_locations; do "${psql[@]}" -f "$here/../migrations/$m.sql"; done
for t in settings-rls clients-rls signatures-rls market-prices locations-rls; do "${psql[@]}" -t -A -f "$here/$t.sql" | tail -1; done
"${psql[@]}" -f "$here/../migrations/20261223000000_job_requests.sql"
"${psql[@]}" -f "$here/../migrations/20261223000000_job_requests.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/job-requests-rls.sql" | grep -v '^$' | tail -1
"$here/job-requests-race.sh" "${psql[@]}"
"${psql[@]}" -f "$here/../migrations/20261224000000_job_photos.sql"
"${psql[@]}" -f "$here/../migrations/20261224000000_job_photos.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/job-photos-rls.sql" | grep -v '^$' | tail -1
"${psql[@]}" -t -A -f "$here/job-requests-rls.sql" | grep -v '^$' | tail -1   # οι παλιοί κανόνες ισχύουν και με τις φωτογραφίες
"$here/job-requests-race.sh" "${psql[@]}"
"${psql[@]}" -f "$here/../migrations/20261225000000_job_push.sql"
"${psql[@]}" -f "$here/../migrations/20261225000000_job_push.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/job-push-rls.sql" | grep -v '^$' | tail -1
"$here/job-push-race.sh" "${psql[@]}"
"${psql[@]}" -f "$here/../migrations/20261226000000_job_notes.sql"
"${psql[@]}" -f "$here/../migrations/20261226000000_job_notes.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/job-notes-rls.sql" | grep -v '^$' | tail -1
"$here/job-notes-race.sh" "${psql[@]}"
schema > "$dir/before.sql"
"${psql[@]}" -f "$here/../migrations/20261227000000_job_note_won.sql"
"${psql[@]}" -f "$here/../migrations/20261227000000_job_note_won.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/job-note-won-rls.sql" | grep -v '^$' | tail -1
"${psql[@]}" -t -A -f "$here/job-notes-rls.sql" | grep -v '^$' | tail -1   # οι άλλες τρεις όπως πριν
"$here/job-notes-race.sh" "${psql[@]}"
"${psql[@]}" -t -A -f "$here/job-push-rls.sql" | grep -v '^$' | tail -1   # οι παλιοί κανόνες ισχύουν και με τις ειδοποιήσεις
"${psql[@]}" -t -A -f "$here/job-photos-rls.sql" | grep -v '^$' | tail -1
"${psql[@]}" -t -A -f "$here/job-requests-rls.sql" | grep -v '^$' | tail -1
schema > "$dir/before22.sql"
"${psql[@]}" -f "$here/../migrations/20261228000000_job_safety.sql"
"${psql[@]}" -f "$here/../migrations/20261228000000_job_safety.sql"   # ξανατρέξιμο
for t in job-safety-rls job-note-won-rls job-notes-rls job-push-rls job-photos-rls job-requests-rls; do "${psql[@]}" -t -A -f "$here/$t.sql" | grep -v '^$' | tail -1; done   # και όλοι οι παλιοί κανόνες
"$here/job-safety-race.sh" "${psql[@]}"
schema > "$dir/before24.sql"
"${psql[@]}" -f "$here/../migrations/20261229000000_job_trades.sql"
"${psql[@]}" -c "insert into auth.users (id) values ('00000000-0000-4000-8000-0000000000aa'); insert into public.job_testers (user_id) values ('00000000-0000-4000-8000-0000000000aa')"
"${psql[@]}" -f "$here/../migrations/20261229000000_job_trades.sql"   # ξανατρέξιμο, και δεν εγκρίνει όποιον μπήκε στο μεταξύ
[ "$("${psql[@]}" -t -A -c "delete from public.job_testers where user_id = '00000000-0000-4000-8000-0000000000aa' returning cardinality(trades)")" = 0 ]
for t in job-trades-rls job-safety-rls job-note-won-rls job-notes-rls job-push-rls job-photos-rls job-requests-rls; do "${psql[@]}" -t -A -f "$here/$t.sql" | grep -v '^$' | tail -1; done
"${psql[@]}" -c "delete from auth.users where id::text ~ '0000000000(d.|e.|aa)$'"
"$here/job-safety-race.sh" "${psql[@]}"
for again in 1 2; do PGOPTIONS='-c client_min_messages=warning' "${psql[@]}" -t -A -f "$here/../rollback/20261229000000_job_trades.sql" | tail -1; done
schema > "$dir/after24.sql"
diff "$dir/before24.sql" "$dir/after24.sql" || { echo "FAIL: η αναίρεση της 24 άφησε κάτι"; exit 1; }
schema > "$dir/before25.sql"
"${psql[@]}" -f "$here/../migrations/20261230000000_legal_acceptances.sql"
"${psql[@]}" -f "$here/../migrations/20261230000000_legal_acceptances.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/legal-acceptances-rls.sql" | grep -v '^$' | tail -1
schema > "$dir/before26.sql"
"${psql[@]}" < "$here"/../migrations/20261229*_job_trades.sql   # θέλει και την 24, που πιο πάνω αναιρέθηκε
"${psql[@]}" -f "$here/../migrations/20261231000000_trial_join.sql"
"${psql[@]}" -f "$here/../migrations/20261231000000_trial_join.sql"   # ξανατρέξιμο
"${psql[@]}" -t -A -f "$here/trial-join-rls.sql" | grep -v '^$' | tail -1
for again in 1 2; do PGOPTIONS='-c client_min_messages=warning' "${psql[@]}" -t -A -f "$here/../rollback/20261231000000_trial_join.sql" | tail -1; done
PGOPTIONS='-c client_min_messages=warning' "${psql[@]}" -t -A -f "$here/../rollback/20261229000000_job_trades.sql" | tail -1
schema > "$dir/after26.sql"
diff "$dir/before26.sql" "$dir/after26.sql" || { echo "FAIL: η αναίρεση της 26 άφησε κάτι"; exit 1; }
for again in 1 2; do PGOPTIONS='-c client_min_messages=warning' "${psql[@]}" -t -A -f "$here/../rollback/20261230000000_legal_acceptances.sql" | tail -1; done
schema > "$dir/after25.sql"
diff "$dir/before25.sql" "$dir/after25.sql" || { echo "FAIL: η αναίρεση της 25 άφησε κάτι"; exit 1; }
schema > "$dir/before23.sql"
"${psql[@]}" -f "$here/../migrations/20261228000001_private_price_sources.sql"
"${psql[@]}" -f "$here/../migrations/20261228000001_private_price_sources.sql"   # ξανατρέξιμο
for t in private-price-sources-rls price-rls product-catalog-prices-rls; do "${psql[@]}" -t -A -f "$here/$t.sql" | grep -v '^$' | tail -1; done
for again in 1 2; do "${psql[@]}" -t -A -f "$here/../rollback/20261228000001_private_price_sources.sql" | tail -1; done
schema > "$dir/after23.sql"
diff "$dir/before23.sql" "$dir/after23.sql" || { echo "FAIL: η αναίρεση της 23 άφησε κάτι"; exit 1; }
for t in price-rls product-catalog-prices-rls; do "${psql[@]}" -t -A -f "$here/$t.sql" | grep -v '^$' | tail -1; done   # και με ανοιχτή ανάγνωση, όπως πριν
for again in 1 2; do PGOPTIONS='-c client_min_messages=warning' "${psql[@]}" -t -A -f "$here/../rollback/20261228000000_job_safety.sql" | tail -1; done
schema > "$dir/after22.sql"
diff "$dir/before22.sql" "$dir/after22.sql" || { echo "FAIL: η αναίρεση της 22 άφησε κάτι"; exit 1; }
for again in 1 2; do "${psql[@]}" -t -A -f "$here/../rollback/20261227000000_job_note_won.sql" | tail -1; done
schema > "$dir/after.sql"
diff "$dir/before.sql" "$dir/after.sql" || { echo "FAIL: η αναίρεση της 21 άφησε κάτι"; exit 1; }
"${psql[@]}" -t -A -f "$here/job-notes-rls.sql" | grep -v '^$' | tail -1   # και μετά την αναίρεσή της
for again in 1 2; do PGOPTIONS='-c client_min_messages=warning' "${psql[@]}" -t -A -f "$here/../rollback/20261226000000_job_notes.sql" | tail -1; done
"${psql[@]}" -t -A -f "$here/job-push-rls.sql" | grep -v '^$' | tail -1   # και μετά την αναίρεσή τους
"${psql[@]}" -t -A -f "$here/../rollback/20261225000000_job_push.sql" | tail -1
"${psql[@]}" -t -A -f "$here/job-photos-rls.sql" | grep -v '^$' | tail -1   # και μετά την αναίρεσή τους
"${psql[@]}" -t -A -f "$here/../rollback/20261224000000_job_photos.sql" | tail -1
"${psql[@]}" -t -A -f "$here/job-requests-rls.sql" | grep -v '^$' | tail -1   # και μετά την αναίρεσή τους
"${psql[@]}" -t -A -f "$here/../rollback/20261223000000_job_requests.sql" | tail -1   # αναίρεση: δεν μένει τίποτα, και ξανά από την αρχή
[ "$("${psql[@]}" -t -A -c "select (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname like 'job\_%') + (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname ~ '^(purge_)?job_')")" = 0 ]
"${psql[@]}" < "$here"/../migrations/20261223*_job_requests.sql
"${psql[@]}" < "$here"/../migrations/20261224*_job_photos.sql
"${psql[@]}" < "$here"/../migrations/20261225*_job_push.sql
"${psql[@]}" < "$here"/../migrations/20261226*_job_notes.sql
"${psql[@]}" < "$here"/../migrations/20261227*_job_note_won.sql
"${psql[@]}" < "$here"/../migrations/20261228*_job_safety.sql
"${psql[@]}" < "$here"/../migrations/20261228*_private_price_sources.sql
"${psql[@]}" < "$here"/../migrations/20261229*_job_trades.sql
"${psql[@]}" < "$here"/../migrations/20261230*_legal_acceptances.sql
"${psql[@]}" < "$here"/../migrations/20261231*_trial_join.sql
"${psql[@]}" -t -A -f "$here/definer-grants.sql" | tail -1   # και για τις νέες SECURITY DEFINER
# Όλες οι migrations εφαρμοσμένες: το migration-status.sql (που τρέχει και σε dev/prod) πρέπει να δώσει μόνο true.
status="$("${psql[@]}" -t -A -F '|' -f "$here/migration-status.sql")"
if grep -q '|f$' <<<"$status"; then echo "FAIL: migration-status"; grep '|f$' <<<"$status"; exit 1; fi
# Και σε project που δίνει μόνο του δικαιώματα σε ό,τι φτιάχνεται (η συνηθισμένη ρύθμιση της Supabase): κανείς δεν παίρνει παραπάνω.
"${psql[@]}" -c "create database open_defaults"
open=("${psql[@]}" -d open_defaults)
"${open[@]}" -f "$here/local-stub.sql"
for what in tables functions sequences; do "${open[@]}" -c "alter default privileges in schema public grant all on $what to anon, authenticated, service_role"; done
for m in "$here"/../migrations/*.sql; do PGOPTIONS='-c client_min_messages=warning' "${open[@]}" -f "$m"; done
for t in job-push-rls job-notes-rls job-note-won-rls job-safety-rls job-trades-rls private-price-sources-rls legal-acceptances-rls trial-join-rls definer-grants; do "${open[@]}" -t -A -f "$here/$t.sql" | grep -v '^$' | tail -1; done
echo "MIGRATIONS OK"
