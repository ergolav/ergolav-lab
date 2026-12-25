-- ergolav — Προσωπικές ειδοποιήσεις: απάντηση, επιλογή, προσφορά (REQUEST_UPDATES_ENABLED, src/push.js). Ξανατρέξιμο.
-- Τρέχει στο SQL Editor ΜΕΤΑ την 20261225000000_job_push: ΠΡΩΤΑ στο dev, μετά στο prod (docs/migrations.md).
-- Μόνο ΠΡΟΣΘΕΤΕΙ: μία στήλη στις συσκευές, έναν πίνακα και τρεις συναρτήσεις. Δεν αλλάζει καμία υπάρχουσα συνάρτηση και κανένα αίτημα.
-- Test: supabase/tests/job-notes-rls.sql → «JOB NOTES RLS OK». Αναίρεση: supabase/rollback/20261226000000_job_notes.sql
--
-- Τρεις ειδοποιήσεις, η καθεμία σε ΕΝΑΝ άνθρωπο:
--   reply   απάντησε ένας τεχνικός                → ο πελάτης, για κάθε απάντηση
--   pick    ο πελάτης διάλεξε τεχνικό             → μόνο αυτός ο τεχνικός
--   quote   ο τεχνικός έστειλε ή άλλαξε προσφορά  → ο πελάτης
-- Αρχές, όπως στην 20261225000000:
-- - Ποιος ειδοποιείται το βρίσκει η βάση. Όποιος καλεί λέει μόνο ποια απάντηση ή ποιο αίτημα, και πρέπει να το έκανε ο ίδιος.
-- - Στο μήνυμα: ειδικότητα, δουλειά, περιοχή, πότε. ΠΟΤΕ όνομα, τηλέφωνο, ποσό ή κείμενο, ούτε του πελάτη ούτε του τεχνικού.
-- - Μία φορά το καθένα, και μόνο όσο έχει νόημα: όχι απάντηση αφού διάλεξε, όχι «σε διάλεξε» αφού έφυγε η προσφορά.

-- Θέλει αυτή η συσκευή τις προσωπικές; Χωριστά από τα νέα αιτήματα (trades): κλείνει το ένα, μένει το άλλο.
-- Όχι, μέχρι να το ζητήσει η νέα έκδοση της εφαρμογής: μια παλιά θα τις έδειχνε σαν «Νέο αίτημα».
alter table public.job_push_devices add column if not exists mine boolean not null default false;

-- Ποια έφυγε: για να μη χτυπήσει δεύτερη φορά. Σβήνεται μαζί με το αίτημα.
create table if not exists public.job_notes (
  id         uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.job_requests (id) on delete cascade,
  kind       text not null check (kind in ('reply', 'pick', 'quote')),
  key        text not null,                                                      -- ποια απάντηση, ή ποια έκδοση της προσφοράς
  tries      smallint not null default 1,
  taken_at   timestamptz not null default now(),
  done_at    timestamptz,
  unique (request_id, kind, key)
);
alter table public.job_notes enable row level security;
revoke all on public.job_notes from public, anon, authenticated, service_role;
comment on table public.job_notes is 'RLS χωρίς policies σκόπιμα: μόνο service_role';

-- Όπως το job_push_on (ίδιοι έλεγχοι, ίδιο όριο συσκευών), και με τις προσωπικές. Πελάτης χωρίς ειδικότητα: γράφεται «-», που δεν
-- ταιριάζει ποτέ με αίτημα (η ειδικότητα έχει πάνω από ένα γράμμα). Χωρίς ειδικότητα και χωρίς προσωπικές δεν υπάρχει τίποτα να γραφτεί.
create or replace function public.job_note_on(p_endpoint text, p_p256dh text, p_auth text, p_trades text[], p_mine boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.job_push_on(p_endpoint, p_p256dh, p_auth, case when p_mine and coalesce(cardinality(p_trades), 0) = 0 then '{-}' else p_trades end);
  update public.job_push_devices d set mine = coalesce(p_mine, false) where d.endpoint = p_endpoint;
end $$;

-- ── Μόνο για την Edge Function job-push ──
-- Σε ποιες συσκευές να πάει. p_id: η απάντηση (reply) ή το αίτημα (pick, quote). null = τίποτα να σταλεί: δεν το έκανε αυτός, δεν ισχύει
-- πια, είναι παλιό ή έφυγε ήδη. Αν κόπηκε στη μέση (χωρίς job_note_done), ξαναδίνεται μετά από 1 λεπτό, έως 3 φορές.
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

-- Τελείωσε. p_gone: συσκευές που η υπηρεσία τους είπε ότι δεν υπάρχουν πια (έσβησαν την εφαρμογή, πήραν πίσω την άδεια).
create or replace function public.job_note_done(p_note uuid, p_gone uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.job_notes set done_at = now() where id = p_note;
  delete from public.job_push_devices where id = any(p_gone);
end $$;

-- Και από το service_role: κάποια projects της Supabase το δίνουν μόνα τους σε ό,τι φτιάχνεται. Παρακάτω παίρνει μόνο ό,τι χρειάζεται.
revoke all on function public.job_note_on(text, text, text, text[], boolean) from public, anon, authenticated, service_role;
revoke all on function public.job_note_take(uuid, text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.job_note_done(uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.job_note_on(text, text, text, text[], boolean) to authenticated;
grant execute on function public.job_note_take(uuid, text, uuid) to service_role;
grant execute on function public.job_note_done(uuid, uuid[]) to service_role;
