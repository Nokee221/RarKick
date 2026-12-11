-- Daily Football Quiz: initial schema (docs/ARCHITECTURE.md § 3).
--
-- Security model: RLS is enabled on every table with NO policies, so the
-- browser (anon / authenticated roles) can read or write nothing directly.
-- All access goes through Next.js server routes using the service_role key.

create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Configuration
-- ---------------------------------------------------------------------------

create table public.app_config (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Content (managed by admins)
-- ---------------------------------------------------------------------------

create table public.categories (
  id   smallint generated always as identity primary key,
  slug text not null unique,
  name text not null
);

create table public.questions (
  id           uuid primary key default gen_random_uuid(),
  locale       text not null default 'bs',
  category_id  smallint not null references public.categories (id),
  prompt       text not null check (char_length(prompt) between 5 and 200),
  short_label  text not null check (char_length(short_label) between 2 and 40),
  status       text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  last_used_on date,
  created_at   timestamptz not null default now()
);
create index questions_pick_idx on public.questions (locale, status, last_used_on);

create table public.answers (
  id             uuid primary key default gen_random_uuid(),
  question_id    uuid not null references public.questions (id) on delete cascade,
  canonical      text not null check (char_length(canonical) between 1 and 60),
  editorial_tier smallint not null check (editorial_tier between 1 and 4),
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  unique (question_id, canonical),
  unique (id, question_id)
);

create table public.answer_aliases (
  id          bigint generated always as identity primary key,
  answer_id   uuid not null,
  question_id uuid not null,
  normalized  text not null check (normalized <> '' and normalized ~ '^[a-z0-9 ]+$'),
  unique (question_id, normalized),
  -- An alias always belongs to an answer of the same question.
  foreign key (answer_id, question_id) references public.answers (id, question_id) on delete cascade
);

create table public.crests (
  id        smallint generated always as identity primary key,
  file_path text not null unique,
  active    boolean not null default true
);

-- ---------------------------------------------------------------------------
-- Daily cycle
-- ---------------------------------------------------------------------------

create table public.daily_sets (
  date              date not null,
  locale            text not null default 'bs',
  opponent_name     text not null,
  opponent_crest_id smallint references public.crests (id),
  opponent_color    smallint not null check (opponent_color between 0 and 7),
  source            text not null check (source in ('manual', 'auto')),
  published         boolean not null default false,
  -- Set once the tier snapshot exists; the day is then frozen.
  prepared_at       timestamptz,
  created_at        timestamptz not null default now(),
  primary key (date, locale)
);

create table public.daily_set_questions (
  date        date not null,
  locale      text not null,
  position    smallint not null check (position between 0 and 7),
  question_id uuid not null references public.questions (id),
  primary key (date, locale, position),
  unique (date, locale, question_id),
  foreign key (date, locale) references public.daily_sets (date, locale) on delete cascade
);

create table public.daily_tier_snapshot (
  date        date not null,
  locale      text not null,
  answer_id   uuid not null references public.answers (id),
  question_id uuid not null references public.questions (id),
  tier        smallint not null check (tier between 1 and 4),
  source      text not null check (source in ('stats', 'editorial')),
  primary key (date, locale, answer_id),
  foreign key (date, locale) references public.daily_sets (date, locale) on delete cascade
);

create table public.answer_stats (
  question_id uuid not null references public.questions (id) on delete cascade,
  answer_id   uuid not null references public.answers (id) on delete cascade,
  count       integer not null default 0 check (count >= 0),
  primary key (question_id, answer_id)
);

create table public.question_totals (
  question_id   uuid primary key references public.questions (id) on delete cascade,
  total_answers integer not null default 0 check (total_answers >= 0)
);

create table public.stats_aggregated_days (
  date          date not null,
  locale        text not null,
  aggregated_at timestamptz not null default now(),
  primary key (date, locale)
);

-- ---------------------------------------------------------------------------
-- Players and matches
-- ---------------------------------------------------------------------------

create table public.clubs (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  name         citext not null unique check (char_length(name) between 3 and 24),
  display_name text not null check (char_length(display_name) between 2 and 20),
  crest_id     smallint references public.crests (id),
  crest_color  smallint not null check (crest_color between 0 and 7),
  created_at   timestamptz not null default now()
);

create table public.matches (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id) on delete cascade,
  date                date not null,
  locale              text not null default 'bs',
  status              text not null default 'in_progress' check (status in ('in_progress', 'finished')),
  current_position    smallint not null default 0 check (current_position between 0 and 8),
  ball_pos            smallint not null default 0 check (ball_pos between -9 and 9),
  goals_for           smallint not null default 0 check (goals_for >= 0),
  goals_against       smallint not null default 0 check (goals_against >= 0),
  question_started_at timestamptz,
  started_at          timestamptz not null default now(),
  finished_at         timestamptz,
  -- One match per player per day, enforced by the database.
  unique (user_id, date),
  foreign key (date, locale) references public.daily_sets (date, locale),
  check ((status = 'finished') = (finished_at is not null))
);
create index matches_finished_date_idx on public.matches (date) where status = 'finished';
create index matches_open_idx on public.matches (date) where status = 'in_progress';

create table public.match_answers (
  match_id    uuid not null references public.matches (id) on delete cascade,
  position    smallint not null check (position between 0 and 7),
  raw_input   text not null default '' check (char_length(raw_input) <= 60),
  normalized  text not null default '',
  answer_id   uuid references public.answers (id),
  tier        smallint not null check (tier between 0 and 4),
  delta       smallint not null,
  ball_after  smallint not null,
  goal        text check (goal in ('for', 'against')),
  timed_out   boolean not null default false,
  answered_at timestamptz not null default now(),
  -- One answer per question: a second submit fails here.
  primary key (match_id, position),
  check ((tier = 0) = (answer_id is null))
);

create table public.answer_reports (
  id          bigint generated always as identity primary key,
  match_id    uuid not null,
  position    smallint not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  normalized  text not null,
  status      text not null default 'pending' check (status in ('pending', 'alias', 'new', 'rejected')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  unique (match_id, position),
  foreign key (match_id, position) references public.match_answers (match_id, position) on delete cascade
);
create index answer_reports_queue_idx on public.answer_reports (status, question_id, normalized);

-- ---------------------------------------------------------------------------
-- Leaderboard (docs/ARCHITECTURE.md § 8)
-- Ordering: points, goal difference, goals for, wins. Full ties share a rank.
-- ---------------------------------------------------------------------------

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
  points        bigint
)
language sql
stable
set search_path = ''
as $$
  with totals as (
    select
      m.user_id,
      count(*)                                              as played,
      count(*) filter (where m.goals_for > m.goals_against)  as won,
      count(*) filter (where m.goals_for = m.goals_against)  as drawn,
      count(*) filter (where m.goals_for < m.goals_against)  as lost,
      sum(m.goals_for)                                      as goals_for,
      sum(m.goals_against)                                  as goals_against
    from public.matches m
    where m.status = 'finished'
      and (p_from is null or m.date >= p_from)
      and (p_to is null or m.date <= p_to)
    group by m.user_id
  )
  select
    rank() over (
      order by t.won * 3 + t.drawn desc,
               t.goals_for - t.goals_against desc,
               t.goals_for desc,
               t.won desc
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
    t.won * 3 + t.drawn
  from totals t
  join public.clubs c on c.user_id = t.user_id
  order by 1, c.name;
$$;

-- ---------------------------------------------------------------------------
-- Lock everything down for browser roles.
-- ---------------------------------------------------------------------------

alter table public.app_config            enable row level security;
alter table public.categories            enable row level security;
alter table public.questions             enable row level security;
alter table public.answers               enable row level security;
alter table public.answer_aliases        enable row level security;
alter table public.crests                enable row level security;
alter table public.daily_sets            enable row level security;
alter table public.daily_set_questions   enable row level security;
alter table public.daily_tier_snapshot   enable row level security;
alter table public.answer_stats          enable row level security;
alter table public.question_totals       enable row level security;
alter table public.stats_aggregated_days enable row level security;
alter table public.clubs                 enable row level security;
alter table public.matches               enable row level security;
alter table public.match_answers         enable row level security;
alter table public.answer_reports        enable row level security;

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
