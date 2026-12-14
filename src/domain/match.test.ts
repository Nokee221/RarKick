import { describe, expect, it } from "vitest";
import type { Tier } from "./config";
import {
  answerDeadline,
  answerTime,
  createMatch,
  finishAbandoned,
  isQuestionExpired,
  matchOutcome,
  replayAnswers,
  startQuestion,
  submitAnswer,
  type MatchState,
} from "./match";

const T0 = 1_000_000;

/** Plays the given tiers, answering each question 5 seconds after it starts. */
function play(tiers: Tier[], from: MatchState = createMatch()): MatchState {
  let state = from;
  let now = T0;
  for (const tier of tiers) {
    state = startQuestion(state, now);
    const result = submitAnswer(state, { position: state.currentPosition, tier, now: now + 5_000 });
    if (!result.ok) throw new Error(result.error);
    state = result.state;
    now += 60_000;
  }
  return state;
}

describe("a full match", () => {
  it("plays the prototype's demo match to 2:0", () => {
    // Japan, Uran, hobotnica, šargija, ćevapi, Lazenby, Hrvatska, Neron
    const state = play([1, 4, 2, 4, 1, 4, 0, 1]);
    expect(state.status).toBe("finished");
    expect(state.goalsFor).toBe(2);
    expect(state.goalsAgainst).toBe(0);
    expect(state.answers.map((a) => a.goal)).toEqual([null, null, "for", "for", null, null, null, null]);
    expect(matchOutcome(state)).toEqual({ outcome: "win", points: 3 });
  });

  it("finishes after exactly eight answers", () => {
    const seven = play([2, 2, 2, 2, 2, 2, 2]);
    expect(seven.status).toBe("in_progress");
    const eight = play([2], seven);
    expect(eight.status).toBe("finished");
    expect(eight.answers).toHaveLength(8);
  });

  it("can end in a draw or a loss", () => {
    expect(matchOutcome(play([1, 1, 1, 1, 1, 1, 1, 1]))).toEqual({ outcome: "loss", points: 0 });
    expect(matchOutcome(play([2, 1, 2, 1, 2, 1, 2, 1]))).toEqual({ outcome: "draw", points: 1 });
  });
});

describe("the question timer", () => {
  it("does not restart when the question is requested again (page refresh)", () => {
    const started = startQuestion(createMatch(), T0);
    expect(startQuestion(started, T0 + 10_000).questionStartedAt).toBe(T0);
  });

  it("accepts answers up to 20 s plus 2 s grace", () => {
    const started = startQuestion(createMatch(), T0);
    expect(answerDeadline(started)).toBe(T0 + 22_000);
    expect(isQuestionExpired(started, T0 + 22_000)).toBe(false);
    expect(isQuestionExpired(started, T0 + 22_001)).toBe(true);

    const onTime = submitAnswer(started, { position: 0, tier: 4, now: T0 + 21_500 });
    expect(onTime.ok && onTime.answer).toMatchObject({ tier: 4, timedOut: false, delta: 3 });
  });

  it("turns a late answer into a timeout, whatever its tier", () => {
    const started = startQuestion(createMatch(), T0);
    const late = submitAnswer(started, { position: 0, tier: 4, now: T0 + 30_000 });
    expect(late.ok && late.answer).toMatchObject({ tier: 0, timedOut: true, delta: -2 });
  });

  it("measures answer time for the tie-breaker, capped at 20 s", () => {
    const started = startQuestion(createMatch(), T0);
    expect(answerTime(started, T0 + 4_200)).toBe(4_200);
    expect(answerTime(started, T0 + 21_000)).toBe(20_000);
    expect(answerTime(createMatch(), T0)).toBe(20_000);
  });

  it("clears the timer after an answer so the next question starts fresh", () => {
    const result = submitAnswer(startQuestion(createMatch(), T0), { position: 0, tier: 2, now: T0 + 1_000 });
    expect(result.ok && result.state.questionStartedAt).toBeNull();
  });
});

describe("guard rails", () => {
  it("rejects an answer before the question was sent", () => {
    expect(submitAnswer(createMatch(), { position: 0, tier: 4, now: T0 })).toEqual({
      ok: false,
      error: "question_not_started",
    });
  });

  it("rejects a second answer to the same question and skipping ahead", () => {
    const afterFirst = play([2]);
    const started = startQuestion(afterFirst, T0);
    expect(submitAnswer(started, { position: 0, tier: 4, now: T0 })).toEqual({ ok: false, error: "wrong_position" });
    expect(submitAnswer(started, { position: 2, tier: 4, now: T0 })).toEqual({ ok: false, error: "wrong_position" });
  });

  it("rejects answers to a finished match", () => {
    const done = play([2, 2, 2, 2, 2, 2, 2, 2]);
    expect(submitAnswer(done, { position: 8, tier: 4, now: T0 })).toEqual({ ok: false, error: "match_finished" });
    expect(startQuestion(done, T0)).toBe(done);
  });
});

describe("finishAbandoned", () => {
  it("counts every remaining question as a timeout and keeps the ball moving", () => {
    // +3 → goal (1:0, centre), +1 → 1, −2 → −1
    const left = play([4, 2, 0]);
    expect(left).toMatchObject({ goalsFor: 1, goalsAgainst: 0, ballPosition: -1 });

    const closed = finishAbandoned(startQuestion(left, T0));
    expect(closed.status).toBe("finished");
    expect(closed.answers).toHaveLength(8);
    expect(closed.answers.slice(3).every((a) => a.timedOut && a.tier === 0)).toBe(true);
    // From −1: goal, −2, goal, −2, goal
    expect(closed.answers.slice(3).map((a) => a.goal)).toEqual(["against", null, "against", null, "against"]);
    expect(closed.goalsAgainst).toBe(3);
    expect(matchOutcome(closed).outcome).toBe("loss");
  });

  it("leaves a finished match untouched", () => {
    const done = play([2, 2, 2, 2, 2, 2, 2, 2]);
    expect(finishAbandoned(done)).toBe(done);
  });
});

describe("replayAnswers", () => {
  it("gives the same result as playing the answers live", () => {
    const tiers: Tier[] = [4, 0, 3, 1, 2, 4, 0, 1];
    const live = play(tiers);
    const replayed = replayAnswers(tiers.map((tier) => ({ tier, timedOut: false })));
    expect(replayed.answers).toEqual(live.answers);
    expect([replayed.status, replayed.ballPosition, replayed.goalsFor, replayed.goalsAgainst]).toEqual([
      live.status, live.ballPosition, live.goalsFor, live.goalsAgainst,
    ]);
  });

  it("an accepted answer changes the goals that follow it", () => {
    // Kiks, Kiks: against. With the second accepted as tier 4: −2 +3 = 1, no goal.
    const before = replayAnswers([{ tier: 0, timedOut: false }, { tier: 0, timedOut: false }]);
    const after = replayAnswers([{ tier: 0, timedOut: false }, { tier: 4, timedOut: false }]);
    expect([before.goalsAgainst, before.ballPosition]).toEqual([1, 0]);
    expect([after.goalsAgainst, after.ballPosition, after.status]).toEqual([0, 1, "in_progress"]);
  });

  it("a timeout stays a timeout", () => {
    const s = replayAnswers([{ tier: 4, timedOut: true }]);
    expect(s.answers[0]).toMatchObject({ tier: 0, timedOut: true, delta: -2 });
  });
});
