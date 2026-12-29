-- Έλεγχος της ειδοποίησης «ο πελάτης αποδέχτηκε την προσφορά» (20261227000000_job_note_won.sql): πάει μόνο στον τεχνικό που την έστειλε.
-- Τρέχει ολόκληρο στο SQL Editor (dev, μετά prod), και με αληθινές συσκευές και αιτήματα στη βάση. Πλασματικοί λογαριασμοί, όλα σε μία
-- συναλλαγή που ακυρώνεται (rollback): δεν μένει τίποτα και δεν φεύγει καμία ειδοποίηση. Οι άλλες τρεις: job-notes-rls.sql, όπως πριν.
-- Επιτυχία = «JOB NOTE WON RLS OK». Αποτυχία = κόκκινο σφάλμα «FAIL: …».
begin;
do $$ begin      -- με την 20261229000000: όλοι εγκεκριμένοι, όσο κρατά η δοκιμή
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades') then
    execute $q$alter table public.job_testers alter column trades set default '{*}'$q$;
  end if;
end $$;

insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'won-' || k || '@example.invalid', 'authenticated', 'authenticated'
from unnest(array['91', '92', '93', '94', '99']) k;      -- 91: πελάτης, 92 και 93: τεχνικοί, 94: άλλος πελάτης, 99: εκτός δοκιμής
insert into public.job_testers (user_id) select id from auth.users where email ~ '^won-9[1-4]@example.invalid$';

create function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', format('{"sub":"00000000-0000-4000-8000-0000000000%s","role":"authenticated"}', k), true);
end $$;
create function pg_temp.check_that(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; end $$;
create function pg_temp.refused(sql text, want text) returns void language plpgsql as $$
declare m text;
begin
  begin execute sql;
  exception when others then
    get stacked diagnostics m = message_text;
    if m !~ want then raise exception 'FAIL: άλλο σφάλμα «%» αντί για «%»: %', m, want, left(sql, 200); end if;
    return;
  end;
  raise exception 'FAIL: έπρεπε να αρνηθεί: %', left(sql, 200);
end $$;
create function pg_temp.r(n integer) returns uuid language sql as $$ select ('99999999-0000-4000-8000-00000000000' || n)::uuid $$;
create function pg_temp.on_(n text, trades text[], mine boolean) returns void language sql as $$
  select public.job_note_on('https://fcm.googleapis.com/fcm/send/ergolav-won:' || n, 'B' || rpad(n, 86, '_'), rpad(n, 22, '-'), trades, mine) $$;
-- Σε ποιες συσκευές θα πήγαινε. '-' = δεν στέλνεται.
create function pg_temp.list(x jsonb) returns text language sql as $$
  select case when x is null then '-' else coalesce((select string_agg(split_part(d ->> 'endpoint', 'ergolav-won:', 2), ' ' order by d ->> 'endpoint') from jsonb_array_elements(x -> 'devices') d), '') end $$;
create function pg_temp.take(k text, kind text, id uuid) returns text language sql as $$
  select pg_temp.list(public.job_note_take(('00000000-0000-4000-8000-0000000000' || k)::uuid, kind, id)) $$;
grant execute on function pg_temp.as_user(text), pg_temp.check_that(boolean, text), pg_temp.refused(text, text), pg_temp.r(integer), pg_temp.on_(text, text[], boolean),
  pg_temp.list(jsonb), pg_temp.take(text, text, uuid) to anon, authenticated, service_role;

-- ── Συσκευές: ο 92 έχει δύο που θέλουν τις προσωπικές και μία που θέλει μόνο νέα αιτήματα ──
select pg_temp.as_user('91');
set local role authenticated;
select pg_temp.on_('c', '{}', true);
reset role;
select pg_temp.as_user('92');
set local role authenticated;
select pg_temp.on_('t', '{Δοκιμή Α}', true);
select pg_temp.on_('w', '{}', true);
select pg_temp.on_('u', '{Δοκιμή Α}', false);
reset role;
select pg_temp.as_user('93');
set local role authenticated;
select pg_temp.on_('v', '{Δοκιμή Α}', true);
reset role;

-- ── Τρία αιτήματα του 91. Απαντούν και οι δύο τεχνικοί, διαλέγει παντού τον 92, και εκείνος στέλνει προσφορά ──
select pg_temp.as_user('91');
set local role authenticated;
select public.job_create(pg_temp.r(n), '{"trade": "Δοκιμή Α", "area": "Κυψέλη", "jobs": ["Πέφτει το ρελέ", "Άλλο"], "when": "Σήμερα", "text": "ΚΡΥΦΟ κείμενο"}', 'ΚΡΥΦΟ Όνομα', '6900000000', 'Viber') from generate_series(1, 3) n;
reset role;
select pg_temp.as_user('92');
set local role authenticated;
select public.job_reply(pg_temp.r(n), 'ΚΡΥΦΟΣ Ένας', 'ΚΡΥΦΟ αύριο', '70', 'ΚΡΥΦΗ σημείωση') from generate_series(1, 3) n;
reset role;
select pg_temp.as_user('93');
set local role authenticated;
select public.job_reply(pg_temp.r(n), 'ΚΡΥΦΟΣ Δύο', 'ΚΡΥΦΟ τώρα', '80', '') from generate_series(1, 3) n;
reset role;
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(1)) = '-', 'πριν διαλέξει');
select pg_temp.as_user('91');
set local role authenticated;
select public.job_pick(pg_temp.r(n), (select id from public.job_replies where request_id = pg_temp.r(n) and name = 'ΚΡΥΦΟΣ Ένας')) from generate_series(1, 3) n;
reset role;
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(1)) = '-', 'πριν από την προσφορά');
select pg_temp.as_user('92');
set local role authenticated;
select public.job_send_quote(pg_temp.r(n), 'q' || n, 7000, 7000, '[]') from generate_series(1, 3) n;
select public.job_send_quote(pg_temp.r(1), 'q1', 9000, 9000, '[]');      -- την αλλάζει: ο πελάτης αποδέχεται τη δεύτερη
reset role;
select pg_temp.check_that(pg_temp.take(k, 'won', pg_temp.r(1)) = '-', 'πριν την αποδεχτεί: ' || k) from unnest(array['91', '92', '93', '94', '99']) k;

-- ── Την αποδέχτηκε → μόνο ο 92, στις συσκευές που θέλουν τις προσωπικές, μόνο αν το πει ο 91, και μία φορά ──
select pg_temp.as_user('91');
set local role authenticated;
select public.job_accept(pg_temp.r(1), 2);
select pg_temp.refused($s$select public.job_note_take(auth.uid(), 'won', pg_temp.r(1))$s$, 'permission denied');
reset role;
create temp table got (x jsonb) on commit drop;
grant select, insert on got to service_role;
set local role service_role;
select pg_temp.check_that(pg_temp.take(k, 'won', pg_temp.r(1)) = '-', 'αποδοχή από άλλον: ' || k) from unnest(array['92', '93', '94', '99']) k;
select pg_temp.check_that(public.job_note_take(null, 'won', pg_temp.r(1)) is null and pg_temp.take('91', 'won', null) = '-' and pg_temp.take('91', 'won', gen_random_uuid()) = '-', 'άγνωστο ή κενό');
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(2)) = '-', 'αίτημα που δεν έχει αποδεχτεί');
insert into got select public.job_note_take('00000000-0000-4000-8000-000000000091', 'won', pg_temp.r(1));
select pg_temp.check_that((select pg_temp.list(x) from got) = 't w', 'πήγε αλλού: ' || (select pg_temp.list(x) from got));
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(1)) = '-', 'δεύτερη φορά');
reset role;
-- Το μήνυμα: τι δουλειά, πού, πότε. Τίποτα από όσα έγραψε ο ένας για τον άλλον.
select pg_temp.check_that((select (x -> 'note') - 'id' = jsonb_build_object('kind', 'won', 'request', pg_temp.r(1), 'trade', 'Δοκιμή Α', 'job', 'Πέφτει το ρελέ', 'area', 'Κυψέλη', 'when', 'Σήμερα', 'again', false) from got), 'το μήνυμα');
select pg_temp.check_that((select x::text !~ 'ΚΡΥΦ|6900000000|Viber|user|7000|9000|"70"' from got), 'βγήκαν προσωπικά στοιχεία');
select pg_temp.check_that((select bool_and((select array_agg(k order by k) from jsonb_object_keys(d) k) = '{auth,endpoint,id,p256dh}') from got, jsonb_array_elements(x -> 'devices') d), 'παραπάνω πεδία στις συσκευές');
-- Διπλό πάτημα: ίδια αποδοχή, καμία νέα ειδοποίηση.
select pg_temp.as_user('91');
set local role authenticated;
select public.job_accept(pg_temp.r(1), 2);
reset role;
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(1)) = '-', 'διπλό πάτημα');
-- Κόπηκε στη μέση: ξανά μετά από 1 λεπτό. Τελείωσε: ποτέ ξανά.
update public.job_notes set taken_at = now() - interval '2 minutes' where request_id = pg_temp.r(1) and kind = 'won';
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(1)) = 't w' and pg_temp.take('91', 'won', pg_temp.r(1)) = '-', 'δεν ξαναδοκιμάζει μετά από 1 λεπτό');
set local role service_role;
select public.job_note_done((select (x -> 'note' ->> 'id')::uuid from got), '{}');
reset role;
update public.job_notes set taken_at = now() - interval '2 minutes' where request_id = pg_temp.r(1);
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(1)) = '-', 'ξανά μετά το τέλος');
-- Τα προηγούμενα βήματα δεν ισχύουν πια.
delete from public.job_notes where request_id = pg_temp.r(1);
select pg_temp.check_that(pg_temp.take('92', 'quote', pg_temp.r(1)) = '-' and pg_temp.take('91', 'pick', pg_temp.r(1)) = '-', 'προσφορά ή «σε διάλεξε» μετά την αποδοχή');

-- ── Δεν στέλνεται: παλιά, ή έφυγε από τη δοκιμή ο ένας από τους δύο ──
select pg_temp.as_user('91');
set local role authenticated;
select public.job_accept(pg_temp.r(n), 1) from generate_series(2, 3) n;
reset role;
update public.job_quotes set won_at = now() - interval '25 hours' where request_id = pg_temp.r(2);
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(2)) = '-', 'χθεσινή αποδοχή');
update public.job_quotes set won_at = now() where request_id = pg_temp.r(2);
delete from public.job_testers where user_id = '00000000-0000-4000-8000-000000000091';
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(2)) = '-', 'πελάτης εκτός δοκιμής');
insert into public.job_testers (user_id) values ('00000000-0000-4000-8000-000000000091');
delete from public.job_testers where user_id = '00000000-0000-4000-8000-000000000092';
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(2)) = '-', 'τεχνικός εκτός δοκιμής');
insert into public.job_testers (user_id) values ('00000000-0000-4000-8000-000000000092');
-- Έξι μήνες χωρίς να ανοίξει την εφαρμογή στη μία συσκευή: εκείνη δεν ενοχλείται.
update public.job_push_devices set seen_at = now() - interval '181 days' where endpoint like '%/ergolav-won:w';
select pg_temp.check_that(pg_temp.take('91', 'won', pg_temp.r(2)) = 't', 'πάλι μέσα, χωρίς την παλιά συσκευή');

-- ── Ο τεχνικός έσβησε τον λογαριασμό του: δεν υπάρχει σε ποιον να πάει ──
delete from auth.users where id = '00000000-0000-4000-8000-000000000092';
select pg_temp.check_that((select status = 'closed' from public.job_requests where id = pg_temp.r(3)) and pg_temp.take('91', 'won', pg_temp.r(3)) = '-', 'σβησμένος τεχνικός');
-- ── Ο πελάτης έσβησε τον δικό του: φεύγουν μαζί με τα αιτήματα ──
select pg_temp.check_that((select count(*) = 1 from public.job_notes where request_id = pg_temp.r(2) and kind = 'won'), 'δεν γράφτηκε τι έφυγε');
delete from auth.users where id = '00000000-0000-4000-8000-000000000091';
select pg_temp.check_that(not exists (select 1 from public.job_notes where request_id::text like '99999999-0000-4000-8000-%'), 'έμεινε κάτι από σβησμένο λογαριασμό');

-- ── Ίδια δικαιώματα με πριν, και κανένα άλλο είδος ──
select pg_temp.check_that((select prosecdef and proconfig::text ~ 'search_path=' from pg_proc where oid = 'public.job_note_take(uuid, text, uuid)'::regprocedure)
  and has_function_privilege('service_role', 'public.job_note_take(uuid, text, uuid)', 'EXECUTE') and not has_function_privilege('anon', 'public.job_note_take(uuid, text, uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.job_note_take(uuid, text, uuid)', 'EXECUTE'), 'συνάρτηση ανοιχτή σε λάθος ρόλο');
select pg_temp.check_that((select count(*) = 1 and bool_and(pg_get_constraintdef(oid) ~ 'reply.*pick.*quote.*won') from pg_constraint where conrelid = 'public.job_notes'::regclass and contype = 'c'), 'τι δέχεται το kind');

select 'JOB NOTE WON RLS OK' as result;
rollback;
