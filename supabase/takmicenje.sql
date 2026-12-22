-- Turns the "Takmičenje" tab on (run in the SQL Editor when it should appear).
-- Running it again updates it. Everyone with the admin role is left out; to
-- disqualify a player, add their user id to "excluded".
-- To turn it off: delete from public.app_config where key = 'competition';

insert into public.app_config (key, value)
select 'competition', jsonb_build_object(
  'name', 'Takmičenje',
  'from', '2027-01-02',
  'to',   '2027-02-01',
  'excluded', coalesce((select jsonb_agg(u.id) from auth.users u where u.raw_app_meta_data ->> 'role' = 'admin'), '[]'::jsonb)
)
on conflict (key) do update set value = excluded.value, updated_at = now();
