-- Έλεγχος του πίνακα legal_acceptances: ο καθένας γράφει μόνο για τον εαυτό του, την ώρα τη βάζει η βάση, τίποτα δεν αλλάζει
-- και δεν σβήνεται από την εφαρμογή, και φεύγει μαζί με τον λογαριασμό. Όλα ακυρώνονται (rollback).
-- Επιτυχία = «LEGAL ACCEPTANCES RLS OK». Αποτυχία = σφάλμα «FAIL: …».
begin;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000a7', 'legal-a@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b7', 'legal-b@example.invalid', 'authenticated', 'authenticated');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b7","role":"authenticated"}', true);
set local role authenticated;
insert into public.legal_acceptances (document, version) values ('trial', '2026-12-30');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a7","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.legal_acceptances;
  if n <> 0 then raise exception 'FAIL: ο Α βλέπει % αποδοχές του Β', n; end if;
  insert into public.legal_acceptances (document, version) values ('trial', '2026-12-30');
  select count(*) into n from public.legal_acceptances where user_id = '00000000-0000-4000-8000-0000000000a7' and accepted_at = now();
  if n <> 1 then raise exception 'FAIL: λάθος χρήστης ή ώρα'; end if;
  begin
    insert into public.legal_acceptances (document, version) values ('trial', '2026-12-30');
    raise exception 'FAIL: διπλή αποδοχή';
  exception when unique_violation then null;
  end;
  begin
    insert into public.legal_acceptances (user_id, document, version) values ('00000000-0000-4000-8000-0000000000b7', 'trial', '2026-12-31');
    raise exception 'FAIL: ο Α δέχτηκε για τον Β';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.legal_acceptances (document, version, accepted_at) values ('trial', '2026-12-31', '2020-01-01');
    raise exception 'FAIL: ο Α διάλεξε ώρα';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.legal_acceptances (document, version) values ('trial', 'ό,τι να ναι');
    raise exception 'FAIL: έκδοση χωρίς ημερομηνία';
  exception when check_violation then null;
  end;
  begin
    update public.legal_acceptances set version = '2027-01-01';
    raise exception 'FAIL: ο Α αλλάζει αποδοχή';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.legal_acceptances;
    raise exception 'FAIL: ο Α σβήνει αποδοχή';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set local role anon;
do $$ begin
  begin
    perform 1 from public.legal_acceptances;
    raise exception 'FAIL: διαβάζει χωρίς σύνδεση';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.legal_acceptances (document, version) values ('trial', '2026-12-30');
    raise exception 'FAIL: γράφει χωρίς σύνδεση';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

delete from auth.users where id = '00000000-0000-4000-8000-0000000000a7';
do $$ begin
  if exists (select 1 from public.legal_acceptances where user_id = '00000000-0000-4000-8000-0000000000a7') then raise exception 'FAIL: έμεινε μετά τη διαγραφή λογαριασμού'; end if;
end $$;
rollback;
select 'LEGAL ACCEPTANCES RLS OK' as result;
