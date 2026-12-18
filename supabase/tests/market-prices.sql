-- Έλεγχος του «Τι χρεώνουν οι άλλοι» (20261218000002_market_prices.sql): 4 τεχνικοί → τίποτα, 5 → εύρος, καμία απάντηση με
-- user_id ή μεμονωμένη τιμή, η «Συμμετοχή» κλειστή αφαιρεί τον τεχνικό, μόνο προσφορές > 30 ημερών, μόνο η ίδια περιφέρεια,
-- και ο καθένας βλέπει/αλλάζει μόνο τις δικές του ρυθμίσεις.
-- Όλα σε μία συναλλαγή που ακυρώνεται (rollback). Επιτυχία = «MARKET PRICES OK». Αποτυχία = σφάλμα «FAIL: …».
begin;

-- t1…t6 στην Αττική, t7 στην Κ. Μακεδονία, v (αυτός που κοιτάζει) στην Αττική χωρίς προσφορές, n χωρίς περιφέρεια
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000007' || lpad(i::text, 2, '0'))::uuid, 'mkt-' || i || '@example.invalid', 'authenticated', 'authenticated'
from generate_series(1, 9) i;
insert into public.market_price_prefs (user_id, region)
select ('00000000-0000-4000-8000-0000000007' || lpad(i::text, 2, '0'))::uuid, case when i = 7 then 'GR-B' else 'GR-I' end
from generate_series(1, 8) i;

create temp table mkt_ids (n int primary key, id uuid);
insert into mkt_ids select i, ('00000000-0000-4000-8000-0000000007' || lpad(i::text, 2, '0'))::uuid from generate_series(1, 9) i;
grant select on mkt_ids to authenticated;

-- Προσφορά του τεχνικού n, «days» ημέρες πριν, με μία γραμμή εργασίας (λεπτά εργασίας γραμμής, ποσότητα).
create or replace function pg_temp.mkt_quote(n int, days int, work text, lab numeric, qty numeric default 1, mat int default 9999)
returns void language sql as $$
  insert into public.quotes (id, user_id, data, updated_at)
  select gen_random_uuid(), m.id, jsonb_build_object('no', 1, 'at', (extract(epoch from now() - make_interval(days => days)) * 1000)::bigint,
    'client', 'Πελάτης ' || n, 'rows', jsonb_build_array(jsonb_build_object('name', 'x', 'qty', qty, 'unit', 'τεμ.', 'mat', mat, 'work', work, 'lab', lab))),
    now()
  from mkt_ids m where m.n = $1
$$;

-- 4 τεχνικοί στην Αττική (ο t1 με πολλές προσφορές: μετράει ΜΙΑ φορά), ο t5 μόνο με πρόσφατη, ο t7 σε άλλη περιφέρεια
select pg_temp.mkt_quote(1, 40, 'wc', 4120);
select pg_temp.mkt_quote(1, 45, 'wc', 4120);
select pg_temp.mkt_quote(1, 50, 'wc', 4120);
select pg_temp.mkt_quote(2, 40, 'wc', 5230);
select pg_temp.mkt_quote(3, 40, 'wc', 6010);
select pg_temp.mkt_quote(4, 40, 'wc', 7340);
select pg_temp.mkt_quote(5, 10, 'wc', 8770);        -- 10 ημερών: δεν μετράει ακόμα
select pg_temp.mkt_quote(7, 40, 'wc', 8770);        -- άλλη περιφέρεια
select pg_temp.mkt_quote(2, 40, 'pipe', 1300, 10);  -- 130 €/10 μ. = 13 €/μ.

-- ── Ως v: 4 τεχνικοί → τίποτα ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000708","role":"authenticated"}', true);
set local role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.market_price_ranges(array['wc', 'pipe']);
  if n <> 0 then raise exception 'FAIL: με 4 τεχνικούς (ή πρόσφατες/άλλης περιφέρειας) βγήκε εύρος'; end if;
  -- ούτε απευθείας ανάγνωση των προσφορών ή των ρυθμίσεων των άλλων
  select count(*) into n from public.quotes;
  if n <> 0 then raise exception 'FAIL: ο v βλέπει % προσφορές άλλων', n; end if;
  select count(*) into n from public.market_price_prefs;
  if n <> 1 then raise exception 'FAIL: ο v βλέπει % ρυθμίσεις (μόνο τη δική του)', n; end if;
  update public.market_price_prefs set participate = false where user_id <> '00000000-0000-4000-8000-000000000708';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: ο v άλλαξε ρυθμίσεις άλλου'; end if;
  begin
    insert into public.market_price_prefs (user_id, region) values ('00000000-0000-4000-8000-000000000709', 'GR-I');
    raise exception 'FAIL: ο v έγραψε ρυθμίσεις για άλλον';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.market_price_prefs set region = 'GR-Z' where user_id = '00000000-0000-4000-8000-000000000708';
    raise exception 'FAIL: δέχτηκε περιφέρεια εκτός λίστας';
  exception when check_violation then null;
  end;
end $$;
reset role;

-- ── 5ος τεχνικός με παλιά προσφορά → εύρος ──
select pg_temp.mkt_quote(5, 31, 'wc', 8770);
set local role authenticated;
do $$ declare r record; n int; cols text; begin
  select count(*) into n from public.market_price_ranges(array['wc', 'pipe', 'Κακό; drop', null]);
  if n <> 1 then raise exception 'FAIL: περιμέναμε εύρος μόνο για wc (το pipe έχει 1 τεχνικό), βγήκαν %', n; end if;
  select * into r from public.market_price_ranges(array['wc']);
  -- τεχνικοί: 41,20 / 52,30 / 60,10 / 73,40 / 87,70 → P25 52,30 → 50 €, P75 73,40 → 75 €
  if r.work <> 'wc' or r.low_cents <> 5000 or r.high_cents <> 7500 or r.techs <> 5 then
    raise exception 'FAIL: λάθος εύρος %', row_to_json(r); end if;
  if r.low_cents % 500 <> 0 or r.high_cents % 500 <> 0 or r.high_cents <= r.low_cents then raise exception 'FAIL: όχι εύρος σε 5 €'; end if;
  if r.low_cents in (4120, 5230, 6010, 7340, 8770) or r.high_cents in (4120, 5230, 6010, 7340, 8770) then
    raise exception 'FAIL: βγήκε μεμονωμένη τιμή'; end if;
  -- η απάντηση έχει ΜΟΝΟ αυτές τις στήλες (κανένα user_id, καμία τιμή)
  select string_agg(k, ',' order by k) into cols from jsonb_object_keys(to_jsonb(r)) k;
  if cols <> 'high_cents,low_cents,techs,work' then raise exception 'FAIL: η απάντηση έχει στήλες %', cols; end if;
  if (select row_to_json(x)::text from public.market_price_ranges(array['wc']) x) ~ '0000-4000-8000|4120|5230|6010|7340|8770|Πελάτης' then
    raise exception 'FAIL: η απάντηση περιέχει user_id, πελάτη ή μεμονωμένη τιμή'; end if;
end $$;
reset role;
do $$ begin
  if pg_get_function_result('public.market_price_ranges(text[])'::regprocedure) ~ 'user_id' then raise exception 'FAIL: το αποτέλεσμα έχει user_id'; end if;
  if has_function_privilege('anon', 'public.market_price_ranges(text[])', 'EXECUTE') then raise exception 'FAIL: ο anon καλεί το market_price_ranges'; end if;
  if has_table_privilege('anon', 'public.market_price_prefs', 'SELECT') then raise exception 'FAIL: ο anon διαβάζει ρυθμίσεις'; end if;
end $$;

-- ── Ο t5 κλείνει τη «Συμμετοχή» → πάλι 4 → τίποτα ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000705","role":"authenticated"}', true);
set local role authenticated;
update public.market_price_prefs set participate = false where user_id = '00000000-0000-4000-8000-000000000705';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000708","role":"authenticated"}', true);
do $$ declare n int; begin
  select count(*) into n from public.market_price_ranges(array['wc']);
  if n <> 0 then raise exception 'FAIL: ο τεχνικός που βγήκε από τα στατιστικά μετράει ακόμα'; end if;
end $$;
-- ── Χωρίς περιφέρεια / χωρίς σύνδεση: τίποτα ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000709","role":"authenticated"}', true);
do $$ declare n int; begin
  update public.market_price_prefs set participate = true;    -- (δεν έχει γραμμή: τίποτα)
  select count(*) into n from public.market_price_ranges(array['wc']);
  if n <> 0 then raise exception 'FAIL: χωρίς περιφέρεια βγήκε εύρος'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  perform public.market_price_ranges(array['wc']);
  raise exception 'FAIL: ο anon πήρε απάντηση';
exception when insufficient_privilege then null;
end $$;
reset role;

select 'MARKET PRICES OK';
rollback;
