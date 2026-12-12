-- Shorter question timer: 20 s instead of 25 s (decision from Phase 4, makes
-- googling during a question harder). The 2 s server grace stays.
update public.app_config set value = '20', updated_at = now() where key = 'answer_seconds';

-- The leaderboard's fallback for answers without a recorded time now follows
-- the configured answer time instead of a fixed 25 s.
create or replace function public.leaderboard(p_from date default null, p_to date default null)
returns table (
  rank          bigint,
  user_id       uuid,
  club_name     text,
  display_name  text,
  crest_id      smallint,
  crest_color   smallint,
  played        bigint,
  won           bigint,
  drawn         bigint,
  lost          bigint,
  goals_for     bigint,
  goals_against bigint,
  goal_diff     bigint,
  points        bigint,
  avg_answer_ms integer
)
language sql
stable
set search_path = ''
as $$
  with full_time as (
    select coalesce((select (value #>> '{}')::integer * 1000 from public.app_config where key = 'answer_seconds'), 20000) as ms
  ),
  finished as (
    select m.*
    from public.matches m
    where m.status = 'finished'
      and (p_from is null or m.date >= p_from)
      and (p_to is null or m.date <= p_to)
  ),
  totals as (
    select
      m.user_id,
      count(*)                                              as played,
      count(*) filter (where m.goals_for > m.goals_against)  as won,
      count(*) filter (where m.goals_for = m.goals_against)  as drawn,
      count(*) filter (where m.goals_for < m.goals_against)  as lost,
      sum(m.goals_for)                                      as goals_for,
      sum(m.goals_against)                                  as goals_against
    from finished m
    group by m.user_id
  ),
  speed as (
    -- Average over every question played, so the number of matches does not matter.
    select m.user_id, round(avg(coalesce(a.answer_ms, (select ms from full_time))))::integer as avg_answer_ms
    from finished m
    join public.match_answers a on a.match_id = m.id
    group by m.user_id
  )
  select
    rank() over (
      order by t.won * 3 + t.drawn desc,
               t.goals_for - t.goals_against desc,
               t.goals_for desc,
               t.won desc,
               coalesce(s.avg_answer_ms, (select ms from full_time)) asc
    ),
    t.user_id,
    c.name::text,
    c.display_name,
    c.crest_id,
    c.crest_color,
    t.played,
    t.won,
    t.drawn,
    t.lost,
    t.goals_for,
    t.goals_against,
    t.goals_for - t.goals_against,
    t.won * 3 + t.drawn,
    coalesce(s.avg_answer_ms, (select ms from full_time))
  from totals t
  join public.clubs c on c.user_id = t.user_id
  left join speed s on s.user_id = t.user_id
  order by 1, c.name;
$$;
