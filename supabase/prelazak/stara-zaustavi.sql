-- In the OLD database, right before the last copy: its background jobs stop, so nothing changes
-- while the data is copied. Its data stays as it is.
do $$
begin
  if to_regclass('public.rush_runs') is null or to_regclass('cron.job') is null then
    raise exception 'STANI: ovo nije stara baza igre. Ništa nije promijenjeno.';
  end if;
  if obj_description(to_regclass('public.app_config'), 'pg_class') = 'DnevniDerbi: nova baza' then
    raise exception 'STANI: ovo je nova baza. Ova skripta ide u staru. Ništa nije promijenjeno.';
  end if;
end $$;
select cron.unschedule(jobid) from cron.job where jobname in ('dnevni-posao', 'podsjetnik');
select count(*) as poslova_ostalo from cron.job;
