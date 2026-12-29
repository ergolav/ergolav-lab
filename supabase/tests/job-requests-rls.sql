-- Έλεγχος των αιτημάτων πελάτη → τεχνικού (20261223000000_job_requests.sql). Τρέχει ολόκληρο στο SQL Editor (dev, μετά prod)
-- και στο supabase/tests/run-local.sh. Πλασματικοί λογαριασμοί, όλα σε μία συναλλαγή που ακυρώνεται (rollback): δεν μένει τίποτα.
-- Επιτυχία = «JOB REQUESTS RLS OK». Αποτυχία = κόκκινο σφάλμα «FAIL: …».
begin;
do $$ begin      -- με την 20261229000000: όλοι εγκεκριμένοι, όσο κρατά η δοκιμή
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades') then
    execute $q$alter table public.job_testers alter column trades set default '{*}'$q$;
  end if;
end $$;

do $$ begin
  if exists (select 1 from public.job_requests) then
    raise exception 'ΣΤΑΜΑΤΑ: υπάρχουν ήδη αιτήματα δοκιμής. Το test τρέχει μόνο αμέσως μετά τη migration. Δεν χάλασε τίποτα.';
  end if;
end $$;

insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'job-' || k || '@example.invalid', 'authenticated', 'authenticated'
from unnest(array['c1', 'c2', 'f1', 'f2', 'f3', 'f9']) k;
-- c1, c2: πελάτες. f1: θα διαλεχτεί. f2: απαντά, δεν διαλέγεται. f3: δεν απαντά. f9: λογαριασμός εκτός δοκιμής.
insert into public.job_testers (user_id)
select id from auth.users where email in ('job-c1@example.invalid', 'job-c2@example.invalid', 'job-f1@example.invalid', 'job-f2@example.invalid', 'job-f3@example.invalid');

create function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', case when k is null then '' else
    format('{"sub":"00000000-0000-4000-8000-0000000000%s","role":"authenticated"}', k) end, true);
end $$;
-- Πρέπει να αποτύχει, με αυτό το μήνυμα (ή «permission denied»), και το σφάλμα να μην έχει στοιχεία του πελάτη.
create function pg_temp.refused(sql text, want text) returns void language plpgsql as $$
declare m text; d text; h text;
begin
  begin
    execute sql;
  exception when others then
    get stacked diagnostics m = message_text, d = pg_exception_detail, h = pg_exception_hint;
    if (m || d || h) ~ 'Μυστική|6900000001' then raise exception 'FAIL: στοιχεία μέσα σε σφάλμα: %', sql; end if;
    if m !~ want then raise exception 'FAIL: άλλο σφάλμα «%» αντί για «%»: %', m, want, sql; end if;
    return;
  end;
  raise exception 'FAIL: έπρεπε να αρνηθεί: %', sql;
end $$;
-- Ό,τι μπορεί να διαβάσει ο τωρινός χρήστης από παντού, σε ένα κείμενο.
create function pg_temp.sees() returns text language plpgsql as $$
declare t text;
begin
  select concat_ws('|', public.job_sync()::text,
    (select string_agg(concat_ws(',', id, trade, jobs, details, area, place, floor, needed, hours, want, budget, offers, status, picked_reply), ';') from public.job_requests),
    (select string_agg(concat_ws(',', request_id, name, phone, contact), ';') from public.job_request_contacts),
    (select string_agg(concat_ws(',', id, request_id, name, available, price, note), ';') from public.job_replies),
    (select string_agg(concat_ws(',', request_id, quote_id, total, labor, lines, status), ';') from public.job_quotes)) into t;
  return t;
end $$;
create function pg_temp.check_that(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; end $$;
grant execute on function pg_temp.as_user(text), pg_temp.refused(text, text), pg_temp.sees(), pg_temp.check_that(boolean, text) to anon, authenticated;

-- ── anon: τίποτα ──
select pg_temp.as_user(null);
set local role anon;
select pg_temp.refused('select id from public.' || t, 'permission denied') from unnest(array['job_requests', 'job_replies']) t;
select pg_temp.refused('select request_id from public.' || t, 'permission denied') from unnest(array['job_request_contacts', 'job_quotes']) t;
select pg_temp.refused('select user_id from public.job_testers', 'permission denied');
select pg_temp.refused('select public.' || f, 'permission denied') from unnest(array['job_sync()', 'job_member()', 'job_relation(gen_random_uuid())',
  'job_create(gen_random_uuid(), ''{}'', ''a'', ''b'', ''c'')', 'job_reply(gen_random_uuid(), ''a'', ''b'', '''', '''')', 'job_pick(gen_random_uuid(), gen_random_uuid())',
  'job_send_quote(gen_random_uuid(), ''q'', 1, 1, ''[]'')', 'job_accept(gen_random_uuid(), 1)', 'job_close(gen_random_uuid())', 'job_caller()', 'purge_job_requests()']) f;
reset role;

-- ── Ο πελάτης c1 φτιάχνει αίτημα ──
select pg_temp.as_user('c1');
set local role authenticated;
select public.job_create('aaaaaaaa-0000-4000-8000-000000000001', '{"trade":"Υδραυλικός","jobs":["Διαρροή"],"text":"Στάζει","area":"Παγκράτι","place":"Σπίτι","floor":"3","when":"Σήμερα","hours":["Πρωί"],"want":[],"budget":"Έως 100 €","offers":"","name":"Μυστική","phone":"6900000001"}', 'Μυστική Πελάτισσα', '690 000 0001 / 6900000001', 'Viber');
select public.job_create('aaaaaaaa-0000-4000-8000-000000000001', '{"trade":"Υδραυλικός","area":"Αλλού"}', 'Άλλο', '6900000002', 'Viber');      -- διπλό πάτημα
select pg_temp.check_that((select count(*) = 1 and min(area) = 'Παγκράτι' from public.job_requests), 'διπλό πάτημα έφτιαξε δεύτερο ή άλλαξε το πρώτο');
select pg_temp.check_that(public.job_sync() #>> '{mine,0,contact,name}' = 'Μυστική Πελάτισσα', 'ο πελάτης δεν βλέπει τα δικά του στοιχεία');
select pg_temp.check_that(jsonb_array_length(public.job_sync() -> 'near') = 0, 'το δικό του αίτημα φαίνεται σαν δουλειά');
select pg_temp.refused($s$select public.job_reply('aaaaaaaa-0000-4000-8000-000000000001', 'Εγώ', 'τώρα', '', '')$s$, 'job_own');
-- Λάθος στοιχεία: άρνηση χωρίς να γραφτούν πουθενά
select pg_temp.refused($s$select public.job_create(gen_random_uuid(), '{"trade":"Υδραυλικός","area":"Α"}', 'Μυστική', '690', 'Viber')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_create(gen_random_uuid(), '{"trade":"Υδραυλικός","area":"Α"}', repeat('Μυστική', 20), '6900000001', 'Viber')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_create(gen_random_uuid(), '{"area":"Α"}', 'Μυστική', '6900000001', 'Viber')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_create(gen_random_uuid(), jsonb_build_object('trade', 'Υδραυλικός', 'area', 'Α', 'text', repeat('α', 601)), 'Μυστική', '6900000001', 'Viber')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_create(gen_random_uuid(), '{"trade":"Υδραυλικός","area":"Α","jobs":[{"x":1}]}', 'Μυστική', '6900000001', 'Viber')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_create(gen_random_uuid(), '{"trade":"Υδραυλικός","area":"Α","jobs":"x"}', 'Μυστική', '6900000001', 'Viber')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_create(null, '{"trade":"Υδραυλικός","area":"Α"}', 'Μυστική', '6900000001', 'Viber')$s$, 'job_invalid');
-- Απευθείας στους πίνακες: μόνο ανάγνωση, και όχι το user_id
select pg_temp.refused(s, 'permission denied') from unnest(array[
  $s$insert into public.job_requests (id, user_id, trade, area) values (gen_random_uuid(), auth.uid(), 'Υδραυλικός', 'Α')$s$,
  $s$update public.job_requests set status = 'won'$s$, $s$delete from public.job_requests$s$, $s$select user_id from public.job_requests$s$, $s$select * from public.job_requests$s$,
  $s$insert into public.job_testers values ('00000000-0000-4000-8000-0000000000f9')$s$, $s$delete from public.job_testers$s$,
  $s$update public.job_request_contacts set phone = '6900000003'$s$, $s$insert into public.job_replies (request_id, user_id, name, available) values ('aaaaaaaa-0000-4000-8000-000000000001', auth.uid(), 'x', 'y')$s$,
  $s$update public.job_quotes set status = 'won'$s$, $s$select public.job_caller()$s$, $s$select public.job_texts('[]')$s$, $s$select quote_seq from public.job_requests$s$, $s$select public.purge_job_requests()$s$, $s$truncate public.job_requests$s$]) s;
select pg_temp.check_that((select count(*) = 1 from public.job_testers), 'βλέπει και άλλους στη λίστα της δοκιμής');
-- Έως 3 ανοιχτά
select public.job_create(('aaaaaaaa-0000-4000-8000-00000000000' || n)::uuid, '{"trade":"Βαψίματα","area":"Α"}', 'Μυστική', '6900000001', 'Viber') from generate_series(2, 3) n;
select pg_temp.refused($s$select public.job_create(gen_random_uuid(), '{"trade":"Βαψίματα","area":"Α"}', 'Μυστική', '6900000001', 'Viber')$s$, 'job_limit_open');
select public.job_close(('aaaaaaaa-0000-4000-8000-00000000000' || n)::uuid) from generate_series(2, 3) n;
select pg_temp.refused($s$select public.job_create('aaaaaaaa-0000-4000-8000-000000000002', '{"trade":"Βαψίματα","area":"Α"}', 'Μυστική', '6900000001', 'Viber')$s$, 'job_not_open');
select pg_temp.refused($s$select public.job_pick('aaaaaaaa-0000-4000-8000-000000000002', gen_random_uuid())$s$, 'job_not_open');
select pg_temp.refused($s$select public.job_accept('aaaaaaaa-0000-4000-8000-000000000002', 1)$s$, 'job_not_open');
-- Έως 10 τη μέρα, ακόμα κι αν τα κλείνει
do $$ declare x uuid; begin
  for n in 1..7 loop x := gen_random_uuid(); perform public.job_create(x, '{"trade":"Βαψίματα","area":"Α"}', 'Μυστική', '6900000001', 'Viber'); perform public.job_close(x); end loop;
end $$;
select pg_temp.refused($s$select public.job_create(gen_random_uuid(), '{"trade":"Βαψίματα","area":"Α"}', 'Μυστική', '6900000001', 'Viber')$s$, 'job_limit_day');
reset role;
select pg_temp.check_that((select count(*) = 1 from public.job_request_contacts), 'το κλείσιμο άφησε στοιχεία επικοινωνίας');

-- ── Εκτός δοκιμής: τίποτα ──
select pg_temp.as_user('f9');
set local role authenticated;
select pg_temp.check_that(public.job_sync() - 'tech' = '{"mine":[],"near":[],"member":false}', 'λογαριασμός εκτός δοκιμής βλέπει κάτι');
select pg_temp.check_that(pg_temp.sees() !~ 'Παγκράτι|Μυστική|6900000001', 'λογαριασμός εκτός δοκιμής διαβάζει πίνακα');
select pg_temp.refused($s$select public.job_reply('aaaaaaaa-0000-4000-8000-000000000001', 'Χ', 'τώρα', '', '')$s$, 'job_not_member');
select pg_temp.refused($s$select public.job_create(gen_random_uuid(), '{"trade":"Βαψίματα","area":"Α"}', 'Μυστική', '6900000001', 'Viber')$s$, 'job_not_member');
reset role;

-- ── Τεχνικοί: βλέπουν το αίτημα, ποτέ όνομα ή τηλέφωνο ──
select pg_temp.as_user('f2');
set local role authenticated;
select pg_temp.check_that(public.job_sync() #>> '{near,0,area}' = 'Παγκράτι', 'ο τεχνικός δεν βλέπει το ανοιχτό αίτημα');
select pg_temp.check_that(pg_temp.sees() !~ 'Μυστική|690', 'όνομα ή τηλέφωνο πριν απαντήσει');
select public.job_reply('aaaaaaaa-0000-4000-8000-000000000001', 'Τεχνικός Δύο', 'αύριο', '80', 'ΣΗΜΕΙΩΣΗ2');
select public.job_reply('aaaaaaaa-0000-4000-8000-000000000001', 'Τεχνικός Δύο', 'αύριο', '80', 'ΣΗΜΕΙΩΣΗ2');      -- διπλό πάτημα
select pg_temp.refused($s$select public.job_reply('aaaaaaaa-0000-4000-8000-000000000001', 'Τεχνικός Δύο', 'μεθαύριο', '', '')$s$, 'job_already_replied');
select pg_temp.refused($s$select public.job_reply(gen_random_uuid(), 'Τεχνικός Δύο', 'αύριο', '', '')$s$, 'job_not_open');
select pg_temp.refused($s$select public.job_reply('aaaaaaaa-0000-4000-8000-000000000001', '', 'αύριο', '', '')$s$, 'job_invalid');
select pg_temp.check_that((select count(*) = 1 from public.job_replies), 'δύο απαντήσεις από τον ίδιο');
select pg_temp.check_that(pg_temp.sees() !~ 'Μυστική|690', 'όνομα ή τηλέφωνο αφού απάντησε');
-- Δεν διαλέγει τον εαυτό του, δεν στέλνει προσφορά, δεν αποδέχεται, δεν κλείνει
select pg_temp.refused($s$select public.job_pick('aaaaaaaa-0000-4000-8000-000000000001', (select id from public.job_replies limit 1))$s$, 'job_not_yours');
select pg_temp.refused($s$select public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q', 100, 0, '[]')$s$, 'job_not_yours');
select pg_temp.refused($s$select public.job_accept('aaaaaaaa-0000-4000-8000-000000000001', 1)$s$, 'job_not_yours');
select public.job_close('aaaaaaaa-0000-4000-8000-000000000001');
select pg_temp.check_that((select status = 'open' from public.job_requests), 'άλλος έκλεισε το αίτημα');
reset role;
select pg_temp.as_user('f1');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees() !~ 'ΣΗΜΕΙΩΣΗ2|Τεχνικός Δύο', 'ο ένας τεχνικός βλέπει την απάντηση του άλλου');
select public.job_reply('aaaaaaaa-0000-4000-8000-000000000001', 'Τεχνικός Ένα', 'σήμερα', '70', '');
reset role;

-- ── Ο πελάτης βλέπει και τις δύο, χωρίς τους λογαριασμούς τους, και διαλέγει ──
select pg_temp.as_user('c2');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees() !~ 'Μυστική|690|Τεχνικός', 'άλλος πελάτης βλέπει στοιχεία ή απαντήσεις');
select public.job_create('aaaaaaaa-0000-4000-8000-0000000000c2', '{"trade":"Βαψίματα","area":"Κυψέλη"}', 'Άλλος Πελάτης', '6900000009', 'Viber');
select pg_temp.refused($s$select public.job_create('aaaaaaaa-0000-4000-8000-000000000001', '{"trade":"Βαψίματα","area":"Α"}', 'Χ', '6900000009', 'Viber')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_pick('aaaaaaaa-0000-4000-8000-000000000001', gen_random_uuid())$s$, 'job_not_yours');
reset role;
select pg_temp.as_user('c1');
set local role authenticated;
select pg_temp.check_that(jsonb_array_length(public.job_sync() #> '{mine,0,replies}') = 2, 'ο πελάτης δεν βλέπει και τις δύο απαντήσεις');
select pg_temp.check_that(pg_temp.sees() !~ '0000000000f[12]', 'ο πελάτης βλέπει λογαριασμό τεχνικού');
select pg_temp.refused($s$select public.job_pick('aaaaaaaa-0000-4000-8000-0000000000c2', (select id from public.job_replies limit 1))$s$, 'job_not_yours');
select pg_temp.refused($s$select public.job_pick('aaaaaaaa-0000-4000-8000-000000000001', gen_random_uuid())$s$, 'job_invalid');
select public.job_pick('aaaaaaaa-0000-4000-8000-000000000001', (select id from public.job_replies where name = 'Τεχνικός Ένα'));
select public.job_pick('aaaaaaaa-0000-4000-8000-000000000001', (select id from public.job_replies where name = 'Τεχνικός Ένα'));
select pg_temp.refused($s$select public.job_pick('aaaaaaaa-0000-4000-8000-000000000001', (select id from public.job_replies where name = 'Τεχνικός Δύο'))$s$, 'job_taken');
select pg_temp.refused($s$select public.job_accept('aaaaaaaa-0000-4000-8000-000000000001', 1)$s$, 'job_quote_changed');
reset role;

-- ── Μετά την επιλογή ──
select pg_temp.as_user('f3');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees() !~ 'Μυστική|6900|Παγκράτι|Τεχνικός', 'τρίτος τεχνικός βλέπει αίτημα που δόθηκε');
select pg_temp.refused($s$select public.job_reply('aaaaaaaa-0000-4000-8000-000000000001', 'Τρίτος', 'τώρα', '', '')$s$, 'job_not_open');
select pg_temp.check_that(public.job_relation('aaaaaaaa-0000-4000-8000-000000000001') is null, 'σχέση χωρίς να υπάρχει');
reset role;
select pg_temp.as_user('f2');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees() !~ 'Μυστική|690|Τεχνικός Ένα', 'ο τεχνικός που ΔΕΝ διαλέχτηκε βλέπει στοιχεία');
select pg_temp.check_that((select count(*) = 0 from public.job_request_contacts), 'γραμμή επικοινωνίας σε τεχνικό που δεν διαλέχτηκε');
select pg_temp.check_that((select count(*) = 0 from public.job_request_contacts where phone like '69%' or name is not null or request_id is not null), 'φίλτρο στα στοιχεία');
select pg_temp.check_that((select n ->> 'status' = 'picked' and n ->> 'rel' = 'replied' from jsonb_array_elements(public.job_sync() -> 'near') n where n ->> 'area' = 'Παγκράτι'), 'δεν μαθαίνει ότι δόθηκε αλλού');
select pg_temp.refused($s$select public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q', 100, 0, '[]')$s$, 'job_not_yours');
reset role;
select pg_temp.as_user('f1');
set local role authenticated;
select pg_temp.check_that((select n #>> '{contact,name}' = 'Μυστική Πελάτισσα' and n ->> 'rel' = 'picked' from jsonb_array_elements(public.job_sync() -> 'near') n where n ->> 'area' = 'Παγκράτι'), 'ο τεχνικός που διαλέχτηκε δεν βλέπει τα στοιχεία');
select pg_temp.check_that(pg_temp.sees() !~ 'Άλλος Πελάτης|6900000009', 'ο τεχνικός που διαλέχτηκε βλέπει και άλλον πελάτη');
select pg_temp.refused($s$select public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q', 0, 0, '[]')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q', 100, 0, '[{"name":"x","mat":"5"}]')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q', 100, 0, '[{"name":"x","mat":-5}]')$s$, 'job_invalid');
select pg_temp.refused($s$select public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q', 100, 0, '[5]')$s$, 'job_invalid');
select pg_temp.check_that(public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q1', 12400, 8000, '[{"name":"Μπαταρία","mat":2000,"secret":"x"}]') = 1, 'πρώτη προσφορά');
select pg_temp.check_that(public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q1', 12400, 8000, '[{"name":"Μπαταρία","mat":2000}]') = 1, 'ίδια προσφορά: ίδια version');
select pg_temp.check_that(public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q1', 13000, 8000, '[{"name":"Μπαταρία","mat":2500}]') = 2, 'διορθωμένη προσφορά');
select pg_temp.check_that((select lines = '[{"name":"Μπαταρία","mat":2500}]' from public.job_quotes), 'αποθηκεύτηκε κάτι παραπάνω από όνομα και ποσό');
select pg_temp.refused($s$select public.job_accept('aaaaaaaa-0000-4000-8000-000000000001', 2)$s$, 'job_not_yours');
reset role;
select pg_temp.as_user('f2');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees() !~ '13000|Μπαταρία', 'άλλος τεχνικός βλέπει την προσφορά');
reset role;

-- Βγήκε από τη δοκιμή ο τεχνικός που είχε διαλεχτεί: δεν βλέπει πια τίποτα
delete from public.job_testers where user_id = '00000000-0000-4000-8000-0000000000f1';
select pg_temp.as_user('f1');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees() !~ 'Μυστική|690|Παγκράτι', 'εκτός δοκιμής και βλέπει ακόμα στοιχεία');
reset role;
insert into public.job_testers (user_id) values ('00000000-0000-4000-8000-0000000000f1');

-- ── Αποδοχή: μόνο αυτή που είδε, μία φορά, και μετά κλειδώνει ──
select pg_temp.as_user('c1');
set local role authenticated;
select pg_temp.refused($s$select public.job_accept('aaaaaaaa-0000-4000-8000-000000000001', 1)$s$, 'job_quote_changed');
select public.job_accept('aaaaaaaa-0000-4000-8000-000000000001', 2);
select public.job_accept('aaaaaaaa-0000-4000-8000-000000000001', 2);
select pg_temp.check_that(public.job_sync() #>> '{mine,0,quote,status}' = 'won', 'η αποδοχή δεν γράφτηκε');
select public.job_close('aaaaaaaa-0000-4000-8000-000000000001');
select pg_temp.check_that((select status = 'won' from public.job_requests where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'κλείσιμο μετά την αποδοχή');
reset role;
select pg_temp.as_user('f1');
set local role authenticated;
select pg_temp.refused($s$select public.job_send_quote('aaaaaaaa-0000-4000-8000-000000000001', 'q1', 99900, 8000, '[]')$s$, 'job_quote_locked');
select pg_temp.check_that((select total = 13000 and status = 'won' from public.job_quotes), 'η προσφορά άλλαξε μετά την αποδοχή');
reset role;

-- ── Λήξη: κρύβεται, δεν δέχεται απάντηση ή επιλογή ──
select pg_temp.as_user('f2');
set local role authenticated;
select public.job_reply('aaaaaaaa-0000-4000-8000-0000000000c2', 'Τεχνικός Δύο', 'αύριο', '', '');
reset role;
update public.job_requests set expires_at = now() - interval '1 minute' where id = 'aaaaaaaa-0000-4000-8000-0000000000c2';
select pg_temp.as_user('f3');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees() !~ 'Κυψέλη', 'ληγμένο αίτημα φαίνεται');
select pg_temp.refused($s$select public.job_reply('aaaaaaaa-0000-4000-8000-0000000000c2', 'Τρίτος', 'τώρα', '', '')$s$, 'job_not_open');
reset role;

select pg_temp.as_user('c2');
set local role authenticated;
select pg_temp.refused($s$select public.job_pick('aaaaaaaa-0000-4000-8000-0000000000c2', (select id from public.job_replies where request_id = 'aaaaaaaa-0000-4000-8000-0000000000c2'))$s$, 'job_not_open');
reset role;

-- ── Έως 30 απαντήσεις τη μέρα ──
insert into public.job_requests (id, user_id, trade, area)
select ('bbbbbbbb-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-4000-8000-0000000000c2', 'Βαψίματα', 'Α' from generate_series(1, 31) n;
select pg_temp.as_user('f3');
set local role authenticated;
select public.job_reply(('bbbbbbbb-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'Τρίτος', 'τώρα', '', '') from generate_series(1, 30) n;
select pg_temp.refused($s$select public.job_reply('bbbbbbbb-0000-4000-8000-000000000031', 'Τρίτος', 'τώρα', '', '')$s$, 'job_limit_day');
reset role;

-- ── Καθάρισμα ──
insert into public.job_requests (id, user_id, trade, area, status, picked_reply, picked_at, updated_at, expires_at)
select ('cccccccc-0000-4000-8000-00000000000' || k)::uuid, '00000000-0000-4000-8000-0000000000c2', 'Καθάρισμα', 'Α', st,
  case when st in ('picked', 'won') then gen_random_uuid() end, case when st in ('picked', 'won') then now() end, now() - make_interval(days => age), now() - make_interval(days => age - 14)
from (values (1, 'open', 0), (2, 'open', 43), (3, 'open', 45), (4, 'closed', 29), (5, 'closed', 31), (6, 'picked', 89), (7, 'picked', 91), (8, 'won', 89), (9, 'won', 91)) v(k, st, age);
insert into public.job_request_contacts (request_id, user_id, name, phone)
select id, user_id, 'Δοκιμή', '6900000008' from public.job_requests where trade = 'Καθάρισμα' and status <> 'closed';
select public.purge_job_requests();
select pg_temp.check_that((select string_agg(right(id::text, 1), '' order by id) = '12468' from public.job_requests where trade = 'Καθάρισμα'), 'το καθάρισμα έσβησε λάθος αιτήματα');
select pg_temp.check_that((select string_agg(right(request_id::text, 1), '' order by request_id) = '168' from public.job_request_contacts where name = 'Δοκιμή'), 'το καθάρισμα έσβησε ή κράτησε λάθος στοιχεία');
delete from public.job_requests where trade = 'Καθάρισμα';
select pg_temp.check_that(not exists (select 1 from public.job_request_contacts where request_id = 'aaaaaaaa-0000-4000-8000-0000000000c2'), 'ληγμένο αίτημα κρατά στοιχεία επικοινωνίας');
select pg_temp.check_that(exists (select 1 from public.job_request_contacts where request_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'το καθάρισμα έσβησε ζωντανά στοιχεία');

-- ── Διαγραφή λογαριασμού ──
-- Τεχνικός που είχε διαλεχτεί αλλά η δουλειά δεν έκλεισε: το αίτημα ξανανοίγει.
select pg_temp.as_user('c2');
set local role authenticated;
select public.job_pick('bbbbbbbb-0000-4000-8000-000000000001', (select id from public.job_replies where request_id = 'bbbbbbbb-0000-4000-8000-000000000001'));
select public.job_pick('bbbbbbbb-0000-4000-8000-000000000002', (select id from public.job_replies where request_id = 'bbbbbbbb-0000-4000-8000-000000000002'));
reset role;
select pg_temp.as_user('f3');
set local role authenticated;
select pg_temp.check_that(public.job_send_quote(('bbbbbbbb-0000-4000-8000-00000000000' || n)::uuid, 'f3q', 100, 0, '[]') = 1, 'πρώτη προσφορά του f3') from generate_series(1, 2) n;
reset role;
-- Κλείσιμο από τον πελάτη μετά την επιλογή: φεύγουν προσφορά και στοιχεία
select pg_temp.as_user('c2');
set local role authenticated;
select public.job_close('bbbbbbbb-0000-4000-8000-000000000002');
reset role;
select pg_temp.check_that(not exists (select 1 from public.job_quotes where request_id = 'bbbbbbbb-0000-4000-8000-000000000002')
  and (select status = 'closed' from public.job_requests where id = 'bbbbbbbb-0000-4000-8000-000000000002'), 'το κλείσιμο άφησε την προσφορά');
update public.job_requests set expires_at = now() - interval '1 day' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
delete from auth.users where id = '00000000-0000-4000-8000-0000000000f3';
select pg_temp.check_that((select status = 'open' and picked_reply is null and expires_at > now() + interval '6 days' from public.job_requests where id = 'bbbbbbbb-0000-4000-8000-000000000001'), 'έφυγε ο τεχνικός και το αίτημα έμεινε κλειδωμένο');
select pg_temp.check_that(not exists (select 1 from public.job_replies where name = 'Τρίτος'), 'έμειναν απαντήσεις σβησμένου τεχνικού');
select pg_temp.check_that(not exists (select 1 from public.job_quotes where quote_id = 'f3q'), 'έμεινε προσφορά σβησμένου τεχνικού');
-- Ο επόμενος τεχνικός στο ίδιο αίτημα: η αρίθμηση συνεχίζει, παλιά οθόνη δεν αποδέχεται άλλη προσφορά
select pg_temp.as_user('f2');
set local role authenticated;
select public.job_reply('bbbbbbbb-0000-4000-8000-000000000001', 'Τεχνικός Δύο', 'αύριο', '', '');
reset role;
select pg_temp.as_user('c2');
set local role authenticated;
select public.job_pick('bbbbbbbb-0000-4000-8000-000000000001', (select id from public.job_replies where request_id = 'bbbbbbbb-0000-4000-8000-000000000001'));
reset role;
select pg_temp.as_user('f2');
set local role authenticated;
select pg_temp.check_that(public.job_send_quote('bbbbbbbb-0000-4000-8000-000000000001', 'f2q', 999900, 0, '[]') = 2, 'η αρίθμηση ξεκίνησε από την αρχή');
reset role;
select pg_temp.as_user('c2');
set local role authenticated;
select pg_temp.refused($s$select public.job_accept('bbbbbbbb-0000-4000-8000-000000000001', 1)$s$, 'job_quote_changed');
reset role;
-- Έφυγε ο τεχνικός μιας κλεισμένης δουλειάς: μένει κλειστή, χωρίς στοιχεία του πελάτη
delete from auth.users where id = '00000000-0000-4000-8000-0000000000f1';
select pg_temp.check_that((select status = 'closed' from public.job_requests where id = 'aaaaaaaa-0000-4000-8000-000000000001')
  and not exists (select 1 from public.job_request_contacts where request_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'έφυγε ο τεχνικός κλεισμένης δουλειάς και έμειναν στοιχεία');
-- Με τη σειρά του delete-account, ως service_role
set local role service_role;
delete from public.job_quotes where user_id = '00000000-0000-4000-8000-0000000000c1';
delete from public.job_replies where user_id = '00000000-0000-4000-8000-0000000000c1';
delete from public.job_request_contacts where user_id = '00000000-0000-4000-8000-0000000000c1';
delete from public.job_requests where user_id = '00000000-0000-4000-8000-0000000000c1';
delete from public.job_testers where user_id = '00000000-0000-4000-8000-0000000000c1';
reset role;
select pg_temp.check_that(not exists (select 1 from public.job_requests where user_id = '00000000-0000-4000-8000-0000000000c1')
  and not exists (select 1 from public.job_request_contacts where name ~ 'Μυστική') and not exists (select 1 from public.job_quotes where quote_id = 'q1'), 'έμειναν δεδομένα του πελάτη');

-- ── Κάθε πίνακας έχει RLS και τίποτα δεν είναι ανοιχτό στον anon ──
select pg_temp.check_that((select count(*) >= 5 and bool_and(relrowsecurity) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'job\_%'), 'πίνακας χωρίς RLS');
select pg_temp.check_that(not exists (select 1 from information_schema.column_privileges where table_schema = 'public' and table_name like 'job\_%'
  and (grantee in ('anon', 'PUBLIC') or (grantee = 'authenticated' and (privilege_type <> 'SELECT' or (column_name = 'user_id' and table_name <> 'job_testers'))))), 'παραπάνω δικαιώματα');

select pg_temp.check_that((select count(*) >= 10 and bool_and(privilege_type in ('SELECT', 'DELETE')) from information_schema.role_table_grants
  where table_schema = 'public' and table_name like 'job\_%' and grantee = 'service_role'), 'το service_role έχει άλλα δικαιώματα');

select pg_temp.check_that(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('job_reply_gone', 'purge_job_requests', 'job_caller', 'job_texts')
  and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))), 'εσωτερική συνάρτηση ανοιχτή στην εφαρμογή');
select pg_temp.check_that((select count(*) = 2 from pg_attribute where attrelid = 'public.job_request_contacts'::regclass and attname in ('name', 'phone') and attstattarget = 0), 'στατιστικά στα στοιχεία επικοινωνίας');
select pg_temp.check_that(not exists (select 1 from public.job_quotes q where not exists (select 1 from public.job_replies y where y.id = q.reply_id)), 'προσφορά χωρίς απάντηση');

select 'JOB REQUESTS RLS OK' as result;
rollback;
