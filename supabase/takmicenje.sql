-- Sets the prize competition: 2.1.-31.1.2027. Run in the SQL Editor on 31.12. or 1.1.,
-- after brisanje-probnih.sql.
-- Players see a single table, "Januar", while it runs; nothing before the start.
-- Everyone with the admin role is left out, and the clubs in the list below. To leave
-- out or disqualify another club, add its name to the list and run it again.
-- A name that does not exist stops the script, so a typing mistake cannot go unnoticed.
-- To turn it off: delete from public.app_config where key = 'competition';

do $$
declare
  klubovi text[] := array['FK TEST', 'UPISI ADEMOV KLUB'];
  fali text;
begin
  select string_agg(n, ', ') into fali
  from unnest(klubovi) n where not exists (select 1 from public.clubs c where lower(c.name::text) = lower(n));
  if fali is not null then
    raise exception 'Nema kluba s nazivom: %. Takmičenje nije uključeno.', fali;
  end if;

  insert into public.app_config (key, value)
  select 'competition', jsonb_build_object(
    'name', 'Januar',
    'from', '2027-01-02',
    'to',   '2027-01-31',
    'excluded', coalesce((
      select jsonb_agg(id) from (
        select u.id from auth.users u where u.raw_app_meta_data ->> 'role' = 'admin'
        union
        select c.user_id from public.clubs c where lower(c.name::text) in (select lower(n) from unnest(klubovi) n)
      ) x), '[]'::jsonb)
  )
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

select value ->> 'name' as naziv, value ->> 'from' as od, value ->> 'to' as "do",
       (select string_agg(coalesce(c.name::text, 'nalog bez kluba'), ', ')
        from jsonb_array_elements_text(value -> 'excluded') e left join public.clubs c on c.user_id = e::uuid) as ne_takmice_se
from public.app_config where key = 'competition';
