-- Έλεγχος της έγκρισης τεχνικών ανά ειδικότητα (20261229000000_job_trades.sql). Τρέχει ολόκληρο στο SQL Editor (dev, μετά prod), και με αληθινά
-- αιτήματα στη βάση. Πλασματικοί λογαριασμοί, όλα σε μία συναλλαγή που ακυρώνεται (rollback): δεν μένει τίποτα και δεν φεύγει καμία ειδοποίηση.
-- Επιτυχία = «JOB TRADES RLS OK». Αποτυχία = κόκκινο σφάλμα «FAIL: …».
begin;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'trades-' || k || '@example.invalid', 'authenticated', 'authenticated' from unnest(array['71', '72', '73', '74', '75']) k;
-- 71: πελάτης. 72: εγκεκριμένος υδραυλικός. 73: γραμμή χωρίς έγκριση, όπως μπαίνει κάθε νέος. 74: όλες οι ειδικότητες. 75: εγκεκριμένος ηλεκτρολόγος.
insert into public.job_testers (user_id) select id from auth.users where email ~ '^trades-7[1-5]@example.invalid$';
update public.job_testers t set trades = v.trades from (values ('72', '{Υδραυλικός}'::text[]), ('74', '{*}'), ('75', '{Ηλεκτρολόγος}')) v(k, trades) where t.user_id = ('00000000-0000-4000-8000-0000000000' || v.k)::uuid;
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
create function pg_temp.r(n integer) returns uuid language sql immutable as $$ select ('77777777-0000-4000-8000-00000000000' || n)::uuid $$;
create function pg_temp.new_(n integer, trade text) returns void language sql as $$
  select public.job_create(pg_temp.r(n), jsonb_build_object('trade', trade, 'area', 'Αλλού'), 'Μυστικός Πελάτης', '6900000009', 'Viber') $$;
create function pg_temp.sees() returns text language sql as $$      -- ποια από τα 1–3 φτάνουν: οθόνη, πίνακας, φωτογραφίες
  select concat_ws('|', (select string_agg(right(x ->> 'id', 1), '' order by x ->> 'id') from jsonb_array_elements(public.job_sync() -> 'near') x where x ->> 'id' like '77777777-%'),
    (select string_agg(right(id::text, 1), '' order by id) from public.job_requests where id::text like '77777777-%'),
    (select string_agg(right(request_id::text, 1), '' order by request_id) from public.job_request_photos where request_id::text like '77777777-%')) $$;
create function pg_temp.near(n integer) returns text language sql as $$ select coalesce((select coalesce(x ->> 'rel', 'νέο') from jsonb_array_elements(public.job_sync() -> 'near') x where x ->> 'id' = pg_temp.r(n)::text), '-') $$;
create function pg_temp.answer(n integer) returns uuid language sql as $$ select (x #>> '{replies,0,id}')::uuid from jsonb_array_elements(public.job_sync() -> 'mine') x where x ->> 'id' = pg_temp.r(n)::text $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;


select pg_temp.check_that((select cardinality(trades) = 0 from public.job_testers where right(user_id::text, 2) = '73'), 'νέα γραμμή μπαίνει εγκεκριμένη');
select pg_temp.as_user('71'); set local role authenticated;
select pg_temp.new_(1, 'Υδραυλικός'), pg_temp.new_(2, 'Ηλεκτρολόγος'), pg_temp.new_(3, 'Άλλο');
reset role;
insert into public.job_request_photos (request_id, n, user_id, image) select pg_temp.r(n), 1, '00000000-0000-4000-8000-000000000071', decode(repeat('ff', 200), 'hex') from generate_series(1, 3) n;

-- ── Ποιος βλέπει τι ──
select pg_temp.as_user('72'); set local role authenticated; select pg_temp.check_that(pg_temp.sees() = '13|13|13' and public.job_sync() -> 'tech' = 'true', 'υδραυλικός: ' || pg_temp.sees());
reset role; select pg_temp.as_user('73'); set local role authenticated; select pg_temp.check_that(pg_temp.sees() = '' and public.job_sync() -> 'tech' = 'false' and public.job_sync() -> 'member' = 'true', 'χωρίς έγκριση: ' || pg_temp.sees());
select pg_temp.check_that(public.job_photo(pg_temp.r(1), 1) is null, 'φωτογραφία χωρίς έγκριση');
reset role; select pg_temp.as_user('74'); set local role authenticated; select pg_temp.check_that(pg_temp.sees() = '123|123|123', 'όλες: ' || pg_temp.sees());
reset role; select pg_temp.as_user('75'); set local role authenticated; select pg_temp.check_that(pg_temp.sees() = '23|23|23', 'ηλεκτρολόγος: ' || pg_temp.sees());
reset role; select pg_temp.as_user('71'); set local role authenticated; select pg_temp.check_that(pg_temp.sees() = '123|123' and jsonb_array_length(public.job_sync() -> 'mine') = 3, 'ο πελάτης δεν βλέπει τα δικά του: ' || pg_temp.sees());

-- ── Κανείς δεν εγκρίνει τον εαυτό του, ούτε ρωτά για άλλον ──
reset role; select pg_temp.as_user('73'); set local role authenticated;
select pg_temp.refused('update public.job_testers set trades = ''{*}''', 'permission denied');
select pg_temp.refused('select public.job_trade_in(''{*}'', ''x'')', 'permission denied');
select pg_temp.check_that((select count(*) = 1 from public.job_testers), 'βλέπει την έγκριση άλλου');
-- ── Ούτε με το id: απάντηση, αναφορά, αποκλεισμός ──
select pg_temp.refused('select public.job_reply(pg_temp.r(1), ''Χωρίς'', ''τώρα'', '''', '''')', 'job_not_open');
select pg_temp.refused('select public.job_report(pg_temp.r(1), null, ''fake'', '''')', 'job_not_open');
select pg_temp.refused('select public.job_block(pg_temp.r(1), null)', 'job_not_open');
select pg_temp.new_(4, 'Υδραυλικός');      -- ως πελάτης στέλνει κανονικά
reset role; select pg_temp.as_user('75'); set local role authenticated; select pg_temp.refused('select public.job_reply(pg_temp.r(1), ''Ηλεκτρολόγος'', ''τώρα'', '''', '''')', 'job_not_open');

-- ── Ειδοποίηση νέου αιτήματος: μόνο σε εγκεκριμένους, ό,τι ειδικότητα κι αν δήλωσε η συσκευή ──
reset role;
insert into public.job_push_devices (user_id, endpoint, p256dh, auth, trades)
select ('00000000-0000-4000-8000-0000000000' || n)::uuid, 'https://fcm.googleapis.com/fcm/send/ergolav-trades:' || n, 'B' || rpad(n::text, 86, '_'), rpad(n::text, 22, '-'), '{Υδραυλικός}' from generate_series(72, 75) n;
select pg_temp.check_that((select string_agg(split_part(d ->> 'endpoint', 'ergolav-trades:', 2), ',' order by d ->> 'endpoint') = '72,74' from jsonb_array_elements(public.job_push_take('00000000-0000-4000-8000-000000000071', pg_temp.r(1)) -> 'devices') d where d ->> 'endpoint' like '%ergolav-trades:%'), 'ειδοποίηση χωρίς έγκριση');

-- ── Έχει απαντήσει και μετά χάνει την έγκριση: κρατά μόνο εκείνο ──
select pg_temp.as_user('72'); set local role authenticated; select public.job_reply(pg_temp.r(1), 'Υδραυλικός', 'τώρα', '', '');
reset role; update public.job_testers set trades = '{}' where right(user_id::text, 2) = '72';
select pg_temp.as_user('72'); set local role authenticated; select pg_temp.check_that(pg_temp.sees() = '1|1|1', 'μετά την έγκριση: ' || pg_temp.sees());
rollback;
select 'JOB TRADES RLS OK' as result;
