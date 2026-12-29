-- Deletes the results of the test period: daily matches up to and including 1.1.2027
-- with their answers, and test games of both new modes. Run in the SQL Editor on
-- 31.12.2026 or later, after `npm run kopija`.
-- Stays: accounts, clubs, questions, answer lists, VAR verdicts and the marks of which
-- questions were used, so none of them comes again in January.
-- Everything deleted is first put aside in the schema "kopija", in the same transaction;
-- vrati-probne.sql brings it back. Matches from 2.1. on are never touched, so it can be run again.

begin;
set local lock_timeout = '10s';

do $$
begin
  if (now() at time zone 'Europe/Sarajevo')::date < '2026-12-31' then
    raise exception 'Prerano: utakmica za 30.12. se još igra. Pokreni 31.12. ili kasnije. Ništa nije obrisano.';
  end if;
end $$;

lock table public.matches, public.match_answers, public.rush_runs, public.duels in share row exclusive mode;

do $$
begin
  if exists (select 1 from public.matches where date < '2027-01-02' and status = 'in_progress') then
    raise exception 'Neka utakmica je još otvorena. Zatvori se sama do 00:30, pa pokreni ponovo. Ništa nije obrisano.';
  end if;
end $$;

-- Not reachable from outside: only the SQL Editor sees this schema.
create schema if not exists kopija;
revoke all on schema kopija from public;
create table if not exists kopija.matches (like public.matches);
create table if not exists kopija.match_answers (like public.match_answers);
create table if not exists kopija.rush_runs (like public.rush_runs);
create table if not exists kopija.duels (like public.duels);
alter table kopija.matches enable row level security;
alter table kopija.match_answers enable row level security;
alter table kopija.rush_runs enable row level security;
alter table kopija.duels enable row level security;

create temp table za_brisanje on commit drop as select id from public.matches where date < '2027-01-02';
create temp table za_brisanje_put on commit drop as select id from public.rush_runs where date < '2027-01-02';
create temp table za_brisanje_duel on commit drop as
  select code from public.duels where created_at < timestamp '2027-01-02' at time zone 'Europe/Sarajevo';

-- A second run replaces what it puts aside again and keeps the rest.
delete from kopija.matches where id in (select id from za_brisanje);
delete from kopija.match_answers where match_id in (select id from za_brisanje);
delete from kopija.rush_runs where id in (select id from za_brisanje_put);
delete from kopija.duels where code in (select code from za_brisanje_duel);

insert into kopija.matches select * from public.matches where id in (select id from za_brisanje);
insert into kopija.match_answers select * from public.match_answers where match_id in (select id from za_brisanje);
insert into kopija.rush_runs select * from public.rush_runs where id in (select id from za_brisanje_put);
insert into kopija.duels select * from public.duels where code in (select code from za_brisanje_duel);

-- match_answers go with their match.
delete from public.matches where id in (select id from za_brisanje);
delete from public.rush_runs where id in (select id from za_brisanje_put);
delete from public.duels where code in (select code from za_brisanje_duel);

commit;

-- The tables are suddenly almost empty: let the database know at once.
analyze public.matches;
analyze public.match_answers;
analyze public.rush_runs;
analyze public.duels;

select 'Dnevne utakmice' as sta, (select count(*) from kopija.matches) as u_kopiji, (select count(*) from public.matches where date < '2027-01-02') as ostalo
union all select 'Njihovi odgovori', (select count(*) from kopija.match_answers), (select count(*) from public.match_answers a join public.matches m on m.id = a.match_id where m.date < '2027-01-02')
union all select 'Put do vrha', (select count(*) from kopija.rush_runs), (select count(*) from public.rush_runs where date < '2027-01-02')
union all select '1 na 1', (select count(*) from kopija.duels), (select count(*) from public.duels where created_at < timestamp '2027-01-02' at time zone 'Europe/Sarajevo');
