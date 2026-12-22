-- Schedules the background jobs (docs/ARCHITECTURE.md § 6). NOT a migration:
-- run it once in the Supabase SQL Editor AFTER the app is live on Vercel,
-- because Supabase calls the app's public address.
--
-- Before running, replace the two values marked <...> below:
--   <APP_URL>      the app's address, e.g. https://dnevniderbi.com (no slash at the end)
--   <CRON_SECRET>  the same CRON_SECRET as in the Vercel environment variables
-- Both are stored in Supabase Vault (encrypted), not in the job definitions.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<APP_URL>', 'app_url');
select vault.create_secret('<CRON_SECRET>', 'cron_secret');

-- Calls POST <APP_URL><path> with the secret. The job keeps running on the
-- server even if this call stops waiting.
create or replace function public.call_job(p_path text)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url') || p_path,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 300000
  );
$$;
revoke execute on function public.call_job(text) from public, anon, authenticated;

-- Daily job every 10 minutes: closes abandoned matches, AI verdicts,
-- closes finished days, prepares today.
select cron.schedule('dnevni-posao', '*/10 * * * *', $$ select public.call_job('/api/cron/daily') $$);

-- Up to 8 new AI questions (Claude Sonnet) every night at 01:30 UTC (02:30 or 03:30 in Sarajevo).
select cron.schedule('nocna-pitanja', '30 1 * * *', $$ select public.call_job('/api/cron/questions?model=sonnet') $$);

-- To check:  select * from cron.job;  select * from cron.job_run_details order by start_time desc limit 10;
-- To stop:   select cron.unschedule('dnevni-posao'); select cron.unschedule('nocna-pitanja');

-- Daily reminder at 17:00 UTC (18:00 in Sarajevo in winter, 19:00 in summer)
-- to players who allowed notifications and have not played yet.
select cron.schedule('podsjetnik', '0 17 * * *', $$ select public.call_job('/api/cron/remind') $$);

-- To move the jobs to another address later (run only this, not the whole file):
--   select vault.update_secret((select id from vault.secrets where name = 'app_url'), 'https://dnevniderbi.com');
