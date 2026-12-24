/**
 * "El Clasico": two friends, live, on one pitch. Both get the same question at
 * the same moment and the rarer answer moves the ball one field. Two won
 * matches win the duel; a drawn match goes to the golden goal.
 *
 * Pure: every function takes a state and returns a new one. Time drives the
 * duel by itself (`advance`), so no player waits for the other's click.
 */

import type { Tier } from "./config";
import type { QuestionCandidate } from "./dailySet";

/** app_config "duel"; null while the migration has not run. */
export interface DuelSettings {
  open: boolean;
}

export function parseDuel(value: unknown): DuelSettings | null {
  return value && typeof value === "object" ? { open: (value as Record<string, unknown>).open === true } : null;
}

/** Same testers as "Put do vrha", but opened on its own. */
export function duelOpenFor(s: DuelSettings | null, testers: string[], userId: string | null): boolean {
  return s !== null && (s.open || (userId !== null && testers.includes(userId)));
}

export const DUEL = {
  questions: 8,
  /** Fields from the centre to a goal. */
  goalAt: 2,
  winsNeeded: 2,
  answerSeconds: 25,
  graceSeconds: 2,
  /** An answer the list does not know may be tried once more: there is no VAR here. */
  tries: 2,
  /** Whoever is gone this long loses the duel. */
  awaySeconds: 60,
};

/** Pauses in ms: before a match, after a question, after a goal, after a match. */
export const PAUSE = { kickoff: 6_000, reveal: 5_000, goal: 7_000, matchEnd: 9_000 };

/** A new question is sent this long before its clock starts, so a slow connection does not eat into the time. */
export const LEAD_MS = 1_500;

/** A club as both players see it, copied when its player enters. */
export interface DuelClub {
  name: string;
  displayName: string;
  crestId: number | null;
  crestColor: number;
}

export type Side = 0 | 1;
export const other = (s: Side): Side => (s === 0 ? 1 : 0);

export interface DuelAnswer {
  input: string;
  /** Canonical name, null if wrong or not given. */
  answer: string | null;
  tier: Tier;
  ms: number;
}

export interface DuelReveal {
  answers: [DuelAnswer, DuelAnswer];
  winner: Side | null;
  /** Both answers were equally rare, so the faster one won. */
  bySpeed: boolean;
  goal: Side | null;
  /** Ball to show: on the goal line after a goal. Positive = towards the guest's goal. */
  ball: number;
}

export type DuelPhase = "lobby" | "kickoff" | "question" | "reveal" | "over";

export interface DuelState {
  code: string;
  /** Host and guest; the guest is missing until the code is used. */
  players: [string, string | null];
  clubs: [DuelClub, DuelClub | null];
  phase: DuelPhase;
  /** When the phase started and when it ends by itself (null: it waits for a player). */
  since: number;
  ends: number | null;
  /** 1-based match of the duel, and 0-based question of the match. */
  no: number;
  round: number;
  golden: boolean;
  ball: number;
  score: [number, number];
  wins: [number, number];
  /** Who won each question of this match. */
  moves: Array<Side | null>;
  /** Final scores of the finished matches. */
  results: Array<[number, number]>;
  questionId: string | null;
  used: string[];
  categories: number[];
  answers: [DuelAnswer | null, DuelAnswer | null];
  tries: [number, number];
  /** Last unknown answer of each player: sending the same one again costs no second try. */
  missed?: [string | null, string | null];
  reveal: DuelReveal | null;
  over: { winner: Side | null; reason: "wins" | "left" | "away" } | null;
  rematch: [boolean, boolean];
}

/** Next question for the duel, or null when there is none. */
export type Pick = (state: DuelState) => QuestionCandidate | null;

export function createDuel(code: string, host: string, club: DuelClub, now: number, used: string[] = []): DuelState {
  return {
    code, players: [host, null], clubs: [club, null], phase: "lobby", since: now, ends: null, no: 1, round: 0, golden: false, ball: 0,
    score: [0, 0], wins: [0, 0], moves: [], results: [], questionId: null, used, categories: [],
    answers: [null, null], tries: [0, 0], reveal: null, over: null, rematch: [false, false],
  };
}

function kickoff(s: DuelState, no: number, now: number, pause: number): DuelState {
  return { ...s, phase: "kickoff", since: now, ends: now + pause, no, round: 0, golden: false, ball: 0, score: [0, 0], moves: [], categories: [], questionId: null, answers: [null, null], tries: [0, 0], reveal: null };
}

export function joinDuel(s: DuelState, guest: string, club: DuelClub, now: number): DuelState {
  return kickoff({ ...s, players: [s.players[0], guest], clubs: [s.clubs[0], club] }, 1, now, PAUSE.kickoff);
}

export function sideOf(s: DuelState, userId: string): Side | null {
  return s.players[0] === userId ? 0 : s.players[1] === userId ? 1 : null;
}

/** Last moment (ms) an answer counts, without the grace for a slow connection. */
export function answerEnds(s: DuelState): number {
  return s.since + DUEL.answerSeconds * 1000;
}

const NOTHING: DuelAnswer = { input: "", answer: null, tier: 0, ms: DUEL.answerSeconds * 1000 };

/** The rarer correct answer wins; equally rare, the faster one. Two wrong ones: nobody. */
export function compare(a: DuelAnswer, b: DuelAnswer): { winner: Side | null; bySpeed: boolean } {
  if (a.tier !== b.tier) return { winner: a.tier > b.tier ? 0 : 1, bySpeed: false };
  if (a.tier === 0 || a.ms === b.ms) return { winner: null, bySpeed: false };
  return { winner: a.ms < b.ms ? 0 : 1, bySpeed: true };
}

/** Both have answered or the time is up: moves the ball and shows both answers. */
function resolve(s: DuelState, now: number): DuelState {
  const answers: [DuelAnswer, DuelAnswer] = [s.answers[0] ?? NOTHING, s.answers[1] ?? NOTHING];
  const { winner, bySpeed } = compare(...answers);
  const step = winner === null ? 0 : winner === 0 ? 1 : -1;
  // On the golden goal the better answer goes straight in.
  const ball = s.golden ? step * DUEL.goalAt : s.ball + step;
  const goal = Math.abs(ball) >= DUEL.goalAt ? winner : null;
  const score: [number, number] = [s.score[0] + (goal === 0 ? 1 : 0), s.score[1] + (goal === 1 ? 1 : 0)];
  return {
    ...s, phase: "reveal", since: now, ends: now + (goal === null ? PAUSE.reveal : PAUSE.goal),
    answers, score, moves: [...s.moves, winner], ball: goal === null ? ball : 0, reveal: { answers, winner, bySpeed, goal, ball },
  };
}

function open(s: DuelState, round: number, golden: boolean, now: number, pick: Pick): DuelState {
  const q = pick(s);
  if (!q) return { ...s, phase: "over", since: now, ends: null, over: { winner: null, reason: "away" } };
  return {
    ...s, phase: "question", since: now + LEAD_MS, ends: now + LEAD_MS + (DUEL.answerSeconds + DUEL.graceSeconds) * 1000, round, golden, ball: golden ? 0 : s.ball,
    questionId: q.id, used: [...s.used, q.id], categories: [...s.categories, q.categoryId], answers: [null, null], tries: [0, 0], missed: [null, null], reveal: null,
  };
}

function afterReveal(s: DuelState, now: number, pick: Pick): DuelState {
  const decided = s.score[0] !== s.score[1];
  if (s.round + 1 < DUEL.questions) return open(s, s.round + 1, false, now, pick);
  if (!decided) return open(s, s.round + 1, true, now, pick);
  const winner: Side = s.score[0] > s.score[1] ? 0 : 1;
  const wins: [number, number] = [s.wins[0] + (winner === 0 ? 1 : 0), s.wins[1] + (winner === 1 ? 1 : 0)];
  const next = { ...s, wins, results: [...s.results, s.score] };
  if (wins[winner] >= DUEL.winsNeeded) return { ...next, phase: "over", since: now, ends: null, over: { winner, reason: "wins" } };
  return kickoff(next, s.no + 1, now, PAUSE.matchEnd);
}

/** Everything that has happened by `now` without anybody clicking. */
export function advance(s: DuelState, now: number, pick: Pick): DuelState {
  let state = s;
  while (state.ends !== null && now >= state.ends) {
    const at = state.ends;
    if (state.phase === "kickoff") state = open(state, 0, false, at, pick);
    else if (state.phase === "question") state = resolve(state, at);
    else state = afterReveal(state, at, pick);
  }
  return state;
}

/** Records an answer. The question ends at once when it was the second one. */
export function giveAnswer(s: DuelState, side: Side, answer: DuelAnswer, now: number): DuelState {
  if (s.phase !== "question" || s.answers[side]) return s;
  const answers: DuelState["answers"] = side === 0 ? [answer, s.answers[1]] : [s.answers[0], answer];
  const next = { ...s, answers };
  return answers[0] && answers[1] ? resolve(next, now) : next;
}

/** A player gave up or stayed away; the other one wins. Null: both are gone. */
export function endDuel(s: DuelState, winner: Side | null, reason: "left" | "away", now: number): DuelState {
  return { ...s, phase: "over", since: now, ends: null, over: { winner, reason } };
}

/** Both want to play again: a new duel under the same code, with new questions. */
export function askRematch(s: DuelState, side: Side, now: number): DuelState {
  const rematch: [boolean, boolean] = side === 0 ? [true, s.rematch[1]] : [s.rematch[0], true];
  if (!rematch[0] || !rematch[1]) return { ...s, rematch };
  return joinDuel(createDuel(s.code, s.players[0], s.clubs[0], now, s.used), s.players[1]!, s.clubs[1]!, now);
}

/** A random question that was not in this duel, if possible of a category that was not in this match. */
export function pickDuelQuestion(pool: QuestionCandidate[], random: () => number): Pick {
  return (s) => {
    const used = new Set(s.used);
    const unused = pool.filter((q) => !used.has(q.id));
    // After very many duels everything has been seen: then all but the last few may come back.
    const last = new Set(s.used.slice(-60));
    const fresh = unused.length ? unused : pool.filter((q) => !last.has(q.id));
    const varied = fresh.filter((q) => !s.categories.includes(q.categoryId));
    // Category first, so the big ones do not come up more often.
    const from = varied.length ? varied : fresh;
    const categories = [...new Set(from.map((q) => q.categoryId))];
    if (!categories.length) return null;
    const category = categories[Math.floor(random() * categories.length)];
    const list = from.filter((q) => q.categoryId === category);
    return list[Math.floor(random() * list.length)];
  };
}
