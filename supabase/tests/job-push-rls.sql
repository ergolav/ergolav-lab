-- Έλεγχος των ειδοποιήσεων για νέα αιτήματα (20261225000000_job_push.sql). Τρέχει ολόκληρο στο SQL Editor (dev, μετά prod), και με
-- αληθινές συσκευές και αιτήματα στη βάση. Πλασματικοί λογαριασμοί, όλα σε μία συναλλαγή που ακυρώνεται (rollback): δεν μένει τίποτα
-- και δεν φεύγει καμία ειδοποίηση. Επιτυχία = «JOB PUSH RLS OK». Αποτυχία = κόκκινο σφάλμα «FAIL: …».
begin;
do $$ begin      -- με την 20261229000000: όλοι εγκεκριμένοι, όσο κρατά η δοκιμή
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades') then
    execute $q$alter table public.job_testers alter column trades set default '{*}'$q$;
  end if;
end $$;

insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'push-' || k || '@example.invalid', 'authenticated', 'authenticated'
from unnest(array['b1', 'b2', 'b3', 'b4', 'b9']) k;      -- b1: πελάτης (και ο ίδιος τεχνικός), b2 και b4: ειδικότητα Α, b3: Β, b9: εκτός δοκιμής
insert into public.job_testers (user_id) select id from auth.users where email ~ '^push-b[1-4]@example.invalid$';

create function pg_temp.as_user(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', case when k is null then '' else format('{"sub":"00000000-0000-4000-8000-0000000000%s","role":"authenticated"}', k) end, true);
end $$;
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
create function pg_temp.check_that(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; end $$;
-- Ψεύτικη συσκευή n: διεύθυνση και κλειδιά με σωστή μορφή.
create function pg_temp.url(n text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/ergolav-test:' || n $$;
create function pg_temp.key(n text) returns text language sql as $$ select 'B' || rpad(n, 86, '_') $$;
create function pg_temp.on_(n text, trades text[], auth text default null) returns void language sql as $$
  select public.job_push_on(pg_temp.url(n), pg_temp.key(n), coalesce(auth, rpad(n, 22, '-')), trades) $$;
-- Ποιες ψεύτικες συσκευές είναι γραμμένες, και σε ποιον.
create function pg_temp.devices() returns text language sql as $$
  select coalesce(string_agg(right(user_id::text, 2) || ':' || split_part(endpoint, 'ergolav-test:', 2), ' ' order by endpoint), '')
  from public.job_push_devices where endpoint like '%/ergolav-test:%' $$;
-- Σε ποιες θα πήγαινε το αίτημα n του χρήστη k. '-' = δεν στέλνεται.
create function pg_temp.take(k text, n integer) returns text language sql as $$
  select case when x is null then '-' else coalesce((select string_agg(split_part(d ->> 'endpoint', 'ergolav-test:', 2), ' ' order by d ->> 'endpoint') from jsonb_array_elements(x -> 'devices') d), '') end
  from (select public.job_push_take(('00000000-0000-4000-8000-0000000000' || k)::uuid, ('99999999-0000-4000-8000-00000000000' || n)::uuid) as x) t $$;
grant execute on function pg_temp.as_user(text), pg_temp.refused(text, text), pg_temp.check_that(boolean, text), pg_temp.url(text), pg_temp.key(text),
  pg_temp.on_(text, text[], text), pg_temp.take(text, integer) to anon, authenticated, service_role;

select pg_temp.as_user(null);
set local role anon;
select pg_temp.refused(s, 'permission denied') from unnest(array['select * from public.job_push_devices', 'select * from public.job_push_log', $s$select pg_temp.on_('x', '{Α}')$s$,
  'select public.job_push_off(null)', 'select public.job_push_take(gen_random_uuid(), gen_random_uuid())', $s$select public.job_push_done(gen_random_uuid(), '{}')$s$]) s;
reset role;

-- ── Ο τεχνικός ανοίγει τις ειδοποιήσεις. Ούτε ο ίδιος δεν διαβάζει τη διεύθυνση, και κανείς δεν γράφει απευθείας ──
select pg_temp.as_user('b9');
set local role authenticated;
select pg_temp.refused($s$select pg_temp.on_('9', '{Δοκιμή Α}')$s$, 'job_not_member');
reset role;
select pg_temp.as_user('b2');
set local role authenticated;
select pg_temp.on_('2', '{Δοκιμή Α}');
select pg_temp.on_('2', '{Δοκιμή Α, " Δοκιμή Α "}');      -- ξανά η ίδια: μία γραμμή
select pg_temp.refused(s, 'permission denied') from unnest(array['select * from public.job_push_devices', 'select endpoint from public.job_push_devices', 'select id from public.job_push_devices',
  'select * from public.job_push_log', 'delete from public.job_push_devices', $s$update public.job_push_devices set trades = '{Χ}'$s$,
  $s$insert into public.job_push_devices (user_id, endpoint, p256dh, auth, trades) values (auth.uid(), 'x', 'x', 'x', '{Χ}')$s$, 'insert into public.job_push_log (request_id) values (gen_random_uuid())',
  'select public.job_push_take(auth.uid(), gen_random_uuid())', $s$select public.job_push_done(gen_random_uuid(), '{}')$s$, $s$select public.job_push_ok('x', 'x', 'x', '{Χ}')$s$]) s;
-- Διευθύνσεις: μόνο οι τέσσερις υπηρεσίες, με τίποτα πριν ή μετά το όνομα.
select pg_temp.refused(format('select public.job_push_on(%L, %L, %L, %L)', u, pg_temp.key('2'), rpad('2', 22, '-'), '{Δοκιμή Α}'), 'job_invalid') from unnest(array[null, '', 'x', 'http://fcm.googleapis.com/fcm/send/x',
  'https://fcm.googleapis.com', 'https://fcm.googleapis.com/', 'https://fcm.googleapis.com:444/x', 'https://fcm.googleapis.com@example.invalid/x', 'https://x@fcm.googleapis.com/x', 'https://fcm.googleapis.com.example.invalid/x',
  'https://example.invalid/fcm.googleapis.com/x', 'https://example.invalid/?https://fcm.googleapis.com/x', 'https://xfcm.googleapis.com/x', 'https://push.apple.com.example.invalid/x', 'https://evilpush.apple.com/x', 'https://notify.windows.com/x',
  'https://127.0.0.1/x', 'https://localhost/x', 'https://[::1]/x', 'https://169.254.169.254/x', 'https://FCM.googleapis.com/x', E'https://fcm.googleapis.com/x\nHost: y', E'x\nhttps://fcm.googleapis.com/x', 'https://fcm.googleapis.com/x y',
  'https://fcm.googleapis.com/x#y', 'https://fcm.googleapis.com\.example.invalid/x', 'https://fcm.googleapis.com/' || repeat('x', 1000)]) u;
select public.job_push_on(u, pg_temp.key('2'), rpad('2', 22, '-'), '{Δοκιμή Α}') from unnest(array['https://fcm.googleapis.com/wp/ergolav-test:21', 'https://updates.push.services.mozilla.com/wpush/v2/ergolav-test:22',
  'https://web.push.apple.com/ergolav-test:23', 'https://wns2-par02p.notify.windows.com/w/ergolav-test:24?token=BQY%2bA%3d%3d']) u;
select public.job_push_off(u) from unnest(array['https://fcm.googleapis.com/wp/ergolav-test:21', 'https://updates.push.services.mozilla.com/wpush/v2/ergolav-test:22',
  'https://web.push.apple.com/ergolav-test:23', 'https://wns2-par02p.notify.windows.com/w/ergolav-test:24?token=BQY%2bA%3d%3d']) u;
select pg_temp.refused(format('select public.job_push_on(pg_temp.url(%L), %L, %L, %L)', '2', k, a, t), 'job_invalid') from (values
  (null, rpad('2', 22, '-'), '{Α}'), ('x', rpad('2', 22, '-'), '{Α}'), ('C' || repeat('a', 86), rpad('2', 22, '-'), '{Α}'), (pg_temp.key('2') || 'a', rpad('2', 22, '-'), '{Α}'),
  (pg_temp.key('2'), null, '{Α}'), (pg_temp.key('2'), 'x', '{Α}'), (pg_temp.key('2'), repeat('=', 22), '{Α}'), (pg_temp.key('2'), rpad('2', 22, '-'), null), (pg_temp.key('2'), rpad('2', 22, '-'), '{}'),
  (pg_temp.key('2'), rpad('2', 22, '-'), '{NULL}'), (pg_temp.key('2'), rpad('2', 22, '-'), '{" "}'), (pg_temp.key('2'), rpad('2', 22, '-'), '{Α,""}'), (pg_temp.key('2'), rpad('2', 22, '-'), '{' || repeat('α', 401) || '}'),
  (pg_temp.key('2'), rpad('2', 22, '-'), '{1,2,3,4,5,6,7,8,9,10,11,12,13}')) v(k, a, t);
reset role;
select pg_temp.check_that(pg_temp.devices() = 'b2:2', 'μετά το ξανά και τα λάθος: ' || pg_temp.devices());
select pg_temp.as_user('b3');
set local role authenticated;
select pg_temp.on_('3', '{Δοκιμή Β}');
select pg_temp.refused($s$select pg_temp.on_('2', '{Δοκιμή Β}', rpad('ξένο', 22, 'x'))$s$, 'job_invalid');
select pg_temp.refused($s$select pg_temp.on_('2', '{Δοκιμή Β}', rpad('other', 22, 'x'))$s$, 'job_invalid');      -- ξένη συσκευή, χωρίς το κλειδί της
select public.job_push_off(pg_temp.url('2'));                                                                    -- ούτε την κλείνει
reset role;
select pg_temp.as_user('b4');
set local role authenticated;
select pg_temp.on_('4', '{Δοκιμή Β, Δοκιμή Α}');
select pg_temp.on_('4b', '{Δοκιμή Α}');
reset role;
select pg_temp.as_user('b1');
set local role authenticated;
select pg_temp.on_('1', '{Δοκιμή Α}');
select public.job_create(('99999999-0000-4000-8000-00000000000' || n)::uuid, jsonb_build_object('trade', case when n = 2 then 'Δοκιμή Β' else 'Δοκιμή Α' end, 'area', 'Κυψέλη', 'jobs', jsonb_build_array('Πέφτει το ρελέ', 'Άλλο'),
  'when', 'Επείγον, σήμερα', 'text', 'ΚΡΥΦΟ κείμενο', 'floor', 'ΚΡΥΦΟΣ όροφος'), 'ΚΡΥΦΟ Όνομα', '6900000000', 'Viber') from generate_series(1, 3) n;
reset role;
select pg_temp.check_that(pg_temp.devices() = 'b1:1 b2:2 b3:3 b4:4 b4:4b', 'συσκευές: ' || pg_temp.devices());

-- ── Ποιος ειδοποιείται: όσοι έχουν την ειδικότητα, ποτέ ο ίδιος ο πελάτης. Μία φορά. Μόνο για δικό του αίτημα ──
set local role service_role;
select pg_temp.check_that(pg_temp.take(k, 1) = '-', 'στάλθηκε αίτημα άλλου: ' || k) from unnest(array['b2', 'b3', 'b9']) k;
select pg_temp.check_that(public.job_push_take(null, null) is null and public.job_push_take('00000000-0000-4000-8000-0000000000b1', gen_random_uuid()) is null, 'κενά ή άγνωστα');
select pg_temp.check_that(pg_temp.take('b1', 2) = '3 4', 'το αίτημα Β πήγε αλλού');
create temp table got on commit drop as select public.job_push_take('00000000-0000-4000-8000-0000000000b1', '99999999-0000-4000-8000-000000000001') as x;
select pg_temp.check_that((select string_agg(split_part(d ->> 'endpoint', 'ergolav-test:', 2), ' ' order by d ->> 'endpoint') = '2 4 4b' from got, jsonb_array_elements(x -> 'devices') d), 'το αίτημα Α πήγε αλλού');
select pg_temp.check_that((select x -> 'request' = '{"id": "99999999-0000-4000-8000-000000000001", "trade": "Δοκιμή Α", "job": "Πέφτει το ρελέ", "area": "Κυψέλη", "when": "Επείγον, σήμερα"}'::jsonb from got), 'το μήνυμα');
select pg_temp.check_that((select x::text !~ 'ΚΡΥΦ|6900000000|Viber|user' from got), 'βγήκαν στοιχεία του πελάτη');
select pg_temp.check_that((select bool_and((select array_agg(k order by k) from jsonb_object_keys(d) k) = '{auth,endpoint,id,p256dh}') from got, jsonb_array_elements(x -> 'devices') d), 'παραπάνω πεδία στις συσκευές');
select pg_temp.check_that(pg_temp.take('b1', 1) = '-', 'δεύτερη φορά αμέσως');
reset role;
-- Κόπηκε στη μέση: ξανά μετά από 1 λεπτό, έως 3 φορές. Τελείωσε: ποτέ ξανά.
update public.job_push_log set taken_at = now() - interval '2 minutes';
select pg_temp.check_that(pg_temp.take('b1', 1) = '2 4 4b' and pg_temp.take('b1', 1) = '-', 'δεν ξαναδοκιμάζει μετά από 1 λεπτό');
update public.job_push_log set taken_at = now() - interval '2 minutes';
select pg_temp.check_that(pg_temp.take('b1', 1) = '2 4 4b', 'η τρίτη');
update public.job_push_log set taken_at = now() - interval '2 minutes';
select pg_temp.check_that(pg_temp.take('b1', 1) = '-', 'τέταρτη φορά');
set local role service_role;
select public.job_push_done('99999999-0000-4000-8000-000000000002', array(select (d ->> 'id')::uuid from got, jsonb_array_elements(x -> 'devices') d where d ->> 'endpoint' like '%:4b'));
reset role;
update public.job_push_log set taken_at = now() - interval '2 minutes';
select pg_temp.check_that(pg_temp.take('b1', 2) = '-', 'ξανά μετά το τέλος');
select pg_temp.check_that(pg_temp.devices() = 'b1:1 b2:2 b3:3 b4:4', 'δεν έφυγε η συσκευή που δεν υπάρχει πια: ' || pg_temp.devices());

-- ── Δεν στέλνεται: κλειστό, ληγμένο, παλιό, ή έφυγε από τη δοκιμή ο πελάτης ή ο τεχνικός ──
delete from public.job_push_log;
update public.job_requests set expires_at = now() - interval '1 minute' where id = '99999999-0000-4000-8000-000000000003';
select pg_temp.check_that(pg_temp.take('b1', 3) = '-', 'ληγμένο');
update public.job_requests set expires_at = now() + interval '1 day', created_at = now() - interval '25 hours' where id = '99999999-0000-4000-8000-000000000003';
select pg_temp.check_that(pg_temp.take('b1', 3) = '-', 'χθεσινό');
update public.job_requests set created_at = now(), status = 'closed' where id = '99999999-0000-4000-8000-000000000003';
select pg_temp.check_that(pg_temp.take('b1', 3) = '-', 'κλειστό');
update public.job_requests set status = 'open' where id = '99999999-0000-4000-8000-000000000003';
delete from public.job_testers where user_id = '00000000-0000-4000-8000-0000000000b1';
select pg_temp.check_that(pg_temp.take('b1', 3) = '-', 'πελάτης εκτός δοκιμής');
insert into public.job_testers (user_id) values ('00000000-0000-4000-8000-0000000000b1');
delete from public.job_testers where user_id = '00000000-0000-4000-8000-0000000000b4';
-- Έξι μήνες χωρίς να ανοίξει την εφαρμογή: ξεχνιέται.
update public.job_push_devices set seen_at = now() - interval '181 days' where endpoint = pg_temp.url('3');
select pg_temp.check_that(pg_temp.take('b1', 3) = '2', 'τεχνικός εκτός δοκιμής');
select pg_temp.check_that(pg_temp.devices() = 'b1:1 b2:2 b4:4', 'έμεινε παλιά συσκευή: ' || pg_temp.devices());

-- ── Κλείσιμο, άλλος λογαριασμός στην ίδια συσκευή, όριο, διαγραφή ──
select pg_temp.as_user('b4');
set local role authenticated;
select public.job_push_off(null);                                          -- εκτός δοκιμής, αλλά κλείνει
reset role;
select pg_temp.as_user('b3');
set local role authenticated;
select pg_temp.on_('2', '{Δοκιμή Β}');                                     -- η συσκευή του b2, με το κλειδί της: τώρα είναι του b3
reset role;
select pg_temp.check_that(pg_temp.devices() = 'b1:1 b3:2', 'η συσκευή δεν άλλαξε λογαριασμό: ' || pg_temp.devices());
select pg_temp.as_user('b2');
set local role authenticated;
select pg_temp.on_('m' || chr(96 + n), '{Δοκιμή Α}') from generate_series(1, 4) n;
select public.job_push_off(pg_temp.url('ma'));
select public.job_push_off(pg_temp.url('2'));                              -- δεν είναι πια δική του
reset role;
select pg_temp.check_that(pg_temp.devices() = 'b1:1 b3:2 b2:mb b2:mc b2:md', 'κλείσιμο μίας: ' || pg_temp.devices());
update public.job_push_devices set seen_at = now() - interval '1 hour' where endpoint = pg_temp.url('mb');
select pg_temp.as_user('b2');
set local role authenticated;
select pg_temp.on_('n' || chr(96 + n), '{Δοκιμή Α}') from generate_series(1, 8) n;
reset role;
select pg_temp.check_that((select count(*) = 10 and bool_and(endpoint <> pg_temp.url('mb')) and bool_or(endpoint = pg_temp.url('nh')) from public.job_push_devices where user_id = '00000000-0000-4000-8000-0000000000b2'), 'πάνω από 10 συσκευές, ή έφυγε λάθος');
set local role service_role;
delete from public.job_push_devices where user_id = '00000000-0000-4000-8000-0000000000b3';
reset role;
select pg_temp.check_that(exists (select 1 from public.job_push_log where request_id = '99999999-0000-4000-8000-000000000003'), 'δεν γράφτηκε τι έφυγε');
delete from auth.users where id in ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000b2');
select pg_temp.check_that(pg_temp.devices() = '' and not exists (select 1 from public.job_push_log where request_id::text like '99999999-%'), 'έμεινε κάτι από σβησμένο λογαριασμό');

select pg_temp.check_that((select bool_and(relrowsecurity) from pg_class where oid in ('public.job_push_devices'::regclass, 'public.job_push_log'::regclass))
  and not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('job_push_devices', 'job_push_log'))
  and not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name in ('job_push_devices', 'job_push_log')
    and (grantee in ('anon', 'authenticated', 'PUBLIC') or (grantee = 'service_role' and (table_name = 'job_push_log' or privilege_type not in ('SELECT', 'DELETE'))))), 'παραπάνω δικαιώματα');
select pg_temp.check_that(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'job\_push\_%' and (has_function_privilege('anon', p.oid, 'EXECUTE')
  or has_function_privilege('authenticated', p.oid, 'EXECUTE') <> (p.proname in ('job_push_on', 'job_push_off')))), 'συνάρτηση ανοιχτή σε λάθος ρόλο');

select 'JOB PUSH RLS OK' as result;
rollback;
