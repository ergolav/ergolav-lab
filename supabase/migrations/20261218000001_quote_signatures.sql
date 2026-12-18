-- ergolav — Υπογραφή πελάτη στην προσφορά (SIGNATURE_ENABLED, src/signature.js). Ξανατρέξιμο.
-- Τρέχει στο SQL editor της Supabase ΜΕΤΑ τις προηγούμενες: πρώτα στο dev, μετά στο prod μόνο με «ναι» του Άγγελου
-- (docs/migrations.md). Test: supabase/tests/signatures-rls.sql → «SIGNATURES RLS OK».
--
-- Η υπογραφή είναι στήλες της ίδιας γραμμής του quotes, άρα ισχύει ΑΚΡΙΒΩΣ το RLS του quotes: τη βλέπει και την αλλάζει
-- ΜΟΝΟ ο τεχνικός της προσφοράς (user_id = auth.uid()). Κανένα αρχείο στο Storage, κανένα δημόσιο URL.
-- - signature_png: μικρό PNG ως data URL (≤ 40.000 χαρακτήρες), signed_name, signed_at, signed_hash (SHA-256 του
--   περιεχομένου της προσφοράς τη στιγμή της υπογραφής· η εφαρμογή συγκρίνει για «άκυρη – η προσφορά άλλαξε»).
-- - Όλα μαζί ή κανένα. Σβησμένη προσφορά (deleted_at): ΚΑΜΙΑ υπογραφή (φεύγει μαζί με τα στοιχεία του πελάτη).

alter table public.quotes add column if not exists signature_png text;
alter table public.quotes add column if not exists signed_name text;
alter table public.quotes add column if not exists signed_at timestamptz;
alter table public.quotes add column if not exists signed_hash text;

alter table public.quotes drop constraint if exists quotes_signature_shape;
alter table public.quotes add constraint quotes_signature_shape check (
  (signature_png is null and signed_name is null and signed_at is null and signed_hash is null)
  -- ρητά «is not null»: ένα NULL μέσα σε CHECK το περνάει σιωπηλά
  or (deleted_at is null and signature_png is not null and signed_name is not null and signed_at is not null and signed_hash is not null
      and length(signature_png) <= 40000 and signature_png ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$'
      and length(btrim(signed_name)) between 1 and 120
      and signed_hash ~ '^[0-9a-f]{64}$'));
