-- "El Clasico" (1 on 1, live): one row per duel, found by its code. The whole state
-- lives in `state` (jsonb); `rev` makes every write conditional, so two players
-- acting at the same moment never overwrite each other.
-- Nothing here touches the daily match, its table or its statistics.
-- Run after 20261223000100_rush.sql. The mode stays closed until app_config
-- "duel" says {"open": true}; until then only the testers listed in app_config
-- "rush" can play it. Opening "Put do vrha" does not open this mode.

begin;

create table public.duels (
  code       text primary key check (code ~ '^[A-Z0-9]{5}$'),
  host       uuid not null references auth.users (id) on delete cascade,
  guest      uuid references auth.users (id) on delete cascade,
  rev        integer not null default 0,
  state      jsonb not null,
  -- Last sign of life of each player's page.
  host_seen  timestamptz not null default now(),
  guest_seen timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (guest <> host)
);
create index duels_host_idx on public.duels (host, created_at desc);
create index duels_guest_idx on public.duels (guest, created_at desc);
create index duels_created_idx on public.duels (created_at);

-- Only the server may use it.
alter table public.duels enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.duels from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on public.duels to service_role';
  end if;
end $$;

insert into public.app_config (key, value) values ('duel', '{"open": false}')
on conflict (key) do nothing;

commit;

notify pgrst, 'reload schema';
