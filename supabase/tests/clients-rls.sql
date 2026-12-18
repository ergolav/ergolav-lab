-- Έλεγχος του πίνακα clients (καρτέλα πελάτη) και της στήλης quotes.client_id. Ο τεχνικός Α ΔΕΝ βλέπει (ούτε στην
-- αυτόματη συμπλήρωση), δεν αλλάζει, δεν σβήνει και δεν «κλέβει» πελάτες του Β· δεν συνδέει προσφορά του με πελάτη του Β.
-- Όλα σε μία συναλλαγή που ακυρώνεται (rollback). Επιτυχία = «CLIENTS RLS OK». Αποτυχία = σφάλμα «FAIL: …».
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000c1', 'clients-a@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000c2', 'clients-b@example.invalid', 'authenticated', 'authenticated');

-- ── Ως Β: δύο πελάτες με όνομα που ταιριάζει στην αναζήτηση «παπ» ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c2","role":"authenticated"}', true);
set local role authenticated;
insert into public.clients (id, user_id, name, phone, address, area, updated_at) values
  ('cccccccc-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c2', 'Γ. Παπαδόπουλος', '6900000001', 'Αγ. Παρασκευής 12', 'Χαλάνδρι', now()),
  ('cccccccc-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000c2', 'Μ. Παππά', '6900000002', 'Ερμού 1', 'Αθήνα', now());
reset role;

-- ── Ως Α ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; r record; begin
  -- ένας δικός του πελάτης με όνομα που επίσης ταιριάζει
  insert into public.clients (id, user_id, name, phone, address, area, updated_at) values
    ('cccccccc-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000c1', 'Παπαδάκης Νίκος', '6911111111', 'Λεωφ. Κηφισίας 5', 'Μαρούσι', now());
  -- η αναζήτηση της αυτόματης συμπλήρωσης (όπως θα τη ζητούσε η εφαρμογή): ΜΟΝΟ ο δικός του
  select count(*) into n from public.clients where name ilike '%παπ%' and deleted_at is null;
  if n <> 1 then raise exception 'FAIL: η αναζήτηση «παπ» του Α έφερε % πελάτες (περιμέναμε 1, μόνο τον δικό του)', n; end if;
  select count(*) into n from public.clients;
  if n <> 1 then raise exception 'FAIL: ο Α βλέπει % πελάτες', n; end if;
  select count(*) into n from public.clients where id = 'cccccccc-0000-4000-8000-0000000000b1';
  if n <> 0 then raise exception 'FAIL: ο Α βλέπει πελάτη του Β με το id του'; end if;
  -- δεν αλλάζει
  update public.clients set phone = '000', updated_at = now() + interval '1 hour' where user_id = '00000000-0000-4000-8000-0000000000c2';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: ο Α άλλαξε πελάτη του Β'; end if;
  -- δεν σβήνει (καμία διαγραφή από την εφαρμογή, ούτε των δικών του)
  begin
    delete from public.clients where id = 'cccccccc-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: ο Α μπορεί να εκτελέσει DELETE';
  exception when insufficient_privilege then null;
  end;
  -- δεν γράφει πελάτη στο όνομα του Β
  begin
    insert into public.clients (id, user_id, name, updated_at)
      values ('cccccccc-0000-4000-8000-0000000000ff', '00000000-0000-4000-8000-0000000000c2', 'hack', now());
    raise exception 'FAIL: ο Α έγραψε πελάτη με user_id του Β';
  exception when insufficient_privilege then null;
  end;
  -- δεν «κλέβει» πελάτη του Β με upsert στο id του
  begin
    insert into public.clients (id, user_id, name, updated_at)
      values ('cccccccc-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'hack', now())
      on conflict (id) do update set name = excluded.name, updated_at = excluded.updated_at;
    raise exception 'FAIL: ο Α πήρε πελάτη του Β με upsert';
  exception when insufficient_privilege or unique_violation then null;
  end;
  -- η νεότερη αλλαγή κερδίζει, η παλιότερη αγνοείται
  update public.clients set phone = '6922222222', updated_at = now() + interval '2 hours' where id = 'cccccccc-0000-4000-8000-0000000000a1';
  update public.clients set phone = '6933333333', updated_at = now() + interval '1 hour' where id = 'cccccccc-0000-4000-8000-0000000000a1';
  select phone into r from public.clients where id = 'cccccccc-0000-4000-8000-0000000000a1';
  if r.phone <> '6922222222' then raise exception 'FAIL: η παλιότερη αλλαγή νίκησε (%)', r.phone; end if;
  -- όρια: χωρίς όνομα ή πολύ μεγάλο τηλέφωνο → όχι
  begin
    insert into public.clients (id, user_id, name, updated_at) values ('cccccccc-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000c1', '', now());
    raise exception 'FAIL: πελάτης χωρίς όνομα';
  exception when check_violation then null;
  end;
  begin
    insert into public.clients (id, user_id, name, phone, updated_at) values ('cccccccc-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000c1', 'Χ', repeat('6', 31), now());
    raise exception 'FAIL: τηλέφωνο πάνω από 30 χαρακτήρες';
  exception when check_violation then null;
  end;

  -- ── Προσφορά → πελάτης ──
  -- δική του προσφορά με δικό του πελάτη: ναι· παλιά προσφορά χωρίς πελάτη: μένει null
  insert into public.quotes (id, user_id, data, updated_at, client_id) values
    ('aaaaaaaa-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000c1', '{"no":1}', now(), 'cccccccc-0000-4000-8000-0000000000a1');
  insert into public.quotes (id, user_id, data, updated_at) values
    ('aaaaaaaa-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000c1', '{"no":2}', now());
  select count(*) into n from public.quotes where client_id is null and id = 'aaaaaaaa-0000-4000-8000-0000000000c2';
  if n <> 1 then raise exception 'FAIL: παλιά προσφορά χωρίς client_id δεν έμεινε όπως ήταν'; end if;
  -- πελάτης που δεν ανέβηκε ακόμα (η προσφορά φτάνει πρώτη): επιτρέπεται
  insert into public.quotes (id, user_id, data, updated_at, client_id) values
    ('aaaaaaaa-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000c1', '{"no":3}', now(), 'cccccccc-0000-4000-8000-0000000000a9');
  -- πελάτης του Β: ΟΧΙ, ούτε σε νέα προσφορά ούτε σε αλλαγή
  begin
    insert into public.quotes (id, user_id, data, updated_at, client_id) values
      ('aaaaaaaa-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000c1', '{"no":4}', now(), 'cccccccc-0000-4000-8000-0000000000b1');
    raise exception 'FAIL: προσφορά του Α συνδέθηκε με πελάτη του Β';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.quotes set client_id = 'cccccccc-0000-4000-8000-0000000000b2', updated_at = now() + interval '1 hour'
     where id = 'aaaaaaaa-0000-4000-8000-0000000000c2';
    raise exception 'FAIL: αλλαγή προσφοράς του Α σε πελάτη του Β';
  exception when insufficient_privilege then null;
  end;

  -- σβήσιμο = deleted_at χωρίς στοιχεία
  begin
    update public.clients set deleted_at = now(), updated_at = now() + interval '3 hours' where id = 'cccccccc-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: σβησμένος πελάτης κράτησε τα στοιχεία του';
  exception when check_violation then null;
  end;
  update public.clients set deleted_at = now(), name = null, phone = null, address = null, area = null, notes = null,
    updated_at = now() + interval '3 hours' where id = 'cccccccc-0000-4000-8000-0000000000a1';
  select count(*) into n from public.clients where deleted_at is not null and name is null;
  if n <> 1 then raise exception 'FAIL: το σβήσιμο (deleted_at) δεν έγινε'; end if;

  -- οι συναρτήσεις του server δεν καλούνται από την εφαρμογή
  begin
    perform public.purge_deleted_clients();
    raise exception 'FAIL: ο χρήστης καλεί το purge_deleted_clients';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ── Ως anon: τίποτα ──
set local role anon;
do $$ begin
  perform 1 from public.clients;
  raise exception 'FAIL: ο anon διαβάζει τον πίνακα clients';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ── Καθάρισμα μετά από 30 μέρες (ως ιδιοκτήτης της βάσης, όπως το pg_cron) ──
do $$ declare n int; begin
  update public.clients set deleted_at = now() - interval '31 days', updated_at = updated_at + interval '1 second' where id = 'cccccccc-0000-4000-8000-0000000000a1';
  n := public.purge_deleted_clients();
  if n <> 1 then raise exception 'FAIL: το καθάρισμα έσβησε % σβησμένους (περιμέναμε 1)', n; end if;
  -- διαγραφή λογαριασμού: φεύγουν και οι πελάτες του (on delete cascade)
  delete from auth.users where id = '00000000-0000-4000-8000-0000000000c2';
  select count(*) into n from public.clients where user_id = '00000000-0000-4000-8000-0000000000c2';
  if n <> 0 then raise exception 'FAIL: έμειναν % πελάτες λογαριασμού που σβήστηκε', n; end if;
end $$;

select 'CLIENTS RLS OK';
rollback;
