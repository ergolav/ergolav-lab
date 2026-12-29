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
