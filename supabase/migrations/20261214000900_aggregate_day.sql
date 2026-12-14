-- Closing a day: answer statistics (docs/ARCHITECTURE.md § 5–6).
-- A day is aggregated once, after midnight, when none of its matches is open.
-- From then on it is final: no more corrections (rescore skips it).

-- Days before p_before that were played (prepared) and are not aggregated yet.
create function public.days_to_aggregate(p_before date)
returns table (date date, locale text)
language sql
stable
set search_path = ''
as $$
  select s.date, s.locale
  from public.daily_sets s
  where s.date < p_before
    and s.prepared_at is not null
    and not exists (select 1 from public.stats_aggregated_days g where g.date = s.date and g.locale = s.locale)
  order by s.date;
$$;

-- Adds one day's answers to the statistics, in one transaction.
--   answer_stats:    +1 per recognized answer
--   question_totals: +1 per answer that was given (wrong ones included,
--                    timeouts left out: the player said nothing)
-- Returns false, and changes nothing, if the day is already aggregated or
-- still has an open match.
create function public.aggregate_day(p_date date, p_locale text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.matches where date = p_date and locale = p_locale and status = 'in_progress') then
    return false;
  end if;

  insert into public.stats_aggregated_days (date, locale) values (p_date, p_locale)
  on conflict do nothing;
  if not found then
    return false;
  end if;

  insert into public.answer_stats (question_id, answer_id, count)
  select d.question_id, a.answer_id, count(*)
  from public.match_answers a
  join public.matches m on m.id = a.match_id
  join public.daily_set_questions d on d.date = m.date and d.locale = m.locale and d.position = a.position
  where m.date = p_date and m.locale = p_locale and a.answer_id is not null
  group by d.question_id, a.answer_id
  on conflict (question_id, answer_id) do update set count = public.answer_stats.count + excluded.count;

  insert into public.question_totals (question_id, total_answers)
  select d.question_id, count(*)
  from public.match_answers a
  join public.matches m on m.id = a.match_id
  join public.daily_set_questions d on d.date = m.date and d.locale = m.locale and d.position = a.position
  where m.date = p_date and m.locale = p_locale and not a.timed_out
  group by d.question_id
  on conflict (question_id) do update set total_answers = public.question_totals.total_answers + excluded.total_answers;

  return true;
end;
$$;

revoke execute on function public.days_to_aggregate(date) from public;
revoke execute on function public.aggregate_day(date, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.days_to_aggregate(date) from anon, authenticated';
    execute 'revoke execute on function public.aggregate_day(date, text) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.days_to_aggregate(date) to service_role';
    execute 'grant execute on function public.aggregate_day(date, text) to service_role';
  end if;
end $$;
