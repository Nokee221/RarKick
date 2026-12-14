-- Re-scoring matches after a verdict (docs/GAME_DESIGN.md § 10, docs/ARCHITECTURE.md § 11).
-- When an unrecognized answer is accepted (or a verdict changes), every match
-- of a day that is not aggregated yet is replayed with the new result.

-- When the match's result was last corrected by a verdict (shown to the player).
alter table public.matches add column corrected_at timestamptz;

-- The answer's result was set by a verdict, not by the list at play time.
-- Only such answers follow a later change of the verdict.
alter table public.match_answers add column by_verdict boolean not null default false;

-- Answers whose stored result differs from what the verdict on their text says.
-- Only unrecognized answers (tier 0) and answers set by an earlier verdict are
-- considered, so an answer the list recognized at play time is never touched.
-- Days the daily job has aggregated are final and left out.
create function public.answers_to_rescore(p_from date)
returns table (match_id uuid, "position" smallint, answer_id uuid, tier smallint)
language sql
stable
set search_path = ''
as $$
  select a.match_id, a.position,
         case when s.tier is null then null else v.answer_id end,
         coalesce(s.tier, 0)::smallint
  from public.match_answers a
  join public.matches m on m.id = a.match_id
  join public.daily_set_questions d on d.date = m.date and d.locale = m.locale and d.position = a.position
  join public.answer_verdicts v on v.question_id = d.question_id and v.normalized = a.normalized
  left join public.daily_tier_snapshot s on s.date = m.date and s.locale = m.locale and s.answer_id = v.answer_id
  where m.date >= p_from
    and not a.timed_out
    and (a.tier = 0 or a.by_verdict)
    and not exists (select 1 from public.stats_aggregated_days g where g.date = m.date and g.locale = m.locale)
    and (a.tier <> coalesce(s.tier, 0)
         or a.answer_id is distinct from (case when s.tier is null then null else v.answer_id end))
  order by a.match_id, a.position;
$$;

-- Writes a replayed match in one transaction. p_position is the match's
-- current_position when it was replayed: if the player answered in between,
-- nothing is written and the next run tries again.
create function public.rescore_match(p_match_id uuid, p_position smallint, p_answers jsonb, p_match jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.matches set
    ball_pos      = (p_match->>'ball_pos')::smallint,
    goals_for     = (p_match->>'goals_for')::smallint,
    goals_against = (p_match->>'goals_against')::smallint,
    corrected_at  = now()
  where id = p_match_id
    and current_position = p_position;

  if not found then
    return false;
  end if;

  update public.match_answers a set
    answer_id  = x.answer_id,
    tier       = x.tier,
    delta      = x.delta,
    ball_after = x.ball_after,
    goal       = x.goal,
    by_verdict = x.by_verdict
  from jsonb_to_recordset(p_answers) as x(
    "position" smallint, answer_id uuid, tier smallint, delta smallint,
    ball_after smallint, goal text, by_verdict boolean
  )
  where a.match_id = p_match_id and a.position = x.position;

  return true;
end;
$$;

revoke execute on function public.answers_to_rescore(date) from public;
revoke execute on function public.rescore_match(uuid, smallint, jsonb, jsonb) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.answers_to_rescore(date) from anon, authenticated';
    execute 'revoke execute on function public.rescore_match(uuid, smallint, jsonb, jsonb) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.answers_to_rescore(date) to service_role';
    execute 'grant execute on function public.rescore_match(uuid, smallint, jsonb, jsonb) to service_role';
  end if;
end $$;
