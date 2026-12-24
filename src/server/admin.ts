/* eslint-disable @typescript-eslint/no-explicit-any -- untyped Supabase rows, each is mapped to a typed shape right where it is read. */
import "server-only";

import {
  checkDailySet,
  parseAnswer,
  parseQuestion,
  parseVerdict,
  QUESTION_STATUSES,
  spellingConflict,
  spellings,
  type AnswerInput,
  type FieldErrors,
  type QuestionStatus,
} from "@/domain/admin";
import { competitionPhase, type CompetitionPhase } from "@/domain/competition";
import type { AnswerDefinition } from "@/domain/matchAnswer";
import { normalizeAnswer } from "@/domain/normalize";
import { pickOpponent } from "@/domain/opponent";
import { buildStats, type Stats } from "@/domain/stats";
import { parseRush, rushPool } from "@/domain/rush";
import { daysCovered } from "@/domain/stock";
import { addDays, localDate } from "@/domain/time";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { currentUser } from "@/lib/supabase/session";
import { GameError } from "./game";
import { repo } from "./http";
import type { LeaderboardRow } from "./repo";
import { rescoreMatches } from "./rescore";
import { decideMiss, listMisses } from "./rushReview";
import { toLeaderboardRow } from "./supabaseRepo";

const LOCALE = "bs";
const DAYS_SHOWN = 15;
const UNRECOGNIZED_DAYS = 7;

export async function requireAdmin(): Promise<string> {
  const user = await currentUser();
  if (!user) throw new GameError("unauthorized", 401);
  if (!user.admin) throw new GameError("forbidden", 403);
  return user.id;
}

function db() {
  return supabaseAdmin();
}

function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

function invalid(errors: FieldErrors): never {
  throw new GameError("invalid_input", 400, { fields: errors });
}

async function today(): Promise<string> {
  const config = await repo().getConfig();
  return localDate(new Date(), config.timezone);
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export interface Overview {
  today: string;
  /** Today's set exists (someone opened the game or the morning job ran). */
  todayReady: boolean;
  /** Further days the unused questions cover (after today when today is ready). */
  daysCovered: number;
  categories: Array<{ id: number; name: string; ready: number; total: number }>;
  varPending: number;
}

export async function overview(): Promise<Overview> {
  const config = await repo().getConfig();
  const day = localDate(new Date(), config.timezone);
  const cutoff = addDays(day, -config.questionRepeatDays);
  const [categories, questions, set, unrecognized] = await Promise.all([
    db().from("categories").select("id, name").order("id"),
    all((a, b) => db().from("questions").select("category_id, last_used_on").eq("locale", LOCALE).eq("status", "approved").order("id").range(a, b)),
    db().from("daily_sets").select("date").eq("locale", LOCALE).eq("date", day).maybeSingle(),
    listUnrecognized(),
  ]);
  const rows = questions as Array<{ category_id: number; last_used_on: string | null }>;
  const list = (must(categories) as Array<{ id: number; name: string }>).map((c) => {
    const mine = rows.filter((q) => q.category_id === c.id);
    return { ...c, total: mine.length, ready: mine.filter((q) => q.last_used_on === null || q.last_used_on <= cutoff).length };
  });
  return {
    today: day,
    todayReady: must(set) !== null,
    daysCovered: daysCovered(list.map((c) => c.ready), config.questionsPerMatch),
    categories: list,
    varPending: unrecognized.items.length,
  };
}

// ---------------------------------------------------------------------------
// Questions and answers
// ---------------------------------------------------------------------------

export interface QuestionListItem {
  id: string;
  prompt: string;
  shortLabel: string;
  category: string;
  categoryId: number;
  status: QuestionStatus;
  source: "manual" | "ai";
  lastUsedOn: string | null;
  answers: number;
}

export async function listQuestions(status: string | null, search: string | null) {
  const query = () => {
    let q = db()
      .from("questions")
      .select("id, prompt, short_label, status, source, last_used_on, category_id, categories(name), answers!answers_question_id_fkey(count)")
      .eq("locale", LOCALE)
      .order("created_at", { ascending: false })
      .order("id");
    if (status && (QUESTION_STATUSES as readonly string[]).includes(status)) q = q.eq("status", status);
    if (search?.trim()) q = q.ilike("prompt", `%${search.trim().replace(/[%_]/g, "")}%`);
    return q;
  };
  const rows = (await all((a, b) => query().range(a, b))) as Array<Record<string, any>>;
  const categories = must(await db().from("categories").select("id, name").order("id")) as Array<{ id: number; name: string }>;
  const questions: QuestionListItem[] = rows.map((r) => ({
    id: r.id,
    prompt: r.prompt,
    shortLabel: r.short_label,
    category: r.categories?.name ?? "",
    categoryId: r.category_id,
    status: r.status,
    source: r.source,
    lastUsedOn: r.last_used_on,
    answers: r.answers?.[0]?.count ?? 0,
  }));
  return { questions, categories };
}

export interface AnswerDetail {
  id: string;
  canonical: string;
  tier: 1 | 2 | 3 | 4;
  active: boolean;
  /** Extra spellings, without the canonical name itself. */
  aliases: string[];
  /** Players who gave this answer (aggregated days only). */
  count: number;
}

export async function getQuestion(id: string) {
  const q = must(
    await db().from("questions").select("id, prompt, short_label, status, source, last_used_on, category_id").eq("id", id).maybeSingle(),
  ) as Record<string, any> | null;
  if (!q) throw new GameError("not_found", 404);
  const [answers, aliases, stats, totals] = await Promise.all([
    // In pages: long lists pass the 1000 rows one request returns, and updateAnswer writes back the spellings read here.
    all((a, b) => db().from("answers").select("id, canonical, editorial_tier, active").eq("question_id", id).order("canonical").order("id").range(a, b)),
    all((a, b) => db().from("answer_aliases").select("answer_id, normalized").eq("question_id", id).order("id").range(a, b)),
    all((a, b) => db().from("answer_stats").select("answer_id, count").eq("question_id", id).order("answer_id").range(a, b)),
    db().from("question_totals").select("total_answers").eq("question_id", id).maybeSingle(),
  ]);
  const counts = new Map((stats as Array<{ answer_id: string; count: number }>).map((s) => [s.answer_id, s.count]));
  const byAnswer = new Map<string, string[]>();
  for (const a of aliases as Array<{ answer_id: string; normalized: string }>) {
    byAnswer.set(a.answer_id, [...(byAnswer.get(a.answer_id) ?? []), a.normalized]);
  }
  const list: AnswerDetail[] = (answers as Array<Record<string, any>>).map((a) => ({
    id: a.id,
    canonical: a.canonical,
    tier: a.editorial_tier,
    active: a.active,
    aliases: (byAnswer.get(a.id) ?? []).filter((s) => s !== normalizeAnswer(a.canonical)).sort(),
    count: counts.get(a.id) ?? 0,
  }));
  return {
    id: q.id as string,
    prompt: q.prompt as string,
    shortLabel: q.short_label as string,
    categoryId: q.category_id as number,
    status: q.status as QuestionStatus,
    source: q.source as "manual" | "ai",
    lastUsedOn: q.last_used_on as string | null,
    totalAnswers: (must(totals) as { total_answers: number } | null)?.total_answers ?? 0,
    answers: list,
  };
}

function asDefinition(a: { id: string; canonical: string; aliases: string[] }): AnswerDefinition {
  return { id: a.id, canonical: a.canonical, aliases: a.aliases, editorialTier: 1 };
}

export async function insertAnswer(questionId: string, answer: AnswerInput) {
  const row = must(
    await db().from("answers").insert({ question_id: questionId, canonical: answer.canonical, editorial_tier: answer.tier }).select("id").single(),
  ) as { id: string };
  must(await db().from("answer_aliases").insert(spellings(answer).map((normalized) => ({ answer_id: row.id, question_id: questionId, normalized }))));
  return row.id;
}

export async function createQuestion(body: Record<string, unknown>) {
  const { value, errors } = parseQuestion(body);
  const raw = Array.isArray(body.answers) ? (body.answers as Array<Record<string, unknown>>) : [];
  const answers = raw.map((a) => parseAnswer(a ?? {}));
  const answerError = answers.find((a) => Object.keys(a.errors).length);
  if (answerError) errors.answers = Object.values(answerError.errors)[0];
  const conflict = spellingConflict(answers.map((a, i) => asDefinition({ id: String(i), ...a.value })));
  if (conflict) errors.answers = conflict;
  if (Object.keys(errors).length) invalid(errors);

  const q = must(
    await db()
      .from("questions")
      .insert({ locale: LOCALE, category_id: value.categoryId, prompt: value.prompt, short_label: value.shortLabel, status: "draft", source: "manual" })
      .select("id")
      .single(),
  ) as { id: string };
  try {
    for (const a of answers) await insertAnswer(q.id, a.value);
  } catch (e) {
    await db().from("questions").delete().eq("id", q.id);
    throw e;
  }
  return getQuestion(q.id);
}

export async function updateQuestion(id: string, body: Record<string, unknown>) {
  const current = await getQuestion(id);
  const { value, errors } = parseQuestion({ ...current, ...body });
  const status = (body.status ?? current.status) as QuestionStatus;
  if (!QUESTION_STATUSES.includes(status)) errors.status = "Nepoznat status.";
  if (status === "approved" && !current.answers.some((a) => a.active)) errors.status = "Pitanje bez aktivnih odgovora ne može biti odobreno.";
  if (Object.keys(errors).length) invalid(errors);
  must(
    await db().from("questions").update({ category_id: value.categoryId, prompt: value.prompt, short_label: value.shortLabel, status }).eq("id", id),
  );
  return getQuestion(id);
}

export async function addAnswer(questionId: string, body: Record<string, unknown>) {
  const current = await getQuestion(questionId);
  const { value, errors } = parseAnswer(body);
  if (Object.keys(errors).length) invalid(errors);
  const conflict = spellingConflict([...current.answers.map(asDefinition), asDefinition({ id: "new", ...value })]);
  if (conflict) invalid({ aliases: conflict });
  await insertAnswer(questionId, value);
  return getQuestion(questionId);
}

export async function updateAnswer(answerId: string, body: Record<string, unknown>) {
  const row = must(await db().from("answers").select("question_id").eq("id", answerId).maybeSingle()) as { question_id: string } | null;
  if (!row) throw new GameError("not_found", 404);
  const current = await getQuestion(row.question_id);
  const before = current.answers.find((a) => a.id === answerId)!;
  const { value, errors } = parseAnswer({ canonical: before.canonical, tier: before.tier, aliases: before.aliases, ...body });
  if (Object.keys(errors).length) invalid(errors);
  const others = current.answers.filter((a) => a.id !== answerId).map(asDefinition);
  const conflict = spellingConflict([...others, asDefinition({ id: answerId, ...value })]);
  if (conflict) invalid({ aliases: conflict });
  const active = typeof body.active === "boolean" ? body.active : before.active;

  must(await db().from("answers").update({ canonical: value.canonical, editorial_tier: value.tier, active }).eq("id", answerId));
  must(await db().from("answer_aliases").delete().eq("answer_id", answerId));
  must(
    await db()
      .from("answer_aliases")
      .insert(spellings(value).map((normalized) => ({ answer_id: answerId, question_id: row.question_id, normalized }))),
  );
  return getQuestion(row.question_id);
}

// ---------------------------------------------------------------------------
// Daily sets
// ---------------------------------------------------------------------------

export interface DayView {
  date: string;
  set: null | {
    source: "manual" | "auto";
    published: boolean;
    prepared: boolean;
    opponent: string;
    questions: Array<{ position: number; id: string; prompt: string; shortLabel: string; category: string }>;
  };
}

export async function listDays() {
  const from = await today();
  const to = addDays(from, DAYS_SHOWN - 1);
  const sets = must(
    await db()
      .from("daily_sets")
      .select("date, source, published, prepared_at, opponent_name, daily_set_questions(position, question_id, questions(prompt, short_label, categories(name)))")
      .eq("locale", LOCALE)
      .gte("date", from)
      .lte("date", to),
  ) as unknown as Array<Record<string, any>>;
  const byDate = new Map(sets.map((s) => [s.date as string, s]));
  const days: DayView[] = Array.from({ length: DAYS_SHOWN }, (_, i) => {
    const date = addDays(from, i);
    const s = byDate.get(date);
    if (!s) return { date, set: null };
    return {
      date,
      set: {
        source: s.source,
        published: s.published,
        prepared: s.prepared_at !== null,
        opponent: s.opponent_name,
        questions: (s.daily_set_questions as Array<Record<string, any>>)
          .map((d) => ({
            position: d.position,
            id: d.question_id,
            prompt: d.questions?.prompt ?? "",
            shortLabel: d.questions?.short_label ?? "",
            category: d.questions?.categories?.name ?? "",
          }))
          .sort((a, b) => a.position - b.position),
      },
    };
  });
  // Days in a row from today that already have a published manual set.
  let manualAhead = 0;
  for (const d of days) {
    if (d.set?.source === "manual" && d.set.published) manualAhead++;
    else break;
  }
  return { today: from, days, manualAhead };
}

async function editableDay(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new GameError("invalid_input", 400);
  if (date < (await today())) invalid({ date: "Prošli dani se ne mijenjaju." });
  const set = must(
    await db().from("daily_sets").select("prepared_at").eq("date", date).eq("locale", LOCALE).maybeSingle(),
  ) as { prepared_at: string | null } | null;
  if (set?.prepared_at) invalid({ date: "Dan je već pripremljen i zaključan." });
}

export async function saveDay(date: string, body: Record<string, unknown>) {
  await editableDay(date);
  const ids = Array.isArray(body.questionIds) ? body.questionIds.filter((x): x is string => typeof x === "string") : [];
  const questions = ids.length
    ? (must(await db().from("questions").select("id, status, category_id").in("id", ids)) as Array<Record<string, any>>)
    : [];
  const check = checkDailySet(
    ids,
    questions.map((q) => ({ id: q.id, status: q.status, categoryId: q.category_id })),
  );
  if (check.error) invalid({ questionIds: check.error });

  const crests = await repo().listActiveCrestIds();
  const opponent = pickOpponent(date, crests);
  must(
    await db().from("daily_sets").upsert({
      date,
      locale: LOCALE,
      opponent_name: opponent.name,
      opponent_crest_id: opponent.crestId,
      opponent_color: opponent.color,
      source: "manual",
      published: body.published !== false,
    }),
  );
  must(await db().from("daily_set_questions").delete().eq("date", date).eq("locale", LOCALE));
  must(await db().from("daily_set_questions").insert(ids.map((question_id, position) => ({ date, locale: LOCALE, position, question_id }))));
  return { ...(await listDays()), warning: check.warning };
}

export async function deleteDay(date: string) {
  await editableDay(date);
  must(await db().from("daily_sets").delete().eq("date", date).eq("locale", LOCALE));
  return listDays();
}

// ---------------------------------------------------------------------------
// Unrecognized answers and verdicts
// ---------------------------------------------------------------------------

export interface UnrecognizedItem {
  questionId: string;
  prompt: string;
  normalized: string;
  sample: string;
  players: number;
  lastDate: string;
  unsure: boolean;
}

export async function listUnrecognized() {
  const since = addDays(await today(), -(UNRECOGNIZED_DAYS - 1));
  const rows = must(await db().rpc("unrecognized_answers", { p_since: since })) as Array<Record<string, any>>;
  const items: UnrecognizedItem[] = rows.map((r) => ({
    questionId: r.question_id,
    prompt: r.prompt,
    normalized: r.normalized,
    sample: r.sample,
    players: Number(r.players),
    lastDate: r.last_date,
    unsure: r.verdict === "unsure",
  }));
  const questionIds = [...new Set(items.map((i) => i.questionId))];
  const answers = questionIds.length
    ? ((await all((a, b) => db().from("answers").select("id, question_id, canonical").in("question_id", questionIds).order("canonical").order("id").range(a, b))) as Array<Record<string, string>>)
    : [];
  const byQuestion: Record<string, Array<{ id: string; canonical: string }>> = {};
  for (const a of answers) (byQuestion[a.question_id] ??= []).push({ id: a.id, canonical: a.canonical });
  return { since, items, answers: byQuestion };
}

export async function decide(body: Record<string, unknown>) {
  const questionId = typeof body.questionId === "string" ? body.questionId : "";
  const normalized = typeof body.normalized === "string" ? normalizeAnswer(body.normalized) : "";
  const verdict = parseVerdict(body);
  if (!questionId || !normalized || !verdict) throw new GameError("invalid_input", 400);

  if (verdict.verdict === "new") {
    const existing = must(
      await db().from("answer_aliases").select("normalized").eq("question_id", questionId).eq("normalized", normalizeAnswer(verdict.canonical)),
    ) as unknown[];
    if (existing.length) invalid({ canonical: "Taj odgovor već postoji. Izaberi „Sinonim\"." });
  }

  must(
    await db().rpc("record_verdict", {
      p_question_id: questionId,
      p_normalized: normalized,
      p_verdict: verdict.verdict,
      p_answer_id: verdict.verdict === "alias" ? verdict.answerId : null,
      p_canonical: verdict.verdict === "new" ? verdict.canonical : null,
      p_canonical_normalized: verdict.verdict === "new" ? normalizeAnswer(verdict.canonical) : null,
      p_tier: verdict.verdict === "new" ? verdict.tier : null,
      p_decided_by: "admin",
      p_model: null,
      p_from_date: await today(),
    }),
  );
  // Matches already played with this text are corrected right away, for the
  // days this list shows (closed days excepted).
  await rescoreMatches(db(), await repo().getConfig(), addDays(await today(), -(UNRECOGNIZED_DAYS - 1)));
  return listUnrecognized();
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

/** Every row of a select, 1000 at a time (Supabase caps one response). */
async function all(select: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: { message: string } | null }>) {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const page = must(await select(from, from + 999)) ?? [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function allUsers(): Promise<Array<{ id: string; email: string }>> {
  const users: Array<{ id: string; email: string }> = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db().auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    users.push(...data.users.map((u) => ({ id: u.id, email: u.email ?? "" })));
    if (data.users.length < 1000) return users;
  }
}

// ---------------------------------------------------------------------------
// Put do vrha
// ---------------------------------------------------------------------------

const MISSES_SHOWN = 60;

export interface RushAdmin {
  /** False until the migration has run. */
  ready: boolean;
  open: boolean;
  testers: Array<{ userId: string; email: string; club: string | null }>;
  runsPerDay: number;
  /** Questions the mode can use now. */
  questions: number;
  misses: Awaited<ReturnType<typeof listMisses>>;
}

export async function rushAdmin(): Promise<RushAdmin> {
  // Straight from the table: the cached config may be a minute old.
  const [row, candidates, day] = await Promise.all([db().from("app_config").select("value").eq("key", "rush").maybeSingle(), repo().listCandidates(LOCALE), today()]);
  const stored = must(row) as { value: unknown } | null;
  const settings = parseRush(stored?.value);
  const testers = await Promise.all(
    settings.testers.map(async (userId) => {
      const [user, club] = await Promise.all([db().auth.admin.getUserById(userId), db().from("clubs").select("name").eq("user_id", userId).maybeSingle()]);
      return { userId, email: user.data.user?.email ?? "obrisan nalog", club: (must(club) as { name: string } | null)?.name ?? null };
    }),
  );
  return {
    ready: stored !== null,
    open: settings.open,
    testers,
    runsPerDay: settings.runsPerDay,
    questions: rushPool(candidates, day).length,
    misses: stored === null ? { items: [], answers: {} } : await listMisses(db(), MISSES_SHOWN),
  };
}

async function saveTesters(change: (testers: string[]) => string[]) {
  const row = must(await db().from("app_config").select("value").eq("key", "rush").maybeSingle()) as { value: Record<string, unknown> } | null;
  if (!row) invalid({ email: "Prvo treba pokrenuti SQL skriptu za Put do vrha." });
  const testers = change(parseRush(row.value).testers);
  must(await db().from("app_config").update({ value: { ...row.value, testers }, updated_at: new Date().toISOString() }).eq("key", "rush"));
}

export async function rushAdminAction(body: Record<string, unknown>): Promise<RushAdmin> {
  if (body.action === "addTester" && typeof body.email === "string") {
    const email = body.email.trim().toLowerCase();
    const user = email ? (await allUsers()).find((u) => u.email.toLowerCase() === email) : undefined;
    if (!user) invalid({ email: "Nema igrača s tim emailom. Neka se prvo prijavi u igru." });
    await saveTesters((t) => [...new Set([...t, user.id])]);
  } else if (body.action === "removeTester" && typeof body.userId === "string") {
    await saveTesters((t) => t.filter((id) => id !== body.userId));
  } else if (body.action === "decide") {
    const questionId = typeof body.questionId === "string" ? body.questionId : "";
    const normalized = typeof body.normalized === "string" ? normalizeAnswer(body.normalized) : "";
    const verdict = parseVerdict(body);
    if (!questionId || !normalized || !verdict) throw new GameError("invalid_input", 400);
    await decideMiss(db(), questionId, normalized, verdict);
  } else throw new GameError("invalid_input", 400);
  return rushAdmin();
}

export interface CompetitionTable {
  name: string;
  from: string;
  to: string;
  phase: CompetitionPhase;
  excluded: number;
  rows: Array<LeaderboardRow & { email: string }>;
}

/** The whole table of the prize competition, null when none is set. */
export async function competitionTable(): Promise<CompetitionTable | null> {
  const { competition: c } = await repo().getConfig();
  if (!c) return null;
  const [users, rows] = await Promise.all([
    allUsers(),
    all((a, b) =>
      db()
        .rpc("leaderboard_page", { p_from: c.from, p_to: c.to, p_user: null, p_top: 1_000_000, p_around: 0, p_skip: c.excluded })
        .order("pos")
        .range(a, b),
    ),
  ]);
  const emails = new Map(users.map((u) => [u.id, u.email]));
  return {
    name: c.name,
    from: c.from,
    to: c.to,
    phase: competitionPhase(c, await today()),
    excluded: c.excluded.length,
    rows: rows.map((r) => ({ ...toLeaderboardRow(r), email: emails.get(r.user_id) ?? "" })),
  };
}

export async function stats(): Promise<Stats> {
  const users = await allUsers();
  const [clubs, matches, answers, slots, questions, push] = await Promise.all([
    all((a, b) => db().from("clubs").select("user_id, display_name").range(a, b)),
    all((a, b) => db().from("matches").select("id, user_id, date, status, goals_for, goals_against").eq("locale", LOCALE).range(a, b)),
    all((a, b) => db().from("match_answers").select("match_id, position, tier, timed_out").range(a, b)),
    all((a, b) => db().from("daily_set_questions").select("date, position, question_id").eq("locale", LOCALE).range(a, b)),
    all((a, b) => db().from("questions").select("id, prompt, categories(name)").eq("locale", LOCALE).order("id").range(a, b)),
    all((a, b) => db().from("push_subscriptions").select("user_id").range(a, b)),
  ]);
  return buildStats({
    today: await today(),
    users,
    clubs: clubs.map((c) => ({ userId: c.user_id, name: c.display_name })),
    matches: matches.map((m) => ({
      id: m.id,
      userId: m.user_id,
      date: m.date,
      finished: m.status === "finished",
      goalsFor: m.goals_for,
      goalsAgainst: m.goals_against,
    })),
    answers: answers.map((a) => ({ matchId: a.match_id, position: a.position, tier: a.tier, timedOut: a.timed_out })),
    daySlots: slots.map((s) => ({ date: s.date, position: s.position, questionId: s.question_id })),
    questions: questions.map((q) => ({ id: q.id, prompt: q.prompt, category: q.categories?.name ?? "—" })),
    pushUserIds: push.map((p) => p.user_id),
  });
}
