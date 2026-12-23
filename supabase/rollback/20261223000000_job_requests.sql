-- ΑΝΑΙΡΕΣΗ της 20261223000000_job_requests. Σβήνει ΜΟΝΟ όσα έφτιαξε εκείνη, μαζί με όσα αιτήματα δοκιμής γράφτηκαν.
-- Δεν αγγίζει λογαριασμούς, προσφορές, πελάτες ή οτιδήποτε άλλο. Ξανατρέξιμο. Στο τέλος πρέπει να δεις «JOB REQUESTS REMOVED».
begin;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ergolav-purge-job-requests';
  end if;
end $$;
drop function if exists public.job_sync();
drop table if exists public.job_quotes, public.job_replies, public.job_request_contacts, public.job_requests, public.job_testers;
drop function if exists public.job_create(uuid, jsonb, text, text, text);
drop function if exists public.job_reply(uuid, text, text, text, text);
drop function if exists public.job_pick(uuid, uuid);
drop function if exists public.job_send_quote(uuid, text, bigint, bigint, jsonb);
drop function if exists public.job_accept(uuid, integer);
drop function if exists public.job_close(uuid);
drop function if exists public.job_reply_gone();
drop function if exists public.purge_job_requests();
drop function if exists public.job_caller();
drop function if exists public.job_texts(jsonb);
drop function if exists public.job_relation(uuid);
drop function if exists public.job_member();
commit;
select 'JOB REQUESTS REMOVED' as result;
