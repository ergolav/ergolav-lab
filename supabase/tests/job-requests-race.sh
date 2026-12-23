#!/usr/bin/env bash
# Δύο ταυτόχρονες επιλογές, και απάντηση την ώρα της επιλογής: μόνο στην προσωρινή βάση του run-local.sh. Ορίσματα: η εντολή psql.
set -euo pipefail
psql=("$@")
c=00000000-0000-4000-8000-0000000000d1; r=dddddddd-0000-4000-8000-000000000001
as() { echo "set role authenticated; set request.jwt.claims='{\"sub\":\"00000000-0000-4000-8000-0000000000$1\"}';"; }
"${psql[@]}" >/dev/null <<SQL
insert into auth.users (id) select ('00000000-0000-4000-8000-0000000000d' || n)::uuid from generate_series(1, 4) n;
insert into public.job_testers select id from auth.users where id::text like '%0000000000d_';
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
# Τέσσερα αιτήματα μαζί: περνούν το πολύ 3 ανοιχτά.
for n in 1 2 3 4 5; do "${psql[@]}" -c "$(as d4)" -c "select public.job_create(gen_random_uuid(), '{\"trade\":\"Βαψίματα\",\"area\":\"Α\"}', 'Δοκιμή', '6900000000', 'Viber')" >/dev/null 2>&1 & done; wait
[ "$("${psql[@]}" -t -A -c "select count(*) from public.job_requests where user_id = '00000000-0000-4000-8000-0000000000d4'")" = 3 ] || { echo 'FAIL: πάνω από 3 ανοιχτά'; exit 1; }
"${psql[@]}" -c "delete from auth.users where id::text like '%0000000000d_'"; rm -rf "$out"
echo 'JOB REQUESTS RACE OK'
