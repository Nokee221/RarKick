-- Answer speed as the last leaderboard tie-breaker (decision from Phase 4).
-- Speed never changes a match: it only orders players who are equal on
-- points, goal difference, goals for and wins.

-- How long the player took, in ms. Timeouts and late answers count as the
-- full answer time (25 000). Older rows stay null and count as the full time.
alter table public.match_answers
  add column answer_ms integer check (answer_ms between 0 and 60000);

create or replace function public.apply_answers(p_match_id uuid, p_from_position smallint, p_answers jsonb, p_match jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.matches set
    status              = p_match->>'status',
    current_position    = (p_match->>'current_position')::smallint,
    ball_pos            = (p_match->>'ball_pos')::smallint,
    goals_for           = (p_match->>'goals_for')::smallint,
    goals_against       = (p_match->>'goals_against')::smallint,
    question_started_at = null,
    finished_at         = case when p_match->>'status' = 'finished' then now() else null end
  where id = p_match_id
    and status = 'in_progress'
    and current_position = p_from_position;

  if not found then
    return false;
  end if;

  insert into public.match_answers
    (match_id, position, raw_input, normalized, answer_id, tier, delta, ball_after, goal, timed_out, answer_ms)
  select p_match_id, a.position, coalesce(a.raw_input, ''), coalesce(a.normalized, ''), a.answer_id,
         a.tier, a.delta, a.ball_after, a.goal, a.timed_out, a.answer_ms
  from jsonb_to_recordset(p_answers) as a(
    position smallint, raw_input text, normalized text, answer_id uuid,
    tier smallint, delta smallint, ball_after smallint, goal text, timed_out boolean, answer_ms integer
  );

  return true;
end;
$$;

-- The return type changes (new column), so the function is recreated.
drop function public.leaderboard(date, date);

create function public.leaderboard(p_from date default null, p_to date default null)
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
  with finished as (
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
    select m.user_id, round(avg(coalesce(a.answer_ms, 25000)))::integer as avg_answer_ms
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
               coalesce(s.avg_answer_ms, 25000) asc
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
    coalesce(s.avg_answer_ms, 25000)
  from totals t
  join public.clubs c on c.user_id = t.user_id
  left join speed s on s.user_id = t.user_id
  order by 1, c.name;
$$;

revoke execute on function public.leaderboard(date, date) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.leaderboard(date, date) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.leaderboard(date, date) to service_role';
  end if;
end $$;
