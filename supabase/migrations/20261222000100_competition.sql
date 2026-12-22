-- "Takmičenje": the prize table for a fixed range of dates. leaderboard_page can
-- now leave players out (admins, disqualified): p_skip. The others are ranked as
-- if those were not there, and shared ranks stay shared.
-- p_skip has a default, so the version of the app that is live keeps working.
-- The competition itself is one app_config row, see supabase/takmicenje.sql.

begin;

drop function if exists public.leaderboard_page(date, date, uuid, integer, integer);

create or replace function public.leaderboard_page(
  p_from   date,
  p_to     date,
  p_user   uuid,
  p_top    integer,
  p_around integer,
  p_skip   uuid[] default '{}'
)
returns table (
  pos           bigint,
  total         bigint,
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
  with lb as (
    select
      row_number() over (order by l.rank, l.club_name) as pos,
      count(*) over ()                                 as total,
      rank() over (order by l.rank)                    as new_rank,
      l.*
    from public.leaderboard(p_from, p_to) l
    where l.user_id <> all (coalesce(p_skip, '{}'::uuid[]))
  ),
  me as (
    select lb.pos from lb where lb.user_id = p_user
  )
  select
    lb.pos, lb.total, lb.new_rank, lb.user_id, lb.club_name, lb.display_name, lb.crest_id, lb.crest_color,
    lb.played, lb.won, lb.drawn, lb.lost, lb.goals_for, lb.goals_against, lb.goal_diff, lb.points, lb.avg_answer_ms
  from lb
  where lb.pos <= p_top
     or lb.user_id = p_user
     or exists (
       select 1 from me
       where me.pos > p_top
         and lb.pos > p_top
         and lb.pos between me.pos - p_around and me.pos + p_around
     )
  order by lb.pos;
$$;

-- Only the server may call it.
revoke execute on function public.leaderboard_page(date, date, uuid, integer, integer, uuid[]) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.leaderboard_page(date, date, uuid, integer, integer, uuid[]) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.leaderboard_page(date, date, uuid, integer, integer, uuid[]) to service_role';
  end if;
end $$;

commit;

-- The API must see the new signature at once.
notify pgrst, 'reload schema';
