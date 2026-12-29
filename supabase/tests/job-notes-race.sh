#!/usr/bin/env bash
# Πέντε αποστολές της ίδιας απάντησης την ίδια στιγμή: φεύγει μία. Και μία συσκευή από πέντε καρτέλες μαζί: μία γραμμή.
# Μόνο στην προσωρινή βάση του run-local.sh. Ορίσματα: η εντολή psql.
set -euo pipefail
psql=("$@")
r=dddddddd-0000-4000-8000-000000000008; k=B$(printf '_%.0s' {1..86}); out=$(mktemp -d)
as() { echo "set role authenticated; set request.jwt.claims='{\"sub\":\"00000000-0000-4000-8000-0000000000$1\"}';"; }
on() { "${psql[@]}" >/dev/null -c "$(as d1)" -c "select public.job_note_on('https://fcm.googleapis.com/fcm/send/race', '$k', '----------------------', '{}', true)"; }
"${psql[@]}" >/dev/null <<SQL
insert into auth.users (id) select ('00000000-0000-4000-8000-0000000000d' || n)::uuid from generate_series(1, 2) n;
insert into public.job_testers select id from auth.users where id::text like '%0000000000d_';
select 'update public.job_testers set trades = ''{*}''' from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades' \gexec
$(as d1) select public.job_create('$r', '{"trade":"Βαψίματα","area":"Α"}', 'Δοκιμή', '6900000000', 'Viber');
$(as d2) select public.job_reply('$r', 'Δύο', 'τώρα', '', '');
SQL
y=$("${psql[@]}" -t -A -c "select id from public.job_replies where request_id = '$r'")
for n in 1 2 3 4 5; do on & done; wait
[ "$("${psql[@]}" -t -A -c 'select count(*) from public.job_push_devices where mine')" = 1 ] || { echo 'FAIL: η ίδια συσκευή γράφτηκε πολλές φορές'; exit 1; }
for n in 1 2 3 4 5; do "${psql[@]}" -t -A -c 'set role service_role' -c "select jsonb_array_length(public.job_note_take('00000000-0000-4000-8000-0000000000d2', 'reply', '$y') -> 'devices')" >"$out/$n" & done; wait
[ "$(cat "$out"/* | grep -c '^1$')" = 1 ] || { echo 'FAIL: η ίδια απάντηση έφυγε πολλές φορές'; cat "$out"/*; exit 1; }
"${psql[@]}" -c "delete from auth.users where id::text like '%0000000000d_'"; rm -rf "$out"
echo 'JOB NOTES RACE OK'
