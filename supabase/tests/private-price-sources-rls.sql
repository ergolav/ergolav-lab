-- Έλεγχος ότι τα καταστήματα δεν διαβάζονται από χρήστες (20261228000001_private_price_sources.sql). Τρέχει ολόκληρο στο SQL Editor (dev, μετά prod), και με
-- αληθινές τιμές στη βάση. Πλασματικά στοιχεία, όλα σε μία συναλλαγή που ακυρώνεται (rollback): δεν μένει τίποτα.
-- Επιτυχία = «PRICE SOURCES PRIVATE OK». Αποτυχία = κόκκινο σφάλμα «FAIL: …».
begin;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'sources-' || k || '@example.invalid', 'authenticated', 'authenticated' from unnest(array['f1', 'f2']) k;
create function pg_temp.refused(sql text) returns void language plpgsql as $$
begin
  begin execute sql;
  exception when insufficient_privilege then return;
  end;
  raise exception 'FAIL: έπρεπε να αρνηθεί: %', left(sql, 200);
end $$;
create function pg_temp.check_that(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; end $$;
grant execute on function pg_temp.refused(text), pg_temp.check_that(boolean, text) to anon, authenticated, service_role;

-- Τρεις τιμές καταλόγου (από 4, 3 και 2 καταστήματα) και δύο προϊόντα χρηστών: ένα του f1 και ένα του f2.
insert into public.price_products (match_key, catalog_ref, source, name, unit, spec, reference_cents, reference_status, reference_at, reference_suppliers, reference_detail)
values ('ergolav-test;4', 'ergolav-test|4', 'catalog', 'Δοκιμή 4', 'piece', '{}', 400, 'verified', now(), 4, '{"a": 1}'),
       ('ergolav-test;3', 'ergolav-test|3', 'catalog', 'Δοκιμή 3', 'piece', '{}', 300, 'verified', now(), 3, null),
       ('ergolav-test;2', 'ergolav-test|2', 'catalog', 'Δοκιμή 2', 'piece', '{}', 200, 'verified', now(), 2, null),
       ('ergolav-test;0', 'ergolav-test|0', 'catalog', 'Δοκιμή 0', 'piece', '{}', null, 'none', null, null, null),
       ('ergolav-test;f1', null, 'user', 'Του f1', 'piece', '{}', 510, 'verified', now(), 3, null),
       ('ergolav-test;f2', null, 'user', 'Του f2', 'piece', '{}', 520, 'verified', now(), 3, null);
insert into public.user_products (user_id, key, name, unit, user_price_cents, updated_at)
select ('00000000-0000-4000-8000-0000000000' || k)::uuid, 'ergolav-test|' || k, 'Δοκιμή', 'τεμ.', 100, now() from unnest(array['f1', 'f2']) k;
set local role service_role;
update public.user_products u set price_product_id = p.id, linked_at = now() from public.price_products p where u.key like 'ergolav-test|f_' and p.match_key = replace(u.key, '|', ';');
-- Η εργασία τιμών βλέπει όσα έβλεπε.
select count(*) from public.supplier_offers; select count(*) from public.suppliers; select count(*) from public.product_catalog_prices;
select pg_temp.check_that((select count(*) = 6 from public.price_products where match_key like 'ergolav-test;%'), 'η εργασία τιμών έχασε την ανάγνωση');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.refused('select 1 from public.' || t) from unnest(array['supplier_offers', 'suppliers', 'product_catalog_prices', 'supplier_price_history', 'price_reference_history']) t;
select pg_temp.refused('select ' || c || ' from public.price_products') from unnest(array['reference_detail', 'name', 'spec', 'match_key', '*']) c;
select pg_temp.refused('update public.price_products set reference_cents = 1'); select pg_temp.refused('delete from public.price_products');
-- Ακριβώς ό,τι ζητά η εφαρμογή.
select pg_temp.check_that((select string_agg(reference_cents::text, ',' order by reference_cents) = '300,400' from
  (select id, catalog_ref, unit, reference_cents, reference_status, reference_at, reference_suppliers, last_checked_at, last_check_status from public.price_products where catalog_ref is not null) p
  where p.catalog_ref like 'ergolav-test|%'), 'λάθος τιμές καταλόγου: πρέπει μόνο από 3 καταστήματα και πάνω');
select pg_temp.check_that((select count(*) = 1 and bool_and(p.reference_cents = 510) from public.price_products p join public.user_products u on u.price_product_id = p.id), 'ο χρήστης δεν βλέπει τη δική του τιμή, ή βλέπει και άλλου');
select pg_temp.check_that((select count(*) = 0 from public.price_products where reference_cents = 520 and catalog_ref is null), 'βλέπει τιμή προϊόντος άλλου χρήστη');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;
select pg_temp.refused('select id from public.' || t) from unnest(array['price_products', 'supplier_offers', 'suppliers']) t; select pg_temp.refused('select product_id from public.product_catalog_prices');
reset role;
rollback;
select 'PRICE SOURCES PRIVATE OK' as result;
