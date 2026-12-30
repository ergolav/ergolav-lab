-- ergolav — ποιες migrations έχουν εφαρμοστεί σε ΑΥΤΟ το project (dev ή prod). ΜΟΝΟ ανάγνωση: δεν αλλάζει τίποτα.
-- Supabase → SQL Editor → επικόλληση → Run. Μία γραμμή ανά migration: applied = true / false.
-- Οι migrations τρέχουν από το SQL Editor, άρα δεν υπάρχει πίνακας ιστορικού· ο έλεγχος κοιτάζει το κύριο αντικείμενο
-- που φτιάχνει η καθεμία. Τα αποτελέσματα γράφονται στον πίνακα του docs/migrations.md (στήλες dev / prod).
-- Νέα migration = νέα γραμμή εδώ (το test/migrations-table.test.js το ελέγχει).
select migration, coalesce(applied, false) as applied from (values
  ('20261116000000_auth_profiles',
    to_regclass('public.profiles') is not null),
  ('20261117000000_has_password',
    to_regprocedure('public.has_password()') is not null),
  ('20261118000000_allaxe_bot',
    to_regclass('public.user_rules') is not null and to_regclass('public.missing_items') is not null),
  ('20261119000000_bot_metrics_strict',
    exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bot_metrics'
            and policyname = 'bot_metrics: insert' and with_check like '%pg_column_size%')),
  ('20261120000000_price_monitoring',
    to_regclass('public.price_products') is not null and to_regclass('public.user_products') is not null),
  ('20261121000000_price_service_role_grants',
    case when to_regclass('public.supplier_offers') is null then false
         else has_table_privilege('service_role', 'public.supplier_offers', 'INSERT') end),
  ('20261123000000_quotes',
    to_regclass('public.quotes') is not null),
  ('20261125000000_tech_prices',
    to_regclass('public.tech_price_keys') is not null),
  ('20261126000000_product_catalog_prices',
    to_regclass('public.product_catalog_prices') is not null),
  ('20261127000000_product_catalog_prices_report_read',
    case when to_regclass('public.product_catalog_prices') is null then false
         else has_table_privilege('service_role', 'public.product_catalog_prices', 'SELECT') end),
  ('20261201000000_definer_grants',
    case when to_regprocedure('public.handle_new_user()') is null or to_regclass('public.price_runs') is null then false
         else not has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE')
          and obj_description('public.price_runs'::regclass, 'pg_class') = 'RLS χωρίς policies σκόπιμα: μόνο service_role' end),
  ('20261203000000_user_settings',
    to_regclass('public.user_settings') is not null),
  ('20261218000000_clients',
    to_regclass('public.clients') is not null),
  ('20261218000001_quote_signatures',
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'quotes'
            and column_name = 'signature_png')),
  ('20261218000002_market_prices',
    to_regclass('public.market_price_prefs') is not null and to_regprocedure('public.market_price_ranges(text[])') is not null),
  ('20261219000000_client_locations',
    to_regclass('public.client_locations') is not null and to_regclass('public.geocode_cache') is not null),
  ('20261223000000_job_requests',
    to_regclass('public.job_requests') is not null and to_regprocedure('public.job_sync()') is not null),
  ('20261224000000_job_photos',
    to_regclass('public.job_request_photos') is not null and to_regprocedure('public.job_photo(uuid, integer)') is not null),
  ('20261225000000_job_push',
    to_regclass('public.job_push_devices') is not null and to_regprocedure('public.job_push_take(uuid, uuid)') is not null),
  ('20261226000000_job_notes',
    to_regclass('public.job_notes') is not null and to_regprocedure('public.job_note_take(uuid, text, uuid)') is not null),
  ('20261227000000_job_note_won',      -- ίδια συνάρτηση με της 20, με ένα είδος παραπάνω: αν ξανατρέξει μόνο η 20, αυτό γίνεται false
    (select prosrc like '%''won''%' from pg_proc where oid = to_regprocedure('public.job_note_take(uuid, text, uuid)'))),
  ('20261228000000_job_safety',      -- αν ξανατρέξει μόνο η 17 ή η 19, χάνεται ο έλεγχος αποκλεισμού: γίνεται false
    to_regclass('public.job_reports') is not null
    and (select prosrc like '%job_blocks%' from pg_proc where oid = to_regprocedure('public.job_push_take(uuid, uuid)'))
    and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'job_requests' and qual like '%job_apart%')),
  ('20261228000001_private_price_sources',      -- αν ξανατρέξει μόνο η 5 ή η 9, ανοίγει πάλι η ανάγνωση των καταστημάτων: γίνεται false
    not has_table_privilege('authenticated', 'public.supplier_offers', 'SELECT') and not has_table_privilege('authenticated', 'public.suppliers', 'SELECT')
    and not has_table_privilege('authenticated', 'public.product_catalog_prices', 'SELECT') and not has_table_privilege('authenticated', 'public.price_products', 'SELECT')
    and has_column_privilege('authenticated', 'public.price_products', 'reference_cents', 'SELECT')),
  ('20261229000000_job_trades',      -- αν ξανατρέξει μόνο η 17, η 19 ή η 22, βλέπουν πάλι όλοι όλα τα αιτήματα ή τις ειδοποιήσεις: γίνεται false
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades')
    and (select prosrc like '%job_trade_in%' from pg_proc where oid = to_regprocedure('public.job_push_take(uuid, uuid)'))
    and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'job_requests' and qual like '%job_trade_ok%')),
  ('20261230000000_legal_acceptances',
    to_regclass('public.legal_acceptances') is not null and not has_table_privilege('authenticated', 'public.legal_acceptances', 'UPDATE, DELETE')),
  ('20261231000000_trial_join',
    to_regprocedure('public.job_join()') is not null and to_regclass('public.job_joined') is not null and not has_table_privilege('authenticated', 'public.job_invites', 'SELECT'))
) as m(migration, applied)
order by migration;
