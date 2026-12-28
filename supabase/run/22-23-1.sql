-- ergolav, επικόλληση 1 από 2: οι migrations 22 και 23 μαζί. Πρώτα στο ergolav-dev, μετά στο ergolav. Ξανατρέξιμο.
-- Στο τέλος πρέπει να δεις: ΜΠΗΚΑΝ 22 ΚΑΙ 23

-- ergolav — Αναφορά και αποκλεισμός χρήστη στα αιτήματα (REQUEST_SAFETY_ENABLED, src/play-safety.js). Ξανατρέξιμο.
-- Τρέχει στο SQL Editor ΜΕΤΑ την 20261227000000_job_note_won: ΠΡΩΤΑ στο dev, μετά στο prod (docs/migrations.md).
-- Προσθέτει τρεις πίνακες και εννιά συναρτήσεις. Αλλάζει τρία πράγματα που υπήρχαν, μόνο με μία συνθήκη παραπάνω («όχι αν τους χωρίζει
-- αποκλεισμός»): ποιος διαβάζει ένα ΑΝΟΙΧΤΟ αίτημα και τις φωτογραφίες του, και σε ποιες συσκευές πάει η ειδοποίησή του.
-- Test: supabase/tests/job-safety-rls.sql → «JOB SAFETY RLS OK». Αναίρεση: supabase/rollback/20261228000000_job_safety.sql
--
-- Αρχές:
-- - Αποκλεισμός: ισχύει και προς τις δύο μεριές. Δεν βλέπουν πια ο ένας νέα αιτήματα του άλλου, και δεν απαντούν. Όποιος αποκλείστηκε δεν
--   ειδοποιείται (μπορεί όμως να το καταλάβει: το αίτημα λείπει). Ό,τι ήταν στη μέση σταματά: η απάντηση σβήνεται, και αν είχε διαλεχτεί, το αίτημα ξανανοίγει (job_reply_gone). Δουλειά που
--   έχει ήδη κλείσει (won) μένει και στους δύο: είναι το αρχείο της συμφωνίας τους.
-- - Κανείς δεν μαθαίνει τον λογαριασμό του άλλου: η εφαρμογή δίνει το αίτημα και την απάντηση, και η βάση βρίσκει ποιος είναι.
-- - Αναφορά κάνει μόνο όποιος πράγματι είδε το αίτημα ή πήρε την απάντηση. Τη διαβάζει μόνο ο διαχειριστής, από το SQL Editor
--   (docs/moderation.md). Κρατά αντίγραφο του κειμένου που αναφέρθηκε, γιατί το αίτημα μπορεί να σβηστεί. Ποτέ όνομα πελάτη ή τηλέφωνο.
-- - Η απάντηση που σβήνει ένας αποκλεισμός κρατιέται στο job_replies_cut, όσο υπάρχει το αίτημα: αλλιώς κάποιος θα έγραφε κάτι προσβλητικό,
--   θα απέκλειε τον άλλον και δεν θα έμενε τίποτα να αναφερθεί. Και δεν ξαναπαντά στο ίδιο αίτημα: αλλιώς με αποκλεισμό και άρση θα έστελνε
--   όσες ειδοποιήσεις ήθελε.
-- - Οι αναφορές σβήνονται σε 180 μέρες, ή μαζί με τον λογαριασμό που αφορούν.

create table if not exists public.job_blocks (
  id         uuid primary key default gen_random_uuid(),                        -- αυτό βλέπει η εφαρμογή, ποτέ τον λογαριασμό
  user_id    uuid not null references auth.users (id) on delete cascade,        -- ποιος απέκλεισε
  blocked    uuid not null references auth.users (id) on delete cascade,        -- ποιον
  label      text not null check (length(label) between 1 and 160),             -- πώς τον θυμάται: «Τεχνικός Ένα» ή «Διαρροή, Παγκράτι»
  created_at timestamptz not null default now(),
  unique (user_id, blocked),
  check (user_id <> blocked)
);
create index if not exists job_blocks_blocked on public.job_blocks (blocked);

create table if not exists public.job_reports (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users (id) on delete set null,                -- ποιος ανέφερε: αν φύγει, η αναφορά μένει ανώνυμη
  reported   uuid not null references auth.users (id) on delete cascade,        -- ποιον
  request_id uuid not null,                                                     -- χωρίς foreign key: το αίτημα μπορεί να σβηστεί
  side       text not null check (side in ('client', 'tech')),                  -- τι ήταν αυτός που αναφέρθηκε
  reason     text not null check (reason in ('fake', 'fraud', 'abuse', 'private', 'other')),
  note       text not null default '' check (length(note) <= 300),
  content    jsonb not null,                                                    -- τι είχε γράψει
  created_at timestamptz not null default now(),
  handled_at timestamptz,                                                       -- το συμπληρώνει ο διαχειριστής
  unique (user_id, reported, request_id)
);
create index if not exists job_reports_open on public.job_reports (created_at) where handled_at is null;
create index if not exists job_reports_reported on public.job_reports (reported);

create table if not exists public.job_replies_cut (
  id         uuid primary key,                                                  -- το id που είχε η απάντηση
  request_id uuid not null references public.job_requests (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,        -- ο τεχνικός
  name       text not null,
  available  text not null,
  price      text not null,
  note       text not null,
  created_at timestamptz not null,
  unique (request_id, user_id)
);
create index if not exists job_replies_cut_user on public.job_replies_cut (user_id, created_at);

alter table public.job_replies_cut enable row level security;
alter table public.job_blocks enable row level security;
alter table public.job_reports enable row level security;
revoke all on public.job_blocks, public.job_reports, public.job_replies_cut from public, anon, authenticated, service_role;
grant select, delete on public.job_blocks, public.job_reports, public.job_replies_cut to service_role;      -- delete-account
comment on table public.job_blocks is 'RLS χωρίς policies σκόπιμα: μόνο service_role';
comment on table public.job_reports is 'RLS χωρίς policies σκόπιμα: μόνο service_role';
comment on table public.job_replies_cut is 'RLS χωρίς policies σκόπιμα: μόνο service_role';

-- Χωρίζει αποκλεισμός αυτόν που ρωτά από τον p_other; Από όποια μεριά κι αν έγινε, και δεν λέει από ποια.
create or replace function public.job_apart(p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.job_blocks b where (b.user_id = auth.uid() and b.blocked = p_other) or (b.user_id = p_other and b.blocked = auth.uid()))
$$;

-- ── Ποιος βλέπει ένα ανοιχτό αίτημα: όπως πριν, εκτός αν τους χωρίζει αποκλεισμός ──
drop policy if exists "job_requests: read" on public.job_requests;
create policy "job_requests: read" on public.job_requests for select to authenticated
  using ((select public.job_member()) and ((status = 'open' and expires_at > now() and not public.job_apart(user_id)) or public.job_relation(id) is not null));

-- Απάντηση σε αίτημα από το οποίο τον χωρίζει αποκλεισμός: σαν να μην είναι ανοιχτό. Trigger, ώστε να ισχύει από όπου κι αν γραφτεί.
-- Το αίτημα είναι ήδη κλειδωμένο από το job_reply· το κλειδώνει και το job_block, άρα ταυτόχρονα γίνεται πρώτα το ένα και μετά το άλλο.
create or replace function public.job_reply_apart() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select r.user_id into owner from public.job_requests r where r.id = new.request_id;
  if exists (select 1 from public.job_blocks b where (b.user_id = new.user_id and b.blocked = owner) or (b.user_id = owner and b.blocked = new.user_id)) then
    raise exception 'job_not_open' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.job_replies_cut c where c.request_id = new.request_id and c.user_id = new.user_id) then      -- και μετά την άρση
    raise exception 'job_already_replied' using errcode = 'P0001';
  end if;
  -- Το όριο της ημέρας (30, job_reply) μετρά και όσες σβήστηκαν με αποκλεισμό.
  if (select count(*) from (select z.created_at from public.job_replies z where z.user_id = new.user_id union all select c.created_at from public.job_replies_cut c where c.user_id = new.user_id) a
      where a.created_at >= date_trunc('day', now() at time zone 'Europe/Athens') at time zone 'Europe/Athens') >= 30 then
    raise exception 'job_limit_day' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists job_reply_apart on public.job_replies;
create trigger job_reply_apart before insert on public.job_replies for each row execute function public.job_reply_apart();

-- Ποιον αφορά: ο πελάτης δίνει την απάντηση, ο τεχνικός μόνο το αίτημα που βλέπει ή όπου έχει απαντήσει. null = κανέναν.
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
  elsif (r.status = 'open' and r.expires_at > now() and not public.job_apart(r.user_id)) or public.job_relation(r.id) is not null
    or exists (select 1 from public.job_replies_cut c where c.request_id = r.id and c.user_id = me) then
    other := r.user_id; side := 'client'; label := concat_ws(', ', coalesce(nullif(left(r.jobs[1], 70), ''), r.trade), r.area);
    content := jsonb_build_object('trade', r.trade, 'jobs', r.jobs, 'text', r.details, 'area', r.area,
      'photos', (select count(*) from public.job_request_photos h where h.request_id = r.id));
  end if;
end $$;

-- Αναφορά. Ίδια ξανά: μένει μία, με τον νεότερο λόγο. Έως 10 τη μέρα.
create or replace function public.job_report(p_request uuid, p_reply uuid, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); o record; v_note text := btrim(coalesce(p_note, ''));
begin
  if p_reason is null or p_reason not in ('fake', 'fraud', 'abuse', 'private', 'other') or length(v_note) > 300 then
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  select * into o from public.job_other(p_request, p_reply);
  if o.other is null then raise exception 'job_not_open' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ergolav-job:' || me::text, 0));
  delete from public.job_reports x where x.created_at < now() - interval '180 days';
  if (select count(*) from public.job_reports x where x.user_id = me and x.request_id <> p_request and x.created_at > now() - interval '1 day') >= 10 then
    raise exception 'job_limit_day' using errcode = 'P0001';
  end if;
  insert into public.job_reports as x (user_id, reported, request_id, side, reason, note, content) values (me, o.other, p_request, o.side, p_reason, v_note, o.content)
  on conflict (user_id, reported, request_id) do update set reason = excluded.reason, note = excluded.note, handled_at = null, created_at = now();
end $$;

-- Αποκλεισμός. Κλειδώνει τα κοινά αιτήματα με σειρά, σβήνει τις απαντήσεις που είναι στη μέση, και ό,τι έκλεισε μένει.
create or replace function public.job_block(p_request uuid, p_reply uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); o record;
begin
  select * into o from public.job_other(p_request, p_reply);
  if o.other is null then raise exception 'job_not_open' using errcode = 'P0001'; end if;
  insert into public.job_blocks (user_id, blocked, label) values (me, o.other, o.label) on conflict (user_id, blocked) do nothing;
  perform 1 from public.job_requests r where r.user_id in (me, o.other) and r.status <> 'won' order by r.id for update;
  with gone as (
    delete from public.job_replies y using public.job_requests r where r.id = y.request_id and r.status <> 'won'
      and ((r.user_id = me and y.user_id = o.other) or (r.user_id = o.other and y.user_id = me)) returning y.*)
  insert into public.job_replies_cut (id, request_id, user_id, name, available, price, note, created_at)
    select g.id, g.request_id, g.user_id, g.name, g.available, g.price, g.note, g.created_at from gone g on conflict do nothing;
end $$;

-- Ποιους έχει αποκλείσει ο ίδιος, και η αναίρεση. Ό,τι σταμάτησε δεν ξαναγυρίζει· βλέπουν ξανά ο ένας τα νέα αιτήματα του άλλου.
create or replace function public.job_blocked() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'label', b.label, 'at', b.created_at) order by b.created_at desc, b.id), '[]'::jsonb)
  from public.job_blocks b where b.user_id = (select auth.uid())
$$;
create or replace function public.job_unblock(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.job_blocks b where b.id = p_id and b.user_id = (select auth.uid())
$$;

-- ── Μόνο για τον διαχειριστή, από το SQL Editor (docs/moderation.md): καμία εφαρμογή και κανένα κλειδί δεν τις εκτελεί ──
-- Βγάζει ένα αίτημα ολόκληρο: κείμενο, στοιχεία πελάτη, φωτογραφίες, απαντήσεις. Συμφωνία που έχει κλείσει δεν την αγγίζει.
create or replace function public.job_admin_remove(p_request uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.job_requests r where r.id = p_request and r.status = 'won') then return 'ΔΕΝ ΑΛΛΑΞΕ: η δουλειά έχει κλείσει'; end if;
  delete from public.job_requests r where r.id = p_request and r.status <> 'won';
  return case when found then 'ΤΟ ΑΙΤΗΜΑ ΣΒΗΣΤΗΚΕ' else 'ΔΕΝ ΒΡΕΘΗΚΕ' end;
end $$;
-- Βγάζει κάποιον από τα αιτήματα: δεν βλέπει και δεν γράφει, φεύγουν όσα αιτήματα και απαντήσεις του δεν έχουν κλείσει, και οι ειδοποιήσεις του.
create or replace function public.job_admin_ban(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare n integer; m integer;
begin
  if not exists (select 1 from auth.users u where u.id = p_user) then return 'ΔΕΝ ΒΡΕΘΗΚΕ'; end if;
  delete from public.job_testers t where t.user_id = p_user;
  perform 1 from public.job_requests r where r.status <> 'won' and (r.user_id = p_user or exists (select 1 from public.job_replies y where y.request_id = r.id and y.user_id = p_user)) order by r.id for update;
  delete from public.job_requests r where r.user_id = p_user and r.status <> 'won';
  get diagnostics n = row_count;
  delete from public.job_replies y using public.job_requests r where r.id = y.request_id and r.status <> 'won' and y.user_id = p_user;
  get diagnostics m = row_count;
  delete from public.job_push_devices d where d.user_id = p_user;
  return format('ΒΓΗΚΕ. Αιτήματα που σβήστηκαν: %s, απαντήσεις: %s', n, m);
end $$;

-- ── Ειδοποίηση για νέο αίτημα: ίδια με της 20261225000000, και όχι σε όποιον τον χωρίζει αποκλεισμός από τον πελάτη ──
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
      where d.trades @> array[r.trade] and d.user_id <> r.user_id
        and not exists (select 1 from public.job_blocks b where (b.user_id = d.user_id and b.blocked = r.user_id) or (b.user_id = r.user_id and b.blocked = d.user_id))
      order by d.seen_at desc limit 300) x), '[]'::jsonb));
end $$;

revoke all on function public.job_apart(uuid) from public, anon, authenticated;
revoke all on function public.job_reply_apart() from public, anon, authenticated;
revoke all on function public.job_other(uuid, uuid) from public, anon, authenticated;
revoke all on function public.job_report(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.job_block(uuid, uuid) from public, anon, authenticated;
revoke all on function public.job_blocked() from public, anon, authenticated;
revoke all on function public.job_unblock(uuid) from public, anon, authenticated;
revoke all on function public.job_push_take(uuid, uuid) from public, anon, authenticated;
revoke all on function public.job_admin_remove(uuid) from public, anon, authenticated, service_role;
revoke all on function public.job_admin_ban(uuid) from public, anon, authenticated, service_role;
grant execute on function public.job_apart(uuid) to authenticated;      -- το χρειάζεται ο κανόνας του job_requests
grant execute on function public.job_report(uuid, uuid, text, text) to authenticated;
grant execute on function public.job_block(uuid, uuid) to authenticated;
grant execute on function public.job_blocked() to authenticated;
grant execute on function public.job_unblock(uuid) to authenticated;
grant execute on function public.job_push_take(uuid, uuid) to service_role;

-- ergolav — Τα καταστήματα δεν διαβάζονται πια από λογαριασμούς χρηστών (docs/PRICE_MONITORING.md, «Όρια»). Ξανατρέξιμο.
-- Τρέχει στο SQL Editor ΜΕΤΑ την 20261127000000: ΠΡΩΤΑ στο dev, μετά στο prod (docs/migrations.md).
-- Αν κάποτε ξανατρέξει η 20261120000000 ή η 20261126000000, ξανατρέχει και αυτή: εκείνες ανοίγουν πάλι την ανάγνωση. Το δείχνει το migration-status.sql.
-- Test: supabase/tests/private-price-sources-rls.sql → «PRICE SOURCES PRIVATE OK». Αναίρεση: supabase/rollback/20261228000001_private_price_sources.sql
--
-- Η «Σύγκριση» έκλεισε στην οθόνη στις 28/12, αλλά κάθε συνδεδεμένος μπορούσε να ζητήσει τα ίδια απευθείας από τη βάση: κατάστημα, προϊόν, τιμή, σύνδεσμο.
-- Μένει μόνο ό,τι δείχνει η εφαρμογή: η μέση τιμή, και μόνο από 3 καταστήματα και πάνω. Κανένα δεδομένο δεν σβήνεται, και η εργασία τιμών
-- (service_role) βλέπει ό,τι έβλεπε.

drop policy if exists "supplier_offers: visible products" on public.supplier_offers;
drop policy if exists "suppliers: read" on public.suppliers;
drop policy if exists "product_catalog_prices: read" on public.product_catalog_prices;
revoke all on public.supplier_offers, public.suppliers, public.product_catalog_prices from public, anon, authenticated;

-- Μέση τιμή: ίδιοι κανόνες με πριν (του καταλόγου σε όλους, των δικών του προϊόντων μόνο σε αυτόν), και 3 πηγές.
drop policy if exists "price_products: catalog or own" on public.price_products;
create policy "price_products: catalog or own" on public.price_products for select to authenticated
  using (coalesce(reference_suppliers, 0) >= 3 and (catalog_ref is not null or exists (select 1 from public.user_products u
    where u.price_product_id = price_products.id and u.user_id = (select auth.uid()) and not u.deleted)));
-- Μόνο οι στήλες που ζητά η εφαρμογή (REF_COLS, src/price-watch.js). Το reference_detail γράφει τι έδωσε κάθε κατάστημα.
revoke all on public.price_products from public, anon, authenticated;
grant select (id, catalog_ref, unit, reference_cents, reference_status, reference_at, reference_suppliers, last_checked_at, last_check_status)
  on public.price_products to authenticated;

select 'ΜΠΗΚΑΝ 22 ΚΑΙ 23' as result;
