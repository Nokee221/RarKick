-- Admin screens and verdicts on unrecognized answers (docs/ARCHITECTURE.md § 11).

-- Where a question came from: written by an admin or made by AI ahead of time.
alter table public.questions
  add column source text not null default 'manual' check (source in ('manual', 'ai'));

-- One verdict per unrecognized answer (question + normalized text). It applies
-- to everyone who typed it, before and after.
create table public.answer_verdicts (
  question_id uuid not null references public.questions (id) on delete cascade,
  normalized  text not null check (normalized <> ''),
  verdict     text not null check (verdict in ('alias', 'new', 'wrong', 'unsure')),
  answer_id   uuid references public.answers (id) on delete set null,
  tier        smallint check (tier between 1 and 4),
  decided_by  text not null check (decided_by in ('ai', 'admin')),
  model       text,
  decided_at  timestamptz not null default now(),
  primary key (question_id, normalized),
  check ((verdict in ('alias', 'new')) = (answer_id is not null))
);
alter table public.answer_verdicts enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.answer_verdicts from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on public.answer_verdicts to service_role';
  end if;
end $$;

-- Unrecognized answers since a date, one row per question and text, with how
-- many players typed it. Answers with a final verdict are left out; 'unsure'
-- ones stay in the list for the admin.
create function public.unrecognized_answers(p_since date)
returns table (
  question_id uuid,
  prompt      text,
  normalized  text,
  sample      text,
  players     bigint,
  last_date   date,
  verdict     text
)
language sql
stable
set search_path = ''
as $$
  select q.id, q.prompt, a.normalized, min(a.raw_input), count(*), max(m.date), v.verdict
  from public.match_answers a
  join public.matches m on m.id = a.match_id
  join public.daily_set_questions d on d.date = m.date and d.locale = m.locale and d.position = a.position
  join public.questions q on q.id = d.question_id
  left join public.answer_verdicts v on v.question_id = q.id and v.normalized = a.normalized
  where a.tier = 0
    and not a.timed_out
    and a.normalized <> ''
    and m.date >= p_since
    and (v.verdict is null or v.verdict = 'unsure')
  group by q.id, q.prompt, a.normalized, v.verdict
  order by count(*) desc, max(m.date) desc;
$$;

-- Records a verdict in one transaction and returns the answer id it points to.
--   alias: the text becomes a spelling of an existing answer.
--   new:   a new correct answer with the given tier; prepared days from
--          p_from_date on that use the question get it in their snapshot, so
--          it counts the same for everyone that day.
--   wrong / unsure: no answer; a spelling added by an earlier verdict is removed.
create function public.record_verdict(
  p_question_id uuid, p_normalized text, p_verdict text, p_answer_id uuid,
  p_canonical text, p_canonical_normalized text, p_tier smallint,
  p_decided_by text, p_model text, p_from_date date
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_answer uuid := p_answer_id;
  v_old public.answer_verdicts;
begin
  select * into v_old from public.answer_verdicts where question_id = p_question_id and normalized = p_normalized;

  if v_old.verdict in ('alias', 'new') then
    delete from public.answer_aliases
    where question_id = p_question_id and normalized = p_normalized and answer_id = v_old.answer_id;
  end if;

  if p_verdict = 'new' then
    insert into public.answers (question_id, canonical, editorial_tier)
    values (p_question_id, p_canonical, p_tier)
    returning id into v_answer;
    insert into public.answer_aliases (answer_id, question_id, normalized)
    values (v_answer, p_question_id, p_canonical_normalized)
    on conflict do nothing;
    insert into public.daily_tier_snapshot (date, locale, answer_id, question_id, tier, source)
    select d.date, d.locale, v_answer, p_question_id, p_tier, 'editorial'
    from public.daily_set_questions d
    join public.daily_sets s on s.date = d.date and s.locale = d.locale and s.prepared_at is not null
    where d.question_id = p_question_id and d.date >= p_from_date;
  elsif p_verdict = 'alias' then
    if not exists (select 1 from public.answers where id = v_answer and question_id = p_question_id) then
      raise exception 'answer % does not belong to question %', v_answer, p_question_id;
    end if;
  else
    v_answer := null;
  end if;

  if v_answer is not null then
    insert into public.answer_aliases (answer_id, question_id, normalized)
    values (v_answer, p_question_id, p_normalized)
    on conflict (question_id, normalized) do update set answer_id = excluded.answer_id;
  end if;

  insert into public.answer_verdicts (question_id, normalized, verdict, answer_id, tier, decided_by, model, decided_at)
  values (p_question_id, p_normalized, p_verdict, v_answer,
          case when p_verdict = 'new' then p_tier end, p_decided_by, p_model, now())
  on conflict (question_id, normalized) do update set
    verdict = excluded.verdict, answer_id = excluded.answer_id, tier = excluded.tier,
    decided_by = excluded.decided_by, model = excluded.model, decided_at = excluded.decided_at;

  return v_answer;
end;
$$;

revoke execute on function public.unrecognized_answers(date) from public;
revoke execute on function public.record_verdict(uuid, text, text, uuid, text, text, smallint, text, text, date) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.unrecognized_answers(date) from anon, authenticated';
    execute 'revoke execute on function public.record_verdict(uuid, text, text, uuid, text, text, smallint, text, text, date) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.unrecognized_answers(date) to service_role';
    execute 'grant execute on function public.record_verdict(uuid, text, text, uuid, text, text, smallint, text, text, date) to service_role';
  end if;
end $$;
