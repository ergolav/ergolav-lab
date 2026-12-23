-- ΑΝΑΙΡΕΣΗ της 20261203000000_user_settings: σβήνει τον πίνακα ΜΑΖΙ με όσες ρυθμίσεις έχουν ανέβει (ΦΠΑ, μνήμη τιμών, αναλύσεις).
-- Πρώτα κλείνει το QUOTES_SYNC_ENABLED στην εφαρμογή. Ξανατρέξιμο. Στο τέλος πρέπει να δεις «USER SETTINGS REMOVED».
begin;
drop table if exists public.user_settings;
drop function if exists public.user_settings_guard();
commit;
select 'USER SETTINGS REMOVED' as result;
