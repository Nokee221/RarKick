-- The leaderboard in one pass. Goals and answer times used to be added up apart
-- and then joined; right after a wipe the database does not yet know how many
-- players there are and compared every player with every other. Same rules, same
-- columns, same rights; no data is changed.
-- force_custom_plan: a plan remembered from an empty table is very slow once the
-- table fills up (the evening the competition starts), so plan every call.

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
set plan_cache_mode = 'force_custom_plan'
as $$
  with full_time as (
    select coalesce((select (value #>> '{}')::integer * 1000 from public.app_config where key = 'answer_seconds'), 20000) as ms
  ),
  per_match as (
    select m.user_id, m.goals_for, m.goals_against,
           count(a.match_id)                                     as answers,
           sum(coalesce(a.answer_ms, (select ms from full_time))) filter (where a.match_id is not null) as answer_ms
    from public.matches m
    left join public.match_answers a on a.match_id = m.id
    where m.status = 'finished'
      and (p_from is null or m.date >= p_from)
      and (p_to is null or m.date <= p_to)
    group by m.id
  ),
  totals as (
    select
      m.user_id,
      count(*)                                              as played,
      count(*) filter (where m.goals_for > m.goals_against)  as won,
      count(*) filter (where m.goals_for = m.goals_against)  as drawn,
      count(*) filter (where m.goals_for < m.goals_against)  as lost,
      sum(m.goals_for)                                      as goals_for,
      sum(m.goals_against)                                  as goals_against,
      -- Average over every question played, so the number of matches does not matter.
      round(sum(m.answer_ms) / nullif(sum(m.answers), 0))::integer as avg_answer_ms
    from per_match m
    group by m.user_id
  )
  select
    rank() over (
      order by t.won * 3 + t.drawn desc,
               t.goals_for - t.goals_against desc,
               t.goals_for desc,
               t.won desc,
               coalesce(t.avg_answer_ms, (select ms from full_time)) asc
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
    coalesce(t.avg_answer_ms, (select ms from full_time))
  from totals t
  join public.clubs c on c.user_id = t.user_id
  order by 1, c.name;
$$;
