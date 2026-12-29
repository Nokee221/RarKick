-- Start of the third script (schedule.sql follows): only in the new database.
do $$
begin
  if coalesce(obj_description(to_regclass('public.app_config'), 'pg_class'), '') <> 'DnevniDerbi: nova baza' then
    raise exception 'STANI: ovo nije nova baza DnevniDerbi. Ništa nije promijenjeno.';
  end if;
end $$;
