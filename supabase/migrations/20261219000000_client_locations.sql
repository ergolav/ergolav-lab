-- ergolav — Τοποθεσίες πελατών και χάρτης (MAP_ENABLED, src/locations.js, src/day-map.js). Ξανατρέξιμο.
-- Τρέχει στο SQL editor της Supabase ΜΕΤΑ τις προηγούμενες: ΠΡΩΤΑ στο dev, στο prod ΜΟΝΟ με «ναι» του Άγγελου
-- (docs/migrations.md). Test: supabase/tests/locations-rls.sql → «LOCATIONS RLS OK».
--
-- Αρχές (ίδιες με clients/quotes):
-- - client_locations: οι διευθύνσεις ενός πελάτη (πολλές ανά πελάτη: «Σπίτι», «Μαγαζί»). Κάθε τεχνικός βλέπει και αλλάζει
--   ΜΟΝΟ τις δικές του (user_id = auth.uid()), και ΜΟΝΟ σε δικό του πελάτη. Το κείμενο της διεύθυνσης και η θέση (lat/lng)
--   είναι χωριστά πεδία: η αλλαγή θέσης δεν αγγίζει ποτέ το κείμενο.
-- - geo_status: 'confirmed' (διάλεξε αποτέλεσμα ή «Αποθήκευση εδώ»), 'auto' (ένα αποτέλεσμα στην αυτόματη αναζήτηση),
--   'needs_choice' (2+ αποτελέσματα: ΧΩΡΙΣ πινέζα μέχρι να διαλέξει), 'none' (χωρίς θέση).
-- - Σβήσιμο πελάτη → φεύγουν και οι τοποθεσίες του (cascade όταν καθαριστεί, και αμέσως όταν μπει deleted_at).
--   Σβήσιμο τοποθεσίας από την εφαρμογή = deleted_at ΧΩΡΙΣ στοιχεία (για τον συγχρονισμό), καθάρισμα σε 30 μέρες.
-- - quotes.location_id: η τοποθεσία της δουλειάς. Χωρίς foreign key (όπως το client_id: η συσκευή ανεβάζει με τη δική
--   της σειρά)· trigger: ποτέ τοποθεσία ΑΛΛΟΥ τεχνικού.
-- - geocode_cache / geocode_usage: μόνο για την Edge Function «geocode» (service_role). RLS χωρίς πολιτικές για
--   authenticated/anon. Η cache ΔΕΝ έχει user_id: μόνο αναζήτηση → αποτελέσματα, με λήξη.
-- - Οι θέσεις ΔΕΝ χρησιμοποιούνται σε στατιστικά ή στο «Τι χρεώνουν οι άλλοι» (καμία συνάρτηση εδώ δεν τις διαβάζει).
-- - Σε αυτό το project ό,τι φτιάχνει ο postgres δεν δίνει αυτόματα δικαιώματα: όλα τα GRANT είναι ρητά εδώ.

create table if not exists public.client_locations (
  id            uuid primary key,
  client_id     uuid not null references public.clients (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  label         text,
  address_text  text,
  area          text,
  postal_code   text,
  lat           double precision,
  lng           double precision,
  geo_status    text not null default 'none',
  access_notes  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null,
  deleted_at    timestamptz,
  synced_at     timestamptz not null default clock_timestamp(),
  constraint client_locations_status check (geo_status in ('auto', 'confirmed', 'needs_choice', 'none')),
  -- ζωντανή: όρια μήκους· πινέζα ΜΟΝΟ σε 'auto'/'confirmed' (και πάντα και τα δύο, μέσα στα όρια)· σβησμένη: κανένα στοιχείο
  constraint client_locations_shape check (
    (deleted_at is null
      and coalesce(length(label), 0) <= 40 and coalesce(length(address_text), 0) <= 200 and coalesce(length(area), 0) <= 120
      and coalesce(length(postal_code), 0) <= 10 and coalesce(length(access_notes), 0) <= 500
      and ((geo_status in ('auto', 'confirmed') and lat is not null and lng is not null
             and lat between -90 and 90 and lng between -180 and 180)
        or (geo_status in ('needs_choice', 'none') and lat is null and lng is null)))
    or (deleted_at is not null and label is null and address_text is null and area is null and postal_code is null
      and lat is null and lng is null and access_notes is null))
);
create index if not exists client_locations_user_synced on public.client_locations (user_id, synced_at);
create index if not exists client_locations_client on public.client_locations (client_id);
create index if not exists client_locations_deleted on public.client_locations (deleted_at) where deleted_at is not null;

create or replace function public.client_locations_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.updated_at > now() + interval '1 day' then new.updated_at := now(); end if;
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.id is distinct from old.id or new.client_id is distinct from old.client_id then
      raise exception 'client_locations: id, owner and client never change' using errcode = '42501';
    end if;
    if new.updated_at <= old.updated_at then return null; end if;      -- παλιότερη αλλαγή: αγνοείται
    new.created_at := old.created_at;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists client_locations_guard on public.client_locations;
create trigger client_locations_guard before insert or update on public.client_locations
  for each row execute function public.client_locations_guard();

alter table public.client_locations enable row level security;
revoke all on public.client_locations from anon, authenticated, service_role;
grant select, insert, update, delete on public.client_locations to authenticated;
grant select, delete on public.client_locations to service_role;     -- delete-account και καθάρισμα σβησμένων
revoke all on function public.client_locations_guard() from public, anon, authenticated;

-- Ο πελάτης πρέπει να είναι του ίδιου τεχνικού (στο RLS ο τεχνικός βλέπει μόνο τους δικούς του πελάτες).
drop policy if exists "client_locations: read own" on public.client_locations;
create policy "client_locations: read own" on public.client_locations for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "client_locations: insert own" on public.client_locations;
create policy "client_locations: insert own" on public.client_locations for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and c.user_id = (select auth.uid())));
drop policy if exists "client_locations: update own" on public.client_locations;
create policy "client_locations: update own" on public.client_locations for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and c.user_id = (select auth.uid())));
drop policy if exists "client_locations: delete own" on public.client_locations;
create policy "client_locations: delete own" on public.client_locations for delete to authenticated
  using (user_id = (select auth.uid()));

-- Σβήστηκε ο πελάτης (deleted_at): οι τοποθεσίες του φεύγουν αμέσως, όχι μετά από 30 μέρες.
create or replace function public.clients_drop_locations()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.client_locations where client_id = new.id and user_id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists clients_drop_locations on public.clients;
create trigger clients_drop_locations after update of deleted_at on public.clients
  for each row execute function public.clients_drop_locations();
revoke all on function public.clients_drop_locations() from public, anon, authenticated;

-- ── Προσφορά → τοποθεσία ──
alter table public.quotes add column if not exists location_id uuid;
create index if not exists quotes_user_location on public.quotes (user_id, location_id) where location_id is not null;

create or replace function public.quotes_location_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.location_id is not null and exists (
    select 1 from public.client_locations l where l.id = new.location_id and l.user_id <> new.user_id) then
    raise exception 'quotes: location belongs to another user' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists quotes_location_guard on public.quotes;
create trigger quotes_location_guard before insert or update of location_id, user_id on public.quotes
  for each row execute function public.quotes_location_guard();
revoke all on function public.quotes_location_guard() from public, anon, authenticated;

-- ── Οι διευθύνσεις που υπάρχουν ήδη στους πελάτες → μία τοποθεσία ο καθένας, χωρίς θέση ('none') ──
-- Το id βγαίνει από το id του πελάτη (ίδιο με το src/locations.js: legacyLocationId), ώστε η συσκευή, που κάνει την ίδια
-- μετατροπή στα τοπικά δεδομένα, να μη φτιάξει δεύτερη τοποθεσία στον συγχρονισμό.
create or replace function public.legacy_location_id(p_client uuid) returns uuid
language sql immutable set search_path = '' as $$
  select (substr(h, 1, 8) || '-' || substr(h, 9, 4) || '-4' || substr(h, 14, 3) || '-8' || substr(h, 18, 3) || '-' || substr(h, 21, 12))::uuid
  from (select encode(sha256(convert_to('ergolav-location:' || p_client::text, 'UTF8')), 'hex') as h) x
$$;
revoke all on function public.legacy_location_id(uuid) from public, anon, authenticated;

insert into public.client_locations (id, client_id, user_id, address_text, area, geo_status, created_at, updated_at)
select public.legacy_location_id(c.id), c.id, c.user_id, c.address, c.area, 'none', c.created_at, c.updated_at
from public.clients c
where c.deleted_at is null and length(btrim(coalesce(c.address, ''))) > 0
on conflict (id) do nothing;

-- ── Καθάρισμα των σβησμένων τοποθεσιών μετά από 30 μέρες ──
create or replace function public.purge_deleted_locations()
returns integer language sql security definer set search_path = '' as $$
  with gone as (delete from public.client_locations where deleted_at < now() - interval '30 days' returning 1)
  select count(*)::integer from gone
$$;
revoke all on function public.purge_deleted_locations() from public, anon, authenticated;

-- ══ Edge Function «geocode»: cache και όριο ανά χρήστη (ΜΟΝΟ service_role) ══
-- Cache: κλειδί = κανονικοποιημένη αναζήτηση (+ στρογγυλεμένο κέντρο προτίμησης), χωρίς user_id. Λήγει σε 30 μέρες.
create table if not exists public.geocode_cache (
  key         text primary key check (length(key) between 3 and 300),
  results     jsonb not null check (jsonb_typeof(results) = 'array' and pg_column_size(results) <= 20000),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists geocode_cache_expires on public.geocode_cache (expires_at);

-- Όριο: πόσες αναζητήσεις έκανε ο χρήστης σήμερα και στο τρέχον λεπτό.
create table if not exists public.geocode_usage (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  day          date not null,
  day_count    integer not null default 0,
  minute       timestamptz not null,
  minute_count integer not null default 0
);

alter table public.geocode_cache enable row level security;
alter table public.geocode_usage enable row level security;
revoke all on public.geocode_cache from anon, authenticated, service_role;
revoke all on public.geocode_usage from anon, authenticated, service_role;
grant select, insert, update, delete on public.geocode_cache to service_role;
grant select, insert, update, delete on public.geocode_usage to service_role;
comment on table public.geocode_cache is 'RLS χωρίς policies σκόπιμα: μόνο service_role (Edge Function geocode)';
comment on table public.geocode_usage is 'RLS χωρίς policies σκόπιμα: μόνο service_role (Edge Function geocode)';

-- Μία αναζήτηση ακόμα για τον χρήστη; true = ναι (και μετρήθηκε). Ατομικό (μία εντολή), σωστό και με ταυτόχρονα αιτήματα.
create or replace function public.geocode_take(p_user uuid, p_per_day integer, p_per_minute integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'Europe/Athens')::date; m timestamptz := date_trunc('minute', now()); ok boolean;
begin
  insert into public.geocode_usage as u (user_id, day, day_count, minute, minute_count) values (p_user, d, 1, m, 1)
  on conflict (user_id) do update set
    day_count    = case when u.day = d then u.day_count + 1 else 1 end,
    day          = d,
    minute_count = case when u.minute = m then u.minute_count + 1 else 1 end,
    minute       = m
  returning day_count <= p_per_day and minute_count <= p_per_minute into ok;
  return ok;
end $$;
revoke all on function public.geocode_take(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.geocode_take(uuid, integer, integer) to service_role;

create or replace function public.purge_geocode_cache()
returns integer language sql security definer set search_path = '' as $$
  with gone as (delete from public.geocode_cache where expires_at < now() returning 1)
  select count(*)::integer from gone
$$;
revoke all on function public.purge_geocode_cache() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname in ('ergolav-purge-deleted-locations', 'ergolav-purge-geocode-cache');
    perform cron.schedule('ergolav-purge-deleted-locations', '33 3 * * *', 'select public.purge_deleted_locations()');
    perform cron.schedule('ergolav-purge-geocode-cache', '41 3 * * *', 'select public.purge_geocode_cache()');
  else
    raise notice 'pg_cron δεν είναι ενεργό: καθάρισμα χειροκίνητα (purge_deleted_locations, purge_geocode_cache)';
  end if;
end $$;
