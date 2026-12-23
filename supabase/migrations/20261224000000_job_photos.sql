-- ergolav — Φωτογραφίες στα αιτήματα (REQUEST_PHOTOS_ENABLED, src/play-photos.js). Ξανατρέξιμο.
-- Τρέχει στο SQL Editor ΜΕΤΑ την 20261223000000_job_requests: ΠΡΩΤΑ στο dev, μετά στο prod (docs/migrations.md).
-- Προσθέτει έναν πίνακα και ξαναγράφει δύο συναρτήσεις των αιτημάτων. Δεν αλλάζει και δεν σβήνει κανένα υπάρχον αίτημα.
-- Test: supabase/tests/job-photos-rls.sql → «JOB PHOTOS RLS OK». Αναίρεση: supabase/rollback/20261224000000_job_photos.sql
-- Αν ξανατρέξει ποτέ η 20261223000000, πρέπει να ξανατρέξει και αυτή (γράφουν και οι δύο το job_sync).
--
-- Αρχές:
-- - Στη βάση και όχι στο Storage: το Storage δεν σβήνεται από SQL, ενώ εδώ η φωτογραφία φεύγει ΜΑΖΙ με το αίτημα, τη λήξη ή τον
--   λογαριασμό, στην ίδια συναλλαγή. Κανένας δημόσιος σύνδεσμος. Μικρές (≤ 300 KB, έως 4), τις μικραίνει το κινητό.
-- - Ανοιχτό αίτημα: τις βλέπει όποιος βλέπει το αίτημα. Μετά την επιλογή: ΜΟΝΟ ο πελάτης και ο τεχνικός που διάλεξε.
-- - Κρυφά στοιχεία της κάμερας (Exif: τοποθεσία, ώρα, συσκευή): τα βγάζει η συσκευή. Η βάση ελέγχει και η ίδια τη δομή (job_jpeg_ok).

create table if not exists public.job_request_photos (
  request_id uuid not null references public.job_requests (id) on delete cascade,
  n          smallint not null check (n between 1 and 4),
  user_id    uuid not null references auth.users (id) on delete cascade,         -- ο πελάτης
  image      bytea not null check (octet_length(image) between 100 and 300000),
  writes     smallint not null default 1,                                        -- πόσες φορές γράφτηκε η θέση: έως 5
  created_at timestamptz not null default now(),
  primary key (request_id, n)
);
alter table public.job_request_photos add column if not exists writes smallint not null default 1;
create index if not exists job_request_photos_user on public.job_request_photos (user_id);
alter table public.job_request_photos alter column image set storage external;      -- το JPEG δεν συμπιέζεται άλλο

alter table public.job_request_photos enable row level security;
revoke all on public.job_request_photos from public, anon, authenticated, service_role;
grant select (request_id, n, image, created_at) on public.job_request_photos to authenticated;
grant select, delete on public.job_request_photos to service_role;      -- delete-account

drop policy if exists "job_request_photos: read" on public.job_request_photos;
create policy "job_request_photos: read" on public.job_request_photos for select to authenticated
  using ((select public.job_member()) and (public.job_relation(request_id) in ('owner', 'picked')
    or exists (select 1 from public.job_requests r where r.id = request_id and r.status = 'open' and r.expires_at > now())));

-- JPEG με γνωστή δομή: μόνο τα κομμάτια που χρειάζεται η εικόνα, έως 2000×2000. Όχι Exif, XMP, IPTC, σχόλια, δεύτερη εικόνα ή
-- δεδομένα μετά το τέλος. Δεν αποκωδικοποιεί την εικόνα: κοιτά ως την πρώτη σάρωση και το τέλος, όχι ανάμεσα σε πολλές σαρώσεις ή μέσα
-- στους πίνακες. Η εφαρμογή ξαναζωγραφίζει κάθε φωτογραφία πριν τη στείλει· αυτό εδώ είναι δεύτερο φίλτρο.
create or replace function public.job_jpeg_ok(b bytea) returns boolean
language plpgsql immutable set search_path = '' as $$
declare i integer := 2; z integer := octet_length(b); m integer; n integer; sized boolean := false;
begin
  if z not between 100 and 300000 or substring(b from 1 for 2) <> '\xffd8'::bytea or substring(b from z - 1 for 2) <> '\xffd9'::bytea then return false; end if;
  for step in 1..60 loop
    if i + 4 > z or get_byte(b, i) <> 255 then return false; end if;
    m := get_byte(b, i + 1); n := get_byte(b, i + 2) * 256 + get_byte(b, i + 3);
    if n < 2 or i + 2 + n > z then return false; end if;
    if m = 218 then return sized and position('\xffd9'::bytea in substring(b from i + 1)) = z - i - 1; end if;      -- η εικόνα, και μετά τίποτα
    if m in (192, 193, 194) then
      if n < 8 or get_byte(b, i + 5) * 256 + get_byte(b, i + 6) not between 1 and 2000 or get_byte(b, i + 7) * 256 + get_byte(b, i + 8) not between 1 and 2000 then return false; end if;
      sized := true;
    elsif m = 224 then
      if substring(b from i + 5 for 5) <> '\x4a46494600'::bytea or n > 16 then return false; end if;                -- JFIF χωρίς μικρογραφία
    elsif m = 226 then
      if substring(b from i + 5 for 12) <> '\x4943435f50524f46494c4500'::bytea then return false; end if;           -- χρωματικό προφίλ
    elsif m not in (196, 219, 221) then return false;                                                               -- πίνακες της εικόνας
    end if;
    i := i + 2 + n;
  end loop;
  return false;
end $$;

-- Μία φωτογραφία, σε base64. Ίδια θέση ξανά (κόπηκε το δίκτυο): ποτέ διπλή. Άλλη εικόνα στην ίδια θέση: έως 5 φορές.
create or replace function public.job_photo_add(p_request uuid, p_n integer, p_image text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.job_caller(); r public.job_requests; b bytea;
begin
  if p_n is null or p_n not between 1 and 4 or p_image is null or length(p_image) > 410000 then
    raise exception 'job_invalid' using errcode = '22023';
  end if;
  begin
    b := decode(p_image, 'base64');
  exception when others then
    raise exception 'job_invalid' using errcode = '22023';
  end;
  if public.job_jpeg_ok(b) is not true then raise exception 'job_invalid' using errcode = '22023'; end if;
  select * into r from public.job_requests x where x.id = p_request and x.user_id = me for update;
  if not found then raise exception 'job_not_yours' using errcode = '42501'; end if;
  if r.status not in ('open', 'picked') or (r.status = 'open' and r.expires_at <= now()) then
    raise exception 'job_not_open' using errcode = 'P0001';
  end if;
  insert into public.job_request_photos as h (request_id, n, user_id, image) values (p_request, p_n, me, b)
  on conflict (request_id, n) do update set image = excluded.image, writes = h.writes + 1 where h.image <> excluded.image and h.writes < 5;
  if not found and not exists (select 1 from public.job_request_photos x where x.request_id = p_request and x.n = p_n and x.image = b) then
    raise exception 'job_limit_day' using errcode = 'P0001';      -- όχι ατελείωτο γράψιμο στην ίδια θέση
  end if;
end $$;

-- Διάβασμα μίας φωτογραφίας. SECURITY INVOKER: αποφασίζει ο κανόνας του πίνακα. null = δεν υπάρχει ή δεν επιτρέπεται.
create or replace function public.job_photo(p_request uuid, p_n integer) returns text
language sql stable set search_path = '' as $$
  select translate(encode(h.image, 'base64'), E'\n', '') from public.job_request_photos h where h.request_id = p_request and h.n = p_n
$$;

-- Έκλεισε το αίτημα (από τον πελάτη, ή έφυγε ο τεχνικός κλεισμένης δουλειάς): οι φωτογραφίες σβήνονται αμέσως.
create or replace function public.job_photos_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.job_request_photos where request_id = new.id;
  return null;
end $$;
drop trigger if exists job_photos_gone on public.job_requests;
create trigger job_photos_gone after update of status on public.job_requests
  for each row when (new.status = 'closed') execute function public.job_photos_gone();

-- ── Όπως στην 20261223000000, με τις φωτογραφίες (μόνο οι αριθμοί τους: η εικόνα έρχεται όταν ανοίξει το αίτημα) ──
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

-- Έληξε χωρίς επιλογή: φεύγουν στοιχεία επικοινωνίας και φωτογραφίες. Τα υπόλοιπα όπως πριν.
create or replace function public.purge_job_requests() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.job_request_contacts c using public.job_requests r
    where r.id = c.request_id and r.status = 'open' and r.expires_at < now();
  delete from public.job_request_photos h using public.job_requests r
    where r.id = h.request_id and r.status = 'open' and r.expires_at < now();
  delete from public.job_requests where (status = 'open' and expires_at < now() - interval '30 days')
    or (status = 'closed' and updated_at < now() - interval '30 days')
    or (status in ('picked', 'won') and updated_at < now() - interval '90 days');
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.job_photo_add(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.job_photo(uuid, integer) from public, anon, authenticated;
revoke all on function public.job_jpeg_ok(bytea) from public, anon, authenticated;
revoke all on function public.job_photos_gone() from public, anon, authenticated;
revoke all on function public.job_sync() from public, anon, authenticated;
revoke all on function public.purge_job_requests() from public, anon, authenticated;
grant execute on function public.job_photo_add(uuid, integer, text) to authenticated;
grant execute on function public.job_photo(uuid, integer) to authenticated;
grant execute on function public.job_sync() to authenticated;
