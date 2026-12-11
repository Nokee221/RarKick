-- Atomic writes for the game. The rules themselves live in TypeScript
-- (src/domain); these functions only store their result in one transaction,
-- so two requests can never both succeed for the same step.

-- Records one or more answers and the new match state.
-- Succeeds only if the match is still in progress at p_from_position.
create function public.apply_answers(p_match_id uuid, p_from_position smallint, p_answers jsonb, p_match jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.matches set
    status              = p_match->>'status',
    current_position    = (p_match->>'current_position')::smallint,
    ball_pos            = (p_match->>'ball_pos')::smallint,
    goals_for           = (p_match->>'goals_for')::smallint,
    goals_against       = (p_match->>'goals_against')::smallint,
    question_started_at = null,
    finished_at         = case when p_match->>'status' = 'finished' then now() else null end
  where id = p_match_id
    and status = 'in_progress'
    and current_position = p_from_position;

  if not found then
    return false;
  end if;

  insert into public.match_answers
    (match_id, position, raw_input, normalized, answer_id, tier, delta, ball_after, goal, timed_out)
  select p_match_id, a.position, coalesce(a.raw_input, ''), coalesce(a.normalized, ''), a.answer_id,
         a.tier, a.delta, a.ball_after, a.goal, a.timed_out
  from jsonb_to_recordset(p_answers) as a(
    position smallint, raw_input text, normalized text, answer_id uuid,
    tier smallint, delta smallint, ball_after smallint, goal text, timed_out boolean
  );

  return true;
end;
$$;

-- Freezes a day: the set, its questions and the tier snapshot.
-- Does nothing (returns false) if the day is already prepared.
create function public.prepare_day(
  p_date date, p_locale text, p_opponent jsonb, p_source text, p_question_ids uuid[], p_snapshot jsonb
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  -- Serialize concurrent preparations of the same day.
  perform pg_advisory_xact_lock(hashtext('prepare_day:' || p_date::text || ':' || p_locale));

  if exists (select 1 from public.daily_sets
             where date = p_date and locale = p_locale and prepared_at is not null) then
    return false;
  end if;

  -- An unpublished draft never goes live: the automatic set replaces it.
  if p_source = 'auto' then
    delete from public.daily_sets where date = p_date and locale = p_locale and not published;
  end if;

  insert into public.daily_sets (date, locale, opponent_name, opponent_crest_id, opponent_color, source, published)
  values (p_date, p_locale, p_opponent->>'name', (p_opponent->>'crest_id')::smallint,
          (p_opponent->>'color')::smallint, p_source, true)
  on conflict (date, locale) do nothing;

  insert into public.daily_set_questions (date, locale, position, question_id)
  select p_date, p_locale, (q.ord - 1)::smallint, q.id
  from unnest(p_question_ids) with ordinality as q(id, ord)
  on conflict do nothing;

  insert into public.daily_tier_snapshot (date, locale, answer_id, question_id, tier, source)
  select p_date, p_locale, s.answer_id, s.question_id, s.tier, s.source
  from jsonb_to_recordset(p_snapshot) as s(answer_id uuid, question_id uuid, tier smallint, source text);

  update public.questions set last_used_on = p_date where id = any (p_question_ids);
  update public.daily_sets set prepared_at = now() where date = p_date and locale = p_locale;
  return true;
end;
$$;

revoke execute on function public.apply_answers(uuid, smallint, jsonb, jsonb) from public;
revoke execute on function public.prepare_day(date, text, jsonb, text, uuid[], jsonb) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.apply_answers(uuid, smallint, jsonb, jsonb) from anon, authenticated';
    execute 'revoke execute on function public.prepare_day(date, text, jsonb, text, uuid[], jsonb) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.apply_answers(uuid, smallint, jsonb, jsonb) to service_role';
    execute 'grant execute on function public.prepare_day(date, text, jsonb, text, uuid[], jsonb) to service_role';
  end if;
end $$;
