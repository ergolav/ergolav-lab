-- Έλεγχος του πίνακα user_settings: ο χρήστης Α ΔΕΝ διαβάζει, δεν αλλάζει, δεν σβήνει και δεν «κλέβει» ρυθμίσεις του Β·
-- κανένα delete από την εφαρμογή· νεότερο updated_at κερδίζει ανά κλειδί· όριο μεγέθους· διαγραφή λογαριασμού.
-- Όλα σε μία συναλλαγή που ακυρώνεται (rollback). Επιτυχία = «SETTINGS RLS OK». Αποτυχία = σφάλμα «FAIL: …».
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000a1', 'settings-a@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b1', 'settings-b@example.invalid', 'authenticated', 'authenticated');

-- ── Ως Β: δύο ρυθμίσεις του ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
insert into public.user_settings (user_id, key, value, updated_at) values
  ('00000000-0000-4000-8000-0000000000b1', 'vat', '13', '2026-12-01T10:00:00Z'),
  ('00000000-0000-4000-8000-0000000000b1', 'price:lekani|K1', '[{"c":12000,"at":1}]', '2026-12-01T10:00:00Z');
reset role;

-- ── Ως Α ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; v text; begin
  select count(*) into n from public.user_settings;
  if n <> 0 then raise exception 'FAIL: ο Α βλέπει % ρυθμίσεις του Β', n; end if;
  update public.user_settings set value = '0', updated_at = now() where user_id = '00000000-0000-4000-8000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: ο Α άλλαξε ρύθμιση του Β'; end if;
  begin
    delete from public.user_settings where user_id = '00000000-0000-4000-8000-0000000000b1';
    raise exception 'FAIL: ο Α μπορεί να εκτελέσει DELETE';
  exception when insufficient_privilege then null;
  end;
  begin
    truncate public.user_settings;
    raise exception 'FAIL: ο Α άδειασε τον πίνακα (TRUNCATE)';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.user_settings (user_id, key, value, updated_at)
      values ('00000000-0000-4000-8000-0000000000b1', 'vat', '0', now() + interval '1 hour');
    raise exception 'FAIL: ο Α έγραψε ρύθμιση με user_id του Β';
  exception when insufficient_privilege then null;
  end;
  -- upsert στο κλειδί του Β με δικό του user_id: γίνεται ΔΙΚΗ του γραμμή, του Β μένει ίδια
  insert into public.user_settings (user_id, key, value, updated_at)
    values ('00000000-0000-4000-8000-0000000000a1', 'vat', '24', '2026-12-02T10:00:00Z')
    on conflict (user_id, key) do update set value = excluded.value, updated_at = excluded.updated_at;

  -- νεότερο κερδίζει, ανά κλειδί
  update public.user_settings set value = '6', updated_at = '2026-12-03T10:00:00Z' where key = 'vat';
  update public.user_settings set value = '0', updated_at = '2026-12-02T12:00:00Z' where key = 'vat';
  select value::text into v from public.user_settings where key = 'vat';
  if v <> '6' then raise exception 'FAIL: η παλιότερη αλλαγή νίκησε τη νεότερη (%)', v; end if;
  -- ίδια ώρα: μένει ό,τι υπάρχει
  update public.user_settings set value = '13', updated_at = '2026-12-03T10:00:00Z' where key = 'vat';
  select value::text into v from public.user_settings where key = 'vat';
  if v <> '6' then raise exception 'FAIL: αλλαγή με ίδια ώρα πέρασε (%)', v; end if;
  -- ιδιοκτήτης και κλειδί δεν αλλάζουν
  begin
    update public.user_settings set user_id = '00000000-0000-4000-8000-0000000000b1', updated_at = '2026-12-04T10:00:00Z' where key = 'vat';
    raise exception 'FAIL: ο Α έδωσε ρύθμιση στον Β';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.user_settings set key = 'vat2', updated_at = '2026-12-04T10:00:00Z' where key = 'vat';
    raise exception 'FAIL: άλλαξε το κλειδί';
  exception when insufficient_privilege then null;
  end;
  -- ώρα στο μέλλον: δεν μένει «για πάντα νεότερη»
  update public.user_settings set value = '24', updated_at = now() + interval '1 year' where key = 'vat';
  select count(*) into n from public.user_settings where key = 'vat' and updated_at > now() + interval '1 day';
  if n <> 0 then raise exception 'FAIL: updated_at στο μέλλον έγινε δεκτό'; end if;
  -- σβήσιμο = value null (π.χ. «Επαναφορά» ανάλυσης)
  insert into public.user_settings (user_id, key, value, updated_at)
    values ('00000000-0000-4000-8000-0000000000a1', 'version:t1', '{"id":"t1"}', '2026-12-01T10:00:00Z');
  update public.user_settings set value = null, updated_at = '2026-12-01T11:00:00Z' where key = 'version:t1';
  select count(*) into n from public.user_settings where key = 'version:t1' and value is null;
  if n <> 1 then raise exception 'FAIL: το σβήσιμο (value null) δεν δούλεψε'; end if;
  -- όριο μεγέθους
  begin
    insert into public.user_settings (user_id, key, value, updated_at)
      values ('00000000-0000-4000-8000-0000000000a1', 'qa:big', to_jsonb((select string_agg(md5(random()::text), '') from generate_series(1, 8000))), now());
    raise exception 'FAIL: τιμή πάνω από 60 KB έγινε δεκτή';
  exception when check_violation then null;
  end;
  begin
    insert into public.user_settings (user_id, key, value, updated_at)
      values ('00000000-0000-4000-8000-0000000000a1', '', '1', now());
    raise exception 'FAIL: κενό κλειδί έγινε δεκτό';
  exception when check_violation then null;
  end;
end $$;
reset role;

-- ── Ανώνυμος: τίποτα ──
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$ declare n int; begin
  begin
    select count(*) into n from public.user_settings;
    raise exception 'FAIL: ο ανώνυμος διαβάζει user_settings';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.user_settings (user_id, key, value, updated_at) values ('00000000-0000-4000-8000-0000000000b1', 'vat', '0', now());
    raise exception 'FAIL: ο ανώνυμος γράφει user_settings';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ── Ο Β ανέπαφος· service_role (delete-account) σβήνει· η διαγραφή χρήστη τα παίρνει μαζί ──
do $$ declare v text; begin
  select value::text into v from public.user_settings where user_id = '00000000-0000-4000-8000-0000000000b1' and key = 'vat';
  if v is distinct from '13' then raise exception 'FAIL: η ρύθμιση του Β άλλαξε (%)', v; end if;
end $$;
set local role service_role;
do $$ declare n int; begin
  delete from public.user_settings where user_id = '00000000-0000-4000-8000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'FAIL: το service_role δεν έσβησε τις ρυθμίσεις του Α (%)', n; end if;
end $$;
reset role;
do $$ declare n int; begin
  delete from auth.users where id = '00000000-0000-4000-8000-0000000000b1';
  select count(*) into n from public.user_settings where user_id = '00000000-0000-4000-8000-0000000000b1';
  if n <> 0 then raise exception 'FAIL: η διαγραφή χρήστη δεν πήρε μαζί τις ρυθμίσεις του'; end if;
end $$;

select 'SETTINGS RLS OK' as result;
rollback;
