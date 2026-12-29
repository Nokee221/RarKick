-- Only reads. Shows what is still left before the prize competition (2.1.-31.1.2027).
-- Run it before brisanje-probnih.sql, after takmicenje.sql, and once more on 1.1. after 11:30.

with comp as (select value from public.app_config where key = 'competition')
select stavka, stanje, case when u_redu is null then '' when u_redu then 'DA' else 'NE' end as u_redu
from (
  select 1 as r, 'Probne utakmice (do 1.1.)' as stavka, count(*)::text as stanje, count(*) = 0 as u_redu
    from public.matches where date < '2027-01-02'
  union all
  select 2, 'Od toga još u toku', count(*)::text, count(*) = 0
    from public.matches where date < '2027-01-02' and status = 'in_progress'
  union all
  select 3, 'Probne igre: Put do vrha', count(*)::text, count(*) = 0 from public.rush_runs where date < '2027-01-02'
  union all
  select 4, 'Probne igre: 1 na 1', count(*)::text, count(*) = 0
    from public.duels where created_at < timestamp '2027-01-02' at time zone 'Europe/Sarajevo'
  union all
  select 5, 'Odgovori koje VAR još nije pogledao', count(*)::text, count(*) = 0
    from public.unrecognized_answers('2026-12-01') where verdict is null
  union all
  select 6, 'Takmičenje', coalesce((select (value ->> 'name') || ', ' || (value ->> 'from') || ' do ' || (value ->> 'to') from comp), 'nije uključeno'),
    exists (select 1 from comp where value ->> 'from' = '2027-01-02' and value ->> 'to' = '2027-01-31')
  union all
  select 7, 'Ne takmiče se', coalesce((select string_agg(c.name::text, ', ' order by c.name) from comp, jsonb_array_elements_text(value -> 'excluded') e join public.clubs c on c.user_id = e::uuid), 'niko'), null
  union all
  select 8, 'Utakmice izvučene za dane pauze', count(*)::text, count(*) = 0
    from public.daily_sets where date in ('2026-12-31', '2027-01-01') and prepared_at is not null
  union all
  select 9, 'Utakmica za 2.1. (spremna od 1.1. u 11:30)', case when count(*) > 0 then 'spremna' else 'još nije' end, count(*) > 0
    from public.daily_sets where date = '2027-01-02' and prepared_at is not null
  union all
  select 10, 'Novi modovi za sve igrače', case when count(*) = 0 then 'zatvoreni' else string_agg(key, ', ') || ' OTVOREN' end, count(*) = 0
    from public.app_config where key in ('rush', 'duel') and value ->> 'open' = 'true'
  union all
  select 11, 'Neiskorištena pitanja (treba 240)', count(*)::text, count(*) >= 240
    from public.questions where status = 'approved' and (last_used_on is null or last_used_on >= '2027-01-02')
) t
order by r;
