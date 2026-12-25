-- ΑΝΑΙΡΕΣΗ της 20261226000000_job_notes: σταματούν οι ειδοποιήσεις για απάντηση, επιλογή και προσφορά. Όσες αφορούν νέα αιτήματα
-- μένουν όπως είναι. Τα αιτήματα δεν αλλάζουν. Ξανατρέξιμο. Τρέχει ΠΡΙΝ από την αναίρεση της 20261225000000.
-- Πρώτα κλείνει το REQUEST_UPDATES_ENABLED στην εφαρμογή. Αν ξαναμπεί η migration, κάθε συσκευή γράφεται ξανά στο επόμενο άνοιγμα.
-- Στο τέλος πρέπει να δεις «JOB NOTES REMOVED».
begin;
drop function if exists public.job_note_take(uuid, text, uuid);
drop function if exists public.job_note_done(uuid, uuid[]);
drop function if exists public.job_note_on(text, text, text, text[], boolean);
drop table if exists public.job_notes;
delete from public.job_push_devices where trades = '{-}';      -- συσκευές πελατών: ήθελαν μόνο αυτές
alter table public.job_push_devices drop column if exists mine;
commit;
select 'JOB NOTES REMOVED' as result;
