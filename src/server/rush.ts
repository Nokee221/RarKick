/**
 * "Zidare" services (docs/ZIDARE.md): a run is match after match until the
 * first defeat. No VAR and no waiting: the lists decide at once, and an answer
 * they do not know may be tried again while the clock runs.
 */

import type { GameConfig, Tier } from "@/domain/config";
import { answerDeadline, answerTime, createMatch, isQuestionExpired, matchOutcome, startQuestion, submitAnswer, type MatchState } from "@/domain/match";
import { buildAnswerIndex, matchAnswer } from "@/domain/matchAnswer";
import { normalizeAnswer } from "@/domain/normalize";
import { OPPONENT_NAMES, pickOpponent, type Opponent } from "@/domain/opponent";
import { seedFrom, seededRandom, shuffled } from "@/domain/random";
import { RUSH_TRIES, WAVES, pickRushQuestions, rushConfig, rushPool, waveIndex } from "@/domain/rush";
import { TIER_LABELS } from "@/domain/tiers";
import { localDate } from "@/domain/time";
import { GameError, type AnswerResultView, type MatchView } from "./game";
import { LOCALE, type GameRepo } from "./repo";
import type { RushRow, RushRun, RushStore, RushTable } from "./rushStore";

export interface RushDeps {
  repo: GameRepo;
  store: RushStore;
}

/** What the next opponent plays by, shown before each match. */
export interface RushMatchRules {
  no: number;
  /** 1-based. */
  wave: number;
  waveName: string;
  answerSeconds: number;
  tierDeltas: Record<Tier, number>;
}

export interface RushRunView {
  status: "in_progress" | "finished";
  wins: number;
  draws: number;
  goalsFor: number;
  goalsAgainst: number;
  /** The match on screen, and the one that follows a win or a draw. */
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
  /** An unfinished run to go back to. */
  open: RushView | null;
  table: RushTable;
  first: RushMatchRules;
}

const TOP = 50;
const AROUND = 2;

function rules(no: number): RushMatchRules {
  const i = waveIndex(no);
  return { no, wave: i + 1, waveName: WAVES[i].name, answerSeconds: WAVES[i].answerSeconds, tierDeltas: WAVES[i].tierDeltas };
}

/** Every opponent of a run has another name, until all of them have played. */
function opponent(run: RushRun, crestIds: number[]): Opponent {
  const names = shuffled(OPPONENT_NAMES, seededRandom(seedFrom(run.id)));
  return { ...pickOpponent(`${run.id}:${run.match.no}`, crestIds), name: names[(run.match.no - 1) % names.length] };
}

async function openConfig(repo: GameRepo): Promise<GameConfig> {
  const config = await repo.getConfig();
  if (!config.rush.open) throw new GameError("not_found", 404);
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
      status: run.status,
      wins: run.wins,
      draws: run.draws,
      goalsFor: run.goalsFor,
      goalsAgainst: run.goalsAgainst,
      current: rules(match.no),
      next: rules(match.no + 1),
    },
  };
}

async function save(store: RushStore, run: RushRun): Promise<RushRun> {
  if (!(await store.saveRun(run))) throw new GameError("conflict", 409);
  return { ...run, rev: run.rev + 1 };
}

/** The run after an answer; a finished match is added to the run, and a defeat ends it. */
function advance(run: RushRun, state: MatchState, given: RushRun["match"]["given"][number], answerMs: number): RushRun {
  const next: RushRun = {
    ...run,
    answers: run.answers + 1,
    answerMs: run.answerMs + answerMs,
    match: { ...run.match, tries: 0, state, given: [...run.match.given, given] },
  };
  if (state.status !== "finished") return next;
  const { outcome } = matchOutcome(state);
  return {
    ...next,
    wins: run.wins + (outcome === "win" ? 1 : 0),
    draws: run.draws + (outcome === "draw" ? 1 : 0),
    goalsFor: run.goalsFor + state.goalsFor,
    goalsAgainst: run.goalsAgainst + state.goalsAgainst,
    status: outcome === "loss" ? "finished" : "in_progress",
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

async function requireRun(deps: RushDeps, userId: string, base: GameConfig, now: number): Promise<RushRun> {
  const run = await deps.store.getOpenRun(userId);
  if (!run) throw new GameError("no_open_match", 404);
  return settle(deps, run, base, now);
}

export async function rushHome(deps: RushDeps, userId: string, now: number): Promise<RushHome> {
  const config = await openConfig(deps.repo);
  const date = localDate(new Date(now), config.timezone);
  const found = await deps.store.getOpenRun(userId);
  const run = found && (await settle(deps, found, config, now));
  const [played, table] = await Promise.all([deps.store.countRuns(userId, date), deps.store.table(userId, TOP, AROUND, config.competition?.excluded)]);
  return {
    runsPerDay: config.rush.runsPerDay,
    runsLeft: Math.max(0, config.rush.runsPerDay - played),
    // The time may just have run out on the match that decided the run.
    open: run?.status === "in_progress" ? await toView(deps.repo, run, config) : null,
    table,
    first: rules(1),
  };
}

/** The record holder, for the card on "Danas"; null while the mode is closed. */
export async function rushTeaser(deps: RushDeps): Promise<{ record: RushRow | null } | null> {
  const config = await deps.repo.getConfig();
  if (!config.rush.open) return null;
  const { top } = await deps.store.table(null, 1, 0, config.competition?.excluded);
  return { record: top[0] ?? null };
}

async function pickMatch(deps: RushDeps, userId: string, today: string, no: number, seed: string) {
  const [candidates, seen] = await Promise.all([deps.repo.listCandidates(LOCALE), deps.store.recentQuestions(userId)]);
  const ids = pickRushQuestions(rushPool(candidates, today), seen, rushConfig(no, await deps.repo.getConfig()).questionsPerMatch, seededRandom(seedFrom(seed)));
  if (!ids) throw new GameError("day_unavailable", 503);
  return { no, questionIds: ids, tries: 0, state: createMatch(), given: [] };
}

/** "Zidaj": a new run, the next match of the run, or back to the match in progress. */
export async function startRush(deps: RushDeps, userId: string, now: number, clock: () => number = () => now, club = () => deps.repo.getClub(userId)): Promise<RushView> {
  const config = await openConfig(deps.repo);
  if (!(await club())) throw new GameError("no_club", 403);
  const today = localDate(new Date(now), config.timezone);
  const open = await deps.store.getOpenRun(userId);

  if (open) {
    const run = await settle(deps, open, config, now);
    // The clock ran out on the last question: show how that match ended first.
    if (run.match.state.status === "finished" && run.rev !== open.rev) return toView(deps.repo, run, config);
    if (run.match.state.status === "finished") {
      const no = run.match.no + 1;
      const match = await pickMatch(deps, userId, today, no, `rush:${run.id}:${no}`);
      await save(deps.store, { ...run, match, used: [...run.used, ...match.questionIds] });
    }
    return nextRushQuestion(deps, userId, now, clock);
  }

  const played = await deps.store.countRuns(userId, today);
  if (played >= config.rush.runsPerDay) throw new GameError("no_runs_left", 409);
  const id = crypto.randomUUID();
  const match = await pickMatch(deps, userId, today, 1, `rush:${id}:1`);
  const created = await deps.store.createRun({
    id, userId, date: today, attempt: played + 1, status: "in_progress", rev: 0,
    wins: 0, draws: 0, goalsFor: 0, goalsAgainst: 0, answers: 0, answerMs: 0, used: match.questionIds, match,
  });
  if (!created) throw new GameError("conflict", 409);
  return nextRushQuestion(deps, userId, now, clock);
}

/** Starts the timer of the current question last, at `clock()`, as in the daily match. */
export async function nextRushQuestion(deps: RushDeps, userId: string, now: number, clock: () => number = () => now): Promise<RushView> {
  const config = await openConfig(deps.repo);
  const run = await requireRun(deps, userId, config, now);
  const { state } = run.match;
  if (state.status === "finished" || state.questionStartedAt !== null) return toView(deps.repo, run, config);
  // Warms the cached list, so checking the answer is quick.
  await deps.repo.getLiveAnswers(run.match.questionIds[state.currentPosition]);
  const started = startQuestion(state, Math.max(now, clock()));
  return toView(deps.repo, await save(deps.store, { ...run, match: { ...run.match, state: started } }), config);
}

/** State after a page refresh. Never starts a timer. */
export async function currentRush(deps: RushDeps, userId: string, now: number): Promise<RushView> {
  const config = await openConfig(deps.repo);
  return toView(deps.repo, await requireRun(deps, userId, config, now), config);
}

export async function answerRush(deps: RushDeps, userId: string, input: { position: unknown; answer: unknown }, now: number): Promise<RushAnswerView> {
  const { repo, store } = deps;
  const base = await openConfig(repo);
  const run = await store.getOpenRun(userId);
  if (!run) throw new GameError("no_open_match", 404);
  const { match } = run;
  const { state } = match;
  const config = rushConfig(match.no, base);

  if (!Number.isInteger(input.position) || typeof input.answer !== "string") throw new GameError("invalid_input", 400);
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
      const tries = match.tries + (text ? 1 : 0);
      const timeLeft = now < state.questionStartedAt + config.answerSeconds * 1000;
      const again = timeLeft && tries < RUSH_TRIES;
      if (again) {
        const saved = text ? await save(store, { ...run, match: { ...match, tries } }) : run;
        if (found.reason === "no_match" && !judged) await store.addMiss(questionId, text, raw);
        return { ...result(await toView(repo, saved, base), { reason, tier: 0, answer: null, delta: 0, goal: null, displayBall: state.ballPosition }), retriesLeft: RUSH_TRIES - tries };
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
