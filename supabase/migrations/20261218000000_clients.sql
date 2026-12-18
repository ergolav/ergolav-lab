-- ergolav — Καρτέλα πελάτη (CLIENTS_ENABLED, src/clients.js, src/clients-sync.js). Ξανατρέξιμο.
-- Τρέχει στο SQL editor της Supabase ΜΕΤΑ τις προηγούμενες: πρώτα στο dev, μετά στο prod μόνο με «ναι» του Άγγελου
-- (docs/migrations.md). Test: supabase/tests/clients-rls.sql → «CLIENTS RLS OK».
--
-- Αρχές (ίδιες με τον πίνακα quotes):
-- - Κάθε τεχνικός βλέπει και αλλάζει ΜΟΝΟ τους δικούς του πελάτες (user_id = auth.uid()). Καμία διαγραφή από την
--   εφαρμογή: σβήσιμο = deleted_at ΧΩΡΙΣ στοιχεία (όνομα, τηλέφωνο, διεύθυνση φεύγουν αμέσως)· η γραμμή καθαρίζεται
--   μετά από 30 μέρες. Διαγραφή λογαριασμού → on delete cascade (και ρητά στην delete-account).
-- - Σύγκρουση: κερδίζει το νεότερο updated_at (trigger). synced_at = ώρα του server, για «τι άλλαξε από τότε».
-- - quotes.client_id: ο πελάτης της προσφοράς. Οι παλιές προσφορές μένουν με null. ΧΩΡΙΣ foreign key, σκόπιμα: η
--   εφαρμογή δουλεύει πρώτα στη συσκευή και μια προσφορά μπορεί να ανέβει πριν από τον πελάτη της. Ο έλεγχος που
--   μετράει γίνεται με trigger: ποτέ σύνδεση με πελάτη ΑΛΛΟΥ τεχνικού.
-- - Σε αυτό το project ό,τι φτιάχνει ο postgres δεν δίνει αυτόματα δικαιώματα: όλα τα GRANT είναι ρητά εδώ.

create table if not exists public.clients (
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text,
  phone       text,
  address     text,
  area        text,
  notes       text,
  created_at  timestamptz not null default now(),
  last_job_at timestamptz,
  updated_at  timestamptz not null,
  deleted_at  timestamptz,
  synced_at   timestamptz not null default clock_timestamp(),
  -- ζωντανός = με όνομα και όρια μήκους· σβησμένος = ΚΑΝΕΝΑ στοιχείο
  constraint clients_shape check (
    (deleted_at is null and length(name) between 1 and 120 and coalesce(length(phone), 0) <= 30
      and coalesce(length(address), 0) <= 200 and coalesce(length(area), 0) <= 120 and coalesce(length(notes), 0) <= 1000)
    or (deleted_at is not null and name is null and phone is null and address is null and area is null and notes is null))
);
create index if not exists clients_user_synced on public.clients (user_id, synced_at);
create index if not exists clients_deleted on public.clients (deleted_at) where deleted_at is not null;

create or replace function public.clients_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.updated_at > now() + interval '1 day' then new.updated_at := now(); end if;
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.id is distinct from old.id then
      raise exception 'clients: id and owner never change' using errcode = '42501';
    end if;
    if new.updated_at <= old.updated_at then return null; end if;      -- παλιότερη αλλαγή: αγνοείται
    new.created_at := old.created_at;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists clients_guard on public.clients;
create trigger clients_guard before insert or update on public.clients
  for each row execute function public.clients_guard();

alter table public.clients enable row level security;
revoke all on public.clients from anon, authenticated, service_role;
grant select, insert, update on public.clients to authenticated;
grant select, delete on public.clients to service_role;          -- delete-account και καθάρισμα σβησμένων
revoke all on function public.clients_guard() from public, anon, authenticated;

drop policy if exists "clients: read own" on public.clients;
create policy "clients: read own" on public.clients for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "clients: insert own" on public.clients;
create policy "clients: insert own" on public.clients for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "clients: update own" on public.clients;
create policy "clients: update own" on public.clients for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- ΚΑΜΙΑ πολιτική delete.

-- ── Προσφορά → πελάτης ──
alter table public.quotes add column if not exists client_id uuid;
create index if not exists quotes_user_client on public.quotes (user_id, client_id) where client_id is not null;

-- SECURITY DEFINER: πρέπει να «δει» και πελάτες άλλων (το RLS τους κρύβει) για να αρνηθεί τη σύνδεση. Δεν επιστρέφει
-- τίποτα από αυτούς: μόνο σφάλμα.
create or replace function public.quotes_client_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.client_id is not null and exists (
    select 1 from public.clients c where c.id = new.client_id and c.user_id <> new.user_id) then
    raise exception 'quotes: client belongs to another user' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists quotes_client_guard on public.quotes;
create trigger quotes_client_guard before insert or update of client_id, user_id on public.quotes
  for each row execute function public.quotes_client_guard();
revoke all on function public.quotes_client_guard() from public, anon, authenticated;

-- ── Καθάρισμα των σβησμένων μετά από 30 μέρες (όπως οι προσφορές) ──
create or replace function public.purge_deleted_clients()
returns integer language sql security definer set search_path = '' as $$
  with gone as (delete from public.clients where deleted_at < now() - interval '30 days' returning 1)
  select count(*)::integer from gone
$$;
revoke all on function public.purge_deleted_clients() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ergolav-purge-deleted-clients';
    perform cron.schedule('ergolav-purge-deleted-clients', '27 3 * * *', 'select public.purge_deleted_clients()');
  else
    raise notice 'pg_cron δεν είναι ενεργό: το καθάρισμα των σβησμένων πελατών γίνεται χειροκίνητα (select public.purge_deleted_clients();)';
  end if;
end $$;
