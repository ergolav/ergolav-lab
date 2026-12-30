-- Έλεγχος του job_join (20261231000000_trial_join): ποιος μπαίνει με πρόσκληση, και ότι μπαίνει μόνο ως πελάτης. Όλα ακυρώνονται (rollback).
-- Επιτυχία = «TRIAL JOIN RLS OK». Αποτυχία = σφάλμα «FAIL: …».
begin;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'join-' || k || '@example.invalid', 'authenticated', 'authenticated' from unnest(array['81', '82', '83', '84', '85']) k;
-- 81: σωστός κωδικός. 82: άγνωστος. 83: έληξε. 84: δέχτηκε μόνο την παλιά έκδοση. 85: ο τεχνικός που εγκρίνει ο διαχειριστής.
update auth.users u set raw_user_meta_data = jsonb_build_object('trial', v.code) from (values
  ('81', 'joinaaaaaaaaaaaaaaa1'), ('82', 'joinaaaaaaaaaaaaaaa2'), ('83', 'joinaaaaaaaaaaaaaaa3'), ('84', 'joinaaaaaaaaaaaaaaa1')) v(k, code)
  where u.id = ('00000000-0000-4000-8000-0000000000' || v.k)::uuid;
insert into public.job_invites (hash, until) select encode(sha256(convert_to('ergolav-trial-v1:' || c, 'UTF8')), 'hex'), t from (values
  ('joinaaaaaaaaaaaaaaa1', now() + interval '1 day'), ('joinaaaaaaaaaaaaaaa3', now() - interval '1 second')) v(c, t);
insert into public.job_testers (user_id, trades) values ('00000000-0000-4000-8000-000000000085', '{*}');
insert into public.legal_acceptances (user_id, document, version) values
  ('00000000-0000-4000-8000-000000000082', 'trial', '2026-12-31'), ('00000000-0000-4000-8000-000000000083', 'trial', '2026-12-31'), ('00000000-0000-4000-8000-000000000084', 'trial', '2026-12-30');
create function pg_temp.as_user(k text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', format('{"sub":"00000000-0000-4000-8000-0000000000%s","role":"authenticated"}', k), true) $$;
create function pg_temp.check_that(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; end $$;

set local role authenticated;
select pg_temp.as_user('81'); select pg_temp.check_that(not public.job_join(), 'μπήκε χωρίς αποδοχή όρων');
insert into public.legal_acceptances (document, version) values ('trial', '2026-12-31');
select pg_temp.check_that(public.job_join() and public.job_join(), 'δεν μπήκε με σωστή πρόσκληση');
select pg_temp.as_user('82'); select pg_temp.check_that(not public.job_join(), 'μπήκε με άγνωστο κωδικό');
select pg_temp.as_user('83'); select pg_temp.check_that(not public.job_join(), 'μπήκε με κωδικό που έληξε');
select pg_temp.as_user('84'); select pg_temp.check_that(not public.job_join(), 'μπήκε με παλιούς όρους');
-- Ο τεχνικός στέλνει αίτημα: ο προσκεκλημένος δεν το βλέπει, και δεν απαντά. Το δικό του το στέλνει κανονικά.
select pg_temp.as_user('85');
select public.job_create('88888888-0000-4000-8000-000000000001', '{"trade":"Υδραυλικός","area":"Αλλού"}', 'Άλλος Πελάτης', '6900000008', 'Viber');
select pg_temp.as_user('81');
select public.job_create('88888888-0000-4000-8000-000000000002', '{"trade":"Υδραυλικός","area":"Εδώ"}', 'Μυστικός Πελάτης', '6900000009', 'Viber');
select pg_temp.check_that((select count(*) = 1 from public.job_requests), 'βλέπει αιτήματα άλλων');
select pg_temp.check_that(jsonb_array_length(public.job_sync() -> 'near') = 0 and public.job_sync() ->> 'tech' = 'false', 'φαίνεται σαν τεχνικός');
do $$ begin
  begin perform public.job_reply('88888888-0000-4000-8000-000000000001', 'Ψεύτικος', 'Αύριο', '', ''); raise exception 'FAIL: απάντησε σαν τεχνικός';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform 1 from public.job_invites; raise exception 'FAIL: διαβάζει τα αποτυπώματα'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.job_joined; raise exception 'FAIL: διαβάζει ποιοι μπήκαν'; exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('85');
select pg_temp.check_that((select count(*) = 1 from public.job_requests where id = '88888888-0000-4000-8000-000000000002'), 'ο εγκεκριμένος δεν βλέπει το αίτημα');
select pg_temp.check_that(not exists (select 1 from public.job_request_contacts where name = 'Μυστικός Πελάτης'), 'ο τεχνικός βλέπει στοιχεία πριν τον διαλέξουν');
reset role;
-- Ο διαχειριστής τον βγάζει: η πρόσκληση δεν τον ξαναβάζει. Διαγραφή λογαριασμού: δεν μένει τίποτα.
delete from public.job_testers where user_id = '00000000-0000-4000-8000-000000000081';
set local role authenticated; select pg_temp.as_user('81'); select pg_temp.check_that(not public.job_join(), 'ξαναμπήκε μόνος του'); reset role;
delete from auth.users where id = '00000000-0000-4000-8000-000000000081';
select pg_temp.check_that(not exists (select 1 from public.job_joined where user_id = '00000000-0000-4000-8000-000000000081'), 'έμεινε μετά τη διαγραφή');
select pg_temp.check_that(not has_function_privilege('anon', 'public.job_join()', 'EXECUTE'), 'το καλεί όποιος δεν έχει συνδεθεί');
rollback;
select 'TRIAL JOIN RLS OK' as result;
