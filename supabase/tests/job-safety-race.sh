#!/usr/bin/env bash
# Απάντηση την ώρα του αποκλεισμού, και αντίστροφα: δεν μένει απάντηση ανάμεσά τους. Μόνο στην προσωρινή βάση του run-local.sh. Ορίσματα: η εντολή psql.
set -euo pipefail
psql=("$@"); out=$(mktemp -d)
as() { echo "set role authenticated; set request.jwt.claims='{\"sub\":\"00000000-0000-4000-8000-0000000000$1\"}';"; }
r=eeeeeeee-1111-4000-8000-00000000000; new='{"trade":"Βαψίματα","area":"Α"}'
"${psql[@]}" >/dev/null <<SQL
insert into auth.users (id) select ('00000000-0000-4000-8000-0000000000e' || n)::uuid from generate_series(5, 6) n;
insert into public.job_testers select id from auth.users where id::text like '%0000000000e_';
select 'update public.job_testers set trades = ''{*}''' from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades' \gexec
$(as e5) select public.job_create('${r}1', '$new', 'Δοκιμή', '6900000000', 'Viber'); select public.job_create('${r}2', '$new', 'Δοκιμή', '6900000000', 'Viber');
$(as e6) select public.job_reply('${r}1', 'Έξι', 'τώρα', '', '');
SQL
one=$("${psql[@]}" -t -A -c "select id from public.job_replies where name = 'Έξι'")
left() { "${psql[@]}" -t -A -c "select count(*) from public.job_replies where user_id::text like '%0000000000e6'"; }
# 1. Η απάντηση προλαβαίνει: ο αποκλεισμός περιμένει και τη σβήνει.
"${psql[@]}" >/dev/null -c "$(as e6)" -c 'begin' -c "select public.job_reply('${r}2', 'Έξι', 'τώρα', '', '')" -c 'select pg_sleep(1.2)' -c 'commit' &
sleep 0.4; "${psql[@]}" >/dev/null -c "$(as e5)" -c "select public.job_block('${r}1', '$one')"; wait
[ "$(left)" = 0 ] || { echo 'FAIL: έμεινε απάντηση μετά τον αποκλεισμό'; exit 1; }
"${psql[@]}" >/dev/null -c 'delete from public.job_blocks; delete from public.job_replies_cut' -c "$(as e6)" -c "select public.job_reply('${r}1', 'Έξι', 'τώρα', '', '')"
one=$("${psql[@]}" -t -A -c "select id from public.job_replies where name = 'Έξι'")
# 2. Ο αποκλεισμός προλαβαίνει: η απάντηση περιμένει και δεν περνά.
"${psql[@]}" >/dev/null -c "$(as e5)" -c 'begin' -c "select public.job_block('${r}1', '$one')" -c 'select pg_sleep(1.2)' -c 'commit' &
sleep 0.4; if "${psql[@]}" -c "$(as e6)" -c "select public.job_reply('${r}2', 'Έξι', 'τώρα', '', '')" >/dev/null 2>"$out/reply"; then echo 'FAIL: απάντηση την ώρα του αποκλεισμού'; exit 1; fi
wait; grep -q job_not_open "$out/reply"; [ "$(left)" = 0 ]
# 3. Αποκλεισμός την ώρα που ο διαχειριστής βγάζει τον άλλον, με κοινά αιτήματα ανοιχτά και κλειστά: κανένα αδιέξοδο.
"${psql[@]}" >/dev/null -c 'delete from public.job_blocks; delete from public.job_replies_cut' -c "$(as e6)" -c "select public.job_reply('${r}1', 'Έξι', 'τώρα', '', ''); select public.job_reply('${r}2', 'Έξι', 'τώρα', '', '')" -c "$(as e5)" -c "select public.job_close('${r}1')"
two=$("${psql[@]}" -t -A -c "select id from public.job_replies where request_id = '${r}2'")
"${psql[@]}" >/dev/null -c 'begin' -c "select 1 from public.job_requests where id = '${r}1' for update" -c 'select pg_sleep(1)' -c "select public.job_admin_ban('00000000-0000-4000-8000-0000000000e6')" -c 'commit' 2>"$out/ban" & a=$!
sleep 0.4; "${psql[@]}" >/dev/null -c "$(as e5)" -c "select public.job_block('${r}2', '$two')" 2>"$out/block" || { echo 'FAIL: αποκλεισμός μαζί με διαχειριστή'; cat "$out/block"; exit 1; }
wait $a || { echo 'FAIL: διαχειριστής μαζί με αποκλεισμό'; cat "$out/ban"; exit 1; }
[ "$(left)" = 0 ]
"${psql[@]}" >/dev/null -c "delete from auth.users where id::text like '%0000000000e_'"
rm -rf "$out"; echo 'JOB SAFETY RACE OK'
