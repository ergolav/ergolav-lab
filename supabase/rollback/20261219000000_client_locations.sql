-- ΑΝΑΙΡΕΣΗ της 20261219000000_client_locations: σβήνει τους πίνακες ΜΑΖΙ με όσες τοποθεσίες έχουν ανέβει, τη στήλη
-- quotes.location_id και τα στοιχεία της Edge Function «geocode» (cache, όρια). Προσφορές και πελάτες μένουν.
-- Πρώτα κλείνει το QUOTES_SYNC_ENABLED ή το MAP_ENABLED στην εφαρμογή. Ξανατρέξιμο. Τρέχει ΠΡΙΝ από την αναίρεση της
-- 20261218000000 (πελάτες). Στο τέλος πρέπει να δεις «LOCATIONS REMOVED».
begin;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname in ('ergolav-purge-deleted-locations', 'ergolav-purge-geocode-cache');
  end if;
end $$;
drop trigger if exists clients_drop_locations on public.clients;
drop function if exists public.clients_drop_locations();
drop trigger if exists quotes_location_guard on public.quotes;
drop function if exists public.quotes_location_guard();
alter table public.quotes drop column if exists location_id;      -- μαζί και το index quotes_user_location
drop table if exists public.client_locations, public.geocode_cache, public.geocode_usage;
drop function if exists public.client_locations_guard();
drop function if exists public.legacy_location_id(uuid);
drop function if exists public.purge_deleted_locations();
drop function if exists public.purge_geocode_cache();
drop function if exists public.geocode_take(uuid, integer, integer);
commit;
select 'LOCATIONS REMOVED' as result;
