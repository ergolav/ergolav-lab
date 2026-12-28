-- ΑΝΑΙΡΕΣΗ της 20261228000001_private_price_sources: κάθε συνδεδεμένος ξαναδιαβάζει καταστήματα, προϊόντα, τιμές και συνδέσμους. Μόνο με άδειες των
-- καταστημάτων (docs/PRICE_MONITORING.md, «Όρια»). Κανένα δεδομένο δεν αλλάζει. Ξανατρέξιμο.
-- Στο τέλος πρέπει να δεις «PRICE SOURCES PRIVATE REMOVED».
begin;
revoke all on public.price_products from authenticated;
grant select on public.price_products to authenticated;
drop policy if exists "price_products: catalog or own" on public.price_products;
create policy "price_products: catalog or own" on public.price_products for select to authenticated
  using (catalog_ref is not null or exists (select 1 from public.user_products u
    where u.price_product_id = price_products.id and u.user_id = (select auth.uid()) and not u.deleted));
drop policy if exists "supplier_offers: visible products" on public.supplier_offers;
create policy "supplier_offers: visible products" on public.supplier_offers for select to authenticated
  using (price_product_id in (select id from public.price_products));
grant select on public.supplier_offers to authenticated;
drop policy if exists "suppliers: read" on public.suppliers;
create policy "suppliers: read" on public.suppliers for select to authenticated using (true);
grant select on public.suppliers to authenticated;
drop policy if exists "product_catalog_prices: read" on public.product_catalog_prices;
create policy "product_catalog_prices: read" on public.product_catalog_prices for select to authenticated using (true);
grant select on public.product_catalog_prices to authenticated;
commit;
select 'PRICE SOURCES PRIVATE REMOVED' as result;
