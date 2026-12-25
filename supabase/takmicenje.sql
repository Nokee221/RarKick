-- Sets the prize competition: 2.1.-31.1.2027. Run in the SQL Editor in the
-- night before 2.1.2027, after the test results are deleted, but only after the version that shows one table is published.
-- Players see a single table, "Januar", while it runs; nothing before the start.
-- Running it again updates it. Everyone with the admin role is left out; to
-- disqualify a player, add their user id to "excluded".
-- To turn it off: delete from public.app_config where key = 'competition';

insert into public.app_config (key, value)
select 'competition', jsonb_build_object(
  'name', 'Januar',
  'from', '2027-01-02',
  'to',   '2027-01-31',
  'excluded', coalesce((select jsonb_agg(u.id) from auth.users u where u.raw_app_meta_data ->> 'role' = 'admin'), '[]'::jsonb)
)
on conflict (key) do update set value = excluded.value, updated_at = now();
