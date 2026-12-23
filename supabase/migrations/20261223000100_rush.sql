-- "Zidare" (docs/ZIDARE.md): one row per run. The match being played lives in
-- `match` (jsonb), because its answers are not needed once it is over; `rev`
-- makes every write conditional, so a double submit can never count twice.
-- Nothing here touches the daily match, its table or its statistics.
-- The mode stays closed until app_config "rush" says {"open": true}.

begin;

create table public.rush_runs (
  id            uuid primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  date          date not null,
  -- 1, 2, 3 …: the unique key is the daily limit's guard against double starts.
  attempt       smallint not null check (attempt >= 1),
  status        text not null default 'in_progress' check (status in ('in_progress', 'finished')),
  rev           integer not null default 0,
  wins          smallint not null default 0 check (wins >= 0),
  draws         smallint not null default 0 check (draws >= 0),
  goals_for     smallint not null default 0 check (goals_for >= 0),
  goals_against smallint not null default 0 check (goals_against >= 0),
  answers       integer not null default 0,
  answer_ms     bigint not null default 0,
  used          uuid[] not null default '{}',
  match         jsonb not null,
  started_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, date, attempt)
);
create unique index rush_runs_open_idx on public.rush_runs (user_id) where status = 'in_progress';
create index rush_runs_best_idx on public.rush_runs (user_id, wins desc) where wins > 0;

-- Answers the lists did not know, one row per text: reviewed in bulk so the lists grow.
create table public.rush_misses (
  question_id uuid not null references public.questions (id) on delete cascade,
  normalized  text not null check (normalized <> '' and char_length(normalized) <= 120),
  raw_input   text not null,
  count       integer not null default 1,
  last_at     timestamptz not null default now(),
  primary key (question_id, normalized)
);

alter table public.rush_runs enable row level security;
alter table public.rush_misses enable row level security;

create function public.rush_miss(p_question uuid, p_normalized text, p_raw text)
returns void
language sql
set search_path = ''
as $$
  insert into public.rush_misses (question_id, normalized, raw_input)
  values (p_question, p_normalized, p_raw)
  on conflict (question_id, normalized) do update
    set count = public.rush_misses.count + 1, last_at = now();
$$;

-- The record table: each player's best run. Wins first, then goal difference,
-- goals scored, faster answers, and whoever got there earlier.
-- A run still being played counts with the matches it has finished.
create function public.rush_table(p_user uuid, p_top integer, p_around integer, p_skip uuid[] default '{}')
returns table (
  pos          bigint,
  total        bigint,
  user_id      uuid,
  club_name    text,
  display_name text,
  crest_id     smallint,
  crest_color  smallint,
  wins         smallint,
  goal_diff    integer,
  date         date
)
language sql
stable
set search_path = ''
as $$
  with best as (
    select distinct on (r.user_id)
      r.user_id, r.wins, r.goals_for - r.goals_against as goal_diff, r.goals_for,
      r.answer_ms::numeric / greatest(r.answers, 1) as speed, r.updated_at, r.date
    from public.rush_runs r
    where r.wins > 0 and r.user_id <> all (coalesce(p_skip, '{}'::uuid[]))
    order by r.user_id, r.wins desc, r.goals_for - r.goals_against desc, r.goals_for desc,
             r.answer_ms::numeric / greatest(r.answers, 1), r.updated_at
  ),
  ranked as (
    select row_number() over (order by b.wins desc, b.goal_diff desc, b.goals_for desc, b.speed, b.updated_at, b.user_id) as pos,
           count(*) over () as total,
           b.user_id, c.name::text as club_name, c.display_name, c.crest_id, c.crest_color, b.wins, b.goal_diff::integer as goal_diff, b.date
    from best b
    join public.clubs c on c.user_id = b.user_id
  ),
  me as (select r.pos from ranked r where r.user_id = p_user)
  select r.*
  from ranked r
  where r.pos <= p_top
     or r.user_id = p_user
     or exists (select 1 from me where me.pos > p_top and r.pos > p_top and r.pos between me.pos - p_around and me.pos + p_around)
  order by r.pos;
$$;

-- Only the server may use any of this.
revoke execute on function public.rush_miss(uuid, text, text) from public;
revoke execute on function public.rush_table(uuid, integer, integer, uuid[]) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.rush_runs, public.rush_misses from anon, authenticated';
    execute 'revoke execute on function public.rush_miss(uuid, text, text) from anon, authenticated';
    execute 'revoke execute on function public.rush_table(uuid, integer, integer, uuid[]) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on public.rush_runs, public.rush_misses to service_role';
    execute 'grant execute on function public.rush_miss(uuid, text, text) to service_role';
    execute 'grant execute on function public.rush_table(uuid, integer, integer, uuid[]) to service_role';
  end if;
end $$;

insert into public.app_config (key, value) values ('rush', '{"open": false, "runsPerDay": 3}')
on conflict (key) do nothing;

commit;

notify pgrst, 'reload schema';
