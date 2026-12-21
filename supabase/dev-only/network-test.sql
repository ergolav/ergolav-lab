-- Disposable PostgreSQL with tests/local-stub.sql, then dev-only/network.sql. No live accounts.
begin;
insert into auth.users(id) select ('10000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,4) n;
insert into public.max_members select id from auth.users where id::text like '10000000-0000-4000-8000-00000000000_' and right(id::text,1) in ('1','2','3');
create function pg_temp.denied(sql text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'expected refusal';
exception when insufficient_privilege or unique_violation or foreign_key_violation or check_violation then null;
end $$;
set local role anon;
select pg_temp.denied('select * from public.max_requests');
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
insert into public.max_requests(kind,trade,area,description) values
 ('job','plumbing','Athens','new tap'),('partner','painting','Athens','second crew');
select set_config('test.q',(select id::text from public.max_requests where kind='job'),true);
select pg_temp.denied($s$insert into public.max_replies(request_id,alias) values(current_setting('test.q')::uuid,'self')$s$);
select pg_temp.denied('update public.max_requests set booked=true');
select pg_temp.denied('delete from public.max_requests');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000004';
do $$begin if exists(select from public.max_requests) then raise exception 'nonmember reads'; end if; end$$;
select pg_temp.denied('insert into public.max_members values(auth.uid())');
select pg_temp.denied($s$insert into public.max_replies(request_id,alias) values(current_setting('test.q')::uuid,'outside')$s$);
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
insert into public.max_replies(request_id,alias) select id,'tech B' from public.max_requests;
select pg_temp.denied($s$insert into public.max_replies(request_id,alias) values(current_setting('test.q')::uuid,'repeat')$s$);
select pg_temp.denied($s$insert into public.max_bookings values(current_setting('test.q')::uuid,auth.uid(),now()+interval '1 day')$s$);
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000003';
do $$begin if exists(select from public.max_replies) then raise exception 'other tech reads'; end if; end$$;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select pg_temp.denied($s$insert into public.max_bookings values(current_setting('test.q')::uuid,'10000000-0000-4000-8000-000000000003',now()+interval '1 day')$s$);
select pg_temp.denied($s$insert into public.max_bookings select request_id,tech_id,now()-interval '1 day' from public.max_replies$s$);
insert into public.max_bookings select request_id,tech_id,now()+interval '1 day' from public.max_replies;
do $$begin if (select count(*) from public.max_bookings)<>2 or exists(select from public.max_requests where not booked) then raise exception 'assignment'; end if; end$$;
select pg_temp.denied($s$insert into public.max_bookings select request_id,tech_id,now()+interval '1 day' from public.max_replies$s$);
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
do $$begin if (select count(*) from public.max_bookings)<>2 then raise exception 'assigned cannot read'; end if; end$$;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000003';
do $$begin if exists(select from public.max_bookings) then raise exception 'appointment leaked'; end if; end$$;
select pg_temp.denied($s$insert into public.max_replies(request_id,alias) values(current_setting('test.q')::uuid,'late')$s$);
select 'MAX NETWORK RLS OK';
rollback;
