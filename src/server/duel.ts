/**
 * "El Clasico" services: a duel is created with a code, the friend joins with
 * it, and both pages ask for the state every one to four seconds. The server decides
 * everything; the other player's answer is sent only once the question is over.
 */

import { DUEL, advance, answerEnds, askRematch, createDuel, endDuel, giveAnswer, joinDuel, other, pickDuelQuestion, sideOf, type DuelAnswer, type DuelClub, type DuelState, type Side } from "@/domain/duel";
import { buildAnswerIndex, matchAnswer } from "@/domain/matchAnswer";
import { normalizeAnswer } from "@/domain/normalize";
import { rushPool } from "@/domain/rush";
import { localDate } from "@/domain/time";
import type { DuelStore, StoredDuel } from "./duelStore";
import { GameError } from "./game";
import { LOCALE, type Club, type GameRepo } from "./repo";

export interface DuelDeps {
  repo: GameRepo;
  store: DuelStore;
  random: () => number;
  /** The time when the reply leaves, if it differs from when the request came. */
  clock?: () => number;
  /** Work the player need not wait for. Without it, it is done at once. */
  later?: (work: () => Promise<unknown>) => void;
}

export interface DuelView {
  code: string;
  /** Grows with every change of the duel: replies may overtake each other, and an older one must not replace a newer one. */
  rev: number;
  phase: DuelState["phase"];
  /** Changes with every new question, reveal or match: tells the page something new began. */
  step: string;
  /** Server time (ms), when the phase ends by itself, and when the visible clock is at zero. */
  now: number;
  ends: number | null;
  answerEnds: number | null;
  me: DuelClub;
  opponent: DuelClub | null;
  no: number;
  /** 1-based question of the match. */
  round: number;
  questions: number;
  golden: boolean;
  /** From this player's side: positive = towards the opponent's goal, ±goalAt = goal. */
  ball: number;
  goalAt: number;
  score: [me: number, opponent: number];
  wins: [me: number, opponent: number];
  /** Who won each question of this match. */
  moves: Array<"me" | "opponent" | null>;
  results: Array<[me: number, opponent: number]>;
  question: { category: string; prompt: string } | null;
  mine: DuelAnswer | null;
  opponentAnswered: boolean;
  triesLeft: number;
  reveal: { mine: DuelAnswer; theirs: DuelAnswer; winner: "me" | "opponent" | null; bySpeed: boolean; goal: "me" | "opponent" | null } | null;
  over: { winner: "me" | "opponent" | null; reason: "wins" | "left" | "away" } | null;
  rematch: { me: boolean; opponent: boolean };
  /** Seconds left for the opponent to come back, null while they are here. */
  opponentAway: number | null;
}

/** No I, O, 0 or 1: they get mixed up when a code is read aloud. */
const LETTERS = "ABCDEFGHJKLMNPRSTUVZ23456789";
/** A page that asks at least every four seconds is "gone" after this silence. */
const QUIET_MS = 10_000;
/** A sign of life is written at most this often, not with every question about the state. */
const TOUCH_MS = 3_000;

const publicClub = ({ name, displayName, crestId, crestColor }: Club): DuelClub => ({ name, displayName, crestId, crestColor });

/** Text of the running questions: asked for every second, never changes during a duel. */
const texts = new Map<string, { category: string; prompt: string }>();

async function questionText(repo: GameRepo, id: string) {
  const hit = texts.get(id);
  if (hit) return hit;
  const q = await repo.getQuestion(id);
  if (texts.size >= 500) texts.clear();
  const text = { category: q.category, prompt: q.prompt };
  texts.set(id, text);
  return text;
}

export const cleanCode = (code: unknown): string => (typeof code === "string" ? code.toUpperCase().replace(/[^A-Z0-9]/g, "") : "");

async function pool(deps: DuelDeps, now: number) {
  const config = await deps.repo.getConfig();
  // All questions, except those of today's and tomorrow's daily match.
  return rushPool(await deps.repo.listCandidates(LOCALE, 10 * 60_000), localDate(new Date(now), config.timezone));
}

const stepOf = (s: DuelState) => `${s.phase}:${s.no}:${s.round}:${s.used.length}`;

async function afterReply(deps: DuelDeps, work: () => Promise<unknown>) {
  const safe = () => work().catch((e) => console.error("el clasico:", e));
  if (deps.later) deps.later(safe);
  else await safe();
}

function flip<T>(pair: readonly [T, T], side: Side): [T, T] {
  return side === 0 ? [pair[0], pair[1]] : [pair[1], pair[0]];
}

async function view(deps: DuelDeps, d: StoredDuel, side: Side, now: number): Promise<DuelView> {
  const s = d.state;
  const them = other(side);
  const who = (w: Side | null) => (w === null ? null : w === side ? ("me" as const) : ("opponent" as const));
  const opponent = s.clubs[them];
  const q = s.questionId && (s.phase === "question" || s.phase === "reveal") ? await questionText(deps.repo, s.questionId) : null;
  const ball = (s.reveal?.ball ?? s.ball) * (side === 0 ? 1 : -1);
  const quiet = now - d.seen[them];
  return {
    code: s.code,
    rev: d.rev,
    phase: s.phase,
    step: stepOf(s),
    now: deps.clock?.() ?? now,
    ends: s.ends,
    answerEnds: s.phase === "question" ? answerEnds(s) : null,
    me: s.clubs[side]!,
    opponent,
    no: s.no,
    round: s.round + 1,
    questions: DUEL.questions,
    golden: s.golden,
    ball: ball || 0,
    goalAt: DUEL.goalAt,
    score: flip(s.score, side),
    wins: flip(s.wins, side),
    moves: s.moves.map(who),
    results: s.results.map((r) => flip(r, side)),
    question: q,
    mine: s.answers[side],
    opponentAnswered: s.answers[them] !== null,
    triesLeft: DUEL.tries - s.tries[side],
    reveal: s.reveal && { mine: s.reveal.answers[side], theirs: s.reveal.answers[them], winner: who(s.reveal.winner), bySpeed: s.reveal.bySpeed, goal: who(s.reveal.goal) },
    over: s.over && { winner: who(s.over.winner), reason: s.over.reason },
    rematch: { me: s.rematch[side], opponent: s.rematch[them] },
    opponentAway: opponent && s.phase !== "over" && quiet > QUIET_MS ? Math.max(0, Math.ceil(DUEL.awaySeconds - quiet / 1000)) : null,
  };
}

/** Time and absence first, then `change`. Tried again if the other player's request got in between. */
async function update(deps: DuelDeps, userId: string, code: string, now: number, change: (s: DuelState, side: Side) => DuelState): Promise<DuelView> {
  const [candidates, first] = await Promise.all([pool(deps, now), deps.store.get(code)]);
  const questions = pickDuelQuestion(candidates, deps.random);
  for (let i = 0; i < 6; i++) {
    const d = i === 0 ? first : await deps.store.get(code);
    const side = d && sideOf(d.state, userId);
    if (!d || side === null) throw new GameError("not_found", 404);
    let s = d.state;
    if (s.phase !== "lobby" && s.phase !== "over") {
      const gone = d.seen.map((at) => now - at > DUEL.awaySeconds * 1000);
      if (gone[other(side)]) s = endDuel(s, gone[side] ? null : side, "away", now);
      else if (gone[side]) s = endDuel(s, other(side), "away", now);
    }
    s = change(advance(s, now, questions), side);
    const same = s === d.state;
    const quiet = now - d.seen[side] >= TOUCH_MS;
    const [saved] = await Promise.all([same || deps.store.save(s, d.rev), quiet && deps.store.touch(code, side, now)]);
    if (quiet) d.seen[side] = now;
    if (same) return view(deps, d, side, now);
    if (saved) {
      // Reads the list before the first answer needs it.
      if (s.phase === "question" && s.questionId !== d.state.questionId) await afterReply(deps, () => deps.repo.getLiveAnswers(s.questionId!));
      return view(deps, { ...d, rev: d.rev + 1, state: s }, side, now);
    }
  }
  throw new GameError("conflict", 409);
}

export async function newDuel(deps: DuelDeps, userId: string, now: number): Promise<DuelView> {
  const [club, used] = await Promise.all([deps.repo.getClub(userId), deps.store.recentQuestions(userId)]);
  if (!club) throw new GameError("no_club", 403);
  for (let i = 0; i < 20; i++) {
    const code = Array.from({ length: 5 }, () => LETTERS[Math.floor(deps.random() * LETTERS.length)]).join("");
    if (await deps.store.create(createDuel(code, userId, publicClub(club), now, used))) return duelState(deps, userId, code, now);
  }
  throw new GameError("conflict", 409);
}

export async function enterDuel(deps: DuelDeps, userId: string, rawCode: unknown, now: number): Promise<DuelView> {
  const code = cleanCode(rawCode);
  const d = await deps.store.get(code);
  if (!d) throw new GameError("not_found", 404);
  if (sideOf(d.state, userId) !== null) return duelState(deps, userId, code, now);
  if (d.state.players[1]) throw new GameError("duel_full", 409);
  if (d.state.phase !== "lobby") throw new GameError("not_found", 404); // the host gave up waiting
  const club = await deps.repo.getClub(userId);
  if (!club) throw new GameError("no_club", 403);
  const state = { ...d.state, used: [...new Set([...(await deps.store.recentQuestions(userId)), ...d.state.used])] };
  if (!(await deps.store.save(joinDuel(state, userId, publicClub(club), now), d.rev))) throw new GameError("duel_full", 409);
  await Promise.all([deps.store.touch(code, 0, now), deps.store.touch(code, 1, now)]);
  return duelState(deps, userId, code, now);
}

export async function duelState(deps: DuelDeps, userId: string, code: unknown, now: number): Promise<DuelView> {
  return update(deps, userId, cleanCode(code), now, (s) => s);
}

/** `unknown`: the list does not know the answer and the player may try once more. */
export async function answerDuel(deps: DuelDeps, userId: string, input: { code: unknown; step: unknown; answer: unknown }, now: number): Promise<DuelView & { unknown: boolean }> {
  if (typeof input.answer !== "string") throw new GameError("invalid_input", 400);
  const raw = input.answer.slice(0, 60);
  const code = cleanCode(input.code);
  const text = normalizeAnswer(raw);
  const asked = (await deps.store.get(code))?.state;
  const asking = asked && sideOf(asked, userId);
  // Too late, or already answered: just show where the duel is.
  if (!asked || typeof asking !== "number" || asked.phase !== "question" || stepOf(asked) !== input.step || asked.answers[asking]) return { ...(await duelState(deps, userId, code, now)), unknown: false };

  const questionId = asked.questionId!;
  const [answers, judged] = await Promise.all([deps.repo.getLiveAnswers(questionId), text ? deps.repo.isJudgedWrong(questionId, text) : false]);
  const index = buildAnswerIndex(answers.map((a) => ({ id: a.answerId, canonical: a.canonical, aliases: a.aliases, editorialTier: a.tier })));
  const found = matchAnswer(index, raw, judged ? new Set([text]) : undefined);
  const hit = found.matched ? answers.find((a) => a.answerId === found.answerId)! : null;

  let unknown = false;
  const after = await update(deps, userId, code, now, (s, side) => {
    unknown = false;
    if (s.questionId !== questionId || s.phase !== "question" || s.answers[side]) return s;
    const inTime = now < answerEnds(s);
    if (!hit && inTime) {
      // An empty box costs nothing but time, and neither does the same answer again (sent twice on a bad connection).
      const used = s.tries[side] + (text && text !== s.missed?.[side] ? 1 : 0);
      if (used < DUEL.tries) {
        unknown = true;
        if (used === s.tries[side]) return s;
        const missed = s.missed ?? [null, null];
        return { ...s, tries: side === 0 ? [used, s.tries[1]] : [s.tries[0], used], missed: side === 0 ? [text, missed[1]] : [missed[0], text] };
      }
    }
    const ms = Math.min(DUEL.answerSeconds * 1000, Math.max(0, now - s.since));
    return giveAnswer(s, side, { input: raw, answer: hit?.canonical ?? null, tier: hit?.tier ?? 0, ms }, now);
  });
  // The lists grow from these; losing one is not worth an error in a live duel.
  if (!found.matched && found.reason === "no_match" && !judged && text) await afterReply(deps, () => deps.store.addMiss(questionId, text, raw));
  return { ...after, unknown };
}

export async function leaveDuel(deps: DuelDeps, userId: string, code: unknown, now: number): Promise<DuelView> {
  return update(deps, userId, cleanCode(code), now, (s, side) => (s.phase === "over" ? s : endDuel(s, s.players[1] ? other(side) : null, "left", now)));
}

export async function rematchDuel(deps: DuelDeps, userId: string, code: unknown, now: number): Promise<DuelView> {
  return update(deps, userId, cleanCode(code), now, (s, side) => (s.over?.reason === "wins" ? askRematch(s, side, now) : s));
}
