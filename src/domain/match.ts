/**
 * One daily match: eight questions, one attempt each, server-side timer
 * (docs/GAME_DESIGN.md § 6, docs/ARCHITECTURE.md § 7).
 *
 * All functions are pure: they take a state and return a new one. Matching the
 * typed answer to a tier happens before `submitAnswer` is called.
 */

import { moveBall, type Goal } from "./ball";
import { DEFAULT_CONFIG, type GameConfig, type Tier } from "./config";

export interface AnsweredQuestion {
  position: number;
  tier: Tier;
  delta: number;
  goal: Goal;
  ballAfter: number;
  displayPosition: number;
  timedOut: boolean;
}

export interface MatchState {
  status: "in_progress" | "finished";
  /** Index (0-based) of the question being played. Equals answers.length while in progress. */
  currentPosition: number;
  ballPosition: number;
  goalsFor: number;
  goalsAgainst: number;
  /** When the current question was sent to the player (ms since epoch), or null if not yet. */
  questionStartedAt: number | null;
  answers: AnsweredQuestion[];
}

export type MatchError = "match_finished" | "question_not_started" | "wrong_position";

export type SubmitResult =
  | { ok: true; state: MatchState; answer: AnsweredQuestion }
  | { ok: false; error: MatchError };

export type Outcome = "win" | "draw" | "loss";

export function createMatch(): MatchState {
  return {
    status: "in_progress",
    currentPosition: 0,
    ballPosition: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    questionStartedAt: null,
    answers: [],
  };
}

/**
 * Starts the timer for the current question. Idempotent: asking again
 * (a page refresh) keeps the original start time, so the clock keeps running.
 */
export function startQuestion(state: MatchState, now: number): MatchState {
  if (state.status === "finished" || state.questionStartedAt !== null) return state;
  return { ...state, questionStartedAt: now };
}

/** Last moment (ms) an answer to the current question is accepted, grace included. */
export function answerDeadline(state: MatchState, config: GameConfig = DEFAULT_CONFIG): number | null {
  if (state.questionStartedAt === null) return null;
  return state.questionStartedAt + (config.answerSeconds + config.answerGraceSeconds) * 1000;
}

/**
 * How long the player took on the running question, in ms, for the leaderboard
 * tie-breaker. Capped at the visible answer time, so the grace period and
 * timeouts all count as the full time.
 */
export function answerTime(state: MatchState, now: number, config: GameConfig = DEFAULT_CONFIG): number {
  const full = config.answerSeconds * 1000;
  if (state.questionStartedAt === null) return full;
  return Math.min(full, Math.max(0, now - state.questionStartedAt));
}

export function isQuestionExpired(state: MatchState, now: number, config: GameConfig = DEFAULT_CONFIG): boolean {
  const deadline = answerDeadline(state, config);
  return deadline !== null && now > deadline;
}

function record(
  state: MatchState,
  tier: Tier,
  timedOut: boolean,
  config: GameConfig,
): { state: MatchState; answer: AnsweredQuestion } {
  const move = moveBall(state.ballPosition, tier, config);
  const answer: AnsweredQuestion = {
    position: state.currentPosition,
    tier,
    delta: move.delta,
    goal: move.goal,
    ballAfter: move.position,
    displayPosition: move.displayPosition,
    timedOut,
  };
  const answers = [...state.answers, answer];
  const finished = answers.length >= config.questionsPerMatch;
  return {
    state: {
      status: finished ? "finished" : "in_progress",
      currentPosition: state.currentPosition + 1,
      ballPosition: move.position,
      goalsFor: state.goalsFor + (move.goal === "for" ? 1 : 0),
      goalsAgainst: state.goalsAgainst + (move.goal === "against" ? 1 : 0),
      questionStartedAt: null,
      answers,
    },
    answer,
  };
}

/**
 * Records the player's answer to the question at `position`.
 * An answer that arrives after the deadline counts as a timeout, whatever its tier.
 */
export function submitAnswer(
  state: MatchState,
  input: { position: number; tier: Tier; now: number },
  config: GameConfig = DEFAULT_CONFIG,
): SubmitResult {
  if (state.status === "finished") return { ok: false, error: "match_finished" };
  if (input.position !== state.currentPosition) return { ok: false, error: "wrong_position" };
  if (state.questionStartedAt === null) return { ok: false, error: "question_not_started" };

  const late = isQuestionExpired(state, input.now, config);
  const { state: next, answer } = record(state, late ? 0 : input.tier, late, config);
  return { ok: true, state: next, answer };
}

/**
 * Closes a match the player walked away from: every remaining question counts
 * as a timeout, and the ball keeps moving as it would have.
 */
export function finishAbandoned(state: MatchState, config: GameConfig = DEFAULT_CONFIG): MatchState {
  let current = state;
  while (current.status === "in_progress") {
    current = record(current, 0, true, config).state;
  }
  return current;
}

/**
 * Plays the given answers again from kick-off, for a correction after a
 * verdict. Timeouts stay timeouts. The result has the same number of answers,
 * so a match in progress continues from the new ball position.
 */
export function replayAnswers(
  answers: ReadonlyArray<{ tier: Tier; timedOut: boolean }>,
  config: GameConfig = DEFAULT_CONFIG,
): MatchState {
  let state = createMatch();
  for (const a of answers) {
    state = record(state, a.timedOut ? 0 : a.tier, a.timedOut, config).state;
  }
  return state;
}

export function matchOutcome(state: Pick<MatchState, "goalsFor" | "goalsAgainst">): { outcome: Outcome; points: number } {
  if (state.goalsFor > state.goalsAgainst) return { outcome: "win", points: 3 };
  if (state.goalsFor === state.goalsAgainst) return { outcome: "draw", points: 1 };
  return { outcome: "loss", points: 0 };
}
