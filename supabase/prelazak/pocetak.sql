-- Start of the first script for the new database; the migrations follow it.
-- Stops at once in a project that already has tables, so it can never land in another app's database.
do $$
begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')) then
    raise exception 'STANI: ova baza nije prazna. Otvori projekat DnevniDerbi i pokreni tamo. Ništa nije promijenjeno.';
  end if;
end $$;
