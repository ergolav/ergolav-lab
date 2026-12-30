-- ergolav — «Ψάχνω τεχνικό» για όσους έχουν πρόσκληση στη δοκιμή (TRIAL_REQUESTS_ENABLED, src/trial.js). Ξανατρέξιμο.
-- Τρέχει στο SQL Editor της Supabase ΜΕΤΑ τις προηγούμενες: πρώτα στο dev, μετά στο prod (docs/migrations.md). Μόνο ΠΡΟΣΘΕΤΕΙ: δύο πίνακες
-- και μία συνάρτηση. Κανένας κανόνας ανάγνωσης δεν αλλάζει.
-- Test: supabase/tests/trial-join-rls.sql → «TRIAL JOIN RLS OK». Αναίρεση: supabase/rollback/20261231000000_trial_join.sql
--
-- - Όποιος μπαίνει έτσι είναι ΜΟΝΟ πελάτης (job_testers.trades = '{}'): στέλνει αιτήματα, δεν βλέπει αιτήματα άλλων. Τεχνικό εγκρίνει μόνο ο διαχειριστής.
-- - Μπαίνει μόνο με κωδικό πρόσκλησης που ισχύει, και αφού δεχτεί τους όρους που λένε για τα αιτήματα (από 2026-12-31).
-- - Εδώ μόνο το αποτύπωμα του κωδικού, το ίδιο με το TRIAL_HASHES του src/config.js. Νέος σύνδεσμος = νέα γραμμή και εδώ.
-- - Όποιον έβγαλε ο διαχειριστής από το job_testers (docs/moderation.md) δεν τον ξαναβάζει η πρόσκληση: το θυμάται το job_joined.

create table if not exists public.job_invites (
  hash  text primary key check (hash ~ '^[0-9a-f]{64}$'),
  until timestamptz not null
);
create table if not exists public.job_joined (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now()
);
alter table public.job_invites enable row level security;
alter table public.job_joined enable row level security;
revoke all on public.job_invites, public.job_joined from public, anon, authenticated, service_role;
grant select, delete on public.job_joined to service_role;      -- delete-account
-- ΚΑΜΙΑ πολιτική: η εφαρμογή δεν διαβάζει και δεν γράφει κανέναν από τους δύο.

insert into public.job_invites (hash, until) values
  ('cb91763f4f19d1bf643bcc018d37948881f672eeadb95cc2be4cf49005bfc990', '2027-02-01T00:00:00+02:00'),
  ('d90db4c4029b5b80e534fe0589af067d4773798d5b546c590afe25958c2b2a56', '2027-02-01T00:00:00+02:00')
on conflict (hash) do nothing;

-- true = συμμετέχει (τώρα ή από πριν). Δεν λέει γιατί όχι.
create or replace function public.job_join() returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); v_code text;
begin
  if me is null then return false; end if;
  if exists (select 1 from public.job_testers t where t.user_id = me) then return true; end if;
  select u.raw_user_meta_data ->> 'trial' into v_code from auth.users u where u.id = me;
  if v_code is null or v_code !~ '^[a-z0-9]{20}$' then return false; end if;
  if not exists (select 1 from public.job_invites i where i.until > now()
      and i.hash = encode(sha256(convert_to('ergolav-trial-v1:' || v_code, 'UTF8')), 'hex')) then return false; end if;
  if not exists (select 1 from public.legal_acceptances a where a.user_id = me and a.document = 'trial' and a.version >= '2026-12-31') then return false; end if;
  insert into public.job_joined (user_id) values (me) on conflict (user_id) do nothing;
  if not found then return exists (select 1 from public.job_testers t where t.user_id = me); end if;      -- είχε μπει και βγήκε, ή διπλό πάτημα
  insert into public.job_testers (user_id, trades) values (me, '{}') on conflict (user_id) do nothing;
  return true;
end $$;
revoke all on function public.job_join() from public, anon, service_role;
grant execute on function public.job_join() to authenticated;
