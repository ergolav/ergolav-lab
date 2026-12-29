#!/usr/bin/env bash
# Δύο ταυτόχρονες επιλογές, και απάντηση την ώρα της επιλογής: μόνο στην προσωρινή βάση του run-local.sh. Ορίσματα: η εντολή psql.
set -euo pipefail
psql=("$@")
c=00000000-0000-4000-8000-0000000000d1; r=dddddddd-0000-4000-8000-000000000001
as() { echo "set role authenticated; set request.jwt.claims='{\"sub\":\"00000000-0000-4000-8000-0000000000$1\"}';"; }
"${psql[@]}" >/dev/null <<SQL
insert into auth.users (id) select ('00000000-0000-4000-8000-0000000000d' || n)::uuid from generate_series(1, 4) n;
insert into public.job_testers select id from auth.users where id::text like '%0000000000d_';
select 'update public.job_testers set trades = ''{*}''' from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades' \gexec
$(as d1) select public.job_create('$r', '{"trade":"Βαψίματα","area":"Α"}', 'Δοκιμή', '6900000000', 'Viber');
$(as d2) select public.job_reply('$r', 'Δύο', 'τώρα', '', ''); $(as d3) select public.job_reply('$r', 'Τρία', 'τώρα', '', '');
SQL
id() { "${psql[@]}" -t -A -c "select id from public.job_replies where name = '$1'"; }
two=$(id Δύο); three=$(id Τρία); out=$(mktemp -d)
"${psql[@]}" >/dev/null -c "$(as d1)" -c 'begin' -c "select public.job_pick('$r', '$two')" -c 'select pg_sleep(1.5)' -c 'commit' &
sleep 0.5
"${psql[@]}" -c "$(as d1)" -c "select public.job_pick('$r', '$three')" >/dev/null 2>"$out/pick" & a=$!
"${psql[@]}" -c "$(as d4)" -c "select public.job_reply('$r', 'Τέσσερα', 'τώρα', '', '')" >/dev/null 2>"$out/reply" & b=$!
if wait $a; then echo 'FAIL: πέρασαν δύο ταυτόχρονες επιλογές'; exit 1; fi
if wait $b; then echo 'FAIL: απάντηση μετά την επιλογή'; exit 1; fi
wait
grep -q job_taken "$out/pick" && grep -q job_not_open "$out/reply" || { cat "$out"/*; exit 1; }
[ "$("${psql[@]}" -t -A -c "select picked_reply = '$two' and (select count(*) from public.job_replies where request_id = '$r') = 2 from public.job_requests where id = '$r'")" = t ]
# Αποδοχή κρατά το αίτημα: διορθωμένη προσφορά την ίδια στιγμή δεν περνά. Και το αντίθετο: η παλιά version δεν γίνεται δεκτή.
q() { echo "select public.job_send_quote('$r', 'q', $1, 0, '[]')"; }
"${psql[@]}" >/dev/null -c "$(as d2)" -c "$(q 100)"
"${psql[@]}" >/dev/null -c "$(as d2)" -c 'begin' -c "$(q 200)" -c 'select pg_sleep(1)' -c 'commit' &
sleep 0.4; if "${psql[@]}" -c "$(as d1)" -c "select public.job_accept('$r', 1)" >/dev/null 2>"$out/accept"; then echo 'FAIL: αποδοχή προσφοράς που άλλαζε'; exit 1; fi
wait; grep -q job_quote_changed "$out/accept"
"${psql[@]}" >/dev/null -c "$(as d1)" -c 'begin' -c "select public.job_accept('$r', 2)" -c 'select pg_sleep(1)' -c 'commit' &
sleep 0.4; if "${psql[@]}" -c "$(as d2)" -c "$(q 300)" >/dev/null 2>"$out/quote"; then echo 'FAIL: προσφορά άλλαξε την ώρα της αποδοχής'; exit 1; fi
wait; grep -q job_quote_locked "$out/quote"
# Ο τεχνικός φεύγει την ώρα που τον διαλέγουν: η επιλογή δεν πιάνει απάντηση που σβήστηκε.
r2=dddddddd-0000-4000-8000-000000000002
"${psql[@]}" >/dev/null -c "$(as d1)" -c "select public.job_create('$r2', '{\"trade\":\"Βαψίματα\",\"area\":\"Α\"}', 'Δοκιμή', '6900000000', 'Viber')" -c "$(as d3)" -c "select public.job_reply('$r2', 'Φεύγω', 'τώρα', '', '')"
gone=$(id Φεύγω)
"${psql[@]}" >/dev/null -c 'begin' -c "delete from auth.users where id = '00000000-0000-4000-8000-0000000000d3'" -c 'select pg_sleep(1)' -c 'commit' &
sleep 0.4; if "${psql[@]}" -c "$(as d1)" -c "select public.job_pick('$r2', '$gone')" >/dev/null 2>"$out/gone"; then echo 'FAIL: διάλεξε τεχνικό που σβήστηκε'; exit 1; fi
wait; grep -q job_invalid "$out/gone"
[ "$("${psql[@]}" -t -A -c "select status from public.job_requests where id = '$r2'")" = open ]
# 29 απαντήσεις σήμερα και 5 μαζί: σταματά στις 30.
"${psql[@]}" >/dev/null -c "insert into public.job_requests (id, user_id, trade, area) select ('eeeeeeee-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, '$c', 'Βαψίματα', 'Α' from generate_series(1, 34) n" \
  -c "insert into public.job_replies (request_id, user_id, name, available) select ('eeeeeeee-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-4000-8000-0000000000d4', 'x', 'y' from generate_series(1, 29) n"
for n in 30 31 32 33 34; do "${psql[@]}" -c "$(as d4)" -c "select public.job_reply('eeeeeeee-0000-4000-8000-0000000000$n', 'x', 'y', '', '')" >/dev/null 2>&1 & done; wait
[ "$("${psql[@]}" -t -A -c "select count(*) from public.job_replies where user_id = '00000000-0000-4000-8000-0000000000d4'")" = 30 ] || { echo 'FAIL: πάνω από 30 απαντήσεις'; exit 1; }
# Πέντε αιτήματα μαζί: περνούν το πολύ 3 ανοιχτά.
for n in 1 2 3 4 5; do "${psql[@]}" -c "$(as d4)" -c "select public.job_create(gen_random_uuid(), '{\"trade\":\"Βαψίματα\",\"area\":\"Α\"}', 'Δοκιμή', '6900000000', 'Viber')" >/dev/null 2>&1 & done; wait
[ "$("${psql[@]}" -t -A -c "select count(*) from public.job_requests where user_id = '00000000-0000-4000-8000-0000000000d4'")" = 3 ] || { echo 'FAIL: πάνω από 3 ανοιχτά'; exit 1; }
"${psql[@]}" -c "delete from auth.users where id::text like '%0000000000d_'"; rm -rf "$out"
echo 'JOB REQUESTS RACE OK'
