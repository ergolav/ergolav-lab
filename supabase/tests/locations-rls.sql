-- Έλεγχος του client_locations, του quotes.location_id και των πινάκων της Edge Function «geocode»
-- (20261219000000_client_locations.sql). Κανένας τεχνικός δεν βλέπει, δεν αλλάζει, δεν σβήνει θέσεις άλλου, ούτε βάζει
-- τοποθεσία σε πελάτη άλλου ή σε δική του προσφορά τοποθεσία άλλου. Οι υπάρχουσες διευθύνσεις γίνονται τοποθεσίες 'none'.
-- Όλα σε μία συναλλαγή που ακυρώνεται (rollback). Επιτυχία = «LOCATIONS RLS OK». Αποτυχία = σφάλμα «FAIL: …».
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000e1', 'loc-a@example.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000e2', 'loc-b@example.invalid', 'authenticated', 'authenticated');

-- Πελάτης του Α με διεύθυνση ΠΡΙΝ από τη μετατροπή (σαν υπάρχων πελάτης), και ένας χωρίς διεύθυνση.
insert into public.clients (id, user_id, name, address, area, updated_at) values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-0000000000e1', 'Γ. Παπαδόπουλος', 'Αγ. Παρασκευής 12', 'Χαλάνδρι', now()),
  ('11111111-1111-4111-8111-111111111112', '00000000-0000-4000-8000-0000000000e1', 'Χωρίς διεύθυνση', null, null, now()),
  ('22222222-2222-4222-8222-222222222221', '00000000-0000-4000-8000-0000000000e2', 'Πελάτης του Β', 'Ερμού 1', 'Αθήνα', now());

-- ── Η μετατροπή των υπαρχουσών διευθύνσεων: μία τοποθεσία 'none', ίδιο id με τη συσκευή, ξανατρέξιμη ──
-- Αντίγραφο της εντολής της migration, δύο φορές (το test/migrations-table.test.js ελέγχει ότι μένουν ίδιες). Όχι \ir: το SQL Editor
-- της Supabase δεν το δέχεται.
insert into public.client_locations (id, client_id, user_id, address_text, area, geo_status, created_at, updated_at)
select public.legacy_location_id(c.id), c.id, c.user_id, c.address, c.area, 'none', c.created_at, c.updated_at
from public.clients c
where c.deleted_at is null and length(btrim(coalesce(c.address, ''))) > 0
on conflict (id) do nothing;
insert into public.client_locations (id, client_id, user_id, address_text, area, geo_status, created_at, updated_at)
select public.legacy_location_id(c.id), c.id, c.user_id, c.address, c.area, 'none', c.created_at, c.updated_at
from public.clients c
where c.deleted_at is null and length(btrim(coalesce(c.address, ''))) > 0
on conflict (id) do nothing;
do $$ declare r record; n int; begin
  select * into r from public.client_locations where client_id = '11111111-1111-4111-8111-111111111111';
  if r.id is null then raise exception 'FAIL: η διεύθυνση του πελάτη δεν έγινε τοποθεσία'; end if;
  if r.id <> '7decb4e5-2f4f-466e-8504-0e0d4c95d484' then raise exception 'FAIL: άλλο id από το src/locations.js (%)', r.id; end if;
  if r.geo_status <> 'none' or r.lat is not null or r.address_text <> 'Αγ. Παρασκευής 12' or r.area <> 'Χαλάνδρι' then
    raise exception 'FAIL: λάθος μετατροπή %', row_to_json(r); end if;
  select count(*) into n from public.client_locations where client_id = '11111111-1111-4111-8111-111111111111';
  if n <> 1 then raise exception 'FAIL: % τοποθεσίες μετά από δύο φορές (ξανατρέξιμο;)', n; end if;
  select count(*) into n from public.client_locations where client_id = '11111111-1111-4111-8111-111111111112';
  if n <> 0 then raise exception 'FAIL: τοποθεσία χωρίς διεύθυνση'; end if;
end $$;

-- ── Ως Β: μία δική του τοποθεσία με θέση ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e2","role":"authenticated"}', true);
set local role authenticated;
insert into public.client_locations (id, client_id, user_id, label, address_text, area, lat, lng, geo_status, access_notes, updated_at) values
  ('bbbbbbbb-0000-4000-8000-0000000000b1', '22222222-2222-4222-8222-222222222221', '00000000-0000-4000-8000-0000000000e2',
   'Μαγαζί', 'Ερμού 1', 'Αθήνα', 37.9755, 23.7348, 'confirmed', 'Κουδούνι 3', now());
reset role;

-- ── Ως Α ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.client_locations;
  if n <> 1 then raise exception 'FAIL: ο Α βλέπει % τοποθεσίες (μόνο τη δική του)', n; end if;
  select count(*) into n from public.client_locations where id = 'bbbbbbbb-0000-4000-8000-0000000000b1';
  if n <> 0 then raise exception 'FAIL: ο Α βλέπει τη θέση του Β'; end if;
  update public.client_locations set lat = 1, lng = 1, updated_at = now() + interval '1 hour' where id = 'bbbbbbbb-0000-4000-8000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: ο Α άλλαξε τη θέση του Β'; end if;
  delete from public.client_locations where id = 'bbbbbbbb-0000-4000-8000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: ο Α έσβησε τη θέση του Β'; end if;
  -- τοποθεσία στον πελάτη του Β, έστω με δικό του user_id
  begin
    insert into public.client_locations (id, client_id, user_id, address_text, geo_status, updated_at) values
      ('aaaaaaaa-0000-4000-8000-0000000000a9', '22222222-2222-4222-8222-222222222221', '00000000-0000-4000-8000-0000000000e1', 'Χ', 'none', now());
    raise exception 'FAIL: ο Α έβαλε τοποθεσία σε πελάτη του Β';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.client_locations (id, client_id, user_id, address_text, geo_status, updated_at) values
      ('aaaaaaaa-0000-4000-8000-0000000000a8', '11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-0000000000e2', 'Χ', 'none', now());
    raise exception 'FAIL: ο Α έγραψε τοποθεσία με user_id του Β';
  exception when insufficient_privilege then null;
  end;
  -- needs_choice / none: ΧΩΡΙΣ πινέζα· auto / confirmed: ΜΕ πινέζα
  begin
    insert into public.client_locations (id, client_id, user_id, address_text, lat, lng, geo_status, updated_at) values
      ('aaaaaaaa-0000-4000-8000-0000000000a7', '11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-0000000000e1', 'Χ', 38, 23, 'needs_choice', now());
    raise exception 'FAIL: needs_choice με πινέζα';
  exception when check_violation then null;
  end;
  begin
    insert into public.client_locations (id, client_id, user_id, address_text, geo_status, updated_at) values
      ('aaaaaaaa-0000-4000-8000-0000000000a6', '11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-0000000000e1', 'Χ', 'confirmed', now());
    raise exception 'FAIL: confirmed χωρίς θέση';
  exception when check_violation then null;
  end;
  -- προσφορά του Α με τοποθεσία του Β
  begin
    insert into public.quotes (id, user_id, data, updated_at, location_id) values
      ('aaaaaaaa-0000-4000-8000-0000000000a5', '00000000-0000-4000-8000-0000000000e1', '{"no":1}', now(), 'bbbbbbbb-0000-4000-8000-0000000000b1');
    raise exception 'FAIL: προσφορά του Α με τοποθεσία του Β';
  exception when insufficient_privilege then null;
  end;
  -- η δική του: ναι
  insert into public.quotes (id, user_id, data, updated_at, location_id) values
    ('aaaaaaaa-0000-4000-8000-0000000000a4', '00000000-0000-4000-8000-0000000000e1', '{"no":2}', now(), '7decb4e5-2f4f-466e-8504-0e0d4c95d484');
  -- η αλλαγή θέσης ΔΕΝ αλλάζει το κείμενο (η βάση δεν το αγγίζει)
  update public.client_locations set lat = 38.04, lng = 23.80, geo_status = 'confirmed', updated_at = now() + interval '1 minute'
    where id = '7decb4e5-2f4f-466e-8504-0e0d4c95d484';
  select count(*) into n from public.client_locations where id = '7decb4e5-2f4f-466e-8504-0e0d4c95d484'
    and address_text = 'Αγ. Παρασκευής 12' and geo_status = 'confirmed';
  if n <> 1 then raise exception 'FAIL: η αλλαγή θέσης άγγιξε το κείμενο'; end if;
  -- τίποτα από τους πίνακες της function
  begin perform 1 from public.geocode_cache; raise exception 'FAIL: ο τεχνικός διαβάζει την cache';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.geocode_usage; raise exception 'FAIL: ο τεχνικός διαβάζει το όριο';
  exception when insufficient_privilege then null; end;
  begin perform public.geocode_take('00000000-0000-4000-8000-0000000000e1', 1000, 1000); raise exception 'FAIL: ο τεχνικός πειράζει το όριο του';
  exception when insufficient_privilege then null; end;
end $$;

-- Σβήνει τον πελάτη του (deleted_at): οι τοποθεσίες του φεύγουν αμέσως.
update public.clients set deleted_at = now(), name = null, address = null, area = null, updated_at = now() + interval '2 hours'
  where id = '11111111-1111-4111-8111-111111111111';
reset role;
do $$ declare n int; begin
  select count(*) into n from public.client_locations where client_id = '11111111-1111-4111-8111-111111111111';
  if n <> 0 then raise exception 'FAIL: σβήστηκε ο πελάτης αλλά έμειναν % τοποθεσίες', n; end if;
  select count(*) into n from public.client_locations where id = 'bbbbbbbb-0000-4000-8000-0000000000b1';
  if n <> 1 then raise exception 'FAIL: χάθηκε τοποθεσία του Β'; end if;
end $$;

-- ── Όριο της function (ως service_role): 2 τη μέρα → η 3η όχι· άλλος χρήστης ανεξάρτητος ──
do $$ begin
  if not public.geocode_take('00000000-0000-4000-8000-0000000000e1', 2, 10) then raise exception 'FAIL: 1η αναζήτηση'; end if;
  if not public.geocode_take('00000000-0000-4000-8000-0000000000e1', 2, 10) then raise exception 'FAIL: 2η αναζήτηση'; end if;
  if public.geocode_take('00000000-0000-4000-8000-0000000000e1', 2, 10) then raise exception 'FAIL: 3η πέρασε το όριο'; end if;
  if not public.geocode_take('00000000-0000-4000-8000-0000000000e2', 2, 10) then raise exception 'FAIL: το όριο του Α μέτρησε στον Β'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'geocode_cache' and column_name = 'user_id') then
    raise exception 'FAIL: η cache έχει user_id'; end if;
  if has_table_privilege('anon', 'public.client_locations', 'SELECT') then raise exception 'FAIL: ο anon διαβάζει τοποθεσίες'; end if;
end $$;

select 'LOCATIONS RLS OK';
rollback;
