-- ergolav — Αιτήματα πελατών προς τεχνικούς (REQUESTS_ENABLED, src/play-request.js). Ξανατρέξιμο.
-- Τρέχει στο SQL Editor της Supabase: ΠΡΩΤΑ στο dev, μετά στο prod (docs/migrations.md). Μόνο ΠΡΟΣΘΕΤΕΙ πίνακες.
-- Test: supabase/tests/job-requests-rls.sql → «JOB REQUESTS RLS OK». Αναίρεση: supabase/rollback/20261223000000_job_requests.sql
--
-- Αρχές:
-- - Όνομα και τηλέφωνο του πελάτη είναι σε ΧΩΡΙΣΤΟ πίνακα (job_request_contacts). Τα διαβάζει ο ίδιος, και μόνο ο τεχνικός
--   που διάλεξε. Κανένας άλλος, με κανένα ερώτημα.
-- - Η εφαρμογή στους πίνακες μόνο ΔΙΑΒΑΖΕΙ. Κάθε αλλαγή περνά από συνάρτηση: ελέγχει ποιος καλεί, κλειδώνει τη γραμμή του
--   αιτήματος και γίνεται ολόκληρη ή καθόλου. Δύο ταυτόχρονες επιλογές: κερδίζει μία.
-- - Όσο είναι δοκιμή, γράφουν και διαβάζουν μόνο όσοι είναι στο job_testers. Τους βάζει ο διαχειριστής, από το SQL Editor.
-- - Κάθε πίνακας έχει user_id με «on delete cascade»: διαγραφή λογαριασμού = φεύγουν όλα τα δικά του.
-- - Το user_id άλλου ανθρώπου δεν διαβάζεται από την εφαρμογή (δικαιώματα ανά στήλη).
-- - Τα μηνύματα λάθους δεν περιέχουν ποτέ στοιχεία: ό,τι ελέγχεται, ελέγχεται πριν από την εγγραφή.

-- ── Ποιοι συμμετέχουν στη δοκιμή ──
create table if not exists public.job_testers (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ── Το αίτημα, όπως το βλέπει κάθε τεχνικός: ποτέ όνομα ή τηλέφωνο ──
create table if not exists public.job_requests (
  id           uuid primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,      -- ο πελάτης
  trade        text not null check (length(btrim(trade)) between 2 and 60),
  jobs         text[] not null default '{}' check (cardinality(jobs) <= 10 and array_position(jobs, null) is null and length(array_to_string(jobs, '')) <= 600),
  details      text not null default '' check (length(details) <= 600),
  area         text not null check (length(btrim(area)) between 1 and 80),
  place        text not null default '' check (length(place) <= 60),
  floor        text not null default '' check (length(floor) <= 20),
  needed       text not null default '' check (length(needed) <= 60),
  hours        text[] not null default '{}' check (cardinality(hours) <= 10 and array_position(hours, null) is null and length(array_to_string(hours, '')) <= 300),
  want         text[] not null default '{}' check (cardinality(want) <= 15 and array_position(want, null) is null and length(array_to_string(want, '')) <= 600),
  budget       text not null default '' check (length(budget) <= 60),
  offers       text not null default '' check (length(offers) <= 60),
  status       text not null default 'open' check (status in ('open', 'picked', 'won', 'closed')),
  picked_reply uuid,
  picked_at    timestamptz,
  quote_seq    integer not null default 0,                                       -- αρίθμηση προσφορών, συνεχίζει και με άλλον τεχνικό
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '14 days',
  constraint job_requests_picked check ((status in ('picked', 'won')) = (picked_reply is not null) and (picked_reply is null) = (picked_at is null))
);
create index if not exists job_requests_user on public.job_requests (user_id);
create index if not exists job_requests_open on public.job_requests (created_at desc) where status = 'open';

-- ── Τα στοιχεία επικοινωνίας ──
create table if not exists public.job_request_contacts (
  request_id uuid primary key references public.job_requests (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,         -- ο πελάτης
  name       text not null check (length(btrim(name)) between 1 and 80),
  phone      text not null check (length(phone) <= 30),
  contact    text not null default 'Τηλέφωνο' check (length(contact) <= 30)
);
-- Χωρίς στατιστικά: ούτε η εκτίμηση γραμμών της βάσης να μην προδίδει αν υπάρχει ένα τηλέφωνο ή όνομα.
alter table public.job_request_contacts alter column phone set statistics 0;
alter table public.job_request_contacts alter column name set statistics 0;
create index if not exists job_request_contacts_user on public.job_request_contacts (user_id);

-- ── Οι απαντήσεις: μία ανά τεχνικό και αίτημα ──
create table if not exists public.job_replies (
  id           uuid primary key default gen_random_uuid(),
  request_id   uuid not null references public.job_requests (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,       -- ο τεχνικός
  name         text not null check (length(btrim(name)) between 1 and 80),
  available    text not null check (length(btrim(available)) between 1 and 60),
  price        text not null default '' check (length(price) <= 12),
  note         text not null default '' check (length(note) <= 200),
  created_at   timestamptz not null default now(),
  unique (request_id, user_id)
);
create index if not exists job_replies_user on public.job_replies (user_id, created_at);

-- ── Η προσφορά του τεχνικού που διαλέχτηκε. Ποσά σε λεπτά του ευρώ ──
create table if not exists public.job_quotes (
  request_id uuid primary key references public.job_requests (id) on delete cascade,
  reply_id   uuid not null,      -- χωρίς foreign key: το job_reply_gone σβήνει την προσφορά, με το ίδιο κλείδωμα (όχι deadlock)
  user_id    uuid not null references auth.users (id) on delete cascade,         -- ο τεχνικός
  quote_id   text not null check (length(quote_id) between 1 and 64),
  total      bigint not null check (total between 1 and 1000000000),
  labor      bigint not null check (labor between 0 and 1000000000),
  lines      jsonb not null check (jsonb_typeof(lines) = 'array' and pg_column_size(lines) <= 60000),
  version    integer not null,
  status     text not null default 'sent' check (status in ('sent', 'won')),
  sent_at    timestamptz not null default now(),
  won_at     timestamptz,
  constraint job_quotes_won check ((status = 'won') = (won_at is not null))
);
create index if not exists job_quotes_user on public.job_quotes (user_id);

-- ── Ποιος είμαι ──
create or replace function public.job_member() returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.job_testers t where t.user_id = (select auth.uid()))
$$;

-- Η σχέση ΤΟΥ ΙΔΙΟΥ που ρωτά με ένα αίτημα: 'owner', 'picked', 'replied' ή null. Δεν λέει τίποτα για κανέναν άλλον.
-- SECURITY DEFINER: οι κανόνες των πινάκων ρωτούν ο ένας τον άλλον και αλλιώς θα έμπαιναν σε κύκλο.
create or replace function public.job_relation(p_request uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when r.user_id = auth.uid() then 'owner'
              when y.id is null then null
              when y.id = r.picked_reply then 'picked'
              else 'replied' end
  from public.job_requests r
  left join public.job_replies y on y.request_id = r.id and y.user_id = auth.uid()
  where r.id = p_request and auth.uid() is not null
$$;

-- ── Δικαιώματα: μόνο ανάγνωση, χωρίς τις στήλες που λένε ποιος λογαριασμός είναι ο άλλος ──
alter table public.job_testers enable row level security;
alter table public.job_requests enable row level security;
alter table public.job_request_contacts enable row level security;
alter table public.job_replies enable row level security;
alter table public.job_quotes enable row level security;
revoke all on public.job_testers, public.job_requests, public.job_request_contacts, public.job_replies, public.job_quotes
  from public, anon, authenticated, service_role;
grant select on public.job_testers to authenticated;
grant select (id, trade, jobs, details, area, place, floor, needed, hours, want, budget, offers, status, picked_reply, picked_at,
  created_at, updated_at, expires_at) on public.job_requests to authenticated;
grant select (request_id, name, phone, contact) on public.job_request_contacts to authenticated;
grant select (id, request_id, name, available, price, note, created_at) on public.job_replies to authenticated;
grant select (request_id, reply_id, quote_id, total, labor, lines, version, status, sent_at, won_at) on public.job_quotes to authenticated;
grant select, delete on public.job_testers, public.job_requests, public.job_request_contacts, public.job_replies, public.job_quotes
  to service_role;      -- delete-account

drop policy if exists "job_testers: read own" on public.job_testers;
create policy "job_testers: read own" on public.job_testers for select to authenticated
  using (user_id = (select auth.uid()));

-- Ανοιχτό: όλοι οι συμμετέχοντες. Μετά: ο πελάτης και όσοι έχουν απαντήσει.
drop policy if exists "job_requests: read" on public.job_requests;
create policy "job_requests: read" on public.job_requests for select to authenticated
  using ((select public.job_member()) and ((status = 'open' and expires_at > now()) or public.job_relation(id) is not null));

drop policy if exists "job_request_contacts: read" on public.job_request_contacts;
create policy "job_request_contacts: read" on public.job_request_contacts for select to authenticated
  using ((select public.job_member()) and public.job_relation(request_id) in ('owner', 'picked'));

drop policy if exists "job_replies: read" on public.job_replies;
create policy "job_replies: read" on public.job_replies for select to authenticated
  using ((select public.job_member()) and (user_id = (select auth.uid()) or public.job_relation(request_id) = 'owner'));

drop policy if exists "job_quotes: read" on public.job_quotes;
create policy "job_quotes: read" on public.job_quotes for select to authenticated
  using ((select public.job_member()) and public.job_relation(request_id) in ('owner', 'picked'));

-- ── Αλλαγές: μόνο από εδώ ──
-- Ο λογαριασμός που καλεί, αν συμμετέχει. Αλλιώς σταματά.
create or replace function public.job_caller() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from public.job_testers t where t.user_id = me) then
    raise exception 'job_not_member' using errcode = '42501';
  end if;
  return me;
end $$;

-- Λίστα κειμένων από το JSON. Ό,τι δεν είναι λίστα κειμένων απορρίπτεται.
create or replace function public.job_texts(p jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{}'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 15
     or exists (select 1 from jsonb_array_elements(p) e where jsonb_typeof(e) <> 'string') then
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  return array(select x from jsonb_array_elements_text(p) with ordinality as t(x, n) order by n);
end $$;

-- Νέο αίτημα ΜΑΖΙ με τα στοιχεία, σε μία συναλλαγή. Το p_id το φτιάχνει η συσκευή: διπλό πάτημα = ένα αίτημα.
create or replace function public.job_create(p_id uuid, p_request jsonb, p_name text, p_phone text, p_contact text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); r jsonb := p_request; owner uuid; v_status text; v_name text := btrim(coalesce(p_name, ''));
  v_phone text := btrim(coalesce(p_phone, '')); v_contact text := btrim(coalesce(p_contact, 'Τηλέφωνο'));
  v_jobs text[]; v_hours text[]; v_want text[];
begin
  if p_id is null or r is null or jsonb_typeof(r) <> 'object' then raise exception 'job_invalid' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ergolav-job:' || me::text, 0));      -- τα όρια μετριούνται ένα ένα
  select q.user_id, q.status into owner, v_status from public.job_requests q where q.id = p_id;
  if found then
    if owner = me and v_status = 'closed' then raise exception 'job_not_open' using errcode = 'P0001'; end if;
    if owner = me then return p_id; end if;
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  v_jobs := public.job_texts(r -> 'jobs'); v_hours := public.job_texts(r -> 'hours'); v_want := public.job_texts(r -> 'want');
  if length(v_name) not between 1 and 80 or length(v_phone) > 30 or length(regexp_replace(v_phone, '\D', '', 'g')) < 10
     or length(v_contact) not between 1 and 30
     or length(btrim(coalesce(r ->> 'trade', ''))) not between 2 and 60 or length(btrim(coalesce(r ->> 'area', ''))) not between 1 and 80
     or length(coalesce(r ->> 'text', '')) > 600 or length(coalesce(r ->> 'place', '')) > 60 or length(coalesce(r ->> 'floor', '')) > 20
     or length(coalesce(r ->> 'when', '')) > 60 or length(coalesce(r ->> 'budget', '')) > 60 or length(coalesce(r ->> 'offers', '')) > 60
     or cardinality(v_jobs) > 10 or length(array_to_string(v_jobs, '')) > 600
     or cardinality(v_hours) > 10 or length(array_to_string(v_hours, '')) > 300 or length(array_to_string(v_want, '')) > 600 then
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  if (select count(*) from public.job_requests q where q.user_id = me and q.status = 'open' and q.expires_at > now()) >= 3 then
    raise exception 'job_limit_open' using errcode = 'P0001';
  end if;
  if (select count(*) from public.job_requests q where q.user_id = me
      and q.created_at >= date_trunc('day', now() at time zone 'Europe/Athens') at time zone 'Europe/Athens') >= 10 then
    raise exception 'job_limit_day' using errcode = 'P0001';      -- όχι ατελείωτο «φτιάξε και κλείσε»
  end if;
  insert into public.job_requests (id, user_id, trade, jobs, details, area, place, floor, needed, hours, want, budget, offers)
  values (p_id, me, btrim(r ->> 'trade'), v_jobs, btrim(coalesce(r ->> 'text', '')), btrim(r ->> 'area'), coalesce(r ->> 'place', ''),
    btrim(coalesce(r ->> 'floor', '')), coalesce(r ->> 'when', ''), v_hours, v_want, coalesce(r ->> 'budget', ''), coalesce(r ->> 'offers', ''))
  on conflict (id) do nothing;
  if not found then raise exception 'job_invalid' using errcode = '22023'; end if;      -- το ίδιο id από άλλον, την ίδια στιγμή
  insert into public.job_request_contacts (request_id, user_id, name, phone, contact) values (p_id, me, v_name, v_phone, v_contact);
  return p_id;
end $$;

-- Απάντηση τεχνικού. Ίδια απάντηση ξανά (κόπηκε το δίκτυο): καμία δεύτερη. Άλλη απάντηση στο ίδιο αίτημα: όχι.
create or replace function public.job_reply(p_request uuid, p_name text, p_available text, p_price text, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); r public.job_requests; y public.job_replies; v_id uuid;
  v_name text := btrim(coalesce(p_name, '')); v_when text := btrim(coalesce(p_available, ''));
  v_price text := btrim(coalesce(p_price, '')); v_note text := btrim(coalesce(p_note, ''));
begin
  if length(v_name) not between 1 and 80 or length(v_when) not between 1 and 60 or length(v_price) > 12 or length(v_note) > 200 then
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ergolav-job:' || me::text, 0));
  select * into r from public.job_requests q where q.id = p_request for update;
  if not found then raise exception 'job_not_open' using errcode = 'P0001'; end if;
  if r.user_id = me then raise exception 'job_own' using errcode = '42501'; end if;
  select * into y from public.job_replies z where z.request_id = p_request and z.user_id = me;
  if found then
    if (y.name, y.available, y.price, y.note) = (v_name, v_when, v_price, v_note) then return y.id; end if;
    raise exception 'job_already_replied' using errcode = 'P0001';
  end if;
  if r.status <> 'open' or r.expires_at <= now() then raise exception 'job_not_open' using errcode = 'P0001'; end if;
  if (select count(*) from public.job_replies z where z.user_id = me
      and z.created_at >= date_trunc('day', now() at time zone 'Europe/Athens') at time zone 'Europe/Athens') >= 30 then
    raise exception 'job_limit_day' using errcode = 'P0001';
  end if;
  insert into public.job_replies (request_id, user_id, name, available, price, note)
  values (p_request, me, v_name, v_when, v_price, v_note) returning id into v_id;
  return v_id;
end $$;

-- Ο πελάτης διαλέγει έναν τεχνικό. Το for update αφήνει μία επιλογή να περάσει.
create or replace function public.job_pick(p_request uuid, p_reply uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); r public.job_requests;
begin
  select * into r from public.job_requests q where q.id = p_request and q.user_id = me for update;
  if not found then raise exception 'job_not_yours' using errcode = '42501'; end if;
  if r.status in ('picked', 'won') and r.picked_reply = p_reply then return; end if;      -- διπλό πάτημα
  if r.status in ('picked', 'won') then raise exception 'job_taken' using errcode = 'P0001'; end if;
  if r.status <> 'open' or r.expires_at <= now() then raise exception 'job_not_open' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.job_replies z where z.id = p_reply and z.request_id = p_request) then
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  update public.job_requests set status = 'picked', picked_reply = p_reply, picked_at = now(), updated_at = now() where id = p_request;
end $$;

-- Η προσφορά του τεχνικού που διαλέχτηκε. Μέχρι την αποδοχή μπορεί να τη διορθώσει (νέα version)· μετά ποτέ.
create or replace function public.job_send_quote(p_request uuid, p_quote_id text, p_total bigint, p_labor bigint, p_lines jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); r public.job_requests; y uuid; q public.job_quotes; v_lines jsonb; v integer;
begin
  select * into r from public.job_requests x where x.id = p_request for update;
  select z.id into y from public.job_replies z where z.request_id = p_request and z.user_id = me and z.id = r.picked_reply;
  if y is null then raise exception 'job_not_yours' using errcode = '42501'; end if;
  if p_quote_id is null or length(p_quote_id) not between 1 and 64 or p_total is null or p_total not between 1 and 1000000000
     or p_labor is null or p_labor not between 0 and 1000000000 or p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 100 or pg_column_size(p_lines) > 60000 or exists (select 1 from jsonb_array_elements(p_lines) e
      where jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'name') is distinct from 'string' or length(e ->> 'name') > 200
        or jsonb_typeof(e -> 'mat') is distinct from 'number') then
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) e where (e ->> 'mat')::numeric not between 0 and 1000000000) then
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  -- Μόνο όνομα και ποσό: ό,τι άλλο στείλει η συσκευή δεν αποθηκεύεται.
  select coalesce(jsonb_agg(jsonb_build_object('name', e ->> 'name', 'mat', round((e ->> 'mat')::numeric)) order by n), '[]'::jsonb)
    into v_lines from jsonb_array_elements(p_lines) with ordinality as t(e, n);
  select * into q from public.job_quotes x where x.request_id = p_request;
  if found and q.quote_id = p_quote_id and q.total = p_total and q.labor = p_labor and q.lines = v_lines then return q.version; end if;
  if r.status <> 'picked' then raise exception 'job_quote_locked' using errcode = 'P0001'; end if;
  update public.job_requests set quote_seq = quote_seq + 1, updated_at = now() where id = p_request returning quote_seq into v;
  insert into public.job_quotes (request_id, reply_id, user_id, quote_id, total, labor, lines, version)
  values (p_request, y, me, p_quote_id, p_total, p_labor, v_lines, v)
  on conflict (request_id) do update set reply_id = excluded.reply_id, user_id = excluded.user_id, quote_id = excluded.quote_id,
    total = excluded.total, labor = excluded.labor, lines = excluded.lines, version = excluded.version, sent_at = now();
  return v;
end $$;

-- Ο πελάτης αποδέχεται ΑΥΤΗ που είδε (p_version). Αν ο τεχνικός την άλλαξε στο μεταξύ, πρέπει να τη δει ξανά.
create or replace function public.job_accept(p_request uuid, p_version integer) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); r public.job_requests; q public.job_quotes;
begin
  select * into r from public.job_requests x where x.id = p_request and x.user_id = me for update;
  if not found then raise exception 'job_not_yours' using errcode = '42501'; end if;
  if r.status not in ('picked', 'won') then raise exception 'job_not_open' using errcode = 'P0001'; end if;
  select * into q from public.job_quotes x where x.request_id = p_request;
  if not found or p_version is null or q.version <> p_version then raise exception 'job_quote_changed' using errcode = 'P0001'; end if;
  if r.status = 'won' then return; end if;                                                -- διπλό πάτημα
  update public.job_quotes set status = 'won', won_at = now() where request_id = p_request;
  update public.job_requests set status = 'won', updated_at = now() where id = p_request;
end $$;

-- «Νέο αίτημα»: ο πελάτης κλείνει το παλιό. Τα στοιχεία επικοινωνίας σβήνονται αμέσως. Μετά την αποδοχή μένει όπως είναι.
create or replace function public.job_close(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); r public.job_requests;
begin
  select * into r from public.job_requests x where x.id = p_request and x.user_id = me for update;
  if not found or r.status in ('closed', 'won') then return; end if;
  delete from public.job_quotes where request_id = p_request;
  delete from public.job_request_contacts where request_id = p_request;
  update public.job_requests set status = 'closed', picked_reply = null, picked_at = null, updated_at = now() where id = p_request;
end $$;

-- Έφυγε ο τεχνικός που είχε διαλεχτεί (διαγραφή λογαριασμού): το αίτημα ξανανοίγει, με τουλάχιστον 7 μέρες μπροστά του.
-- Αν η δουλειά είχε κλείσει, μένει κλειστή και τα στοιχεία επικοινωνίας σβήνονται αμέσως.
-- Πρώτα κλειδώνει το αίτημα, ακόμα κι αν δεν τον είχαν διαλέξει: επιλογή την ίδια στιγμή περιμένει και μετά βλέπει ότι έφυγε.
create or replace function public.job_reply_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.job_requests;
begin
  select * into r from public.job_requests x where x.id = old.request_id for update;
  if not found or r.picked_reply is distinct from old.id then return null; end if;
  delete from public.job_quotes where request_id = r.id;
  if r.status = 'won' then delete from public.job_request_contacts where request_id = r.id; end if;
  update public.job_requests set status = case r.status when 'won' then 'closed' else 'open' end, picked_reply = null, picked_at = null,
    updated_at = now(), expires_at = greatest(r.expires_at, now() + interval '7 days') where id = r.id;
  return null;
end $$;
drop trigger if exists job_reply_gone on public.job_replies;
create trigger job_reply_gone after delete on public.job_replies for each row execute function public.job_reply_gone();

-- ── Μία κλήση για την οθόνη: τα δικά μου αιτήματα και οι δουλειές για μένα ──
-- SECURITY INVOKER: βλέπει ό,τι αφήνουν οι κανόνες των πινάκων και τίποτα παραπάνω.
create or replace function public.job_sync() returns jsonb
language sql stable set search_path = '' as $$
  with seen as (
    select r.*, public.job_relation(r.id) as rel from (
      select id, trade, jobs, details, area, place, floor, needed, hours, want, budget, offers, status, picked_reply, picked_at,
        created_at, updated_at, expires_at from public.job_requests) r
  ), pub as (
    select s.id, s.rel, s.created_at, jsonb_build_object('id', s.id, 'trade', s.trade, 'jobs', s.jobs, 'text', s.details, 'area', s.area,
      'place', s.place, 'floor', s.floor, 'when', s.needed, 'hours', s.hours, 'want', s.want, 'budget', s.budget, 'offers', s.offers,
      'status', s.status, 'expired', s.expires_at <= now(), 'picked', s.picked_reply, 'pickedAt', s.picked_at, 'at', s.created_at) as j
    from seen s
  )
  select jsonb_build_object(
    'member', public.job_member(),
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

-- ── Καθάρισμα κάθε μέρα ──
-- Έληξε χωρίς επιλογή: τα στοιχεία επικοινωνίας φεύγουν αμέσως. Κλειστά και ληγμένα: φεύγουν ολόκληρα σε 30 μέρες.
-- Όσα έφτασαν σε επιλογή ή αποδοχή: σε 90 μέρες από την τελευταία αλλαγή.
create or replace function public.purge_job_requests() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.job_request_contacts c using public.job_requests r
    where r.id = c.request_id and r.status = 'open' and r.expires_at < now();
  delete from public.job_requests where (status = 'open' and expires_at < now() - interval '30 days')
    or (status = 'closed' and updated_at < now() - interval '30 days')
    or (status in ('picked', 'won') and updated_at < now() - interval '90 days');
  get diagnostics n = row_count;
  return n;
end $$;

-- ── Ποιος εκτελεί τι: τίποτα στον anon ──
revoke all on function public.job_member() from public, anon, authenticated;
revoke all on function public.job_relation(uuid) from public, anon, authenticated;
revoke all on function public.job_caller() from public, anon, authenticated;
revoke all on function public.job_texts(jsonb) from public, anon, authenticated;
revoke all on function public.job_create(uuid, jsonb, text, text, text) from public, anon, authenticated;
revoke all on function public.job_reply(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.job_pick(uuid, uuid) from public, anon, authenticated;
revoke all on function public.job_send_quote(uuid, text, bigint, bigint, jsonb) from public, anon, authenticated;
revoke all on function public.job_accept(uuid, integer) from public, anon, authenticated;
revoke all on function public.job_close(uuid) from public, anon, authenticated;
revoke all on function public.job_reply_gone() from public, anon, authenticated;
revoke all on function public.job_sync() from public, anon, authenticated;
revoke all on function public.purge_job_requests() from public, anon, authenticated;
grant execute on function public.job_member() to authenticated;
grant execute on function public.job_relation(uuid) to authenticated;
grant execute on function public.job_create(uuid, jsonb, text, text, text) to authenticated;
grant execute on function public.job_reply(uuid, text, text, text, text) to authenticated;
grant execute on function public.job_pick(uuid, uuid) to authenticated;
grant execute on function public.job_send_quote(uuid, text, bigint, bigint, jsonb) to authenticated;
grant execute on function public.job_accept(uuid, integer) to authenticated;
grant execute on function public.job_close(uuid) to authenticated;
grant execute on function public.job_sync() to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ergolav-purge-job-requests';
    perform cron.schedule('ergolav-purge-job-requests', '47 3 * * *', 'select public.purge_job_requests()');
  else
    raise notice 'pg_cron δεν είναι ενεργό: καθάρισμα χειροκίνητα (purge_job_requests)';
  end if;
end $$;
