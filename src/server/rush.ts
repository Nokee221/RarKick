/**
 * "Put do vrha" services (docs/PUT-DO-VRHA.md): a run is match after match for
 * as long as the club wins. No VAR and no waiting: the lists decide at once,
 * and in the lower leagues an answer they do not know may be tried again.
 * A run belongs to the page that started it (its id is sent with every call),
 * so leaving the game gives the run up.
 */

import type { GameConfig, Tier } from "@/domain/config";
import { answerDeadline, answerTime, createMatch, isQuestionExpired, matchOutcome, startQuestion, submitAnswer, type MatchState } from "@/domain/match";
import { buildAnswerIndex, matchAnswer } from "@/domain/matchAnswer";
import { normalizeAnswer } from "@/domain/normalize";
import { OPPONENT_NAMES, pickOpponent, type Opponent } from "@/domain/opponent";
import { seedFrom, seededRandom, shuffled } from "@/domain/random";
import { league, leagueIndex, pickRushQuestions, rushConfig, rushOpenFor, rushPool, type League } from "@/domain/rush";
import { TIER_LABELS } from "@/domain/tiers";
import { localDate } from "@/domain/time";
import { GameError, type AnswerResultView, type MatchView } from "./game";
import { LOCALE, type GameRepo } from "./repo";
import type { RushRecords, RushRow, RushRun, RushStore } from "./rushStore";

export interface RushDeps {
  repo: GameRepo;
  store: RushStore;
}

/** What a match is played by. */
export interface RushMatchRules extends League {
  no: number;
  /** 0-based place of the league on the way up. */
  leagueIndex: number;
}

export interface RushRunView {
  id: string;
  status: "in_progress" | "finished";
  wins: number;
  /** The match on screen, and the one that follows a win. */
  current: RushMatchRules;
  next: RushMatchRules;
}

export interface RushView {
  match: MatchView;
  run: RushRunView;
}

export type RushAnswerView = AnswerResultView & { run: RushRunView };

export interface RushHome {
  runsPerDay: number;
  runsLeft: number;
  records: RushRecords;
  /** League of the player's best run, -1 before the first win. */
  bestLeague: number;
  first: RushMatchRules;
}

function rules(no: number): RushMatchRules {
  return { ...league(no), no, leagueIndex: leagueIndex(no) };
}

/** Every opponent of a run has another name, until all of them have played. */
function opponent(run: RushRun, crestIds: number[]): Opponent {
  const names = shuffled(OPPONENT_NAMES, seededRandom(seedFrom(run.id)));
  return { ...pickOpponent(`${run.id}:${run.match.no}`, crestIds), name: names[(run.match.no - 1) % names.length] };
}

async function openConfig(repo: GameRepo, userId: string): Promise<GameConfig> {
  const config = await repo.getConfig();
  if (!rushOpenFor(config.rush, userId)) throw new GameError("not_found", 404);
  return config;
}

async function toView(repo: GameRepo, run: RushRun, base: GameConfig): Promise<RushView> {
  const { match } = run;
  const { state } = match;
  const config = rushConfig(match.no, base);
  const q = state.status === "in_progress" && state.questionStartedAt !== null ? await repo.getQuestion(match.questionIds[state.currentPosition]) : null;
  const done = state.status === "finished";
  return {
    match: {
      status: state.status,
      date: run.date,
      position: state.currentPosition,
      total: config.questionsPerMatch,
      ball: state.ballPosition,
      goalsFor: state.goalsFor,
      goalsAgainst: state.goalsAgainst,
      opponent: opponent(run, await repo.listActiveCrestIds()),
      history: state.answers.map((a) => ({ tier: a.tier, goal: a.goal, var: null })),
      question: q && {
        position: state.currentPosition,
        total: config.questionsPerMatch,
        category: q.category,
        prompt: q.prompt,
        deadline: answerDeadline(state, config)!,
        endsAt: state.questionStartedAt! + config.answerSeconds * 1000,
        answerSeconds: config.answerSeconds,
      },
      result: done ? matchOutcome(state) : null,
      corrected: false,
      review: done ? state.answers.map((a, i) => ({ position: a.position, ...match.given[i], tier: a.tier, delta: a.delta, timedOut: a.timedOut, var: null })) : null,
    },
    run: {
      id: run.id,
      status: run.status,
      wins: run.wins,
      current: rules(match.no),
      next: rules(match.no + 1),
    },
  };
}

async function save(store: RushStore, run: RushRun): Promise<RushRun> {
  if (!(await store.saveRun(run))) throw new GameError("conflict", 409);
  return { ...run, rev: run.rev + 1 };
}

/** The run after an answer; a finished match is added to the run, and only a win keeps it going. */
function advance(run: RushRun, state: MatchState, given: RushRun["match"]["given"][number], answerMs: number): RushRun {
  const next: RushRun = {
    ...run,
    answers: run.answers + 1,
    answerMs: run.answerMs + answerMs,
    match: { ...run.match, tries: 0, missed: undefined, state, given: [...run.match.given, given] },
  };
  if (state.status !== "finished") return next;
  const { outcome } = matchOutcome(state);
  return {
    ...next,
    wins: run.wins + (outcome === "win" ? 1 : 0),
    goalsFor: run.goalsFor + state.goalsFor,
    goalsAgainst: run.goalsAgainst + state.goalsAgainst,
    status: outcome === "win" ? "in_progress" : "finished",
  };
}

/** If the running question's time is up, records it as a timeout. */
async function settle(deps: RushDeps, run: RushRun, base: GameConfig, now: number): Promise<RushRun> {
  const { state, no, questionIds } = run.match;
  const config = rushConfig(no, base);
  if (state.status !== "in_progress" || !isQuestionExpired(state, now, config)) return run;
  const result = submitAnswer(state, { position: state.currentPosition, tier: 0, now }, config);
  if (!result.ok) return run;
  const { shortLabel } = await deps.repo.getQuestion(questionIds[state.currentPosition]);
  return save(deps.store, advance(run, result.state, { shortLabel, input: "", answer: null }, config.answerSeconds * 1000));
}

export async function rushHome(deps: RushDeps, userId: string, now: number): Promise<RushHome> {
  const config = await openConfig(deps.repo, userId);
  const date = localDate(new Date(now), config.timezone);
  const [played, records] = await Promise.all([deps.store.countRuns(userId, date), deps.store.records(userId, config.competition?.excluded)]);
  return {
    runsPerDay: config.rush.runsPerDay,
    runsLeft: Math.max(0, config.rush.runsPerDay - played),
    records,
    // The league reached with the last win: two wins open the next one.
    bestLeague: records.me ? leagueIndex(records.me.wins + 1) : -1,
    first: rules(1),
  };
}

/** The record holder, for the card on "Danas"; null while the mode is closed to this player. */
export async function rushTeaser(deps: RushDeps, userId: string | null): Promise<{ record: RushRow | null } | null> {
  const config = await deps.repo.getConfig();
  if (!rushOpenFor(config.rush, userId)) return null;
  const { record } = await deps.store.records(null, config.competition?.excluded);
  return { record };
}

/** Every match picks from the same few hundred questions: read them once per ten minutes. */
const POOL_AGE_MS = 10 * 60_000;

async function pickMatch(deps: RushDeps, userId: string, today: string, no: number, seed: string) {
  const [candidates, seen] = await Promise.all([deps.repo.listCandidates(LOCALE, POOL_AGE_MS), deps.store.recentQuestions(userId)]);
  const ids = pickRushQuestions(rushPool(candidates, today), seen, rushConfig(no, await deps.repo.getConfig()).questionsPerMatch, seededRandom(seedFrom(seed)));
  if (!ids) throw new GameError("day_unavailable", 503);
  return { no, questionIds: ids, tries: 0, state: { ...createMatch(), goalsAgainst: league(no).lead }, given: [] };
}

/** A new run. One that is still open was left, so it ends here with the wins it has. */
export async function startRush(deps: RushDeps, userId: string, now: number, clock: () => number = () => now): Promise<RushView> {
  const config = await openConfig(deps.repo, userId);
  if (!(await deps.repo.getClub(userId))) throw new GameError("no_club", 403);
  const today = localDate(new Date(now), config.timezone);
  const played = await deps.store.countRuns(userId, today);
  if (played >= config.rush.runsPerDay) throw new GameError("no_runs_left", 409);
  const id = crypto.randomUUID();
  const match = await pickMatch(deps, userId, today, 1, `rush:${id}:1`);
  await deps.store.closeRun(userId);
  const created = await deps.store.createRun({
    id, userId, date: today, attempt: played + 1, status: "in_progress", rev: 0,
    wins: 0, goalsFor: 0, goalsAgainst: 0, answers: 0, answerMs: 0, used: match.questionIds, match,
  });
  if (!created) throw new GameError("conflict", 409);
  return nextRush(deps, userId, id, now, clock);
}

/**
 * The next question, or the next match after a win. The timer starts last, at
 * `clock()`, as in the daily match.
 */
export async function nextRush(deps: RushDeps, userId: string, runId: unknown, now: number, clock: () => number = () => now): Promise<RushView> {
  const config = await openConfig(deps.repo, userId);
  const open = await deps.store.getOpenRun(userId);
  if (!open || open.id !== runId) throw new GameError("no_open_match", 404);
  let run = await settle(deps, open, config, now);
  if (run.match.state.status === "finished") {
    // The clock ran out on the last question just now: show how that match ended first.
    if (run.rev !== open.rev) return toView(deps.repo, run, config);
    const no = run.match.no + 1;
    const match = await pickMatch(deps, userId, localDate(new Date(now), config.timezone), no, `rush:${run.id}:${no}`);
    run = { ...run, match, used: [...run.used, ...match.questionIds] };
  } else if (run.match.state.questionStartedAt !== null) return toView(deps.repo, run, config);
  const { state } = run.match;
  // Warms the cached list, so checking the answer is quick.
  await deps.repo.getLiveAnswers(run.match.questionIds[state.currentPosition]);
  const started = startQuestion(state, Math.max(now, clock()));
  return toView(deps.repo, await save(deps.store, { ...run, match: { ...run.match, state: started } }), config);
}

/** The state when a page got out of step (a lost answer), also when that answer ended the run. Never starts a timer. */
export async function currentRush(deps: RushDeps, userId: string, runId: unknown, now: number): Promise<RushView> {
  const config = await openConfig(deps.repo, userId);
  const open = await deps.store.getOpenRun(userId);
  if (open && open.id === runId) return toView(deps.repo, await settle(deps, open, config, now), config);
  // A run given up in the middle of a match has no end to show.
  const over = typeof runId === "string" && UUID.test(runId) ? await deps.store.getRun(userId, runId) : null;
  if (!over || over.match.state.status !== "finished") throw new GameError("no_open_match", 404);
  return toView(deps.repo, over, config);
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function answerRush(deps: RushDeps, userId: string, input: { run: unknown; position: unknown; answer: unknown }, now: number): Promise<RushAnswerView> {
  const { repo, store } = deps;
  const base = await openConfig(repo, userId);
  if (!Number.isInteger(input.position) || typeof input.answer !== "string") throw new GameError("invalid_input", 400);
  const open = await store.getOpenRun(userId);
  const run = open?.id === input.run ? open : typeof input.run === "string" && UUID.test(input.run) ? await store.getRun(userId, input.run) : null;
  if (!run) throw new GameError("no_open_match", 404);
  const { match } = run;
  const { state } = match;
  const config = rushConfig(match.no, base);

  // The reply got lost and the page sends the same answer again: the same result once more.
  const last = state.answers.at(-1);
  const given = match.given.at(-1);
  if (last && given && last.position === input.position && given.input === input.answer.slice(0, config.answerMaxLength)) {
    const reason = last.timedOut ? "timeout" : last.tier > 0 ? null : normalizeAnswer(given.input) ? "no_match" : "empty";
    return result(await toView(repo, run, base), { reason, tier: last.tier, answer: given.answer, delta: last.delta, goal: last.goal, displayBall: last.displayPosition });
  }
  if (run !== open) throw new GameError("no_open_match", 404);
  if (state.status === "finished") throw new GameError("no_open_match", 409);
  if (input.position !== state.currentPosition) throw new GameError("wrong_position", 409);
  if (state.questionStartedAt === null) throw new GameError("question_not_started", 409);
  const raw = input.answer.slice(0, config.answerMaxLength);
  const text = normalizeAnswer(raw);
  const questionId = match.questionIds[state.currentPosition];
  const question = await repo.getQuestion(questionId);

  let tier: Tier = 0;
  let answer: string | null = null;
  let reason: AnswerResultView["reason"] = null;

  if (isQuestionExpired(state, now, config)) reason = "timeout";
  else {
    const [answers, judged] = await Promise.all([repo.getLiveAnswers(questionId), text ? repo.isJudgedWrong(questionId, text) : false]);
    const index = buildAnswerIndex(answers.map((a) => ({ id: a.answerId, canonical: a.canonical, aliases: a.aliases, editorialTier: a.tier })));
    const found = matchAnswer(index, raw, judged ? new Set([text]) : undefined);
    if (found.matched) {
      const hit = answers.find((a) => a.answerId === found.answerId)!;
      tier = hit.tier;
      answer = hit.canonical;
    } else {
      reason = found.reason;
      // An empty box costs nothing but time; an unknown answer costs a try.
      const repeated = text !== "" && text === match.missed;
      const tries = match.tries + (text && !repeated ? 1 : 0);
      const timeLeft = now < state.questionStartedAt + config.answerSeconds * 1000;
      const allowed = league(match.no).tries;
      const again = timeLeft && tries < allowed;
      if (again) {
        const saved = text && !repeated ? await save(store, { ...run, match: { ...match, tries, missed: text } }) : run;
        if (found.reason === "no_match" && !judged && !repeated) await store.addMiss(questionId, text, raw);
        return { ...result(await toView(repo, saved, base), { reason, tier: 0, answer: null, delta: 0, goal: null, displayBall: state.ballPosition }), retriesLeft: allowed - tries };
      }
      if (found.reason === "no_match" && !judged) await store.addMiss(questionId, text, raw);
    }
  }

  const step = submitAnswer(state, { position: state.currentPosition, tier, now }, config);
  if (!step.ok) throw new GameError(step.error === "match_finished" ? "no_open_match" : step.error, 409);
  const a = step.answer;
  const ms = a.timedOut ? config.answerSeconds * 1000 : answerTime(state, now, config);
  const saved = await save(store, advance(run, step.state, { shortLabel: question.shortLabel, input: raw, answer }, ms));
  return result(await toView(repo, saved, base), { reason, tier: a.tier, answer, delta: a.delta, goal: a.goal, displayBall: a.displayPosition });
}

function result(view: RushView, a: Pick<AnswerResultView, "reason" | "tier" | "answer" | "delta" | "goal" | "displayBall">): RushAnswerView {
  return { accepted: a.tier > 0, tierLabel: TIER_LABELS[a.tier], var: null, ...a, match: view.match, run: view.run };
}
