-- ergolav, επικόλληση 2 από 2: ο έλεγχος των 22 και 23. Πλασματικά στοιχεία, δεν μένει τίποτα. Αποτυχία = κόκκινο σφάλμα «FAIL: …».
-- Στο τέλος πρέπει να δεις: ΟΛΑ ΕΝΤΑΞΕΙ 22 ΚΑΙ 23

-- Έλεγχος αναφοράς και αποκλεισμού (20261228000000_job_safety.sql). Τρέχει ολόκληρο στο SQL Editor (dev, μετά prod), και με αληθινά αιτήματα στη
-- βάση. Πλασματικοί λογαριασμοί, όλα σε μία συναλλαγή που ακυρώνεται (rollback): δεν μένει τίποτα και δεν φεύγει καμία ειδοποίηση.
-- Επιτυχία = «JOB SAFETY RLS OK». Αποτυχία = κόκκινο σφάλμα «FAIL: …».
begin;
do $$ begin      -- με την 20261229000000: όλοι εγκεκριμένοι, όσο κρατά η δοκιμή
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades') then
    execute $q$alter table public.job_testers alter column trades set default '{*}'$q$;
  end if;
end $$;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'safety-' || k || '@example.invalid', 'authenticated', 'authenticated' from unnest(array['e1', 'e2', 'e3', 'e9']) k;
-- e1: πελάτης. e2, e3: τεχνικοί. e9: εκτός δοκιμής.
insert into public.job_testers (user_id) select id from auth.users where email ~ '^safety-e[1-3]@example.invalid$';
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
create function pg_temp.r(n integer) returns uuid language sql immutable as $$ select ('eeeeeeee-0000-4000-8000-00000000000' || n)::uuid $$;
create function pg_temp.new_(n integer) returns void language sql as $$
  select public.job_create(pg_temp.r(n), '{"trade":"Δοκιμαστής","jobs":["Έλεγχος"],"text":"κείμενο αιτήματος","area":"Αλλού"}', 'Μυστικός Πελάτης', '6900000009', 'Viber') $$;
create function pg_temp.near(n integer) returns text language sql as $$ select coalesce((select coalesce(x ->> 'rel', 'νέο') from jsonb_array_elements(public.job_sync() -> 'near') x where x ->> 'id' = pg_temp.r(n)::text), '-') $$;
create function pg_temp.answer(n integer) returns uuid language sql as $$ select (x #>> '{replies,0,id}')::uuid from jsonb_array_elements(public.job_sync() -> 'mine') x where x ->> 'id' = pg_temp.r(n)::text $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- ── Ποιος φτάνει τι ──
select pg_temp.as_user(null); set local role anon;
select pg_temp.refused('select * from public.' || t, 'permission denied') from unnest(array['job_blocks', 'job_reports', 'job_replies_cut']) t;
select pg_temp.refused('select public.' || f, 'permission denied') from unnest(array['job_report(gen_random_uuid(), null, ''fake'', '''')', 'job_block(gen_random_uuid(), null)', 'job_blocked()', 'job_unblock(gen_random_uuid())', 'job_apart(gen_random_uuid())', 'job_other(gen_random_uuid(), null)']) f;
reset role; select pg_temp.as_user('e2'); set local role authenticated;
select pg_temp.refused(q || ' public.' || t, 'permission denied') from unnest(array['job_blocks', 'job_reports', 'job_replies_cut']) t, unnest(array['select * from', 'delete from', 'truncate']) q;
select pg_temp.refused('insert into public.job_blocks (user_id, blocked, label) values (auth.uid(), gen_random_uuid(), ''x'')', 'permission denied');
select pg_temp.refused('select public.job_other(gen_random_uuid(), null)', 'permission denied');
select pg_temp.refused('select public.' || f || '(auth.uid())', 'permission denied') from unnest(array['job_admin_remove', 'job_admin_ban']) f;
reset role; set local role service_role; select pg_temp.refused('select public.' || f || '(gen_random_uuid())', 'permission denied') from unnest(array['job_admin_remove', 'job_admin_ban']) f;
reset role; select pg_temp.as_user('e9'); set local role authenticated;
select pg_temp.refused('select public.job_report(pg_temp.r(1), null, ''fake'', '''')', 'job_not_member'); select pg_temp.refused('select public.job_block(pg_temp.r(1), null)', 'job_not_member');

-- ── Αναφορά ──
reset role; select pg_temp.as_user('e1'); set local role authenticated; select pg_temp.new_(1);
reset role; select pg_temp.as_user('e2'); set local role authenticated;
select pg_temp.refused(format('select public.job_report(pg_temp.r(1), null, %L, %L)', a, b), 'job_invalid') from (values ('άλλο', ''), (null, ''), ('fake', repeat('α', 301))) v(a, b);
select pg_temp.refused('select public.job_report(pg_temp.r(9), null, ''fake'', '''')', 'job_not_open');
select public.job_report(pg_temp.r(1), null, 'fake', 'πρώτη'), public.job_report(pg_temp.r(1), null, 'fraud', 'δεύτερη');
select public.job_reply(pg_temp.r(1), 'Τεχνικός Δύο', 'αύριο', '50', 'σημείωση απάντησης');
reset role; select pg_temp.as_user('e1'); set local role authenticated;
select pg_temp.refused('select public.job_report(pg_temp.r(1), null, ''fake'', '''')', 'job_not_open');      -- ο ίδιος τον εαυτό του
select pg_temp.refused('select public.job_report(pg_temp.r(1), gen_random_uuid(), ''fake'', '''')', 'job_not_open');
select public.job_report(pg_temp.r(1), pg_temp.answer(1), 'abuse', '');
reset role;
select pg_temp.check_that((select count(*) = 2 and bool_and(handled_at is null) from public.job_reports where request_id = pg_temp.r(1)), 'διπλή αναφορά, ή χάθηκε μία');
select pg_temp.check_that((select reason = 'fraud' and note = 'δεύτερη' and side = 'client' and right(reported::text, 2) = 'e1' and content ->> 'text' = 'κείμενο αιτήματος' from public.job_reports where right(user_id::text, 2) = 'e2'), 'λάθος αναφορά πελάτη');
select pg_temp.check_that((select reason = 'abuse' and side = 'tech' and right(reported::text, 2) = 'e2' and content ->> 'note' = 'σημείωση απάντησης' from public.job_reports where right(user_id::text, 2) = 'e1'), 'λάθος αναφορά τεχνικού');
select pg_temp.check_that((select string_agg(content::text, '') !~ 'Μυστικός|6900000009' from public.job_reports), 'η αναφορά κρατά όνομα ή τηλέφωνο πελάτη');

-- ── Αποκλεισμός από τον πελάτη, σε τεχνικό που είχε διαλέξει ──
select pg_temp.as_user('e1'); set local role authenticated; select pg_temp.new_(2);
reset role; select pg_temp.as_user('e2'); set local role authenticated; select public.job_reply(pg_temp.r(2), 'Τεχνικός Δύο', 'αύριο', '', '');
reset role; select pg_temp.as_user('e3'); set local role authenticated; select public.job_reply(pg_temp.r(1), 'Τεχνικός Τρία', 'τώρα', '', '');
reset role; select pg_temp.as_user('e1'); set local role authenticated; select public.job_pick(pg_temp.r(2), pg_temp.answer(2));
reset role; select pg_temp.as_user('e2'); set local role authenticated; select public.job_send_quote(pg_temp.r(2), 'q', 100, 100, '[]');
select pg_temp.check_that(pg_temp.near(2) = 'picked' and pg_temp.near(1) = 'replied', 'πριν τον αποκλεισμό');
reset role; select pg_temp.as_user('e1'); set local role authenticated; select set_config('test.reply', pg_temp.answer(2)::text, true);
select public.job_block(pg_temp.r(2), pg_temp.answer(2));
select pg_temp.check_that(jsonb_array_length(public.job_blocked()) = 1 and public.job_blocked() #>> '{0,label}' = 'Τεχνικός Δύο' and public.job_blocked()::text !~ '0000000000e2', 'η λίστα των αποκλεισμένων');
select pg_temp.check_that((select bool_and(x ->> 'status' = 'open' and x -> 'quote' = 'null' and x -> 'contact' <> 'null' and x -> 'replies' @> '[]' and x::text !~ 'Τεχνικός Δύο') from jsonb_array_elements(public.job_sync() -> 'mine') x), 'έμεινε κάτι του αποκλεισμένου, ή δεν ξανάνοιξε');
select pg_temp.check_that((select x::text ~ 'Τεχνικός Τρία' from jsonb_array_elements(public.job_sync() -> 'mine') x where x ->> 'id' = pg_temp.r(1)::text), 'χάθηκε η απάντηση άλλου');
select pg_temp.new_(3);
reset role; select pg_temp.as_user('e2'); set local role authenticated;
select pg_temp.check_that(pg_temp.near(1) || pg_temp.near(2) || pg_temp.near(3) = '---', 'ο αποκλεισμένος βλέπει αίτημα');
select pg_temp.check_that((select count(*) = 0 from public.job_requests where id in (pg_temp.r(1), pg_temp.r(2), pg_temp.r(3))) and jsonb_array_length(public.job_blocked()) = 0, 'το βλέπει στον πίνακα, ή μαθαίνει ότι αποκλείστηκε');
select pg_temp.refused(format('select public.job_reply(pg_temp.r(%s), ''Τεχνικός Δύο'', ''τώρα'', '''', '''')', n), 'job_not_open') from generate_series(1, 3) n;
select pg_temp.refused('select public.job_report(pg_temp.r(3), null, ''fake'', '''')', 'job_not_open'); select pg_temp.refused('select public.job_block(pg_temp.r(3), null)', 'job_not_open');
-- Ό,τι έσβησε ο αποκλεισμός αναφέρεται ακόμα, και από τις δύο πλευρές.
select public.job_report(pg_temp.r(2), null, 'other', 'μετά τον αποκλεισμό');
reset role; select pg_temp.as_user('e1'); set local role authenticated; select public.job_report(pg_temp.r(2), current_setting('test.reply')::uuid, 'abuse', '');
reset role; select pg_temp.check_that((select count(*) = 2 from public.job_reports where request_id = pg_temp.r(2)) and (select content ->> 'name' = 'Τεχνικός Δύο' from public.job_reports where request_id = pg_temp.r(2) and side = 'tech'), 'δεν αναφέρεται μετά τον αποκλεισμό');
select pg_temp.as_user('e2'); set local role authenticated;
-- Και το αντίστροφο: ο πελάτης δεν βλέπει αιτήματα του τεχνικού που απέκλεισε.
select pg_temp.new_(4);
reset role; select pg_temp.as_user('e1'); set local role authenticated; select pg_temp.check_that(pg_temp.near(4) = '-', 'βλέπει αίτημα αυτού που απέκλεισε');
reset role; select pg_temp.as_user('e3'); set local role authenticated; select pg_temp.check_that(pg_temp.near(3) = 'νέο' and pg_temp.near(4) = 'νέο' and pg_temp.near(1) = 'replied', 'ο αποκλεισμός πείραξε τρίτο');

-- ── Ειδοποίηση νέου αιτήματος: όχι στον αποκλεισμένο ──
reset role;
insert into public.job_push_devices (user_id, endpoint, p256dh, auth, trades)
select ('00000000-0000-4000-8000-0000000000e' || n)::uuid, 'https://fcm.googleapis.com/fcm/send/ergolav-safety:' || n, 'B' || rpad(n::text, 86, '_'), rpad(n::text, 22, '-'), '{Δοκιμαστής}' from generate_series(2, 3) n;
select pg_temp.check_that((select string_agg(split_part(d ->> 'endpoint', 'ergolav-safety:', 2), ',') = '3' from jsonb_array_elements(public.job_push_take('00000000-0000-4000-8000-0000000000e1', pg_temp.r(3)) -> 'devices') d), 'ειδοποίηση σε αποκλεισμένο, ή σε κανέναν');

-- ── Αναίρεση: μόνο ο ίδιος. Ξαναβλέπουν ο ένας τον άλλον ──
select set_config('test.block', (select id::text from public.job_blocks where right(user_id::text, 2) = 'e1'), true);
select pg_temp.as_user('e2'); set local role authenticated; select public.job_unblock(current_setting('test.block')::uuid); select pg_temp.check_that(pg_temp.near(3) = '-', 'τον αναίρεσε ο αποκλεισμένος');
reset role; select pg_temp.as_user('e1'); set local role authenticated; select public.job_unblock(current_setting('test.block')::uuid); select pg_temp.check_that(public.job_blocked() = '[]', 'δεν αναιρέθηκε');
reset role; select pg_temp.as_user('e2'); set local role authenticated; select pg_temp.check_that(pg_temp.near(3) = 'νέο', 'δεν βλέπει μετά την αναίρεση');
select pg_temp.refused(format('select public.job_reply(pg_temp.r(%s), ''Ξανά'', ''τώρα'', '''', '''')', n), 'job_already_replied') from generate_series(1, 2) n;      -- αποκλεισμός και άρση: όχι δεύτερη ειδοποίηση

-- ── Αποκλεισμός από τεχνικό· δουλειά που έκλεισε μένει ──
select public.job_reply(pg_temp.r(3), 'Τεχνικός Δύο', 'τώρα', '', '');
reset role; select pg_temp.as_user('e1'); set local role authenticated; select public.job_pick(pg_temp.r(3), pg_temp.answer(3));
reset role; select pg_temp.as_user('e2'); set local role authenticated; select public.job_send_quote(pg_temp.r(3), 'q', 100, 100, '[]');
reset role; select pg_temp.as_user('e1'); set local role authenticated; select public.job_accept(pg_temp.r(3), 1);
reset role; select pg_temp.as_user('e2'); set local role authenticated; select public.job_block(pg_temp.r(3), null);
select pg_temp.check_that(public.job_blocked() #>> '{0,label}' = 'Έλεγχος, Αλλού' and pg_temp.near(3) = 'picked' and pg_temp.near(1) || pg_temp.near(2) = '--', 'αποκλεισμός από τεχνικό');
reset role; select pg_temp.as_user('e1'); set local role authenticated;
select pg_temp.check_that((select x ->> 'status' = 'won' and x #>> '{quote,status}' = 'won' from jsonb_array_elements(public.job_sync() -> 'mine') x where x ->> 'id' = pg_temp.r(3)::text), 'χάθηκε δουλειά που είχε κλείσει');

-- ── Το όριο της ημέρας μετρά και τις σβησμένες ──
reset role; select set_config('test.cut', (select count(*)::text from public.job_replies_cut), true);
create temp table many as select gen_random_uuid() as id from generate_series(1, 29);
insert into public.job_requests (id, user_id, trade, jobs, details, area, status) select id, '00000000-0000-4000-8000-0000000000e1', 'Δοκιμαστής', '{}', '', 'Αλλού', 'closed' from many;
insert into public.job_replies_cut select gen_random_uuid(), id, '00000000-0000-4000-8000-0000000000e3', 'Τρία', 'τώρα', '', '', now() from many;
select pg_temp.as_user('e3'); set local role authenticated; select pg_temp.refused('select public.job_reply(pg_temp.r(2), ''Τρία'', ''τώρα'', '''', '''')', 'job_limit_day');
reset role; delete from public.job_requests where id in (select id from many); select pg_temp.check_that((select count(*)::text from public.job_replies_cut) = current_setting('test.cut'), 'έμειναν σβησμένες απαντήσεις χωρίς αίτημα');

-- ── Διαχειριστής ──
select pg_temp.as_user('e3'); set local role authenticated; select public.job_reply(pg_temp.r(2), 'Τεχνικός Τρία', 'τώρα', '', ''); select pg_temp.new_(5);
reset role; select pg_temp.as_user('e1'); set local role authenticated; select public.job_pick(pg_temp.r(2), pg_temp.answer(2)); reset role; select pg_temp.as_user(null);
select pg_temp.check_that(public.job_admin_remove(pg_temp.r(3)) ~ '^ΔΕΝ ΑΛΛΑΞΕ' and public.job_admin_remove(pg_temp.r(9)) = 'ΔΕΝ ΒΡΕΘΗΚΕ' and public.job_admin_remove(pg_temp.r(4)) = 'ΤΟ ΑΙΤΗΜΑ ΣΒΗΣΤΗΚΕ', 'job_admin_remove');
select pg_temp.check_that(exists (select 1 from public.job_requests where id = pg_temp.r(3)) and not exists (select 1 from public.job_requests where id = pg_temp.r(4)), 'job_admin_remove');
select pg_temp.check_that(public.job_admin_ban('00000000-0000-4000-8000-0000000000e3') = 'ΒΓΗΚΕ. Αιτήματα που σβήστηκαν: 1, απαντήσεις: 2', 'job_admin_ban');
select pg_temp.check_that((select status = 'open' and picked_reply is null from public.job_requests where id = pg_temp.r(2)) and not exists (select 1 from public.job_replies where user_id = '00000000-0000-4000-8000-0000000000e3'), 'job_admin_ban');
select pg_temp.as_user('e3'); set local role authenticated; select pg_temp.check_that(public.job_sync() -> 'near' = '[]' and public.job_sync() -> 'member' = 'false', 'βλέπει ακόμα'); select pg_temp.refused('select pg_temp.new_(6)', 'job_not_member');
reset role; insert into public.job_testers (user_id) values ('00000000-0000-4000-8000-0000000000e3');

-- ── Όριο, παλιές αναφορές, διαγραφή λογαριασμού ──
reset role; update public.job_reports set created_at = now() - interval '181 days';
insert into public.job_reports (user_id, reported, request_id, side, reason, content) select '00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e1', gen_random_uuid(), 'client', 'fake', '{}' from generate_series(1, 10);
select pg_temp.as_user('e3'); set local role authenticated; select pg_temp.refused('select public.job_report(pg_temp.r(1), null, ''fake'', '''')', 'job_limit_day');
reset role; delete from public.job_reports where id in (select id from public.job_reports where right(user_id::text, 2) = 'e3' limit 1);
select pg_temp.as_user('e3'); set local role authenticated; select public.job_report(pg_temp.r(1), null, 'fake', '');
reset role; select pg_temp.check_that((select count(*) = 10 from public.job_reports where right(reported::text, 2) in ('e1', 'e2')), 'έμειναν αναφορές πάνω από 180 μέρες');
delete from auth.users where email = 'safety-e3@example.invalid'; select pg_temp.check_that((select count(*) = 10 and count(user_id) = 0 from public.job_reports where right(reported::text, 2) = 'e1'), 'έφυγε ο ένας και χάθηκαν οι αναφορές του');
delete from auth.users where email in ('safety-e1@example.invalid', 'safety-e2@example.invalid');
select pg_temp.check_that((select count(*) = 0 from public.job_reports where right(reported::text, 2) in ('e1', 'e2') and reported::text like '00000000-0000-4000-8000-0000000000e_') and (select count(*) = 0 from public.job_blocks where user_id::text like '00000000-0000-4000-8000-0000000000e_'), 'έμεινε κάτι μετά τη διαγραφή');
rollback;
select 'JOB SAFETY RLS OK' as result;

-- Έλεγχος ότι τα καταστήματα δεν διαβάζονται από χρήστες (20261228000001_private_price_sources.sql). Τρέχει ολόκληρο στο SQL Editor (dev, μετά prod), και με
-- αληθινές τιμές στη βάση. Πλασματικά στοιχεία, όλα σε μία συναλλαγή που ακυρώνεται (rollback): δεν μένει τίποτα.
-- Επιτυχία = «PRICE SOURCES PRIVATE OK». Αποτυχία = κόκκινο σφάλμα «FAIL: …».
begin;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'sources-' || k || '@example.invalid', 'authenticated', 'authenticated' from unnest(array['f1', 'f2']) k;
create function pg_temp.refused(sql text) returns void language plpgsql as $$
begin
  begin execute sql;
  exception when insufficient_privilege then return;
  end;
  raise exception 'FAIL: έπρεπε να αρνηθεί: %', left(sql, 200);
end $$;
create function pg_temp.check_that(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; end $$;
grant execute on function pg_temp.refused(text), pg_temp.check_that(boolean, text) to anon, authenticated, service_role;

-- Τρεις τιμές καταλόγου (από 4, 3 και 2 καταστήματα) και δύο προϊόντα χρηστών: ένα του f1 και ένα του f2.
insert into public.price_products (match_key, catalog_ref, source, name, unit, spec, reference_cents, reference_status, reference_at, reference_suppliers, reference_detail)
values ('ergolav-test;4', 'ergolav-test|4', 'catalog', 'Δοκιμή 4', 'piece', '{}', 400, 'verified', now(), 4, '{"a": 1}'),
       ('ergolav-test;3', 'ergolav-test|3', 'catalog', 'Δοκιμή 3', 'piece', '{}', 300, 'verified', now(), 3, null),
       ('ergolav-test;2', 'ergolav-test|2', 'catalog', 'Δοκιμή 2', 'piece', '{}', 200, 'verified', now(), 2, null),
       ('ergolav-test;0', 'ergolav-test|0', 'catalog', 'Δοκιμή 0', 'piece', '{}', null, 'none', null, null, null),
       ('ergolav-test;f1', null, 'user', 'Του f1', 'piece', '{}', 510, 'verified', now(), 3, null),
       ('ergolav-test;f2', null, 'user', 'Του f2', 'piece', '{}', 520, 'verified', now(), 3, null);
insert into public.user_products (user_id, key, name, unit, user_price_cents, updated_at)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'ergolav-test|' || k, 'Δοκιμή', 'τεμ.', 100, now() from unnest(array['f1', 'f2']) k;
set local role service_role;
update public.user_products u set price_product_id = p.id, linked_at = now() from public.price_products p where u.key like 'ergolav-test|f_' and p.match_key = replace(u.key, '|', ';');
-- Η εργασία τιμών βλέπει όσα έβλεπε.
select count(*) from public.supplier_offers; select count(*) from public.suppliers; select count(*) from public.product_catalog_prices;
select pg_temp.check_that((select count(*) = 6 from public.price_products where match_key like 'ergolav-test;%'), 'η εργασία τιμών έχασε την ανάγνωση');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.refused('select 1 from public.' || t) from unnest(array['supplier_offers', 'suppliers', 'product_catalog_prices', 'supplier_price_history', 'price_reference_history']) t;
select pg_temp.refused('select ' || c || ' from public.price_products') from unnest(array['reference_detail', 'name', 'spec', 'match_key', '*']) c;
select pg_temp.refused('update public.price_products set reference_cents = 1'); select pg_temp.refused('delete from public.price_products');
-- Ακριβώς ό,τι ζητά η εφαρμογή.
select pg_temp.check_that((select string_agg(reference_cents::text, ',' order by reference_cents) = '300,400' from
  (select id, catalog_ref, unit, reference_cents, reference_status, reference_at, reference_suppliers, last_checked_at, last_check_status from public.price_products where catalog_ref is not null) p
  where p.catalog_ref like 'ergolav-test|%'), 'λάθος τιμές καταλόγου: πρέπει μόνο από 3 καταστήματα και πάνω');
select pg_temp.check_that((select count(*) = 1 and bool_and(p.reference_cents = 510) from public.price_products p join public.user_products u on u.price_product_id = p.id), 'ο χρήστης δεν βλέπει τη δική του τιμή, ή βλέπει και άλλου');
select pg_temp.check_that((select count(*) = 0 from public.price_products where reference_cents = 520 and catalog_ref is null), 'βλέπει τιμή προϊόντος άλλου χρήστη');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;
select pg_temp.refused('select id from public.' || t) from unnest(array['price_products', 'supplier_offers', 'suppliers']) t; select pg_temp.refused('select product_id from public.product_catalog_prices');
reset role;
rollback;
select 'PRICE SOURCES PRIVATE OK' as result;

select 'ΟΛΑ ΕΝΤΑΞΕΙ 22 ΚΑΙ 23' as result;
