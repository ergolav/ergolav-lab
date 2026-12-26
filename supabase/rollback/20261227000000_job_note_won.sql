-- ΑΝΑΙΡΕΣΗ της 20261227000000_job_note_won: ο τεχνικός δεν ειδοποιείται πια όταν ο πελάτης αποδεχτεί την προσφορά. Οι άλλες τρεις
-- προσωπικές μένουν όπως είναι. Τα αιτήματα και οι προσφορές δεν αλλάζουν. Ξανατρέξιμο. Η εφαρμογή δεν χρειάζεται αλλαγή.
-- Αν φεύγουν όλες οι προσωπικές, αρκεί η αναίρεση της 20261226000000: παίρνει και αυτήν μαζί.
-- Στο τέλος πρέπει να δεις «JOB NOTE WON REMOVED».
begin;
delete from public.job_notes where kind = 'won';
alter table public.job_notes drop constraint if exists job_notes_kind_check;
alter table public.job_notes add constraint job_notes_kind_check check (kind in ('reply', 'pick', 'quote'));
create or replace function public.job_note_take(p_user uuid, p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.job_requests; y public.job_replies; q public.job_quotes; n public.job_notes; v_to uuid; v_key text;
begin
  if p_kind = 'reply' then
    select * into y from public.job_replies x where x.id = p_id and x.user_id = p_user and x.created_at > now() - interval '1 day';
    select * into r from public.job_requests x where x.id = y.request_id and x.status = 'open' and x.expires_at > now();
    v_to := r.user_id; v_key := y.id::text;
  elsif p_kind = 'pick' then
    select * into r from public.job_requests x where x.id = p_id and x.user_id = p_user and x.status = 'picked' and x.picked_at > now() - interval '1 day'
      and not exists (select 1 from public.job_quotes k where k.request_id = x.id);
    select * into y from public.job_replies x where x.id = r.picked_reply;
    v_to := y.user_id; v_key := y.id::text;
  elsif p_kind = 'quote' then
    select * into q from public.job_quotes x where x.request_id = p_id and x.user_id = p_user and x.sent_at > now() - interval '1 day';
    select * into r from public.job_requests x where x.id = q.request_id and x.status = 'picked' and x.picked_reply = q.reply_id;
    v_to := r.user_id; v_key := q.version::text;
    -- Προσφορά που αλλάζει συνέχεια: έως 10 ειδοποιήσεις για το ίδιο αίτημα.
    if (select count(*) from public.job_notes x where x.request_id = r.id and x.kind = 'quote' and x.key <> v_key) >= 10 then return null; end if;
  end if;
  -- Συμμετέχουν και οι δύο (job_testers).
  if v_to is null or (select count(*) from public.job_testers t where t.user_id in (p_user, v_to)) <> 2 then return null; end if;
  insert into public.job_notes as g (request_id, kind, key) values (r.id, p_kind, v_key)
  on conflict (request_id, kind, key) do update set tries = g.tries + 1, taken_at = now()
    where g.done_at is null and g.tries < 3 and g.taken_at < now() - interval '1 minute'
  returning * into n;
  if not found then return null; end if;
  return jsonb_build_object(
    'note', jsonb_build_object('id', n.id, 'kind', n.kind, 'request', r.id, 'trade', r.trade, 'job', coalesce(r.jobs[1], ''), 'area', r.area, 'when', r.needed,
      -- Είχε ήδη φύγει ειδοποίηση για προσφορά του ίδιου τεχνικού: τώρα την άλλαξε.
      'again', p_kind = 'quote' and exists (select 1 from public.job_notes x where x.request_id = r.id and x.kind = 'quote' and x.key <> v_key and x.taken_at >= r.picked_at)),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth))
      from public.job_push_devices d where d.user_id = v_to and d.mine and d.seen_at > now() - interval '180 days'), '[]'::jsonb));
end $$;
commit;
select 'JOB NOTE WON REMOVED' as result;
