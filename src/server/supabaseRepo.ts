/** GameRepo backed by Supabase (service role, server only). */

import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_CONFIG, type GameConfig, type Tier } from "@/domain/config";
import type { QuestionCandidate } from "@/domain/dailySet";
import type { AnswerTier } from "@/domain/tiers";
import { parseCompetition } from "@/domain/competition";
import { parseDuel } from "@/domain/duel";
import { parseRush } from "@/domain/rush";
import { resolveTier } from "@/domain/tiers";
import { pageOf, rankWithout } from "./repo";
import type { AnswerRow, Club, DayInfo, GameRepo, LeaderboardPage, LeaderboardRow, MatchRow, SnapshotAnswer, SnapshotRow, TierInputRow } from "./repo";

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

/** All rows of a query, page by page: the database returns at most 1000 at once. The query needs a fixed order. */
export async function pages<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, size = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const rows = list(await query(from, from + size - 1));
    out.push(...rows);
    if (rows.length < size) return out;
  }
}

/** Like check, for queries that return a list. */
function list<T>(result: { data: T[] | null; error: { message: string } | null }): T[] {
  return check(result) ?? [];
}

/** Shared by all requests of one server process (a repo lives for one request). */
const liveAnswers = new Map<string, { at: number; answers: SnapshotAnswer[] }>();
const LIVE_ANSWERS_MS = 10 * 60_000;

const candidates = new Map<string, { at: number; list: QuestionCandidate[] }>();

/**
 * Things that are the same for every player and rarely change, kept for a while
 * by the server process. The day's answer lists above all: without this every
 * single answer reads up to a thousand spellings from the database.
 */
export class Shared {
  private readonly kept = new Map<string, { until: number; value: Promise<unknown> }>();

  constructor(private readonly max = 200) {}

  /** `keep` false: the value is returned but asked for again next time. */
  get<T>(key: string, ms: number, read: () => Promise<T>, keep: (v: T) => boolean = () => true, now = Date.now()): Promise<T> {
    const hit = this.kept.get(key);
    if (hit && hit.until > now) return hit.value as Promise<T>;
    if (this.kept.size >= this.max) {
      for (const [k, v] of this.kept) if (v.until <= now) this.kept.delete(k);
      if (this.kept.size >= this.max) this.kept.clear();
    }
    const value = read();
    const entry = { until: now + ms, value };
    this.kept.set(key, entry);
    const drop = () => {
      if (this.kept.get(key) === entry) this.kept.delete(key);
    };
    value.then((v) => keep(v) || drop(), drop);
    return value;
  }
}

/**
 * The tables, worked out once for everybody: ranking a whole month for every
 * player who opens the game kept the database busy with nothing else. A player
 * who has just finished a match gets a table read after it, but one table is
 * read at most once in GAP_MS: those who finish together wait for the same read.
 */
export class Standings {
  static readonly KEEP_MS = 30_000;
  static readonly GAP_MS = 3_000;
  private readonly kept = new Map<string, { at: number; rows: Promise<LeaderboardRow[]>; next?: Promise<LeaderboardRow[]> }>();

  constructor(
    private readonly clock: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** `after`: the table must have been read at this moment or later. */
  get(key: string, after: number, read: () => Promise<LeaderboardRow[]>): Promise<LeaderboardRow[]> {
    const hit = this.kept.get(key);
    const age = hit ? this.clock() - hit.at : Infinity;
    if (!hit || age >= Standings.KEEP_MS) return this.read(key, read);
    if (hit.at >= after) return hit.rows;
    if (age >= Standings.GAP_MS) return this.read(key, read);
    hit.next ??= this.sleep(Standings.GAP_MS - age).then(() => this.read(key, read));
    return hit.next;
  }

  clear(): void {
    this.kept.clear();
  }

  private read(key: string, read: () => Promise<LeaderboardRow[]>): Promise<LeaderboardRow[]> {
    if (this.kept.size >= 50) this.kept.clear();
    const entry = { at: this.clock(), rows: read() };
    this.kept.set(key, entry);
    entry.rows.catch(() => this.kept.get(key) === entry && this.kept.delete(key));
    return entry.rows;
  }
}

const sharedOf = new WeakMap<SupabaseClient, { shared: Shared; standings: Standings }>();
const MINUTE = 60_000;

interface MatchDb {
  id: string;
  user_id: string;
  date: string;
  locale: string;
  status: "in_progress" | "finished";
  current_position: number;
  ball_pos: number;
  goals_for: number;
  goals_against: number;
  question_started_at: string | null;
  corrected_at: string | null;
  finished_at: string | null;
}

const MATCH_COLUMNS = "id, user_id, date, locale, status, current_position, ball_pos, goals_for, goals_against, question_started_at, corrected_at, finished_at";

/** The match with its answers, in one trip: every step of a running match needs both. */
const ANSWER_COLUMNS = "position, raw_input, normalized, answer_id, tier, delta, ball_after, goal, timed_out, answer_ms, by_verdict";
const PLAYED_COLUMNS = `${MATCH_COLUMNS}, match_answers(${ANSWER_COLUMNS})` as const;

interface AnswerDb {
  position: number;
  raw_input: string;
  normalized: string;
  answer_id: string | null;
  tier: number;
  delta: number;
  ball_after: number;
  goal: AnswerRow["goal"];
  timed_out: boolean;
  answer_ms: number | null;
  by_verdict: boolean;
}

export function toAnswers(rows: AnswerDb[]): AnswerRow[] {
  return rows
    .map((r) => ({
      position: r.position,
      rawInput: r.raw_input,
      normalized: r.normalized,
      answerId: r.answer_id,
      tier: r.tier as Tier,
      delta: r.delta,
      ballAfter: r.ball_after,
      goal: r.goal,
      timedOut: r.timed_out,
      answerMs: r.answer_ms ?? DEFAULT_CONFIG.answerSeconds * 1000,
      byVerdict: r.by_verdict === true,
    }))
    .sort((a, b) => a.position - b.position);
}

function toPlayed(r: MatchDb & { match_answers: AnswerDb[] }): MatchRow {
  return { ...toMatch(r), answers: toAnswers(r.match_answers) };
}

function toMatch(r: MatchDb): MatchRow {
  return {
    id: r.id,
    userId: r.user_id,
    date: r.date,
    locale: r.locale,
    status: r.status,
    currentPosition: r.current_position,
    ballPos: r.ball_pos,
    goalsFor: r.goals_for,
    goalsAgainst: r.goals_against,
    questionStartedAt: r.question_started_at ? Date.parse(r.question_started_at) : null,
    corrected: r.corrected_at !== null,
    finishedAt: r.finished_at ? Date.parse(r.finished_at) : null,
  };
}

export class SupabaseRepo implements GameRepo {
  private readonly shared: Shared;
  private readonly standings: Standings;

  constructor(private readonly db: SupabaseClient) {
    const kept = sharedOf.get(db) ?? { shared: new Shared(), standings: new Standings() };
    sharedOf.set(db, kept);
    this.shared = kept.shared;
    this.standings = kept.standings;
  }

  async getConfig(): Promise<GameConfig> {
    return this.shared.get("config", MINUTE / 2, () => this.readConfig());
  }

  private async readConfig(): Promise<GameConfig> {
    const rows = list(await this.db.from("app_config").select("key, value")) as Array<{ key: string; value: unknown }>;
    const v = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, never>;
    return {
      tierThresholds: v.tier_thresholds ?? DEFAULT_CONFIG.tierThresholds,
      tierDeltas: v.tier_deltas ?? DEFAULT_CONFIG.tierDeltas,
      goalDistance: v.goal_distance ?? DEFAULT_CONFIG.goalDistance,
      questionsPerMatch: v.questions_per_match ?? DEFAULT_CONFIG.questionsPerMatch,
      answerSeconds: v.answer_seconds ?? DEFAULT_CONFIG.answerSeconds,
      answerGraceSeconds: v.answer_grace_seconds ?? DEFAULT_CONFIG.answerGraceSeconds,
      questionRepeatDays: v.question_repeat_days ?? DEFAULT_CONFIG.questionRepeatDays,
      statsMinAnswers: v.stats_min_answers ?? DEFAULT_CONFIG.statsMinAnswers,
      answerMaxLength: v.answer_max_length ?? DEFAULT_CONFIG.answerMaxLength,
      timezone: v.timezone ?? DEFAULT_CONFIG.timezone,
      competition: parseCompetition(v.competition),
      pause: DEFAULT_CONFIG.pause,
      rush: parseRush(v.rush),
      duel: parseDuel(v.duel),
    };
  }

  async getDay(date: string, locale: string): Promise<DayInfo | null> {
    // A prepared day is locked, so it can be kept.
    return this.shared.get(`day:${date}:${locale}`, 10 * MINUTE, () => this.readDay(date, locale), (d) => d?.prepared === true);
  }

  private async readDay(date: string, locale: string): Promise<DayInfo | null> {
    const set = check(
      await this.db
        .from("daily_sets")
        .select("date, locale, opponent_name, opponent_crest_id, opponent_color, published, prepared_at")
        .eq("date", date)
        .eq("locale", locale)
        .maybeSingle(),
    );
    if (!set) return null;
    const questions = list(
      await this.db.from("daily_set_questions").select("question_id").eq("date", date).eq("locale", locale).order("position"),
    );
    return {
      date: set.date,
      locale: set.locale,
      opponent: { name: set.opponent_name, crestId: set.opponent_crest_id, color: set.opponent_color },
      published: set.published,
      prepared: set.prepared_at !== null,
      questionIds: questions.map((q) => q.question_id as string),
    };
  }

  async listCandidates(locale: string, maxAgeMs = 0) {
    const hit = candidates.get(locale);
    if (hit && Date.now() - hit.at < maxAgeMs) return hit.list;
    const rows = await pages((a, b) =>
      this.db.from("questions").select("id, category_id, last_used_on").eq("locale", locale).eq("status", "approved").order("id").range(a, b),
    );
    const list = rows.map((r) => ({ id: r.id as string, categoryId: r.category_id as number, lastUsedOn: r.last_used_on as string | null }));
    candidates.set(locale, { at: Date.now(), list });
    return list;
  }

  async listActiveCrestIds() {
    return this.shared.get("crests", 10 * MINUTE, async () => {
      const rows = list(await this.db.from("crests").select("id").eq("active", true));
      return rows.map((r) => r.id as number);
    });
  }

  async getTierInputs(questionIds: string[]): Promise<TierInputRow[]> {
    const [answers, stats, totals] = await Promise.all([
      // Eight long lists together pass 1000 rows.
      pages((a, b) => this.db.from("answers").select("id, question_id, editorial_tier").in("question_id", questionIds).eq("active", true).order("id").range(a, b)),
      pages((a, b) => this.db.from("answer_stats").select("answer_id, count").in("question_id", questionIds).order("answer_id").range(a, b)),
      this.db.from("question_totals").select("question_id, total_answers").in("question_id", questionIds),
    ]);
    const counts = new Map(stats.map((s) => [s.answer_id as string, s.count as number]));
    const sums = new Map(list(totals).map((t) => [t.question_id as string, t.total_answers as number]));
    return answers.map((a) => ({
      answerId: a.id as string,
      questionId: a.question_id as string,
      editorialTier: a.editorial_tier as AnswerTier,
      answerCount: counts.get(a.id as string) ?? 0,
      totalAnswers: sums.get(a.question_id as string) ?? 0,
    }));
  }

  async prepareDay(input: Parameters<GameRepo["prepareDay"]>[0]) {
    return check(
      await this.db.rpc("prepare_day", {
        p_date: input.date,
        p_locale: input.locale,
        p_opponent: { name: input.opponent.name, crest_id: input.opponent.crestId, color: input.opponent.color },
        p_source: input.source,
        p_question_ids: input.questionIds,
        p_snapshot: input.snapshot.map((s) => ({
          answer_id: s.answerId,
          question_id: s.questionId,
          tier: s.tier,
          source: s.source,
        })),
      }),
    ) as boolean;
  }

  async readDayForCheck(date: string, locale: string) {
    const day = await this.readDay(date, locale);
    if (!day) return null;
    return { day, answers: day.prepared ? await Promise.all(day.questionIds.map((id) => this.readSnapshotAnswers(date, locale, id))) : [] };
  }

  async addToSnapshot(date: string, locale: string, rows: SnapshotRow[]) {
    for (let i = 0; i < rows.length; i += 500)
      check(
        await this.db.from("daily_tier_snapshot").upsert(
          rows.slice(i, i + 500).map((r) => ({ date, locale, answer_id: r.answerId, question_id: r.questionId, tier: r.tier, source: r.source })),
          { onConflict: "date,locale,answer_id", ignoreDuplicates: true },
        ),
      );
  }

  async getDayQuestion(date: string, locale: string, position: number) {
    return this.shared.get(`question:${date}:${locale}:${position}`, 5 * MINUTE, () => this.readDayQuestion(date, locale, position));
  }

  private async readDayQuestion(date: string, locale: string, position: number) {
    const row = check(
      await this.db
        .from("daily_set_questions")
        .select("question_id, questions(prompt, short_label, categories(name))")
        .eq("date", date)
        .eq("locale", locale)
        .eq("position", position)
        .single(),
    ) as unknown as {
      question_id: string;
      questions: { prompt: string; short_label: string; categories: { name: string } };
    };
    return {
      questionId: row.question_id,
      prompt: row.questions.prompt,
      shortLabel: row.questions.short_label,
      category: row.questions.categories.name,
    };
  }

  async getSnapshotAnswers(date: string, locale: string, questionId: string) {
    // Short: a spelling VAR has just accepted should count soon for the next player.
    return this.shared.get(`answers:${date}:${locale}:${questionId}`, 2 * MINUTE, () => this.readSnapshotAnswers(date, locale, questionId));
  }

  private async readSnapshotAnswers(date: string, locale: string, questionId: string): Promise<SnapshotAnswer[]> {
    // In pages: the longest lists come close to 1000 spellings, and VAR makes them longer.
    // By question: hundreds of ids in the address would make the request fail.
    const [snap, answers, aliases] = await Promise.all([
      pages((a, b) =>
        this.db.from("daily_tier_snapshot").select("answer_id, tier").eq("date", date).eq("locale", locale).eq("question_id", questionId).order("answer_id").range(a, b),
      ),
      pages((a, b) => this.db.from("answers").select("id, canonical").eq("question_id", questionId).order("id").range(a, b)),
      pages((a, b) => this.db.from("answer_aliases").select("answer_id, normalized").eq("question_id", questionId).order("id").range(a, b)),
    ]);
    const names = new Map(answers.map((a) => [a.id as string, a.canonical as string]));
    const byAnswer = new Map<string, string[]>();
    for (const a of aliases) {
      byAnswer.set(a.answer_id as string, [...(byAnswer.get(a.answer_id as string) ?? []), a.normalized as string]);
    }
    return snap.map((s) => ({
      answerId: s.answer_id as string,
      canonical: names.get(s.answer_id as string)!,
      aliases: byAnswer.get(s.answer_id as string) ?? [],
      tier: s.tier as AnswerTier,
    }));
  }

  async getQuestion(id: string) {
    const q = check(await this.db.from("questions").select("prompt, short_label, categories(name)").eq("id", id).single()) as unknown as {
      prompt: string;
      short_label: string;
      categories: { name: string };
    };
    return { questionId: id, prompt: q.prompt, shortLabel: q.short_label, category: q.categories.name };
  }

  async getLiveAnswers(questionId: string): Promise<SnapshotAnswer[]> {
    // The same few hundred questions come back all day: whole lists are read once per ten minutes.
    const hit = liveAnswers.get(questionId);
    if (hit && Date.now() - hit.at < LIVE_ANSWERS_MS) return hit.answers;
    const [config, tiers, names, aliases] = await Promise.all([
      this.getConfig(),
      this.getTierInputs([questionId]),
      pages((a, b) => this.db.from("answers").select("id, canonical").eq("question_id", questionId).order("id").range(a, b)),
      pages((a, b) => this.db.from("answer_aliases").select("answer_id, normalized").eq("question_id", questionId).order("id").range(a, b)),
    ]);
    const nameOf = new Map(names.map((n) => [n.id as string, n.canonical as string]));
    const aliasesOf = new Map<string, string[]>();
    for (const a of aliases) aliasesOf.set(a.answer_id as string, [...(aliasesOf.get(a.answer_id as string) ?? []), a.normalized as string]);
    const answers = tiers.map((t) => ({
      answerId: t.answerId,
      canonical: nameOf.get(t.answerId)!,
      aliases: aliasesOf.get(t.answerId) ?? [],
      tier: resolveTier(t, config).tier,
    }));
    if (liveAnswers.size >= 400) liveAnswers.clear();
    liveAnswers.set(questionId, { at: Date.now(), answers });
    return answers;
  }

  async isJudgedWrong(questionId: string, normalized: string) {
    const rows = list(
      await this.db.from("answer_verdicts").select("verdict").eq("question_id", questionId).eq("normalized", normalized).eq("verdict", "wrong"),
    );
    return rows.length > 0;
  }

  async leaderboard(from: string | null, to: string | null): Promise<LeaderboardRow[]> {
    const rows = await pages<Record<string, unknown>>((a, b) =>
      this.db.rpc("leaderboard", { p_from: from, p_to: to }).order("rank").order("club_name").range(a, b),
    );
    // A match that ends between two pages can move a club onto both.
    return [...new Map(rows.map((r) => [r.user_id, r])).values()].map(toLeaderboardRow);
  }

  async leaderboardPage(from: string | null, to: string | null, userId: string | null, top: number, around: number, skip: string[] = [], after = 0): Promise<LeaderboardPage> {
    const rows = await this.standings.get(`${from}:${to}`, after, () => this.leaderboard(from, to));
    return pageOf(rankWithout(rows, skip), userId, top, around);
  }

  async getClub(userId: string): Promise<Club | null> {
    const r = check(
      await this.db.from("clubs").select("user_id, name, display_name, crest_id, crest_color").eq("user_id", userId).maybeSingle(),
    );
    return r ? { userId: r.user_id, name: r.name, displayName: r.display_name, crestId: r.crest_id, crestColor: r.crest_color } : null;
  }

  async createClub(club: Club) {
    const { error } = await this.db.from("clubs").insert({
      user_id: club.userId,
      name: club.name,
      display_name: club.displayName,
      crest_id: club.crestId,
      crest_color: club.crestColor,
    });
    if (!error) return "ok" as const;
    if (error.code === "23505") return error.message.includes("clubs_pkey") ? ("exists" as const) : ("name_taken" as const);
    throw new Error(error.message);
  }

  async updateClub(club: Club) {
    const { error } = await this.db
      .from("clubs")
      .update({ name: club.name, display_name: club.displayName, crest_id: club.crestId, crest_color: club.crestColor })
      .eq("user_id", club.userId);
    if (!error) {
      this.standings.clear(); // the table shows the new name and crest
      return "ok" as const;
    }
    if (error.code === "23505") return "name_taken" as const;
    throw new Error(error.message);
  }

  async listTiers(matchIds: string[]) {
    const out = new Map<string, Tier[]>();
    // In parts: the ids travel in the address, and one reply holds at most 1000 rows.
    for (let i = 0; i < matchIds.length; i += 100) {
      const rows = list(await this.db.from("match_answers").select("match_id, tier").in("match_id", matchIds.slice(i, i + 100)));
      for (const r of rows) out.set(r.match_id, [...(out.get(r.match_id) ?? []), r.tier as Tier]);
    }
    return out;
  }

  async getMatch(userId: string, date: string) {
    const r = check(await this.db.from("matches").select(PLAYED_COLUMNS).eq("user_id", userId).eq("date", date).maybeSingle());
    return r ? toPlayed(r as unknown as MatchDb & { match_answers: AnswerDb[] }) : null;
  }

  async listFinishedMatches(userId: string, from: string, to: string) {
    const r = check(
      await this.db.from("matches").select(MATCH_COLUMNS).eq("user_id", userId).eq("status", "finished").gte("date", from).lte("date", to),
    );
    return (r as MatchDb[]).map(toMatch);
  }

  async getOpenMatch(userId: string) {
    const r = check(
      await this.db
        .from("matches")
        .select(PLAYED_COLUMNS)
        .eq("user_id", userId)
        .eq("status", "in_progress")
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
    return r ? toPlayed(r as unknown as MatchDb & { match_answers: AnswerDb[] }) : null;
  }

  async listOpenMatches(before: string) {
    const r = await pages((a, b) => this.db.from("matches").select(MATCH_COLUMNS).eq("status", "in_progress").lt("date", before).order("id").range(a, b));
    return (r as MatchDb[]).map(toMatch);
  }

  async createMatch(userId: string, date: string, locale: string) {
    const { data, error } = await this.db.from("matches").insert({ user_id: userId, date, locale }).select(MATCH_COLUMNS).single();
    if (!error) return { ...toMatch(data as MatchDb), answers: [] };
    if (error.code !== "23505") throw new Error(error.message);
    return (await this.getMatch(userId, date))!;
  }

  async getMatchAnswers(matchId: string): Promise<AnswerRow[]> {
    return toAnswers(list(await this.db.from("match_answers").select(ANSWER_COLUMNS).eq("match_id", matchId).order("position")) as AnswerDb[]);
  }

  async getVarInfo(date: string, locale: string, questionIds: string[], texts: string[]) {
    const [verdicts, dayFinal] = await Promise.all([
      this.db.from("answer_verdicts").select("question_id, normalized, verdict, decided_at").in("question_id", questionIds).in("normalized", texts),
      // The same for everybody and asked after every answer.
      this.shared.get(`final:${date}:${locale}`, MINUTE, async () =>
        check(await this.db.from("stats_aggregated_days").select("date").eq("date", date).eq("locale", locale).maybeSingle()) !== null,
      ),
    ]);
    if (verdicts.error) throw new Error(verdicts.error.message);
    return {
      verdicts: (verdicts.data ?? []).map((v) => ({ questionId: v.question_id as string, normalized: v.normalized as string, verdict: v.verdict as string, decidedAt: Date.parse(v.decided_at as string) })),
      dayFinal,
    };
  }

  async startQuestion(matchId: string, position: number, at: number) {
    const rows = list(
      await this.db
        .from("matches")
        .update({ question_started_at: new Date(at).toISOString() })
        .eq("id", matchId)
        .eq("status", "in_progress")
        .eq("current_position", position)
        .is("question_started_at", null)
        .select("id"),
    );
    return rows.length > 0;
  }

  async applyAnswers(matchId: string, fromPosition: number, answers: AnswerRow[], match: Parameters<GameRepo["applyAnswers"]>[3]) {
    return check(
      await this.db.rpc("apply_answers", {
        p_match_id: matchId,
        p_from_position: fromPosition,
        p_answers: answers.map((a) => ({
          position: a.position,
          raw_input: a.rawInput,
          normalized: a.normalized,
          answer_id: a.answerId,
          tier: a.tier,
          delta: a.delta,
          ball_after: a.ballAfter,
          goal: a.goal,
          timed_out: a.timedOut,
          answer_ms: a.answerMs,
        })),
        p_match: {
          status: match.status,
          current_position: match.currentPosition,
          ball_pos: match.ballPos,
          goals_for: match.goalsFor,
          goals_against: match.goalsAgainst,
        },
      }),
    ) as boolean;
  }
}

export function toLeaderboardRow(r: Record<string, unknown>): LeaderboardRow {
  return {
    rank: Number(r.rank),
    userId: String(r.user_id),
    clubName: String(r.club_name),
    displayName: String(r.display_name),
    crestId: r.crest_id === null ? null : Number(r.crest_id),
    crestColor: Number(r.crest_color),
    played: Number(r.played),
    won: Number(r.won),
    drawn: Number(r.drawn),
    lost: Number(r.lost),
    goalsFor: Number(r.goals_for),
    goalsAgainst: Number(r.goals_against),
    goalDiff: Number(r.goal_diff),
    points: Number(r.points),
    avgAnswerMs: Number(r.avg_answer_ms),
  };
}
