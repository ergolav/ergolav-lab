-- ΑΝΑΙΡΕΣΗ της 20261228000000_job_safety: φεύγουν αναφορές και αποκλεισμοί. ΠΡΟΣΟΧΗ: σβήνονται οριστικά, και όσοι είχαν αποκλειστεί βλέπουν ξανά τα
-- αιτήματα. Ποιος διαβάζει ένα αίτημα και σε ποιους πάει η ειδοποίηση γίνονται ακριβώς όπως πριν. Ξανατρέξιμο.
-- Πρώτα κλείνει το REQUEST_SAFETY_ENABLED. Τρέχει ΠΡΙΝ από την αναίρεση της 20261225000000 και της 20261223000000.
-- Στο τέλος πρέπει να δεις «JOB SAFETY REMOVED».
begin;
drop policy if exists "job_requests: read" on public.job_requests;
create policy "job_requests: read" on public.job_requests for select to authenticated
  using ((select public.job_member()) and ((status = 'open' and expires_at > now()) or public.job_relation(id) is not null));
drop trigger if exists job_reply_apart on public.job_replies;
create or replace function public.job_push_take(p_user uuid, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.job_requests;
begin
  select * into r from public.job_requests x where x.id = p_request and x.user_id = p_user and x.status = 'open'
    and x.expires_at > now() and x.created_at > now() - interval '1 day'
    and exists (select 1 from public.job_testers t where t.user_id = p_user);
  if not found then return null; end if;
  insert into public.job_push_log as g (request_id) values (r.id)
  on conflict (request_id) do update set tries = g.tries + 1, taken_at = now()
    where g.done_at is null and g.tries < 3 and g.taken_at < now() - interval '1 minute';
  if not found then return null; end if;
  delete from public.job_push_devices d where d.seen_at < now() - interval '180 days';      -- έξι μήνες χωρίς να ανοίξει: ξεχνιέται
  return jsonb_build_object(
    'request', jsonb_build_object('id', r.id, 'trade', r.trade, 'job', coalesce(r.jobs[1], ''), 'area', r.area, 'when', r.needed),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'endpoint', x.endpoint, 'p256dh', x.p256dh, 'auth', x.auth)) from (
      select d.id, d.endpoint, d.p256dh, d.auth from public.job_push_devices d join public.job_testers t on t.user_id = d.user_id
      where d.trades @> array[r.trade] and d.user_id <> r.user_id order by d.seen_at desc limit 300) x), '[]'::jsonb));
end $$;
drop function if exists public.job_reply_apart();
drop function if exists public.job_report(uuid, uuid, text, text);
drop function if exists public.job_block(uuid, uuid);
drop function if exists public.job_blocked();
drop function if exists public.job_unblock(uuid);
drop function if exists public.job_other(uuid, uuid);
drop function if exists public.job_apart(uuid);
drop function if exists public.job_admin_remove(uuid);
drop function if exists public.job_admin_ban(uuid);
drop table if exists public.job_replies_cut;
drop table if exists public.job_reports;
drop table if exists public.job_blocks;
commit;
select 'JOB SAFETY REMOVED' as result;
