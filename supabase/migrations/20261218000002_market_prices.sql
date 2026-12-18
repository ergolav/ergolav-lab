-- ergolav — «Τι χρεώνουν οι άλλοι» (MARKET_PRICES_ENABLED, src/market-prices.js). Ξανατρέξιμο.
-- Τρέχει στο SQL editor της Supabase ΜΕΤΑ τις προηγούμενες: πρώτα στο dev, στο prod ΜΟΝΟ με «ναι» του Άγγελου και ΜΕΤΑ
-- τον νομικό έλεγχο (GDPR / ανταγωνισμός). Test: supabase/tests/market-prices.sql → «MARKET PRICES OK».
--
-- Τι δείχνει: κάτω από κάθε γραμμή εργασίας «Στην περιοχή σου: 45–70 € (από 8 τεχνικούς)». ΜΟΝΟ εύρος, ποτέ μία τιμή ή ονόματα.
-- Κανόνες ανωνυμίας, όλοι εδώ στη βάση (η εφαρμογή παίρνει μόνο το εύρος):
-- - ≥ 5 διαφορετικοί τεχνικοί ανά είδος εργασίας και περιοχή, αλλιώς τίποτα·
-- - μόνο προσφορές παλαιότερες από 30 ημέρες, όχι σβησμένες·
-- - P25–P75 των τεχνικών (ένας αριθμός ανά τεχνικό: ο διάμεσός του), στρογγυλεμένο σε 5 € (κάτω/πάνω)·
-- - περιοχή = περιφέρεια (13, ISO 3166-2:GR), δηλαδή πάνω από επίπεδο δήμου·
-- - μόνο εργασία ανά μονάδα, από προσφορές όπου ο τεχνικός έγραψε ΔΙΚΗ του εργασία (όχι υλικά, όχι στοιχεία πελάτη).
-- - «Συμμετοχή στα ανώνυμα στατιστικά τιμών»: ανοιχτή από προεπιλογή· όποιος την κλείσει δεν μετράει.
-- Οι προσφορές διαβάζονται από το public.quotes (υπάρχουν εκεί μόνο με QUOTES_SYNC_ENABLED). Οι γραμμές τους έχουν, μόνο
-- με το flag, «work» (είδος του καταλόγου, π.χ. «pipe») και «lab» (λεπτά εργασίας της γραμμής).
-- Όλα τα GRANT ρητά (σε αυτό το project ό,τι φτιάχνει ο postgres δεν δίνει αυτόματα δικαιώματα).

-- ── Ρυθμίσεις του τεχνικού ──
create table if not exists public.market_price_prefs (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  participate boolean not null default true,
  region      text check (region is null or region = any (array['GR-A','GR-B','GR-C','GR-D','GR-E','GR-F','GR-G','GR-H','GR-I','GR-J','GR-K','GR-L','GR-M'])),
  updated_at  timestamptz not null default now()
);

create or replace function public.market_price_prefs_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'market_price_prefs: owner never changes' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists market_price_prefs_guard on public.market_price_prefs;
create trigger market_price_prefs_guard before insert or update on public.market_price_prefs
  for each row execute function public.market_price_prefs_guard();

alter table public.market_price_prefs enable row level security;
revoke all on public.market_price_prefs from anon;
revoke all on public.market_price_prefs from authenticated;
revoke all on public.market_price_prefs from service_role;
grant select, insert, update on public.market_price_prefs to authenticated;
grant select, delete on public.market_price_prefs to service_role;      -- μόνο η διαγραφή λογαριασμού
revoke all on function public.market_price_prefs_guard() from public, anon, authenticated;

drop policy if exists "market_price_prefs: read own" on public.market_price_prefs;
create policy "market_price_prefs: read own" on public.market_price_prefs for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "market_price_prefs: insert own" on public.market_price_prefs;
create policy "market_price_prefs: insert own" on public.market_price_prefs for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "market_price_prefs: update own" on public.market_price_prefs;
create policy "market_price_prefs: update own" on public.market_price_prefs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ── Το εύρος: SECURITY DEFINER, γιατί διαβάζει προσφορές άλλων. Βγάζει ΜΟΝΟ work, low/high (λεπτά, πολλαπλάσια των 500), πλήθος. ──
create or replace function public.market_price_ranges(p_works text[])
returns table (work text, low_cents integer, high_cents integer, techs integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  my_region text;
begin
  if me is null or p_works is null then return; end if;
  select p.region into my_region from public.market_price_prefs p where p.user_id = me;
  if my_region is null then return; end if;                    -- χωρίς περιφέρεια: τίποτα
  return query
  with wanted as (
    select distinct w from unnest(p_works[1:100]) as w where w ~ '^[a-z][a-z0-9-]{1,40}$'
  ), raw as (                                                   -- casts μόνο σε ό,τι είναι αριθμός (CASE: ασφαλές σε σκουπίδια)
    select q.user_id, r->>'work' as work,
           case when jsonb_typeof(q.data->'at') = 'number' then (q.data->>'at')::numeric end as at_ms,
           case when jsonb_typeof(r->'lab') = 'number' then (r->>'lab')::numeric end as lab,
           case when jsonb_typeof(r->'qty') = 'number' then (r->>'qty')::numeric end as qty
    from public.quotes q
    join public.market_price_prefs p on p.user_id = q.user_id and p.participate and p.region = my_region
    cross join lateral jsonb_array_elements(case when jsonb_typeof(q.data->'rows') = 'array' then q.data->'rows' else '[]'::jsonb end) r
    where q.deleted_at is null and q.data is not null and (r->>'work') in (select w from wanted)
  ), lines as (                                                 -- εργασία ανά μονάδα, από κάθε γραμμή που μετράει
    select x.user_id, x.work, x.lab / x.qty as per_unit
    from raw x
    where x.at_ms > 0 and x.at_ms < extract(epoch from now() - interval '30 days') * 1000   -- μόνο > 30 ημερών
      and x.qty > 0 and x.lab > 0 and x.lab < 10000000
  ), per_tech as (                                              -- ένας αριθμός ανά τεχνικό: ο διάμεσός του
    select l.work, l.user_id, percentile_cont(0.5) within group (order by l.per_unit) as v
    from lines l group by l.work, l.user_id
  ), ranges as (
    select t.work, count(*)::integer as n,
           percentile_cont(0.25) within group (order by t.v) as p25,
           percentile_cont(0.75) within group (order by t.v) as p75
    from per_tech t group by t.work
    having count(*) >= 5                                        -- ≥ 5 διαφορετικοί τεχνικοί, αλλιώς τίποτα
  )
  select r.work,
         (floor(r.p25 / 500) * 500)::integer,
         greatest(ceil(r.p75 / 500) * 500, floor(r.p25 / 500) * 500 + 500)::integer,   -- πάντα εύρος, ποτέ μία τιμή
         r.n
  from ranges r;
end $$;
revoke all on function public.market_price_ranges(text[]) from public, anon, authenticated, service_role;
grant execute on function public.market_price_ranges(text[]) to authenticated;
