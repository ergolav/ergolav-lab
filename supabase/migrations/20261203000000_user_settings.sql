-- ergolav — ρυθμίσεις και μνήμη του τεχνίτη στον λογαριασμό (ίδια σε κάθε συσκευή). Βλ. docs/sync.md, docs/sync-audit.md.
-- Τρέχει στο SQL editor της Supabase ΜΕΤΑ τις προηγούμενες: πρώτα dev, μετά prod (docs/migrations.md). Ξανατρέξιμο.
--
-- Τι μπαίνει (key → value):
--   vat                → ο ΦΠΑ που διάλεξε (αριθμός)
--   price:<είδος>      → μνήμη τιμών «Κράτα την» του είδους ([{c, at}], έως 3)
--   version:<εργασία>  → η δική του εκδοχή ανάλυσης (null = «Επαναφορά»)
--   styleRules         → οι κανόνες ύφους (λίστα)
--   qa:<id προσφοράς>  → επιλογές «μόνο εδώ» και το στιγμιότυπο της ανάλυσης που μπήκε στο PDF της προσφοράς
-- Αρχές, ίδιες με το quotes (20261123000000_quotes.sql):
-- - Κάθε χρήστης βλέπει και γράφει ΜΟΝΟ τις δικές του γραμμές (RLS). Καμία διαγραφή από την εφαρμογή: σβήσιμο = value null.
-- - Σύγκρουση: κερδίζει το νεότερο updated_at, ανά κλειδί. Το φράζει ο server (trigger).
-- - synced_at: ώρα του server· με αυτό ζητά η εφαρμογή «τι άλλαξε από τότε».
-- - Όλα τα GRANT ρητά (σε αυτό το project ό,τι φτιάχνει ο postgres δεν δίνει αυτόματα δικαιώματα).

create table if not exists public.user_settings (
  user_id    uuid not null references auth.users (id) on delete cascade,
  key        text not null,
  value      jsonb,
  updated_at timestamptz not null,
  synced_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, key),
  constraint user_settings_key check (char_length(key) between 1 and 240),
  constraint user_settings_value_size check (value is null or pg_column_size(value) <= 60000)
);
create index if not exists user_settings_user_synced on public.user_settings (user_id, synced_at);

-- ── Ακεραιότητα: νεότερο κερδίζει, ο ιδιοκτήτης και το κλειδί δεν αλλάζουν, ώρα από τον server ──
create or replace function public.user_settings_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.updated_at > now() + interval '1 day' then new.updated_at := now(); end if;
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.key is distinct from old.key then
      raise exception 'user_settings: owner and key never change' using errcode = '42501';
    end if;
    if new.updated_at <= old.updated_at then return null; end if;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists user_settings_guard on public.user_settings;
create trigger user_settings_guard before insert or update on public.user_settings
  for each row execute function public.user_settings_guard();

-- ── Δικαιώματα ──
alter table public.user_settings enable row level security;
revoke all on public.user_settings from anon;
revoke all on public.user_settings from authenticated;
revoke all on public.user_settings from service_role;
grant select, insert, update on public.user_settings to authenticated;
-- service_role: μόνο η διαγραφή λογαριασμού (delete-account) και τα αντίγραφα ασφαλείας.
grant select, delete on public.user_settings to service_role;
revoke all on function public.user_settings_guard() from public, anon, authenticated;

drop policy if exists "user_settings: read own" on public.user_settings;
create policy "user_settings: read own" on public.user_settings for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "user_settings: insert own" on public.user_settings;
create policy "user_settings: insert own" on public.user_settings for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "user_settings: update own" on public.user_settings;
create policy "user_settings: update own" on public.user_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- ΚΑΜΙΑ πολιτική delete.
