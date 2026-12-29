-- Έλεγχος των φωτογραφιών στα αιτήματα (20261224000000_job_photos.sql). Τρέχει ολόκληρο στο SQL Editor (dev, μετά prod), και με
-- αληθινά αιτήματα στη βάση. Πλασματικοί λογαριασμοί, όλα σε μία συναλλαγή που ακυρώνεται (rollback): δεν μένει τίποτα.
-- Επιτυχία = «JOB PHOTOS RLS OK». Αποτυχία = κόκκινο σφάλμα «FAIL: …».
begin;
do $$ begin      -- με την 20261229000000: όλοι εγκεκριμένοι, όσο κρατά η δοκιμή
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades') then
    execute $q$alter table public.job_testers alter column trades set default '{*}'$q$;
  end if;
end $$;

insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'photo-' || k || '@example.invalid', 'authenticated', 'authenticated'
from unnest(array['b1', 'b2', 'b3', 'b4', 'b9']) k;      -- b1: πελάτης, b2: διαλέγεται, b3: απαντά, b4: δεν απαντά, b9: εκτός δοκιμής
insert into public.job_testers (user_id) select id from auth.users where email ~ '^photo-b[1-4]@example.invalid$';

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
-- Ψεύτικο JPEG με σωστή δομή. extra: κομμάτι πριν από την εικόνα, tail: δεδομένα μετά το τέλος, w: πλάτος (hex).
create function pg_temp.jpg(fill text, size integer default 200, extra bytea default '', tail bytea default '', w text default '0010') returns text language sql as $$
  select translate(encode('\xffd8'::bytea || extra || decode('ffc0000b080010' || w || '01011100', 'hex') || '\xffda0008010100003f00'::bytea || convert_to(repeat(fill, size), 'UTF8') || '\xffd9'::bytea || tail, 'base64'), E'\n', '') $$;
create function pg_temp.seg(marker text, body text) returns bytea language sql as $$
  select decode('ff' || marker || lpad(to_hex(octet_length(convert_to(body, 'UTF8')) + 2), 4, '0'), 'hex') || convert_to(body, 'UTF8') $$;
-- Πόσες φωτογραφίες αυτού του αιτήματος φτάνουν στον τωρινό χρήστη: πίνακας, συνάρτηση, οθόνη.
create function pg_temp.sees(r uuid) returns text language sql as $$
  select concat_ws('/', (select count(*) from public.job_request_photos where request_id = r), (select count(*) from generate_series(1, 4) n where public.job_photo(r, n) is not null),
    (select coalesce(sum(jsonb_array_length(x -> 'photos')), 0) from jsonb_array_elements((public.job_sync() -> 'mine') || (public.job_sync() -> 'near')) x where x ->> 'id' = r::text)) $$;
grant execute on function pg_temp.as_user(text), pg_temp.refused(text, text), pg_temp.check_that(boolean, text), pg_temp.jpg(text, integer, bytea, bytea, text), pg_temp.seg(text, text), pg_temp.sees(uuid) to anon, authenticated;

select pg_temp.as_user(null);
set local role anon;
select pg_temp.refused(s, 'permission denied') from unnest(array['select n from public.job_request_photos', 'select public.job_photo(gen_random_uuid(), 1)', $s$select public.job_photo_add(gen_random_uuid(), 1, 'x')$s$]) s;
reset role;

-- ── Ο πελάτης ανεβάζει ──
select pg_temp.as_user('b1');
set local role authenticated;
select public.job_create(('99999999-0000-4000-8000-00000000000' || n)::uuid, '{"trade":"Βαψίματα","area":"Α"}', 'Δοκιμή', '6900000000', 'Viber') from generate_series(1, 3) n;
select public.job_photo_add('99999999-0000-4000-8000-000000000001', n, pg_temp.jpg('a')) from generate_series(1, 4) n;
select public.job_photo_add('99999999-0000-4000-8000-000000000001', 1, pg_temp.jpg('b'));      -- ξανά η ίδια θέση
select public.job_photo_add('99999999-0000-4000-8000-000000000002', 1, pg_temp.jpg('c'));
select pg_temp.check_that(pg_temp.sees('99999999-0000-4000-8000-000000000001') = '4/4/4', 'ο πελάτης δεν βλέπει τις 4 του');
select pg_temp.check_that(public.job_photo('99999999-0000-4000-8000-000000000001', 1) = pg_temp.jpg('b'), 'η εικόνα δεν γύρισε ίδια');
select pg_temp.refused(format('select public.job_photo_add(%L, %s, %s)', '99999999-0000-4000-8000-000000000001', n, img), 'job_invalid') from (values
  ('0', 'pg_temp.jpg(''a'')'), ('5', 'pg_temp.jpg(''a'')'), ('null', 'pg_temp.jpg(''a'')'), ('1', 'null'), ('1', '''###'''), ('1', '''YWJj'''),
  ('1', 'encode(convert_to(repeat(''<svg>'', 100), ''UTF8''), ''base64'')'), ('1', 'pg_temp.jpg(''a'', 300001)'), ('1', 'repeat(''A'', 500000)'),
  ('1', 'pg_temp.jpg(''a'', 200, pg_temp.seg(''e1'', ''Exif GPS''))'), ('1', 'pg_temp.jpg(''a'', 200, pg_temp.seg(''ed'', ''Photoshop IPTC''))'),
  ('1', 'pg_temp.jpg(''a'', 200, pg_temp.seg(''fe'', ''37.98 23.72''))'), ('1', 'pg_temp.jpg(''a'', 200, pg_temp.seg(''e2'', ''MPF δεύτερη εικόνα''))'),
  ('1', 'pg_temp.jpg(''a'', 200, pg_temp.seg(''e0'', ''άλλο''))'), ('1', 'pg_temp.jpg(''a'', 200, '''', convert_to(''<script>'', ''UTF8''))'),
  ('1', 'pg_temp.jpg(''a'', 200, '''', decode(pg_temp.jpg(''z''), ''base64''))'), ('1', 'pg_temp.jpg(''a'', 200, '''', '''', ''ffff'')'),
  ('1', 'encode(''\xffd8ffe0''::bytea || convert_to(repeat(''a'', 200), ''UTF8'') || ''\xffd9''::bytea, ''base64'')')) v(n, img);
-- Η ίδια θέση με άλλη εικόνα: έως 5 φορές. Η ίδια εικόνα ξανά: πάντα δεκτή.
select public.job_photo_add('99999999-0000-4000-8000-000000000003', 4, pg_temp.jpg(chr(97 + n))) from generate_series(1, 5) n;
select public.job_photo_add('99999999-0000-4000-8000-000000000003', 4, pg_temp.jpg(chr(102))) from generate_series(1, 9) n;
select pg_temp.refused($s$select public.job_photo_add('99999999-0000-4000-8000-000000000003', 4, pg_temp.jpg('z'))$s$, 'job_limit_day');
select pg_temp.refused(s, 'permission denied') from unnest(array['select public.job_jpeg_ok(''x'')', 'select writes from public.job_request_photos', 'delete from public.job_request_photos', 'select user_id from public.job_request_photos', 'select * from public.job_request_photos',
  $s$insert into public.job_request_photos (request_id, n, user_id, image) values ('99999999-0000-4000-8000-000000000001', 1, auth.uid(), '\x00')$s$, $s$update public.job_request_photos set n = 2$s$, 'select public.purge_job_requests()']) s;
reset role;

-- ── Ανοιχτό: οι τεχνικοί της δοκιμής ναι, εκτός δοκιμής όχι. Κανείς άλλος δεν ανεβάζει στο αίτημα ──
select pg_temp.as_user('b9');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees('99999999-0000-4000-8000-000000000001') = '0/0/0', 'εκτός δοκιμής βλέπει φωτογραφίες');
select pg_temp.refused($s$select public.job_photo_add('99999999-0000-4000-8000-000000000001', 1, pg_temp.jpg('x'))$s$, 'job_not_member');
reset role;
select pg_temp.as_user('b4');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees('99999999-0000-4000-8000-000000000001') = '4/4/4', 'ο τεχνικός δεν βλέπει τις φωτογραφίες ανοιχτού αιτήματος');
select pg_temp.refused($s$select public.job_photo_add('99999999-0000-4000-8000-000000000001', 1, pg_temp.jpg('x'))$s$, 'job_not_yours');
reset role;
select pg_temp.as_user('b2');
set local role authenticated;
select public.job_reply('99999999-0000-4000-8000-000000000001', 'Δύο', 'τώρα', '', '');
reset role;
select pg_temp.as_user('b3');
set local role authenticated;
select public.job_reply('99999999-0000-4000-8000-000000000001', 'Τρία', 'τώρα', '', '');
select pg_temp.check_that(pg_temp.sees('99999999-0000-4000-8000-000000000001') = '4/4/4', 'απάντησε και δεν τις βλέπει');
reset role;

-- ── Μετά την επιλογή: μόνο ο πελάτης και αυτός που διάλεξε ──
select pg_temp.as_user('b1');
set local role authenticated;
select public.job_pick('99999999-0000-4000-8000-000000000001', (select id from public.job_replies where request_id = '99999999-0000-4000-8000-000000000001' and name = 'Δύο'));
select pg_temp.check_that(pg_temp.sees('99999999-0000-4000-8000-000000000001') = '4/4/4', 'ο πελάτης τις έχασε μετά την επιλογή');
reset role;
select pg_temp.as_user('b2');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees('99999999-0000-4000-8000-000000000001') = '4/4/4', 'αυτός που διαλέχτηκε δεν τις βλέπει');
select public.job_send_quote('99999999-0000-4000-8000-000000000001', 'q', 100, 0, '[]');
reset role;
select pg_temp.as_user('b3');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees('99999999-0000-4000-8000-000000000001') = '0/0/0', 'αυτός που ΔΕΝ διαλέχτηκε τις βλέπει ακόμα');
reset role;
select pg_temp.as_user('b4');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees('99999999-0000-4000-8000-000000000001') = '0/0/0', 'τρίτος τεχνικός τις βλέπει μετά την επιλογή');
reset role;
select pg_temp.as_user('b1');
set local role authenticated;
select public.job_accept('99999999-0000-4000-8000-000000000001', 1);
select pg_temp.refused($s$select public.job_photo_add('99999999-0000-4000-8000-000000000001', 1, pg_temp.jpg('x'))$s$, 'job_not_open');
-- Κλείσιμο: σβήνονται αμέσως, και δεν δέχεται άλλες
select public.job_close('99999999-0000-4000-8000-000000000002');
select pg_temp.refused($s$select public.job_photo_add('99999999-0000-4000-8000-000000000002', 1, pg_temp.jpg('x'))$s$, 'job_not_open');
select public.job_photo_add('99999999-0000-4000-8000-000000000003', 1, pg_temp.jpg('d'));
reset role;
select pg_temp.check_that(not exists (select 1 from public.job_request_photos where request_id = '99999999-0000-4000-8000-000000000002'), 'το κλείσιμο άφησε φωτογραφίες');

-- ── Λήξη ──
update public.job_requests set expires_at = now() - interval '1 minute' where id = '99999999-0000-4000-8000-000000000003';
select pg_temp.as_user('b4');
set local role authenticated;
select pg_temp.check_that(pg_temp.sees('99999999-0000-4000-8000-000000000003') = '0/0/0', 'φωτογραφίες ληγμένου αιτήματος');
reset role;
-- Στην κανονική βάση το καθάρισμα αγγίζει και αληθινά ληγμένα, γι' αυτό τρέχει εδώ μέσα και ακυρώνεται μαζί με όλα.
select public.purge_job_requests();
select pg_temp.check_that(not exists (select 1 from public.job_request_photos where request_id = '99999999-0000-4000-8000-000000000003'), 'το καθάρισμα άφησε φωτογραφίες ληγμένου');
select pg_temp.check_that((select count(*) = 4 from public.job_request_photos where request_id = '99999999-0000-4000-8000-000000000001'), 'το καθάρισμα έσβησε φωτογραφίες δουλειάς που έκλεισε');

-- ── Διαγραφή λογαριασμού: του τεχνικού (η δουλειά κλείνει) και του πελάτη ──
delete from auth.users where id = '00000000-0000-4000-8000-0000000000b2';
select pg_temp.check_that(not exists (select 1 from public.job_request_photos where request_id = '99999999-0000-4000-8000-000000000001'), 'έφυγε ο τεχνικός κλεισμένης δουλειάς και έμειναν φωτογραφίες');
insert into public.job_request_photos (request_id, n, user_id, image) values ('99999999-0000-4000-8000-000000000003', 2, '00000000-0000-4000-8000-0000000000b1', decode(pg_temp.jpg('e'), 'base64'));
set local role service_role;
delete from public.job_request_photos where user_id = '00000000-0000-4000-8000-0000000000b1';
reset role;
insert into public.job_request_photos (request_id, n, user_id, image) values ('99999999-0000-4000-8000-000000000003', 2, '00000000-0000-4000-8000-0000000000b1', decode(pg_temp.jpg('e'), 'base64'));
delete from auth.users where id = '00000000-0000-4000-8000-0000000000b1';
select pg_temp.check_that(not exists (select 1 from public.job_request_photos where user_id = '00000000-0000-4000-8000-0000000000b1'), 'έμειναν φωτογραφίες σβησμένου πελάτη');

select pg_temp.check_that((select relrowsecurity from pg_class where oid = 'public.job_request_photos'::regclass)
  and not exists (select 1 from information_schema.column_privileges where table_schema = 'public' and table_name = 'job_request_photos'
    and (grantee in ('anon', 'PUBLIC') or (grantee = 'authenticated' and (privilege_type <> 'SELECT' or column_name in ('user_id', 'writes'))) or (grantee = 'service_role' and privilege_type not in ('SELECT')))), 'παραπάνω δικαιώματα');
select pg_temp.check_that(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and ((p.proname in ('job_photo', 'job_photo_add', 'job_sync') and has_function_privilege('anon', p.oid, 'EXECUTE'))
  or (p.proname in ('job_photos_gone', 'job_jpeg_ok', 'purge_job_requests') and has_function_privilege('authenticated', p.oid, 'EXECUTE')))), 'συνάρτηση ανοιχτή σε λάθος ρόλο');

select 'JOB PHOTOS RLS OK' as result;
rollback;
