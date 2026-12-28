-- ergolav — Τα καταστήματα δεν διαβάζονται πια από λογαριασμούς χρηστών (docs/PRICE_MONITORING.md, «Όρια»). Ξανατρέξιμο.
-- Τρέχει στο SQL Editor ΜΕΤΑ την 20261127000000: ΠΡΩΤΑ στο dev, μετά στο prod (docs/migrations.md).
-- Αν κάποτε ξανατρέξει η 20261120000000 ή η 20261126000000, ξανατρέχει και αυτή: εκείνες ανοίγουν πάλι την ανάγνωση. Το δείχνει το migration-status.sql.
-- Test: supabase/tests/private-price-sources-rls.sql → «PRICE SOURCES PRIVATE OK». Αναίρεση: supabase/rollback/20261228000001_private_price_sources.sql
--
-- Η «Σύγκριση» έκλεισε στην οθόνη στις 28/12, αλλά κάθε συνδεδεμένος μπορούσε να ζητήσει τα ίδια απευθείας από τη βάση: κατάστημα, προϊόν, τιμή, σύνδεσμο.
-- Μένει μόνο ό,τι δείχνει η εφαρμογή: η μέση τιμή, και μόνο από 3 καταστήματα και πάνω. Κανένα δεδομένο δεν σβήνεται, και η εργασία τιμών
-- (service_role) βλέπει ό,τι έβλεπε.

drop policy if exists "supplier_offers: visible products" on public.supplier_offers;
drop policy if exists "suppliers: read" on public.suppliers;
drop policy if exists "product_catalog_prices: read" on public.product_catalog_prices;
revoke all on public.supplier_offers, public.suppliers, public.product_catalog_prices from public, anon, authenticated;

-- Μέση τιμή: ίδιοι κανόνες με πριν (του καταλόγου σε όλους, των δικών του προϊόντων μόνο σε αυτόν), και 3 πηγές.
drop policy if exists "price_products: catalog or own" on public.price_products;
create policy "price_products: catalog or own" on public.price_products for select to authenticated
  using (coalesce(reference_suppliers, 0) >= 3 and (catalog_ref is not null or exists (select 1 from public.user_products u
    where u.price_product_id = price_products.id and u.user_id = (select auth.uid()) and not u.deleted)));
-- Μόνο οι στήλες που ζητά η εφαρμογή (REF_COLS, src/price-watch.js). Το reference_detail γράφει τι έδωσε κάθε κατάστημα.
revoke all on public.price_products from public, anon, authenticated;
grant select (id, catalog_ref, unit, reference_cents, reference_status, reference_at, reference_suppliers, last_checked_at, last_check_status)
  on public.price_products to authenticated;
