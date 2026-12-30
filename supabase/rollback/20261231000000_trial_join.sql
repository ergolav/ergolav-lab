-- ΑΝΑΙΡΕΣΗ της 20261231000000_trial_join. Ξανατρέξιμο. Κανένας νέος δεν μπαίνει με πρόσκληση. Όσοι μπήκαν ήδη ΜΕΝΟΥΝ στο job_testers ως πελάτες, με τα
-- αιτήματά τους. Για να βγουν και αυτοί, τρέξε ΠΡΙΝ από αυτό: delete from public.job_testers t using public.job_joined j where j.user_id = t.user_id and t.trades = '{}';
-- Στο τέλος πρέπει να δεις «TRIAL JOIN REMOVED».
begin;
drop function if exists public.job_join();
drop table if exists public.job_joined, public.job_invites;
commit;
select 'TRIAL JOIN REMOVED' as result;
