-- ergolav — Αποδοχή όρων: ποιος λογαριασμός, ποιο κείμενο, ποια έκδοση, πότε (src/consent.js). Ξανατρέξιμο.
-- Τρέχει στο SQL editor της Supabase ΜΕΤΑ τις προηγούμενες: πρώτα στο dev, μετά στο prod μόνο με «ναι» του Άγγελου
-- (docs/migrations.md). Test: supabase/tests/legal-acceptances-rls.sql → «LEGAL ACCEPTANCES RLS OK».
--
-- - Η εφαρμογή στέλνει μόνο κείμενο και έκδοση. Τον χρήστη και την ώρα τα βάζει η βάση: κανείς δεν γράφει για άλλον ή για άλλη μέρα.
-- - Καμία αλλαγή και καμία διαγραφή από την εφαρμογή. Σβήνεται μαζί με τον λογαριασμό.

create table if not exists public.legal_acceptances (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  document    text not null check (document in ('trial')),
  version     text not null check (version ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'),
  accepted_at timestamptz not null default now(),
  primary key (user_id, document, version)
);

alter table public.legal_acceptances enable row level security;
revoke all on public.legal_acceptances from public, anon, authenticated, service_role;
grant select on public.legal_acceptances to authenticated;
grant insert (document, version) on public.legal_acceptances to authenticated;
grant select, delete on public.legal_acceptances to service_role;

drop policy if exists "legal_acceptances: read own" on public.legal_acceptances;
create policy "legal_acceptances: read own" on public.legal_acceptances for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "legal_acceptances: insert own" on public.legal_acceptances;
create policy "legal_acceptances: insert own" on public.legal_acceptances for insert to authenticated
  with check (user_id = (select auth.uid()));
-- ΚΑΜΙΑ πολιτική update ή delete.
