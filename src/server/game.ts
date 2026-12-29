/**
 * Game services: glue between HTTP routes, the domain rules and storage.
 * Every function takes the repo and the current time, so it is testable
 * without a database or a clock.
 */

import { competitionPhase, type Competition } from "@/domain/competition";
import { isPaused, pauseView } from "@/domain/pause";
import { CLUB_NAME, DISPLAY_NAME, cleanName, validateName, type ClubFieldError } from "@/domain/club";
import type { GameConfig, Tier } from "@/domain/config";
import { NotEnoughQuestionsError, pickDailyQuestions } from "@/domain/dailySet";
import {
  answerDeadline,
  answerTime,
  finishAbandoned,
  isQuestionExpired,
  matchOutcome,
  submitAnswer,
  type MatchState,
  type Outcome,
} from "@/domain/match";
import { buildAnswerIndex, matchAnswer, type AnswerIndex } from "@/domain/matchAnswer";
import { normalizeAnswer } from "@/domain/normalize";
import { CREST_COLORS, pickOpponent, type Opponent } from "@/domain/opponent";
import { seedFrom, seededRandom } from "@/domain/random";
import { TIER_LABELS, resolveTier } from "@/domain/tiers";
import { addDays, localDate, localMinutes, monthRange } from "@/domain/time";
import { varStatus, type VarStatus } from "@/domain/var";
import { LOCALE, type AnswerRow, type Club, type DayInfo, type GameRepo, type MatchRow, type SnapshotAnswer, type VarInfo } from "./repo";

export type GameErrorCode =
  | "unauthorized"
  | "no_club"
  | "club_exists"
  | "name_taken"
  | "invalid_club"
  | "already_played"
  | "no_runs_left"
  | "duel_full"
  | "no_open_match"
  | "question_not_started"
  | "wrong_position"
  | "invalid_input"
  | "day_unavailable"
  | "conflict"
  | "forbidden"
  | "not_found";

export class GameError extends Error {
  constructor(
    public readonly code: GameErrorCode,
    public readonly status: number,
    public readonly details?: Record<string, unknown>,
  ) {
    super(code);
  }
}

// ---------------------------------------------------------------------------
// Views sent to the browser. They never contain answers of an unanswered question.
// ---------------------------------------------------------------------------

export interface QuestionView {
  position: number;
  total: number;
  category: string;
  prompt: string;
  /** ms since epoch: last moment the server accepts an answer (includes grace). */
  deadline: number;
  /** ms since epoch: when the visible countdown reaches zero. */
  endsAt: number;
  answerSeconds: number;
}

export interface MatchView {
  status: "in_progress" | "finished";
  date: string;
  position: number;
  total: number;
  ball: number;
  goalsFor: number;
  goalsAgainst: number;
  opponent: Opponent;
  /** var: null unless the answer went to VAR (unrecognized text). */
  history: Array<{ tier: Tier; goal: "for" | "against" | null; var: VarStatus | null }>;
  /** Present while a question's timer is running. */
  question: QuestionView | null;
  result: { outcome: Outcome; points: number } | null;
  /** The result was corrected after an answer was accepted later (GAME_DESIGN § 10). */
  corrected: boolean;
  /**
   * Every question with the player's answer, in "Put do vrha" only. Always null for the daily match:
   * everyone gets the same questions, so a list of rare answers could be passed on to a friend.
   */
  review: ReviewItem[] | null;
}

export interface ReviewItem {
  position: number;
  shortLabel: string;
  input: string;
  /** Canonical name of the recognised answer, null if wrong or timed out. */
  answer: string | null;
  tier: Tier;
  delta: number;
  timedOut: boolean;
  var: VarStatus | null;
}

export interface AnswerResultView {
  accepted: boolean;
  reason: "timeout" | "empty" | "no_match" | "ambiguous" | null;
  /** Canonical name of the recognised answer. */
  answer: string | null;
  tier: Tier;
  tierLabel: string;
  delta: number;
  goal: "for" | "against" | null;
  /** "pending" when the answer goes to VAR, "rejected" if it was already judged wrong. */
  var: VarStatus | null;
  /** Ball position to animate to (goal line after a goal). */
  displayBall: number;
  /** Put do vrha only: the list does not know the answer, nothing was recorded, and the player may try again. */
  retriesLeft?: number;
  match: MatchView;
}

// ---------------------------------------------------------------------------
// Day preparation
// ---------------------------------------------------------------------------

/** Prepares the day once (set, opponent, frozen tiers). Safe to call concurrently. */
export async function ensureDay(repo: GameRepo, date: string, locale = LOCALE): Promise<DayInfo> {
  const existing = await repo.getDay(date, locale);
  if (existing?.prepared) return existing;

  const config = await repo.getConfig();
  if (isPaused(config.pause, date)) throw new GameError("day_unavailable", 503);
  let questionIds: string[];
  let opponent: Opponent;
  let source: "manual" | "auto";

  if (existing?.published && existing.questionIds.length === config.questionsPerMatch) {
    questionIds = existing.questionIds;
    opponent = existing.opponent;
    source = "manual";
  } else {
    const candidates = await repo.listCandidates(locale);
    try {
      questionIds = pickDailyQuestions(
        candidates,
        { date, repeatDays: config.questionRepeatDays, count: config.questionsPerMatch },
        seededRandom(seedFrom(`questions:${date}:${locale}`)),
      );
    } catch (e) {
      if (e instanceof NotEnoughQuestionsError) {
        throw new GameError("day_unavailable", 503, { categories: e.categoriesAvailable, needed: e.needed });
      }
      throw e;
    }
    opponent = pickOpponent(date, await repo.listActiveCrestIds());
    source = "auto";
  }

  const inputs = await repo.getTierInputs(questionIds);
  const snapshot = inputs.map((row) => ({
    answerId: row.answerId,
    questionId: row.questionId,
    ...resolveTier(row, config),
  }));

  await repo.prepareDay({ date, locale, opponent, source, questionIds, snapshot });
  const day = await repo.getDay(date, locale);
  if (!day?.prepared) throw new Error(`Day ${date} could not be prepared`);
  return day;
}

// ---------------------------------------------------------------------------
// Club
// ---------------------------------------------------------------------------

interface ClubInput {
  name: unknown;
  displayName: unknown;
  crestId?: unknown;
  crestColor?: unknown;
}

/** `kept`: the crest the club already has, which may no longer be on offer. */
async function checkClub(repo: GameRepo, userId: string, input: ClubInput, kept: number | null = null): Promise<Club> {
  const errors: Record<string, ClubFieldError> = {};
  const name = typeof input.name === "string" ? input.name : "";
  const displayName = typeof input.displayName === "string" ? input.displayName : "";
  const nameError = validateName(name, CLUB_NAME);
  const displayError = validateName(displayName, DISPLAY_NAME);
  if (nameError) errors.name = nameError;
  if (displayError) errors.displayName = displayError;
  if (Object.keys(errors).length) throw new GameError("invalid_club", 400, errors);

  const crestColor =
    Number.isInteger(input.crestColor) && (input.crestColor as number) >= 0 && (input.crestColor as number) < CREST_COLORS
      ? (input.crestColor as number)
      : 0;
  const crestIds = await repo.listActiveCrestIds();
  const crestId = Number.isInteger(input.crestId) && crestIds.includes(input.crestId as number) ? (input.crestId as number) : kept;
  return { userId, name: cleanName(name), displayName: cleanName(displayName), crestId, crestColor };
}

/** "Uredi klub": the points stay with the player, only the look and the names change. */
export async function updateClub(repo: GameRepo, userId: string, input: ClubInput): Promise<Club> {
  const old = await repo.getClub(userId);
  if (!old) throw new GameError("no_club", 409);
  const club = await checkClub(repo, userId, input, old.crestId);
  if ((await repo.updateClub(club)) === "name_taken") throw new GameError("name_taken", 409);
  return club;
}

export async function createClub(repo: GameRepo, userId: string, input: ClubInput): Promise<Club> {
  const club = await checkClub(repo, userId, input);
  const result = await repo.createClub(club);
  if (result === "exists") throw new GameError("club_exists", 409);
  if (result === "name_taken") throw new GameError("name_taken", 409);
  return club;
}

// ---------------------------------------------------------------------------
// Match
// ---------------------------------------------------------------------------

function toState(row: MatchRow, answers: AnswerRow[], goalDistance: number): MatchState {
  return {
    status: row.status,
    currentPosition: row.currentPosition,
    ballPosition: row.ballPos,
    goalsFor: row.goalsFor,
    goalsAgainst: row.goalsAgainst,
    questionStartedAt: row.questionStartedAt,
    answers: answers.map((a) => ({
      position: a.position,
      tier: a.tier,
      delta: a.delta,
      goal: a.goal,
      ballAfter: a.ballAfter,
      displayPosition: a.goal === "for" ? goalDistance : a.goal === "against" ? -goalDistance : a.ballAfter,
      timedOut: a.timedOut,
    })),
  };
}

interface Loaded {
  row: MatchRow;
  answers: AnswerRow[];
  state: MatchState;
  day: DayInfo;
  config: GameConfig;
}

async function load(repo: GameRepo, row: MatchRow): Promise<Loaded> {
  const [answers, day, config] = await Promise.all([
    row.answers ?? repo.getMatchAnswers(row.id),
    repo.getDay(row.date, row.locale),
    repo.getConfig(),
  ]);
  if (!day) throw new Error(`Match ${row.id} has no daily set`);
  return { row, answers, state: toState(row, answers, config.goalDistance), day, config };
}

/** What VAR has said about a match's answers. */
interface Verdicts extends VarInfo {
  /** position → question, for the answers that can have a verdict */
  ids: Map<number, string>;
}

const NO_VERDICTS: Verdicts = { ids: new Map(), verdicts: [], dayFinal: false };

/** Reads verdicts only if an answer can have one. `next`: the answer being given right now. */
async function readVerdicts(repo: GameRepo, m: Loaded, next?: { position: number; normalized: string }): Promise<Verdicts> {
  const texts: Array<{ position: number; normalized: string }> = m.answers.filter((a) => a.byVerdict || varStatus(a, null, false) !== null);
  if (next) texts.push(next);
  if (texts.length === 0) return NO_VERDICTS;
  const qs = await Promise.all(texts.map((a) => repo.getDayQuestion(m.day.date, m.day.locale, a.position)));
  const ids = new Map(texts.map((a, i) => [a.position, qs[i].questionId]));
  return { ids, ...(await repo.getVarInfo(m.day.date, m.day.locale, [...new Set(ids.values())], texts.map((a) => a.normalized))) };
}

/**
 * The text itself if it was judged wrong for the question: it never passes as a typo. Only verdicts
 * from before the day count, so the rule is the same for everyone that day.
 */
function blockedTexts(info: Verdicts, day: DayInfo, questionId: string, config: GameConfig): Set<string> {
  return new Set(
    info.verdicts
      .filter((v) => v.questionId === questionId && v.verdict === "wrong" && (v.decidedAt === undefined || localDate(new Date(v.decidedAt), config.timezone) < day.date))
      .map((v) => v.normalized),
  );
}

/** VAR status of each answer. */
function varStatuses(m: Loaded, info: Verdicts): Array<VarStatus | null> {
  return m.answers.map((a) => {
    const qid = info.ids.get(a.position);
    if (!qid) return null;
    const v = info.verdicts.find((x) => x.questionId === qid && x.normalized === a.normalized)?.verdict;
    return varStatus(a, v, info.dayFinal);
  });
}

type DayQuestion = Awaited<ReturnType<GameRepo["getDayQuestion"]>>;

/** `pre`: verdicts and the current question, already read. */
async function view(repo: GameRepo, m: Loaded, pre?: { verdicts: Verdicts; question?: DayQuestion }): Promise<MatchView> {
  const { state, config, day } = m;
  const vars = varStatuses(m, pre?.verdicts ?? (await readVerdicts(repo, m)));
  let question: QuestionView | null = null;
  if (state.status === "in_progress" && state.questionStartedAt !== null) {
    const q = pre?.question ?? (await repo.getDayQuestion(day.date, day.locale, state.currentPosition));
    question = {
      position: state.currentPosition,
      total: config.questionsPerMatch,
      category: q.category,
      prompt: q.prompt,
      deadline: answerDeadline(state, config)!,
      endsAt: state.questionStartedAt + config.answerSeconds * 1000,
      answerSeconds: config.answerSeconds,
    };
  }
  return {
    status: state.status,
    date: day.date,
    position: state.currentPosition,
    total: config.questionsPerMatch,
    ball: state.ballPosition,
    goalsFor: state.goalsFor,
    goalsAgainst: state.goalsAgainst,
    opponent: day.opponent,
    history: state.answers.map((a, i) => ({ tier: a.tier, goal: a.goal, var: vars[i] ?? null })),
    question,
    result: state.status === "finished" ? matchOutcome(state) : null,
    corrected: m.row.corrected === true,
    review: null,
  };
}

/** Stores the domain's new state; throws "conflict" if another request got there first. */
async function persist(repo: GameRepo, m: Loaded, next: MatchState, answers: AnswerRow[]): Promise<Loaded> {
  const ok = await repo.applyAnswers(m.row.id, m.state.currentPosition, answers, {
    status: next.status,
    currentPosition: next.currentPosition,
    ballPos: next.ballPosition,
    goalsFor: next.goalsFor,
    goalsAgainst: next.goalsAgainst,
  });
  if (!ok) throw new GameError("conflict", 409);
  return {
    ...m,
    answers: [...m.answers, ...answers],
    state: next,
    row: { ...m.row, currentPosition: next.currentPosition, questionStartedAt: null },
  };
}

/** If the running question's time is up, records it as a timeout. */
async function settleExpired(repo: GameRepo, m: Loaded, now: number): Promise<Loaded> {
  if (m.state.status !== "in_progress" || !isQuestionExpired(m.state, now, m.config)) return m;
  const result = submitAnswer(m.state, { position: m.state.currentPosition, tier: 0, now }, m.config);
  if (!result.ok) return m;
  const a = result.answer;
  return persist(repo, m, result.state, [
    {
      position: a.position,
      rawInput: "",
      normalized: "",
      answerId: null,
      tier: 0,
      delta: a.delta,
      ballAfter: a.ballAfter,
      goal: a.goal,
      timedOut: true,
      answerMs: m.config.answerSeconds * 1000,
    },
  ]);
}

async function requireOpenMatch(repo: GameRepo, userId: string, now: number): Promise<Loaded> {
  const row = await repo.getOpenMatch(userId);
  if (!row) throw new GameError("no_open_match", 404);
  return settleExpired(repo, await load(repo, row), now);
}

export async function getToday(repo: GameRepo, userId: string | null, now: number) {
  const config = await repo.getConfig();
  const date = localDate(new Date(now), config.timezone);
  const pause = pauseView(config.pause, date);
  const day = pause?.now ? null : await ensureDay(repo, date);
  const [club, crestIds, todays] = await Promise.all([userId ? repo.getClub(userId) : null, repo.listActiveCrestIds(), userId ? todaysMatch(repo, userId, now, date) : null]);
  const match = todays?.match ?? null;
  // After the match: settling it may have just finished it.
  const [season, form] = userId
    ? await Promise.all([seasonSummary(repo, userId, date, config.competition, todays?.finishedAt ?? 0), recentForm(repo, userId, date, match?.status === "finished")])
    : [null, []];
  return {
    date,
    // Nobody plays during a pause, but pages opened before it still draw an opponent.
    opponent: day?.opponent ?? pickOpponent(date, crestIds),
    pause,
    club,
    match,
    crestIds,
    rules: { questions: config.questionsPerMatch, answerSeconds: config.answerSeconds },
    season,
    // The list of excluded players stays on the server.
    competition: config.competition && {
      name: config.competition.name,
      from: config.competition.from,
      to: config.competition.to,
      excluded: userId !== null && config.competition.excluded.includes(userId),
    },
    form,
  };
}

/** `finishedAt`: when the player's last match ended, so the table shown with it counts it. */
async function todaysMatch(repo: GameRepo, userId: string, now: number, date: string): Promise<{ match: MatchView | null; finishedAt: number }> {
  let closedAt = 0;
  let [open, row] = await Promise.all([repo.getOpenMatch(userId), repo.getMatch(userId, date)]);
  if (open && open.date < date && (await closeAbandoned(repo, [open], now, date)) > 0) {
    open = null;
    closedAt = now;
  }
  row = open ?? row;
  if (!row) return { match: null, finishedAt: closedAt };
  const m = await settleExpired(repo, await load(repo, row), now);
  return { match: await view(repo, m), finishedAt: m.state.status === "finished" ? Math.max(closedAt, row.finishedAt ?? now) : closedAt };
}

/** Days of "Forma" on Danas. */
export const FORM_DAYS = 8;

/**
 * Results of the player's last days, oldest first: win, draw, loss, or null
 * for a day without a finished match. Ends today once today's match is
 * finished, otherwise yesterday; starts no earlier than the first match.
 */
export async function recentForm(repo: GameRepo, userId: string, today: string, todayFinished: boolean): Promise<Array<Outcome | null>> {
  const to = todayFinished ? today : addDays(today, -1);
  const from = addDays(to, -(FORM_DAYS - 1));
  const rows = await repo.listFinishedMatches(userId, from, to);
  if (rows.length === 0) return [];
  const byDate = new Map(rows.map((r) => [r.date, matchOutcome(r).outcome]));
  const first = rows.reduce((a, r) => (r.date < a ? r.date : a), to);
  const days: Array<Outcome | null> = [];
  for (let d = first; d <= to; d = addDays(d, 1)) days.push(byDate.get(d) ?? null);
  return days;
}

/**
 * The player's place for the card on "Danas": in the competition while it runs,
 * otherwise in this month's table. Players left out of the competition keep the month.
 */
async function seasonSummary(repo: GameRepo, userId: string, date: string, competition: Competition | null, finishedAt: number) {
  const current = competition && competitionPhase(competition, date) === "running" && !competition.excluded.includes(userId) ? competition : null;
  const { from, to } = current ?? monthRange(date);
  // One top row keeps the total available even when the player is not in the table yet.
  const { me, total } = await repo.leaderboardPage(from, to, userId, 1, 0, current?.excluded, finishedAt);
  return {
    month: date.slice(0, 7),
    competition: current?.name ?? null,
    rank: me?.rank ?? null,
    points: me?.points ?? 0,
    played: me?.played ?? 0,
    totalClubs: total,
  };
}

/**
 * "Igraj": creates today's match and starts the first question. Resumes an open match.
 * `clock` gives the moment the timer starts (see nextQuestion).
 */
export async function startMatch(repo: GameRepo, userId: string, now: number, clock: () => number = () => now): Promise<MatchView> {
  const config = await repo.getConfig();
  const date = localDate(new Date(now), config.timezone);
  const [club, open, existing] = await Promise.all([repo.getClub(userId), repo.getOpenMatch(userId), repo.getMatch(userId, date)]);
  if (!club) throw new GameError("no_club", 403);

  // A match begun just before midnight may still be finished (closeAbandoned leaves it alone).
  if (open && (open.date === date || (await closeAbandoned(repo, [open], now, date)) === 0)) return nextQuestion(repo, userId, now, clock);
  if (existing?.status === "finished") throw new GameError("already_played", 409);

  await ensureDay(repo, date);
  return begin(repo, userId, await load(repo, await repo.createMatch(userId, date, LOCALE)), now, clock);
}

/**
 * "Sljedeće pitanje": starts the timer of the current question and sends it.
 * Everything is read first and the timer starts last, at `clock()`, so the
 * server's work does not eat into the player's time.
 */
export async function nextQuestion(repo: GameRepo, userId: string, now: number, clock: () => number = () => now): Promise<MatchView> {
  return begin(repo, userId, await requireOpenMatch(repo, userId, now), now, clock);
}

async function begin(repo: GameRepo, userId: string, m: Loaded, now: number, clock: () => number): Promise<MatchView> {
  if (m.state.status === "finished" || m.state.questionStartedAt !== null) return view(repo, m);
  const [verdicts, question] = await Promise.all([
    readVerdicts(repo, m),
    repo.getDayQuestion(m.day.date, m.day.locale, m.state.currentPosition),
  ]);
  const at = Math.max(now, clock());
  if (!(await repo.startQuestion(m.row.id, m.state.currentPosition, at))) {
    // Another tab started the timer a moment earlier: take its state.
    return view(repo, await load(repo, (await repo.getOpenMatch(userId))!));
  }
  const started: Loaded = { ...m, row: { ...m.row, questionStartedAt: at }, state: { ...m.state, questionStartedAt: at } };
  return view(repo, started, { verdicts, question });
}

/**
 * State when a page got out of step (a lost answer). Never starts a timer. If the
 * lost answer was the last one, the match is no longer open: send how it ended.
 */
export async function currentMatch(repo: GameRepo, userId: string, now: number): Promise<MatchView> {
  const open = await repo.getOpenMatch(userId);
  if (open) return view(repo, await settleExpired(repo, await load(repo, open), now));
  const today = localDate(new Date(now), (await repo.getConfig()).timezone);
  const last = (await repo.getMatch(userId, today)) ?? (await repo.getMatch(userId, addDays(today, -1)));
  if (!last) throw new GameError("no_open_match", 404);
  return view(repo, await load(repo, last));
}

/**
 * The reply to the last answer got lost and the page sends it again: the same
 * result once more. Null if this is not that answer. `open` null: it ended the match.
 */
async function sentTwice(repo: GameRepo, userId: string, open: Loaded | null, position: number, input: string, now: number): Promise<AnswerResultView | null> {
  let m = open;
  if (!m) {
    const today = localDate(new Date(now), (await repo.getConfig()).timezone);
    const row = (await repo.getMatch(userId, today)) ?? (await repo.getMatch(userId, addDays(today, -1)));
    if (!row) return null;
    m = await load(repo, row);
  }
  const a = m.answers.at(-1);
  if (!a || a.position !== position || a.rawInput !== input.slice(0, m.config.answerMaxLength)) return null;
  const { questionId } = await repo.getDayQuestion(m.day.date, m.day.locale, position);
  const hit = a.answerId && (await repo.getSnapshotAnswers(m.day.date, m.day.locale, questionId)).find((x) => x.answerId === a.answerId);
  const matchView = await view(repo, m);
  return {
    accepted: a.tier > 0,
    reason: a.timedOut ? "timeout" : a.tier > 0 ? null : a.normalized ? "no_match" : "empty",
    answer: hit ? hit.canonical : null,
    tier: a.tier,
    tierLabel: TIER_LABELS[a.tier],
    delta: a.delta,
    goal: a.goal,
    var: matchView.history[position]?.var ?? null,
    displayBall: a.goal ? m.config.goalDistance * (a.goal === "for" ? 1 : -1) : a.ballAfter,
    match: matchView,
  };
}

export async function answerQuestion(
  repo: GameRepo,
  userId: string,
  input: { position: unknown; answer: unknown },
  now: number,
): Promise<AnswerResultView> {
  if (!Number.isInteger(input.position) || typeof input.answer !== "string") throw new GameError("invalid_input", 400);
  const position = input.position as number;
  const row = await repo.getOpenMatch(userId);
  const m = row && (await load(repo, row));
  if (!m || position !== m.state.currentPosition) {
    const again = await sentTwice(repo, userId, m, position, input.answer, now);
    if (again) return again;
    throw m ? new GameError("wrong_position", 409) : new GameError("no_open_match", 404);
  }
  const raw = input.answer.slice(0, m.config.answerMaxLength);
  if (m.state.questionStartedAt === null) throw new GameError("question_not_started", 409);

  const timedOut = isQuestionExpired(m.state, now, m.config);
  let answerId: string | null = null;
  let canonical: string | null = null;
  let tier: Tier = 0;
  let verdicts: Verdicts | null = null;
  let reason: AnswerResultView["reason"] = timedOut ? "timeout" : null;

  if (!timedOut) {
    const q = await repo.getDayQuestion(m.day.date, m.day.locale, position);
    const answers = await repo.getSnapshotAnswers(m.day.date, m.day.locale, q.questionId);
    const index = indexOf(answers);
    let match = matchAnswer(index, raw);
    // An exact spelling needs no verdict. For the rest one read serves both the check and the VAR marks.
    if (!(match.matched && match.kind === "exact") && normalizeAnswer(raw)) {
      verdicts = await readVerdicts(repo, m, { position, normalized: normalizeAnswer(raw) });
      match = matchAnswer(index, raw, blockedTexts(verdicts, m.day, q.questionId, m.config));
    }
    if (match.matched) {
      const hit = answers.find((a) => a.answerId === match.answerId)!;
      answerId = hit.answerId;
      canonical = hit.canonical;
      tier = hit.tier;
    } else {
      reason = match.reason;
    }
  }

  const result = submitAnswer(m.state, { position, tier, now }, m.config);
  if (!result.ok) throw new GameError(result.error === "match_finished" ? "no_open_match" : result.error, 409);
  const a = result.answer;
  verdicts ??= await readVerdicts(repo, m);
  const saved = await persist(repo, m, result.state, [
    {
      position,
      rawInput: raw,
      normalized: normalizeAnswer(raw),
      answerId: a.tier === 0 ? null : answerId,
      tier: a.tier,
      delta: a.delta,
      ballAfter: a.ballAfter,
      goal: a.goal,
      timedOut: a.timedOut,
      answerMs: a.timedOut ? m.config.answerSeconds * 1000 : answerTime(m.state, now, m.config),
    },
  ]);

  const matchView = await view(repo, saved, { verdicts });
  return {
    accepted: a.tier > 0,
    reason: a.timedOut ? "timeout" : reason,
    answer: a.tier > 0 ? canonical : null,
    tier: a.tier,
    tierLabel: TIER_LABELS[a.tier],
    delta: a.delta,
    goal: a.goal,
    var: matchView.history[position]?.var ?? null,
    displayBall: a.displayPosition,
    match: matchView,
  };
}

const indexes = new WeakMap<SnapshotAnswer[], AnswerIndex>();

/** The lists are shared by all players, so each is made ready for searching once. */
export function indexOf(answers: SnapshotAnswer[]): AnswerIndex {
  let index = indexes.get(answers);
  if (!index) {
    index = buildAnswerIndex(answers.map((a) => ({ id: a.answerId, canonical: a.canonical, aliases: a.aliases, editorialTier: a.tier })));
    indexes.set(answers, index);
  }
  return index;
}

/**
 * Reads the day's questions and answer lists before anybody needs them, so a server that has
 * just started does not make the first answer wait. Costs nothing while they are kept.
 */
export async function warmDay(repo: GameRepo, now: number): Promise<void> {
  const date = localDate(new Date(now), (await repo.getConfig()).timezone);
  const day = await repo.getDay(date, LOCALE);
  if (!day?.prepared) return;
  await Promise.all(
    day.questionIds.flatMap((id, i) => [repo.getDayQuestion(date, LOCALE, i), repo.getSnapshotAnswers(date, LOCALE, id).then(indexOf)]),
  );
}

/** Minutes after midnight in which yesterday's match may still be finished. */
export const MIDNIGHT_GRACE = 15;

/**
 * Closes matches of earlier days; the remaining questions count as timeouts.
 * Today's matches stay open: whoever comes back goes on where they stopped
 * (GAME_DESIGN § 6), and so does a match that midnight caught in the middle.
 */
export async function closeAbandoned(repo: GameRepo, rows: MatchRow[], now: number, today: string): Promise<number> {
  let closed = 0;
  for (const row of rows) {
    if (row.date >= today) continue;
    const m = await load(repo, row);
    if (m.state.status !== "in_progress") continue;
    if (row.date === addDays(today, -1) && localMinutes(new Date(now), m.config.timezone) < MIDNIGHT_GRACE) continue;
    const next = finishAbandoned(m.state, m.config);
    const fresh: AnswerRow[] = next.answers.slice(m.state.answers.length).map((a) => ({
      position: a.position,
      rawInput: "",
      normalized: "",
      answerId: null,
      tier: 0,
      delta: a.delta,
      ballAfter: a.ballAfter,
      goal: a.goal,
      timedOut: true,
      answerMs: m.config.answerSeconds * 1000,
    }));
    try {
      await persist(repo, m, next, fresh);
      closed++;
    } catch (e) {
      if (!(e instanceof GameError && e.code === "conflict")) throw e;
    }
  }
  return closed;
}
