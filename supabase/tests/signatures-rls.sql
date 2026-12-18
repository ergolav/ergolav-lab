-- Έλεγχος της υπογραφής πελάτη (στήλες του quotes): ΚΑΝΕΝΑΣ άλλος τεχνικός δεν βλέπει ή αλλάζει την εικόνα της υπογραφής·
-- όλα μαζί ή κανένα· όρια μεγέθους· σβησμένη προσφορά χωρίς υπογραφή. Σε συναλλαγή που ακυρώνεται.
-- Επιτυχία = «SIGNATURES RLS OK». Αποτυχία = σφάλμα «FAIL: …».
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000d1', 'sign-a@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000d2', 'sign-b@example.invalid', 'authenticated', 'authenticated');

-- ── Ως Α: προσφορά με υπογραφή ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into public.quotes (id, user_id, data, updated_at, signature_png, signed_name, signed_at, signed_hash) values
  ('dddddddd-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000d1', '{"no":1}', now(),
   'data:image/png;base64,iVBORw0KGgo=', 'Γιώργος Παπαδόπουλος', now(), repeat('ab', 32));
do $$ declare n int; begin
  select count(*) into n from public.quotes where signature_png is not null;
  if n <> 1 then raise exception 'FAIL: ο Α δεν βλέπει τη δική του υπογραφή'; end if;
  -- όλα μαζί ή κανένα
  begin
    update public.quotes set signed_name = null, updated_at = now() + interval '1 hour' where id = 'dddddddd-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: υπογραφή χωρίς όνομα';
  exception when check_violation then null;
  end;
  -- μόνο PNG data URL, όχι εξωτερικό URL, όχι SVG/HTML
  begin
    update public.quotes set signature_png = 'https://evil.example/x.png', updated_at = now() + interval '1 hour' where id = 'dddddddd-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: υπογραφή με εξωτερικό URL';
  exception when check_violation then null;
  end;
  begin
    update public.quotes set signature_png = 'data:image/svg+xml;base64,PHN2Zz4=', updated_at = now() + interval '1 hour' where id = 'dddddddd-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: υπογραφή SVG';
  exception when check_violation then null;
  end;
  -- όριο μεγέθους
  begin
    update public.quotes set signature_png = 'data:image/png;base64,' || repeat('A', 40000), updated_at = now() + interval '1 hour' where id = 'dddddddd-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: υπογραφή πάνω από 40.000 χαρακτήρες';
  exception when check_violation then null;
  end;
  begin
    update public.quotes set signed_hash = 'xyz', updated_at = now() + interval '1 hour' where id = 'dddddddd-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: άκυρο αποτύπωμα';
  exception when check_violation then null;
  end;
end $$;
reset role;

-- ── Ως Β: ΤΙΠΟΤΑ από την υπογραφή του Α ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d2","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.quotes where signature_png is not null or signed_name is not null;
  if n <> 0 then raise exception 'FAIL: ο Β βλέπει % υπογραφές του Α', n; end if;
  select count(*) into n from public.quotes where id = 'dddddddd-0000-4000-8000-0000000000a1';
  if n <> 0 then raise exception 'FAIL: ο Β βλέπει την προσφορά (και την υπογραφή) του Α με το id της'; end if;
  update public.quotes set signature_png = null, signed_name = null, signed_at = null, signed_hash = null, updated_at = now() + interval '2 hours'
   where id = 'dddddddd-0000-4000-8000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: ο Β έσβησε την υπογραφή του Α'; end if;
end $$;
reset role;

-- ── Ως anon: τίποτα ──
set local role anon;
do $$ begin
  perform signature_png from public.quotes;
  raise exception 'FAIL: ο anon διαβάζει υπογραφές';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ── Ως Α: σβησμένη προσφορά = χωρίς υπογραφή ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare r record; begin
  begin
    update public.quotes set deleted_at = now(), data = null, updated_at = now() + interval '3 hours' where id = 'dddddddd-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: σβησμένη προσφορά κράτησε την υπογραφή';
  exception when check_violation then null;
  end;
  update public.quotes set deleted_at = now(), data = null, signature_png = null, signed_name = null, signed_at = null, signed_hash = null,
    updated_at = now() + interval '3 hours' where id = 'dddddddd-0000-4000-8000-0000000000a1';
  select deleted_at, signature_png into r from public.quotes where id = 'dddddddd-0000-4000-8000-0000000000a1';
  if r.deleted_at is null or r.signature_png is not null then raise exception 'FAIL: το σβήσιμο δεν έγινε σωστά'; end if;
end $$;
reset role;

select 'SIGNATURES RLS OK';
rollback;
