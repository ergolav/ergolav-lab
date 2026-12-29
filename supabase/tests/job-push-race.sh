#!/usr/bin/env bash
# Πέντε αποστολές του ίδιου αιτήματος την ίδια στιγμή: φεύγει μία. Και μία συσκευή από πέντε καρτέλες μαζί: μία γραμμή.
# Μόνο στην προσωρινή βάση του run-local.sh. Ορίσματα: η εντολή psql.
set -euo pipefail
psql=("$@")
r=dddddddd-0000-4000-8000-000000000009; k=B$(printf '_%.0s' {1..86}); out=$(mktemp -d)
as() { echo "set role authenticated; set request.jwt.claims='{\"sub\":\"00000000-0000-4000-8000-0000000000$1\"}';"; }
on() { "${psql[@]}" >/dev/null -c "$(as d2)" -c "select public.job_push_on('https://fcm.googleapis.com/fcm/send/race', '$k', '----------------------', '{Βαψίματα}')"; }
"${psql[@]}" >/dev/null <<SQL
insert into auth.users (id) select ('00000000-0000-4000-8000-0000000000d' || n)::uuid from generate_series(1, 2) n;
insert into public.job_testers select id from auth.users where id::text like '%0000000000d_';
select 'update public.job_testers set trades = ''{*}''' from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades' \gexec
$(as d1) select public.job_create('$r', '{"trade":"Βαψίματα","area":"Α"}', 'Δοκιμή', '6900000000', 'Viber');
SQL
for n in 1 2 3 4 5; do on & done; wait
[ "$("${psql[@]}" -t -A -c 'select count(*) from public.job_push_devices')" = 1 ] || { echo 'FAIL: η ίδια συσκευή γράφτηκε πολλές φορές'; exit 1; }
for n in 1 2 3 4 5; do "${psql[@]}" -t -A -c 'set role service_role' -c "select jsonb_array_length(public.job_push_take('00000000-0000-4000-8000-0000000000d1', '$r') -> 'devices')" >"$out/$n" & done; wait
[ "$(cat "$out"/* | grep -c '^1$')" = 1 ] || { echo 'FAIL: το ίδιο αίτημα έφυγε πολλές φορές'; cat "$out"/*; exit 1; }
"${psql[@]}" -c "delete from auth.users where id::text like '%0000000000d_'"; rm -rf "$out"
echo 'JOB PUSH RACE OK'
