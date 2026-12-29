-- Έλεγχος των προσωπικών ειδοποιήσεων (20261226000000_job_notes.sql): απάντηση και προσφορά → ο πελάτης, επιλογή → ο τεχνικός που
-- διάλεξε. Τρέχει ολόκληρο στο SQL Editor (dev, μετά prod), και με αληθινές συσκευές και αιτήματα στη βάση. Πλασματικοί λογαριασμοί,
-- όλα σε μία συναλλαγή που ακυρώνεται (rollback): δεν μένει τίποτα και δεν φεύγει καμία ειδοποίηση.
-- Επιτυχία = «JOB NOTES RLS OK». Αποτυχία = κόκκινο σφάλμα «FAIL: …».
begin;
do $$ begin      -- με την 20261229000000: όλοι εγκεκριμένοι, όσο κρατά η δοκιμή
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades') then
    execute $q$alter table public.job_testers alter column trades set default '{*}'$q$;
  end if;
end $$;

insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'note-' || k || '@example.invalid', 'authenticated', 'authenticated'
from unnest(array['81', '82', '83', '84', '89']) k;      -- 81: πελάτης, 82 και 83: τεχνικοί, 84: άλλος πελάτης, 89: εκτός δοκιμής
insert into public.job_testers (user_id) select id from auth.users where email ~ '^note-8[1-4]@example.invalid$';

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
create function pg_temp.url(n text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/ergolav-note:' || n $$;
create function pg_temp.on_(n text, trades text[], mine boolean, auth text default null) returns void language sql as $$
  select public.job_note_on(pg_temp.url(n), 'B' || rpad(n, 86, '_'), coalesce(auth, rpad(n, 22, '-')), trades, mine) $$;
-- Οι ψεύτικες συσκευές ενός λογαριασμού. «+» = θέλει τις προσωπικές, «*» = καμία ειδικότητα.
create function pg_temp.devices(k text) returns text language sql as $$
  select coalesce(string_agg(split_part(endpoint, 'ergolav-note:', 2) || case when mine then '+' else '' end || case when trades = '{-}' then '*' else '' end, ' ' order by endpoint), '')
  from public.job_push_devices where endpoint like '%/ergolav-note:%' and user_id = ('00000000-0000-4000-8000-0000000000' || k)::uuid $$;
create function pg_temp.r(n integer) returns uuid language sql as $$ select ('88888888-0000-4000-8000-00000000000' || n)::uuid $$;
-- Σε ποιες συσκευές θα πήγαινε. '-' = δεν στέλνεται.
create function pg_temp.list(x jsonb) returns text language sql as $$
  select case when x is null then '-' else coalesce((select string_agg(split_part(d ->> 'endpoint', 'ergolav-note:', 2), ' ' order by d ->> 'endpoint') from jsonb_array_elements(x -> 'devices') d), '') end $$;
create function pg_temp.take(k text, kind text, id uuid) returns text language sql as $$
  select pg_temp.list(public.job_note_take(('00000000-0000-4000-8000-0000000000' || k)::uuid, kind, id)) $$;
grant execute on function pg_temp.as_user(text), pg_temp.refused(text, text), pg_temp.check_that(boolean, text), pg_temp.url(text), pg_temp.on_(text, text[], boolean, text),
  pg_temp.r(integer), pg_temp.list(jsonb), pg_temp.take(text, text, uuid) to anon, authenticated, service_role;

select pg_temp.as_user(null);
set local role anon;
select pg_temp.refused(s, 'permission denied') from unnest(array['select * from public.job_notes', $s$select pg_temp.on_('x', '{Α}', true)$s$,
  $s$select public.job_note_take(gen_random_uuid(), 'reply', gen_random_uuid())$s$, $s$select public.job_note_done(gen_random_uuid(), '{}')$s$]) s;
reset role;

-- ── Ποια συσκευή θέλει τι ──
select pg_temp.as_user('89');
set local role authenticated;
select pg_temp.refused($s$select pg_temp.on_('9', '{}', true)$s$, 'job_not_member');
reset role;
select pg_temp.as_user('81');
set local role authenticated;
select pg_temp.on_('c', '{}', true);                 -- πελάτης χωρίς ειδικότητα
select pg_temp.on_('c', '{}', true);                 -- ξανά η ίδια: μία γραμμή
select pg_temp.on_('d', null, true);
select pg_temp.on_('e', '{Δοκιμή Β}', false);        -- αυτή θέλει μόνο νέα αιτήματα
select pg_temp.refused(s, 'job_invalid') from unnest(array[$s$select pg_temp.on_('z', '{}', false)$s$, $s$select pg_temp.on_('z', '{}', null)$s$, $s$select pg_temp.on_('z', null, false)$s$,
  $s$select pg_temp.on_('z', '{""}', true)$s$, $s$select pg_temp.on_('z', '{NULL}', true)$s$, $s$select pg_temp.on_('z', '{}', true, 'x')$s$,
  $s$select public.job_note_on('https://example.invalid/x', 'B' || repeat('a', 86), repeat('a', 22), '{}', true)$s$, $s$select public.job_note_on(null, null, null, null, true)$s$]) s;
select pg_temp.refused(s, 'permission denied') from unnest(array['select * from public.job_notes', 'select id from public.job_notes', 'delete from public.job_notes', 'select mine from public.job_push_devices',
  'update public.job_push_devices set mine = true', $s$insert into public.job_notes (request_id, kind, key) values (gen_random_uuid(), 'reply', 'x')$s$,
  $s$select public.job_note_take(auth.uid(), 'reply', gen_random_uuid())$s$, $s$select public.job_note_done(gen_random_uuid(), '{}')$s$]) s;
reset role;
select pg_temp.as_user('82');
set local role authenticated;
select pg_temp.on_('t', '{Δοκιμή Α}', true);
select pg_temp.on_('u', '{Δοκιμή Α}', false);
reset role;
select pg_temp.as_user('83');
set local role authenticated;
select pg_temp.on_('v', '{Δοκιμή Α}', true);
select pg_temp.refused($s$select pg_temp.on_('t', '{}', false, rpad('other', 22, 'x'))$s$, 'job_invalid');      -- ξένη συσκευή, χωρίς το κλειδί της
reset role;
select pg_temp.as_user('84');
set local role authenticated;
select pg_temp.on_('k', '{}', true);
select public.job_push_on(pg_temp.url('o'), 'B' || rpad('o', 86, '_'), rpad('o', 22, '-'), '{Δοκιμή Β}');      -- παλιά έκδοση: μόνο νέα αιτήματα
reset role;
select pg_temp.check_that(array[pg_temp.devices('81'), pg_temp.devices('82'), pg_temp.devices('83'), pg_temp.devices('84')] = array['c+* d+* e', 't+ u', 'v+', 'k+* o'], 'συσκευές: ' || concat_ws(', ', pg_temp.devices('81'), pg_temp.devices('82'), pg_temp.devices('83'), pg_temp.devices('84')));
-- Κλείνει το ένα, μένει το άλλο. Παλιά έκδοση της εφαρμογής (job_push_on) στην ίδια συσκευή: δεν πειράζει τις προσωπικές.
select pg_temp.as_user('82');
set local role authenticated;
select pg_temp.on_('t', '{Δοκιμή Α}', false);
reset role;
select pg_temp.check_that(pg_temp.devices('82') = 't u', 'έκλεισε τις προσωπικές: ' || pg_temp.devices('82'));
set local role authenticated;
select pg_temp.on_('t', '{}', true);
reset role;
select pg_temp.check_that(pg_temp.devices('82') = 't+* u', 'έκλεισε τα νέα αιτήματα: ' || pg_temp.devices('82'));
set local role authenticated;
select public.job_push_on(pg_temp.url('t'), 'B' || rpad('t', 86, '_'), rpad('t', 22, '-'), '{Δοκιμή Α}');
reset role;
select pg_temp.check_that(pg_temp.devices('82') = 't+ u', 'παλιά έκδοση: ' || pg_temp.devices('82'));

-- ── Τρία αιτήματα του 81. Τα νέα αιτήματα πάνε όπως πριν: ποτέ σε συσκευή που θέλει μόνο τις προσωπικές ──
select pg_temp.as_user('81');
set local role authenticated;
select public.job_create(pg_temp.r(n), '{"trade": "Δοκιμή Α", "area": "Κυψέλη", "jobs": ["Πέφτει το ρελέ", "Άλλο"], "when": "Σήμερα", "text": "ΚΡΥΦΟ κείμενο"}', 'ΚΡΥΦΟ Όνομα', '6900000000', 'Viber') from generate_series(1, 3) n;
reset role;
select pg_temp.check_that(pg_temp.list(public.job_push_take('00000000-0000-4000-8000-000000000081', pg_temp.r(1))) = 't u v', 'νέο αίτημα σε λάθος συσκευές');
select pg_temp.as_user('82');
set local role authenticated;
select public.job_reply(pg_temp.r(n), 'ΚΡΥΦΟΣ Ένας', 'ΚΡΥΦΟ αύριο', '70', 'ΚΡΥΦΗ σημείωση') from generate_series(1, 3) n;
reset role;
select pg_temp.as_user('83');
set local role authenticated;
select public.job_reply(pg_temp.r(n), 'ΚΡΥΦΟΣ Δύο', 'ΚΡΥΦΟ τώρα', '80', '') from generate_series(1, 3) n;
reset role;
-- Η απάντηση του τεχνικού k στο αίτημα n.
create function pg_temp.y(k text, n integer) returns uuid language sql as $$
  select id from public.job_replies where request_id = pg_temp.r(n) and user_id = ('00000000-0000-4000-8000-0000000000' || k)::uuid $$;
create temp table ids on commit drop as select pg_temp.y('82', 1) as a1, pg_temp.y('83', 1) as b1, pg_temp.y('82', 2) as a2, pg_temp.y('83', 2) as b2, pg_temp.y('82', 3) as a3;
create temp table got (kind text, x jsonb) on commit drop;
grant select on ids to service_role;
grant select, insert on got to service_role;

-- ── Απάντηση → ο πελάτης, για κάθε μία. Μόνο αν το πει αυτός που την έγραψε, και μία φορά ──
set local role service_role;
select pg_temp.check_that(pg_temp.take(k, 'reply', a1) = '-', 'απάντηση άλλου: ' || k) from ids, unnest(array['81', '83', '84', '89']) k;
select pg_temp.check_that(pg_temp.take('82', k, i) = '-', 'άγνωστο ή κενό: ' || coalesce(k, 'null')) from ids, lateral (values ('reply', pg_temp.r(1)), ('reply', null), ('reply', gen_random_uuid()), ('pick', a1), ('quote', a1),
  ('pick', pg_temp.r(1)), ('quote', pg_temp.r(1)), ('άλλο', a1), ('', a1), (null, a1)) v(k, i);
select pg_temp.check_that(public.job_note_take(null, 'reply', a1) is null, 'χωρίς λογαριασμό') from ids;
insert into got select 'reply', public.job_note_take('00000000-0000-4000-8000-000000000082', 'reply', a1) from ids;
select pg_temp.check_that((select pg_temp.list(x) from got where kind = 'reply') = 'c d', 'η απάντηση πήγε αλλού: ' || (select pg_temp.list(x) from got where kind = 'reply'));
select pg_temp.check_that(pg_temp.take('82', 'reply', a1) = '-', 'δεύτερη φορά αμέσως') from ids;
select pg_temp.check_that(pg_temp.take('83', 'reply', b1) = 'c d', 'η δεύτερη απάντηση δεν έφυγε') from ids;
reset role;
-- Κόπηκε στη μέση: ξανά μετά από 1 λεπτό, έως 3 φορές. Τελείωσε: ποτέ ξανά, και φεύγουν οι συσκευές που δεν υπάρχουν πια.
update public.job_notes set taken_at = now() - interval '2 minutes' where request_id = pg_temp.r(1);
select pg_temp.check_that(pg_temp.take('82', 'reply', a1) = 'c d' and pg_temp.take('82', 'reply', a1) = '-', 'δεν ξαναδοκιμάζει μετά από 1 λεπτό') from ids;
update public.job_notes set taken_at = now() - interval '2 minutes' where request_id = pg_temp.r(1);
select pg_temp.check_that(pg_temp.take('82', 'reply', a1) = 'c d', 'η τρίτη') from ids;
update public.job_notes set taken_at = now() - interval '2 minutes' where request_id = pg_temp.r(1);
select pg_temp.check_that(pg_temp.take('82', 'reply', a1) = '-', 'τέταρτη φορά') from ids;
create temp table gone on commit drop as select (d ->> 'id')::uuid as id from got, jsonb_array_elements(x -> 'devices') d where d ->> 'endpoint' like '%:d';
grant select on gone to service_role;
set local role service_role;
select public.job_note_done((select (x -> 'note' ->> 'id')::uuid from got where kind = 'reply'), array(select id from gone));
reset role;
select pg_temp.check_that((select count(*) filter (where done_at is not null) = 1 and count(*) = 2 from public.job_notes where request_id = pg_temp.r(1)), 'δεν γράφτηκε ότι τελείωσε');
update public.job_notes set tries = 1, taken_at = now() - interval '2 minutes' where request_id = pg_temp.r(1);
select pg_temp.check_that(pg_temp.take('82', 'reply', a1) = '-', 'ξανά μετά το τέλος') from ids;
select pg_temp.check_that(pg_temp.devices('81') = 'c+* e', 'δεν έφυγε η συσκευή που δεν υπάρχει πια: ' || pg_temp.devices('81'));

-- ── Επιλογή → μόνο ο τεχνικός που διάλεξε, και μόνο αν το πει ο πελάτης ──
select pg_temp.as_user('81');
set local role authenticated;
select public.job_pick(pg_temp.r(1), (select id from public.job_replies where request_id = pg_temp.r(1) and name = 'ΚΡΥΦΟΣ Ένας'));
reset role;
delete from public.job_notes where request_id = pg_temp.r(1);
select pg_temp.check_that(pg_temp.take('83', 'reply', b1) = '-', 'απάντηση αφού διάλεξε') from ids;
set local role service_role;
select pg_temp.check_that(pg_temp.take(k, 'pick', pg_temp.r(1)) = '-', 'επιλογή από άλλον: ' || k) from unnest(array['82', '83', '84', '89']) k;
select pg_temp.check_that(pg_temp.take('81', 'pick', pg_temp.r(2)) = '-', 'χωρίς επιλογή');
insert into got select 'pick', public.job_note_take('00000000-0000-4000-8000-000000000081', 'pick', pg_temp.r(1));
select pg_temp.check_that((select pg_temp.list(x) from got where kind = 'pick') = 't', 'η επιλογή πήγε αλλού: ' || (select pg_temp.list(x) from got where kind = 'pick'));
select pg_temp.check_that(pg_temp.take('81', 'pick', pg_temp.r(1)) = '-', 'επιλογή δεύτερη φορά');
reset role;

-- ── Προσφορά → ο πελάτης, μόνο από τον τεχνικό που διάλεξε. Αν την αλλάξει, ξανά ──
select pg_temp.as_user('82');
set local role authenticated;
select public.job_send_quote(pg_temp.r(1), 'q1', 7000, 7000, '[]');
reset role;
delete from public.job_notes where request_id = pg_temp.r(1);
select pg_temp.check_that(pg_temp.take('81', 'pick', pg_temp.r(1)) = '-', '«σε διάλεξε» αφού έφυγε η προσφορά');
set local role service_role;
select pg_temp.check_that(pg_temp.take(k, 'quote', pg_temp.r(1)) = '-', 'προσφορά από άλλον: ' || k) from unnest(array['81', '83', '84', '89']) k;
insert into got select 'quote', public.job_note_take('00000000-0000-4000-8000-000000000082', 'quote', pg_temp.r(1));
select pg_temp.check_that((select pg_temp.list(x) from got where kind = 'quote') = 'c', 'η προσφορά πήγε αλλού: ' || (select pg_temp.list(x) from got where kind = 'quote'));
select pg_temp.check_that(pg_temp.take('82', 'quote', pg_temp.r(1)) = '-', 'προσφορά δεύτερη φορά');
reset role;
select pg_temp.as_user('82');
set local role authenticated;
select public.job_send_quote(pg_temp.r(1), 'q1', 7000, 7000, '[]');      -- ίδια: ίδια έκδοση, καμία νέα ειδοποίηση
reset role;
select pg_temp.check_that(pg_temp.take('82', 'quote', pg_temp.r(1)) = '-', 'ίδια προσφορά ξανά');
set local role authenticated;
select public.job_send_quote(pg_temp.r(1), 'q1', 9000, 9000, '[]');
reset role;
set local role service_role;
insert into got select 'changed', public.job_note_take('00000000-0000-4000-8000-000000000082', 'quote', pg_temp.r(1));
reset role;
-- Τα μηνύματα: τι δουλειά, πού, πότε. Τίποτα από όσα έγραψε ο ένας για τον άλλον.
select pg_temp.check_that((select bool_and((x -> 'note') - 'id' = jsonb_build_object('kind', case kind when 'changed' then 'quote' else kind end, 'request', pg_temp.r(1), 'trade', 'Δοκιμή Α', 'job', 'Πέφτει το ρελέ', 'area', 'Κυψέλη', 'when', 'Σήμερα',
  'again', kind = 'changed')) and count(*) = 4 from got), 'τα μηνύματα');
select pg_temp.check_that((select bool_and(x::text !~ 'ΚΡΥΦ|6900000000|Viber|user|7000|9000|"70"') from got), 'βγήκαν προσωπικά στοιχεία');
select pg_temp.check_that((select bool_and((select array_agg(k order by k) from jsonb_object_keys(d) k) = '{auth,endpoint,id,p256dh}') from got, jsonb_array_elements(x -> 'devices') d), 'παραπάνω πεδία στις συσκευές');
-- Προσφορά που αλλάζει συνέχεια: έως 10.
insert into public.job_notes (request_id, kind, key) select pg_temp.r(1), 'quote', 'x' || n from generate_series(1, 8) n;
select pg_temp.as_user('82');
set local role authenticated;
select public.job_send_quote(pg_temp.r(1), 'q1', 9100, 9100, '[]');
reset role;
select pg_temp.check_that(pg_temp.take('82', 'quote', pg_temp.r(1)) = '-', 'πάνω από 10 για το ίδιο αίτημα');
delete from public.job_notes where request_id = pg_temp.r(1) and key like 'x%';
select pg_temp.check_that(pg_temp.take('82', 'quote', pg_temp.r(1)) = 'c', 'κάτω από 10');
-- Τη δέχτηκε: τίποτα πια.
delete from public.job_notes where request_id = pg_temp.r(1);
select pg_temp.as_user('81');
set local role authenticated;
select public.job_accept(pg_temp.r(1), 3);
reset role;
select pg_temp.check_that(pg_temp.take('82', 'quote', pg_temp.r(1)) = '-' and pg_temp.take('81', 'pick', pg_temp.r(1)) = '-', 'μετά την αποδοχή');

-- ── Δεν στέλνεται: ληγμένο, κλειστό, παλιό, ή έφυγε από τη δοκιμή ο ένας από τους δύο ──
update public.job_requests set expires_at = now() - interval '1 minute' where id = pg_temp.r(3);
select pg_temp.check_that(pg_temp.take('82', 'reply', a3) = '-', 'ληγμένο') from ids;
update public.job_requests set expires_at = now() + interval '1 day', status = 'closed' where id = pg_temp.r(3);
select pg_temp.check_that(pg_temp.take('82', 'reply', a3) = '-', 'κλειστό') from ids;
update public.job_requests set status = 'open' where id = pg_temp.r(3);
update public.job_replies set created_at = now() - interval '25 hours' where request_id = pg_temp.r(3);
select pg_temp.check_that(pg_temp.take('82', 'reply', a3) = '-', 'χθεσινή απάντηση') from ids;
update public.job_replies set created_at = now() where request_id = pg_temp.r(3);
delete from public.job_testers where user_id = '00000000-0000-4000-8000-000000000081';
select pg_temp.check_that(pg_temp.take('82', 'reply', a3) = '-', 'πελάτης εκτός δοκιμής') from ids;
insert into public.job_testers (user_id) values ('00000000-0000-4000-8000-000000000081');
delete from public.job_testers where user_id = '00000000-0000-4000-8000-000000000082';
select pg_temp.check_that(pg_temp.take('82', 'reply', a3) = '-', 'τεχνικός εκτός δοκιμής') from ids;
insert into public.job_testers (user_id) values ('00000000-0000-4000-8000-000000000082');
select pg_temp.check_that(pg_temp.take('82', 'reply', a3) = 'c', 'πάλι μέσα') from ids;
update public.job_requests set status = 'picked', picked_reply = a2, picked_at = now() - interval '25 hours' from ids where id = pg_temp.r(2);
select pg_temp.check_that(pg_temp.take('81', 'pick', pg_temp.r(2)) = '-', 'χθεσινή επιλογή');
update public.job_requests set picked_at = now() where id = pg_temp.r(2);
-- Έξι μήνες χωρίς να ανοίξει την εφαρμογή: δεν ενοχλείται.
update public.job_push_devices set seen_at = now() - interval '181 days' where endpoint = pg_temp.url('t');
select pg_temp.check_that(pg_temp.take('81', 'pick', pg_temp.r(2)) = '', 'παλιά συσκευή');
select pg_temp.as_user('82');
set local role authenticated;
select public.job_send_quote(pg_temp.r(2), 'q2', 5000, 5000, '[]');
reset role;
update public.job_quotes set sent_at = now() - interval '25 hours' where request_id = pg_temp.r(2);
select pg_temp.check_that(pg_temp.take('82', 'quote', pg_temp.r(2)) = '-', 'χθεσινή προσφορά');
update public.job_quotes set sent_at = now() where request_id = pg_temp.r(2);
select pg_temp.check_that(pg_temp.take('82', 'quote', pg_temp.r(2)) = 'c', 'η προσφορά του 2');

-- ── Ο τεχνικός έσβησε τον λογαριασμό του: ο πελάτης διαλέγει άλλον, και η προσφορά του είναι «νέα», όχι «άλλαξε» ──
update public.job_notes set taken_at = now() - interval '2 hours' where request_id = pg_temp.r(2);
update public.job_requests set picked_at = now() - interval '3 hours' where id = pg_temp.r(2);
delete from auth.users where id = '00000000-0000-4000-8000-000000000082';
select pg_temp.check_that(pg_temp.devices('82') = '' and (select status = 'open' from public.job_requests where id = pg_temp.r(2)), 'έμεινε κάτι από τον τεχνικό που έφυγε');
select pg_temp.as_user('81');
set local role authenticated;
select public.job_pick(pg_temp.r(2), (select id from public.job_replies where request_id = pg_temp.r(2) and name = 'ΚΡΥΦΟΣ Δύο'));
reset role;
select pg_temp.check_that(pg_temp.take('81', 'pick', pg_temp.r(2)) = 'v', 'η δεύτερη επιλογή');
select pg_temp.as_user('83');
set local role authenticated;
select public.job_send_quote(pg_temp.r(2), 'q3', 6000, 6000, '[]');
reset role;
select pg_temp.check_that((select x -> 'note' -> 'again' = 'false' and pg_temp.list(x) = 'c' from (select public.job_note_take('00000000-0000-4000-8000-000000000083', 'quote', pg_temp.r(2)) as x) t), 'η πρώτη προσφορά του δεύτερου τεχνικού');

-- ── Διαγραφή του πελάτη: φεύγουν μαζί με τα αιτήματα ──
select pg_temp.check_that((select count(*) >= 3 from public.job_notes where request_id::text like '88888888-%'), 'δεν γράφτηκε τι έφυγε');
delete from auth.users where id = '00000000-0000-4000-8000-000000000081';
select pg_temp.check_that(pg_temp.devices('81') = '' and not exists (select 1 from public.job_notes where request_id::text like '88888888-%'), 'έμεινε κάτι από σβησμένο λογαριασμό');

select pg_temp.check_that((select relrowsecurity from pg_class where oid = 'public.job_notes'::regclass) and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'job_notes')
  and not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name = 'job_notes' and grantee in ('anon', 'authenticated', 'PUBLIC', 'service_role')), 'παραπάνω δικαιώματα');
select pg_temp.check_that((select count(*) = 3 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'job\_note\_%')
  and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'job\_note\_%' and (has_function_privilege('anon', p.oid, 'EXECUTE')
  or has_function_privilege('authenticated', p.oid, 'EXECUTE') <> (p.proname = 'job_note_on') or has_function_privilege('service_role', p.oid, 'EXECUTE') <> (p.proname <> 'job_note_on'))), 'συνάρτηση ανοιχτή σε λάθος ρόλο');

select 'JOB NOTES RLS OK' as result;
rollback;
