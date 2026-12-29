-- ergolav — Αιτήματα μόνο σε εγκεκριμένους τεχνικούς της ειδικότητας. Ξανατρέξιμο.
-- Τρέχει στο SQL Editor ΜΕΤΑ την 20261228000000_job_safety: ΠΡΩΤΑ στο dev, μετά στο prod (docs/migrations.md).
-- Προσθέτει μία στήλη (job_testers.trades), τρεις συναρτήσεις και ένα trigger. Ξαναγράφει ίδια, με έναν όρο παραπάνω, τον κανόνα ανάγνωσης
-- του job_requests και τα job_other, job_push_take, job_sync. Κανένα αίτημα και καμία απάντηση δεν αλλάζει.
-- Test: supabase/tests/job-trades-rls.sql → «JOB TRADES RLS OK». Αναίρεση: supabase/rollback/20261229000000_job_trades.sql
-- Αν ξανατρέξει ποτέ η 17, η 18, η 19 ή η 22, πρέπει να ξανατρέξει και αυτή.
--
-- Αρχές:
-- - Πριν, κάθε λογαριασμός του job_testers διάβαζε όλα τα ανοιχτά αιτήματα με τις φωτογραφίες, και οι πελάτες. Τώρα τα διαβάζει μόνο όποιον
--   ενέκρινε ο διαχειριστής για την ειδικότητα του αιτήματος. Η ειδικότητα που γράφει κανείς μόνος του στα στοιχεία του δεν μετρά.
-- - trades: '{}' = μόνο πελάτης (στέλνει αιτήματα, δεν βλέπει των άλλων). '{Υδραυλικός}' = τεχνικός. '{*}' = όλες οι ειδικότητες (η ομάδα).
--   Αίτημα με ειδικότητα «Άλλο» το βλέπει κάθε εγκεκριμένος τεχνικός.
-- - Νέα γραμμή στο job_testers = μόνο πελάτης, μέχρι να εγκριθεί. Όσοι ήταν ήδη στη λίστα, η ομάδα, μένουν όπως ήταν ('{*}').
-- - Οι φωτογραφίες ακολουθούν: ο κανόνας τους ρωτά αν διαβάζεται το αίτημα.
-- - Όποιος έχει ήδη απαντήσει συνεχίζει να βλέπει εκείνο το αίτημα.

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'job_testers' and column_name = 'trades') then
    alter table public.job_testers add column trades text[] not null default '{}'
      constraint job_testers_trades check (cardinality(trades) <= 15 and array_position(trades, null) is null);
    update public.job_testers set trades = '{*}';      -- μόνο την πρώτη φορά: ήταν όλοι της ομάδας
  end if;
end $$;

-- Καλύπτει η έγκριση αυτή την ειδικότητα;
create or replace function public.job_trade_in(p_trades text[], p_trade text) returns boolean
language sql immutable set search_path = '' as $$
  select p_trades && array['*', p_trade] or (p_trade = 'Άλλο' and cardinality(p_trades) > 0)
$$;
-- Είναι αυτός που ρωτά εγκεκριμένος για την ειδικότητα; Δεν λέει τίποτα για κανέναν άλλον.
create or replace function public.job_trade_ok(p_trade text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.job_testers t where t.user_id = auth.uid() and public.job_trade_in(t.trades, p_trade))
$$;

-- ── Ποιος βλέπει ένα ανοιχτό αίτημα: όπως πριν, και μόνο αν είναι εγκεκριμένος για την ειδικότητα ──
drop policy if exists "job_requests: read" on public.job_requests;
create policy "job_requests: read" on public.job_requests for select to authenticated
  using ((select public.job_member()) and ((status = 'open' and expires_at > now() and public.job_trade_ok(trade) and not public.job_apart(user_id)) or public.job_relation(id) is not null));

-- Απάντηση χωρίς έγκριση: σαν να μην είναι ανοιχτό. Trigger, ώστε να ισχύει από όπου κι αν γραφτεί.
create or replace function public.job_reply_trade() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.job_requests r join public.job_testers t on t.user_id = new.user_id
      where r.id = new.request_id and public.job_trade_in(t.trades, r.trade)) then
    raise exception 'job_not_open' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists job_reply_trade on public.job_replies;
create trigger job_reply_trade before insert on public.job_replies for each row execute function public.job_reply_trade();

-- ── Αναφορά και αποκλεισμός: μόνο για αίτημα που βλέπει. Ίδια με της 20261228000000 ──
create or replace function public.job_other(p_request uuid, p_reply uuid, out other uuid, out side text, out label text, out content jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.job_caller(); r public.job_requests; y record;
begin
  select * into r from public.job_requests x where x.id = p_request;
  if not found then return; end if;
  if r.user_id = me then
    select * into y from (select x.id, x.request_id, x.user_id, x.name, x.available, x.price, x.note from public.job_replies x
      union all select c.id, c.request_id, c.user_id, c.name, c.available, c.price, c.note from public.job_replies_cut c) x where x.id = p_reply and x.request_id = r.id;
    if not found then return; end if;
    other := y.user_id; side := 'tech'; label := y.name;
    content := jsonb_build_object('name', y.name, 'available', y.available, 'price', y.price, 'note', y.note);
  elsif (r.status = 'open' and r.expires_at > now() and public.job_trade_ok(r.trade) and not public.job_apart(r.user_id)) or public.job_relation(r.id) is not null
    or exists (select 1 from public.job_replies_cut c where c.request_id = r.id and c.user_id = me) then
    other := r.user_id; side := 'client'; label := concat_ws(', ', coalesce(nullif(left(r.jobs[1], 70), ''), r.trade), r.area);
    content := jsonb_build_object('trade', r.trade, 'jobs', r.jobs, 'text', r.details, 'area', r.area,
      'photos', (select count(*) from public.job_request_photos h where h.request_id = r.id));
  end if;
end $$;

-- ── Ειδοποίηση για νέο αίτημα: ίδια με της 20261228000000, και μόνο σε εγκεκριμένους ──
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
      where d.trades @> array[r.trade] and d.user_id <> r.user_id and public.job_trade_in(t.trades, r.trade)
        and not exists (select 1 from public.job_blocks b where (b.user_id = d.user_id and b.blocked = r.user_id) or (b.user_id = r.user_id and b.blocked = d.user_id))
      order by d.seen_at desc limit 300) x), '[]'::jsonb));
end $$;

-- ── Ίδια με της 20261224000000, και «tech»: είναι εγκεκριμένος τεχνικός; ──
create or replace function public.job_sync() returns jsonb
language sql stable set search_path = '' as $$
  with seen as (
    select r.*, public.job_relation(r.id) as rel from (
      select id, trade, jobs, details, area, place, floor, needed, hours, want, budget, offers, status, picked_reply, picked_at,
        created_at, updated_at, expires_at from public.job_requests) r
  ), pub as (
    select s.id, s.rel, s.created_at, jsonb_build_object('id', s.id, 'trade', s.trade, 'jobs', s.jobs, 'text', s.details, 'area', s.area,
      'place', s.place, 'floor', s.floor, 'when', s.needed, 'hours', s.hours, 'want', s.want, 'budget', s.budget, 'offers', s.offers,
      'status', s.status, 'expired', s.expires_at <= now(), 'picked', s.picked_reply, 'pickedAt', s.picked_at, 'at', s.created_at,
      'photos', (select coalesce(jsonb_agg(h.n order by h.n), '[]'::jsonb) from public.job_request_photos h where h.request_id = s.id)) as j
    from seen s
  )
  select jsonb_build_object(
    'member', public.job_member(),
    'tech', exists (select 1 from public.job_testers t where t.user_id = (select auth.uid()) and cardinality(t.trades) > 0),
    'mine', coalesce((select jsonb_agg(p.j || jsonb_build_object(
        'contact', (select jsonb_build_object('name', c.name, 'phone', c.phone, 'contact', c.contact) from public.job_request_contacts c where c.request_id = p.id),
        'replies', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'when', y.available, 'price', y.price, 'note', y.note, 'at', y.created_at)
          order by y.created_at, y.id) from public.job_replies y where y.request_id = p.id), '[]'::jsonb),
        'quote', (select jsonb_build_object('id', q.quote_id, 'total', q.total, 'lab', q.labor, 'rows', q.lines, 'version', q.version, 'status', q.status)
          from public.job_quotes q where q.request_id = p.id)) order by p.created_at desc)
      from pub p where p.rel = 'owner' and p.j ->> 'status' <> 'closed'), '[]'::jsonb),
    'near', coalesce((select jsonb_agg(p.j || jsonb_build_object(
        'rel', p.rel,
        'contact', (select jsonb_build_object('name', c.name, 'phone', c.phone, 'contact', c.contact) from public.job_request_contacts c where c.request_id = p.id),
        'reply', (select jsonb_build_object('id', y.id, 'name', y.name, 'when', y.available, 'price', y.price, 'note', y.note, 'at', y.created_at)
          from public.job_replies y where y.request_id = p.id),
        'quote', (select jsonb_build_object('id', q.quote_id, 'total', q.total, 'lab', q.labor, 'rows', q.lines, 'version', q.version, 'status', q.status)
          from public.job_quotes q where q.request_id = p.id)) order by p.created_at desc)
      from (select * from pub where rel is distinct from 'owner' order by (rel is null), created_at desc limit 200) p), '[]'::jsonb))
$$;

revoke all on function public.job_trade_in(text[], text) from public, anon, authenticated;
revoke all on function public.job_trade_ok(text) from public, anon, authenticated;
revoke all on function public.job_reply_trade() from public, anon, authenticated;
revoke all on function public.job_other(uuid, uuid) from public, anon, authenticated;
revoke all on function public.job_push_take(uuid, uuid) from public, anon, authenticated;
revoke all on function public.job_sync() from public, anon, authenticated;
grant execute on function public.job_push_take(uuid, uuid) to service_role;
grant execute on function public.job_sync() to authenticated;
grant execute on function public.job_trade_ok(text) to authenticated;      -- το χρειάζεται ο κανόνας του job_requests
