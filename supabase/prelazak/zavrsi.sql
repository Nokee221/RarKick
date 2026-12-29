-- Second script for the new database, after the data has been copied: numbering goes on from the
-- last copied row, and the database learns how many rows it has. takmicenje.sql and the check follow it.
do $$
begin
  if coalesce(obj_description(to_regclass('public.app_config'), 'pg_class'), '') <> 'DnevniDerbi: nova baza' then
    raise exception 'STANI: ovo nije nova baza DnevniDerbi. Ništa nije promijenjeno.';
  end if;
  if not exists (select 1 from public.clubs) or not exists (select 1 from public.answer_aliases) then
    raise exception 'STANI: podaci još nisu preneseni. Ništa nije promijenjeno.';
  end if;
end $$;

alter table public.categories alter column id set generated always;
alter table public.crests alter column id set generated always;
alter table public.answer_aliases alter column id set generated always;
select setval(pg_get_serial_sequence('public.categories', 'id'), (select max(id) from public.categories));
select setval(pg_get_serial_sequence('public.crests', 'id'), (select max(id) from public.crests));
select setval(pg_get_serial_sequence('public.answer_aliases', 'id'), (select max(id) from public.answer_aliases));
analyze;
