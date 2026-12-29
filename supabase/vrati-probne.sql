-- Only if something went wrong: brings back everything brisanje-probnih.sql deleted.
-- Leaves what is there now alone, and skips players who have deleted their account since.

begin;

insert into public.matches
  select k.* from kopija.matches k where exists (select 1 from auth.users u where u.id = k.user_id)
  on conflict do nothing;
insert into public.match_answers
  select k.* from kopija.match_answers k where exists (select 1 from public.matches m where m.id = k.match_id)
  on conflict do nothing;
insert into public.rush_runs
  select k.* from kopija.rush_runs k where exists (select 1 from auth.users u where u.id = k.user_id)
  on conflict do nothing;
insert into public.duels
  select k.* from kopija.duels k
  where exists (select 1 from auth.users u where u.id = k.host) and (k.guest is null or exists (select 1 from auth.users u where u.id = k.guest))
  on conflict do nothing;

commit;

analyze public.matches;
analyze public.match_answers;

select (select count(*) from public.matches) as utakmica, (select count(*) from public.match_answers) as odgovora,
       (select count(*) from public.rush_runs) as put_do_vrha, (select count(*) from public.duels) as jedan_na_jedan;
