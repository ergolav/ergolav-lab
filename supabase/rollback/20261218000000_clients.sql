-- ΑΝΑΙΡΕΣΗ της 20261218000000_clients: σβήνει τον πίνακα ΜΑΖΙ με όσους πελάτες έχουν ανέβει, και τη στήλη quotes.client_id.
-- Οι προσφορές μένουν. Πρώτα κλείνει το QUOTES_SYNC_ENABLED ή το CLIENTS_ENABLED στην εφαρμογή. Ξανατρέξιμο.
-- Τρέχει ΜΕΤΑ την αναίρεση της 20261219000000 (τοποθεσίες). Στο τέλος πρέπει να δεις «CLIENTS REMOVED».
begin;
do $$ begin
  if to_regclass('public.client_locations') is not null then
    raise exception 'ΣΤΑΜΑΤΑ: τρέξε πρώτα το rollback/20261219000000_client_locations.sql. Δεν άλλαξε τίποτα.';
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ergolav-purge-deleted-clients';
  end if;
end $$;
drop trigger if exists quotes_client_guard on public.quotes;
drop function if exists public.quotes_client_guard();
alter table public.quotes drop column if exists client_id;      -- μαζί και το index quotes_user_client
drop table if exists public.clients;
drop function if exists public.clients_guard();
drop function if exists public.purge_deleted_clients();
commit;
select 'CLIENTS REMOVED' as result;
