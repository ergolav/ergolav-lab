-- ergolav — Ειδοποιήσεις στο κινητό για νέα αιτήματα (REQUEST_PUSH_ENABLED, src/push.js). Ξανατρέξιμο.
-- Τρέχει στο SQL Editor ΜΕΤΑ την 20261224000000_job_photos: ΠΡΩΤΑ στο dev, μετά στο prod (docs/migrations.md).
-- Μόνο ΠΡΟΣΘΕΤΕΙ δύο πίνακες και πέντε συναρτήσεις. Δεν αλλάζει κανέναν πίνακα, καμία συνάρτηση και κανένα αίτημα.
-- Test: supabase/tests/job-push-rls.sql → «JOB PUSH RLS OK». Αναίρεση: supabase/rollback/20261225000000_job_push.sql
--
-- Αρχές:
-- - Μία γραμμή ανά ΣΥΣΚΕΥΗ που είπε «ναι»: η διεύθυνση που της έδωσε ο browser και οι ειδικότητες που τη νοιάζουν. Κλείνει τον
--   διακόπτη ή αποσυνδέεται: η γραμμή σβήνεται.
-- - Η διεύθυνση είναι μυστικό: όποιος την ξέρει μπορεί να ενοχλεί τη συσκευή. Δεν τη διαβάζει κανείς από την εφαρμογή, ούτε ο ίδιος.
-- - Δεκτές μόνο οι διευθύνσεις των γνωστών υπηρεσιών (Google, Mozilla, Apple, Microsoft): ο server στέλνει ΜΟΝΟ εκεί.
-- - Στέλνει η Edge Function job-push, μία φορά για κάθε αίτημα: μόνο για αίτημα του ίδιου που καλεί, και μόνο σε όσους έχουν την
--   ειδικότητα. Παίρνει ειδικότητα, δουλειά, περιοχή και πότε. ΠΟΤΕ όνομα, τηλέφωνο ή το κείμενο του πελάτη.
-- - Συμμετέχουν μόνο όσοι είναι στο job_testers, όπως και στα αιτήματα.

-- Όλοι οι έλεγχοι μιας συσκευής, σε ένα σημείο (πίνακας και job_push_on). Τα ^ $ και το «/» αμέσως μετά το όνομα δεν αφήνουν
-- «https://fcm.googleapis.com@αλλού» ή «https://fcm.googleapis.com.αλλού».
create or replace function public.job_push_ok(p_endpoint text, p_p256dh text, p_auth text, p_trades text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(length(p_endpoint) <= 1000
    and p_endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[A-Za-z0-9/_.:=?&%~+-]+$'
    and p_p256dh ~ '^B[A-Za-z0-9_-]{86}$' and p_auth ~ '^[A-Za-z0-9_-]{22}$'
    and cardinality(p_trades) between 1 and 12 and array_position(p_trades, null) is null and array_position(p_trades, '') is null
    and length(array_to_string(p_trades, '')) <= 400, false)
$$;

create table if not exists public.job_push_devices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,         -- ο τεχνικός
  endpoint   text not null unique,
  p256dh     text not null,                                                      -- τα κλειδιά της συσκευής: το μήνυμα φεύγει
  auth       text not null,                                                      -- κρυπτογραφημένο, το διαβάζει μόνο αυτή
  trades     text[] not null,                                                    -- όπως στα αιτήματα, π.χ. {Ηλεκτρολόγος}
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now(),                                 -- τελευταίο άνοιγμα της εφαρμογής
  constraint job_push_devices_ok check (public.job_push_ok(endpoint, p256dh, auth, trades))
);
create index if not exists job_push_devices_user on public.job_push_devices (user_id);
create index if not exists job_push_devices_trades on public.job_push_devices using gin (trades);

-- Ποιο αίτημα έφυγε: για να μη χτυπήσει δεύτερη φορά. Σβήνεται μαζί με το αίτημα.
create table if not exists public.job_push_log (
  request_id uuid primary key references public.job_requests (id) on delete cascade,
  tries      smallint not null default 1,
  taken_at   timestamptz not null default now(),
  done_at    timestamptz
);

alter table public.job_push_devices enable row level security;
alter table public.job_push_log enable row level security;
revoke all on public.job_push_devices, public.job_push_log from public, anon, authenticated, service_role;
grant select, delete on public.job_push_devices to service_role;      -- delete-account
comment on table public.job_push_devices is 'RLS χωρίς policies σκόπιμα: μόνο service_role';
comment on table public.job_push_log is 'RLS χωρίς policies σκόπιμα: μόνο service_role';

-- Άνοιξε τον διακόπτη, ή άνοιξε την εφαρμογή με τον διακόπτη ανοιχτό. Ίδια συσκευή ξανά: μία γραμμή, με τα τωρινά στοιχεία.
-- Η συσκευή περνά σε άλλον λογαριασμό μόνο αν ξέρει και το κλειδί της (auth), δηλαδή είναι πράγματι αυτή.
create or replace function public.job_push_on(p_endpoint text, p_p256dh text, p_auth text, p_trades text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); v_trades text[] := array(select distinct btrim(t) from unnest(p_trades) t);
begin
  if public.job_push_ok(p_endpoint, p_p256dh, p_auth, v_trades) is not true then raise exception 'job_invalid' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ergolav-push:' || me::text, 0));
  insert into public.job_push_devices as d (user_id, endpoint, p256dh, auth, trades) values (me, p_endpoint, p_p256dh, p_auth, v_trades)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, trades = excluded.trades, seen_at = now()
    where d.user_id = excluded.user_id or d.auth = excluded.auth;
  if not found then raise exception 'job_invalid' using errcode = '22023'; end if;
  -- Έως 10 συσκευές: μένουν όσες άνοιξαν πιο πρόσφατα.
  delete from public.job_push_devices d where d.user_id = me and d.endpoint <> p_endpoint
    and d.id not in (select x.id from public.job_push_devices x where x.user_id = me and x.endpoint <> p_endpoint order by x.seen_at desc, x.id limit 9);
end $$;

-- Έκλεισε τον διακόπτη ή αποσυνδέθηκε: φεύγει αυτή η συσκευή. null = όλες οι δικές του. Δουλεύει και αφού βγει από τη δοκιμή.
create or replace function public.job_push_off(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.job_push_devices d where d.user_id = (select auth.uid()) and (p_endpoint is null or d.endpoint = p_endpoint)
$$;

-- ── Μόνο για την Edge Function job-push ──
-- Σε ποιες συσκευές να πάει ένα νέο αίτημα. null = τίποτα να σταλεί: δεν είναι δικό του, δεν είναι πια ανοιχτό, είναι παλιό ή έφυγε ήδη.
-- Αν κόπηκε στη μέση (χωρίς job_push_done), ξαναδίνεται μετά από 1 λεπτό, έως 3 φορές.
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

-- Τελείωσε. p_gone: συσκευές που η υπηρεσία τους είπε ότι δεν υπάρχουν πια (έσβησαν την εφαρμογή, πήραν πίσω την άδεια).
create or replace function public.job_push_done(p_request uuid, p_gone uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.job_push_log set done_at = now() where request_id = p_request;
  delete from public.job_push_devices where id = any(p_gone);
end $$;

revoke all on function public.job_push_ok(text, text, text, text[]) from public, anon, authenticated;
revoke all on function public.job_push_on(text, text, text, text[]) from public, anon, authenticated;
revoke all on function public.job_push_off(text) from public, anon, authenticated;
revoke all on function public.job_push_take(uuid, uuid) from public, anon, authenticated;
revoke all on function public.job_push_done(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.job_push_on(text, text, text, text[]) to authenticated;
grant execute on function public.job_push_off(text) to authenticated;
grant execute on function public.job_push_take(uuid, uuid) to service_role;
grant execute on function public.job_push_done(uuid, uuid[]) to service_role;
