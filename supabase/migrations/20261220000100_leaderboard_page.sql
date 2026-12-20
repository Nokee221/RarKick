-- The leaderboard used to reach the server whole (every club) on each view of
-- "Danas" and "Tabela", so database egress grew with the square of the players.
-- leaderboard_page returns only what the screens show: the top p_top rows, the
-- player's own row and, when they are outside the top, p_around rows on each
-- side. Every row carries its position and the total number of clubs.
-- Rules and order are those of public.leaderboard (ties ordered by club name).

create or replace function public.leaderboard_page(
  p_from   date,
  p_to     date,
  p_user   uuid,
  p_top    integer,
  p_around integer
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
      l.*
    from public.leaderboard(p_from, p_to) l
  ),
  me as (
    select lb.pos from lb where lb.user_id = p_user
  )
  select
    lb.pos, lb.total, lb.rank, lb.user_id, lb.club_name, lb.display_name, lb.crest_id, lb.crest_color,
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

-- Only the server may call it, like every other table and function here.
revoke execute on function public.leaderboard_page(date, date, uuid, integer, integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.leaderboard_page(date, date, uuid, integer, integer) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.leaderboard_page(date, date, uuid, integer, integer) to service_role';
  end if;
end $$;
