-- ΑΝΑΙΡΕΣΗ της 20261225000000_job_push: σβήνει τις συσκευές που είχαν πει «ναι» στις ειδοποιήσεις. Τα αιτήματα δεν αλλάζουν.
-- Ξανατρέξιμο. Τρέχει ΠΡΙΝ από την αναίρεση της 20261224000000 και της 20261223000000.
-- Αν ξαναμπεί η migration, κάθε συσκευή γράφεται ξανά μόνη της στο επόμενο άνοιγμα της εφαρμογής.
-- Στο τέλος πρέπει να δεις «JOB PUSH REMOVED».
begin;
drop function if exists public.job_push_take(uuid, uuid);
drop function if exists public.job_push_done(uuid, uuid[]);
drop function if exists public.job_push_on(text, text, text, text[]);
drop function if exists public.job_push_off(text);
drop table if exists public.job_push_log;
drop table if exists public.job_push_devices;
drop function if exists public.job_push_ok(text, text, text, text[]);
commit;
select 'JOB PUSH REMOVED' as result;
