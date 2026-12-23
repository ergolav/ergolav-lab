-- ΑΝΑΙΡΕΣΗ της 20261218000001_quote_signatures: σβήνει τις στήλες ΜΑΖΙ με όσες υπογραφές πελατών έχουν ανέβει.
-- Οι προσφορές μένουν. Πρώτα κλείνει το QUOTES_SYNC_ENABLED ή το SIGNATURE_ENABLED στην εφαρμογή. Ξανατρέξιμο.
-- Στο τέλος πρέπει να δεις «SIGNATURES REMOVED».
begin;
drop trigger if exists quotes_drop_signature on public.quotes;
drop function if exists public.quotes_drop_signature();
alter table public.quotes drop constraint if exists quotes_signature_shape;
alter table public.quotes drop column if exists signature_png, drop column if exists signed_name,
  drop column if exists signed_at, drop column if exists signed_hash;
commit;
select 'SIGNATURES REMOVED' as result;
