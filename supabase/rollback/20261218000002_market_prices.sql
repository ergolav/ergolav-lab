-- ΑΝΑΙΡΕΣΗ της 20261218000002_market_prices: σβήνει τη συνάρτηση και τον πίνακα ΜΑΖΙ με τις επιλογές των τεχνικών (συμμετοχή,
-- περιφέρεια). Αν το flag ήταν ανοιχτό, όποιος είχε πει «όχι» πρέπει να ξαναρωτηθεί πριν ανοίξει πάλι: η προεπιλογή είναι «ναι».
-- Πρώτα κλείνει το MARKET_PRICES_ENABLED στην εφαρμογή. Ξανατρέξιμο. Στο τέλος πρέπει να δεις «MARKET PRICES REMOVED».
begin;
drop function if exists public.market_price_ranges(text[]);
drop table if exists public.market_price_prefs;
drop function if exists public.market_price_prefs_guard();
commit;
select 'MARKET PRICES REMOVED' as result;
