-- Manual, ergolav-dev (xykffuqjeruljtwpbrdf) only. Never put this in the deployment chain.
begin;
create table public.max_members (
  id uuid primary key references auth.users(id) on delete cascade
);
create table public.max_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.max_members(id) on delete cascade,
  kind text not null check (kind in ('job','partner')),
  trade text not null check (length(btrim(trade)) between 2 and 50),
  area text not null check (length(btrim(area)) between 2 and 60),
  description text not null check (length(btrim(description)) between 5 and 400),
  created_at timestamptz not null default now(),
  booked boolean not null default false
);
create index max_requests_owner on public.max_requests(owner_id);
create table public.max_replies (
  request_id uuid references public.max_requests(id) on delete cascade,
  tech_id uuid not null default auth.uid() references public.max_members(id) on delete cascade,
  alias text not null check (length(btrim(alias)) between 2 and 40),
  primary key(request_id,tech_id)
);
create index max_replies_tech on public.max_replies(tech_id);
create table public.max_bookings (
  request_id uuid primary key,
  tech_id uuid not null,
  appointment timestamptz not null check (isfinite(appointment)),
  foreign key(request_id,tech_id) references public.max_replies(request_id,tech_id) on delete cascade
);

alter table public.max_members enable row level security;
alter table public.max_requests enable row level security;
alter table public.max_replies enable row level security;
alter table public.max_bookings enable row level security;
revoke all on public.max_members,public.max_requests,public.max_replies,public.max_bookings from public,anon,authenticated;
grant select on public.max_members,public.max_requests,public.max_replies,public.max_bookings to authenticated;
grant insert(kind,trade,area,description) on public.max_requests to authenticated;
grant insert(request_id,alias) on public.max_replies to authenticated;
grant insert(request_id,tech_id,appointment) on public.max_bookings to authenticated;

create policy max_member_self on public.max_members for select to authenticated using (id=(select auth.uid()));
create policy max_team_read on public.max_requests for select to authenticated
  using (exists(select from public.max_members));
create policy max_create on public.max_requests for insert to authenticated
  with check (owner_id=(select auth.uid()) and exists(select from public.max_members) and not booked);
create policy max_reply_read on public.max_replies for select to authenticated
  using (tech_id=(select auth.uid()) or exists(
    select from public.max_requests r where r.id=request_id and r.owner_id=(select auth.uid())));
create policy max_reply_create on public.max_replies for insert to authenticated
  with check (tech_id=(select auth.uid()) and exists(
    select from public.max_requests r where r.id=request_id and r.owner_id<>(select auth.uid()) and not r.booked));
create policy max_booking_read on public.max_bookings for select to authenticated
  using (tech_id=(select auth.uid()) or exists(
    select from public.max_requests r where r.id=request_id and r.owner_id=(select auth.uid())));
create policy max_booking_create on public.max_bookings for insert to authenticated
  with check (appointment>now() and exists(
    select from public.max_requests r where r.id=request_id and r.owner_id=(select auth.uid()) and not r.booked));

-- Serialize replies and bookings on the same row. Assignment and time are private to the two parties.
create function public.max_guard_booking() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'max_replies' then
    perform 1 from public.max_requests where id=new.request_id and not booked for update;
    if not found then raise exception 'request closed' using errcode='23514'; end if;
  else
    update public.max_requests set booked=true where id=new.request_id and not booked;
    if not found then raise exception 'request closed' using errcode='23514'; end if;
  end if;
  return new;
end $$;
revoke all on function public.max_guard_booking() from public, anon, authenticated;
create trigger max_check_reply after insert on public.max_replies for each row execute function public.max_guard_booking();
create trigger max_close_request after insert on public.max_bookings for each row execute function public.max_guard_booking();
commit;
