-- ΑΝΑΙΡΕΣΗ της 20261224000000_job_photos: σβήνει τον πίνακα των φωτογραφιών μαζί με όσες ανέβηκαν, και γυρίζει τις δύο
-- συναρτήσεις όπως ήταν. Τα αιτήματα μένουν. Ξανατρέξιμο. Τρέχει ΠΡΙΝ από την αναίρεση της 20261223000000.
-- Στο τέλος πρέπει να δεις «JOB PHOTOS REMOVED».
begin;
drop trigger if exists job_photos_gone on public.job_requests;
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
drop function if exists public.job_photos_gone();
drop function if exists public.job_photo(uuid, integer);
drop function if exists public.job_photo_add(uuid, integer, text);
drop function if exists public.job_jpeg_ok(bytea);
drop table if exists public.job_request_photos;
commit;
select 'JOB PHOTOS REMOVED' as result;
