import { beforeEach, describe, expect, it } from "vitest";
import { DUEL, LEAD_MS, PAUSE, compare, duelOpenFor, parseDuel } from "@/domain/duel";
import { answerDuel, duelState, enterDuel, leaveDuel, newDuel, rematchDuel, type DuelDeps } from "./duel";
import { MemoryDuelStore } from "./duelStore";
import { createClub, GameError } from "./game";
import { MemoryRepo, type SeedQuestion } from "./memoryRepo";

const SEC = 1000;
let now: number;
let deps: DuelDeps;
let code: string;

const seed = (): SeedQuestion[] =>
  Array.from({ length: 120 }, (_, i) => ({
    id: `q${i}`, categoryId: i % 12, category: `K${i % 12}`, prompt: `Navedi nešto ${i}`, shortLabel: `Nešto ${i}`, lastUsedOn: "2027-01-10",
    answers: (["cest", "srednji", "rijedak", "joga"] as const).map((canonical, t) => ({ id: `q${i}-${t}`, canonical, editorialTier: (t + 1) as 1 | 2 | 3 | 4 })),
  }));

beforeEach(async () => {
  now = Date.parse("2027-01-15T09:00:00Z");
  const repo = new MemoryRepo(seed());
  let r = 0;
  deps = { repo, store: new MemoryDuelStore(), random: () => ((r = (r * 9301 + 49297) % 233280), r / 233280) };
  for (const [id, name] of [["a", "FK Prvi"], ["b", "FK Drugi"], ["c", "FK Treći"]]) await createClub(repo, id, { name, displayName: "Igrač" });
  code = (await newDuel(deps, "a", now)).code;
});

const state = (user: string) => duelState(deps, user, code, now);
const fails = (p: Promise<unknown>, c: string) => expect(p).rejects.toSatisfy((e) => e instanceof GameError && e.code === c);
const send = async (user: string, answer: string) => answerDuel(deps, user, { code, step: (await state(user)).step, answer }, now);

/** Waits (both pages keep asking) until the phase changes to `phase`. */
async function until(phase: string) {
  for (let i = 0; i < 100; i++) {
    const v = await state("a");
    await state("b");
    if (v.phase === phase) return v;
    now += SEC;
  }
  throw new Error(`no ${phase}`);
}

async function start() {
  await enterDuel(deps, "b", ` ${code.toLowerCase()} `, now);
  return until("question");
}

/** One question: a's answer, then b's a second later. */
async function round(a: string, b: string) {
  await until("question");
  now += SEC;
  await send("a", a);
  now += SEC;
  return send("b", b).then(() => state("a"));
}

describe("entering a duel", () => {
  it("waits for the friend, who comes in with the code", async () => {
    expect(await state("a")).toMatchObject({ phase: "lobby", opponent: null });
    const v = await enterDuel(deps, "b", code.toLowerCase(), now);
    expect(v).toMatchObject({ phase: "kickoff", me: { name: "FK Drugi" }, opponent: { name: "FK Prvi" } });
    await fails(enterDuel(deps, "c", code, now), "duel_full");
    await fails(enterDuel(deps, "c", "XXXXX", now), "not_found");
    await fails(duelState(deps, "c", code, now), "not_found");
  });
});

describe("a question", () => {
  beforeEach(start);

  it("is the same for both, and the other's answer stays hidden until it is over", async () => {
    const [a, b] = [await state("a"), await state("b")];
    expect(a.question).toEqual(b.question);
    await send("a", "joga");
    const seen = await state("b");
    expect(seen).toMatchObject({ phase: "question", opponentAnswered: true, reveal: null, mine: null });
    expect(JSON.stringify(seen)).not.toContain("joga");
  });

  it("moves the ball one field to the rarer answer, however rare", async () => {
    expect(await round("joga", "cest")).toMatchObject({ phase: "reveal", ball: 1, score: [0, 0], reveal: { winner: "me", bySpeed: false, theirs: { answer: "cest" } } });
    expect((await state("b")).ball).toBe(-1);
  });

  it("goes to the faster of two equally rare answers, to nobody if both are wrong", () => {
    const x = (tier: 0 | 2, ms: number) => ({ input: "", answer: null, tier, ms });
    expect(compare(x(2, 5000), x(2, 4000))).toEqual({ winner: 1, bySpeed: true });
    expect(compare(x(0, 5000), x(0, 4000))).toEqual({ winner: null, bySpeed: false });
  });

  it("allows one more try after an unknown answer", async () => {
    expect(await send("a", "glupost")).toMatchObject({ unknown: true, mine: null, triesLeft: 1 });
    expect(await send("a", "")).toMatchObject({ unknown: true, triesLeft: 1 });
    // The same answer once more (sent twice on a bad connection) is not a second try.
    expect(await send("a", "Glupost!")).toMatchObject({ unknown: true, triesLeft: 1 });
    expect(await send("a", "besmislica")).toMatchObject({ unknown: false, mine: { tier: 0 } });
    expect((deps.store as MemoryDuelStore).misses).toHaveLength(3);
    expect(await send("a", "joga")).toMatchObject({ mine: { tier: 0 } });
  });

  it("is sent before its clock starts, and later replies have a higher number", async () => {
    await round("joga", "cest");
    now = (await state("a")).ends!;
    const [q, b] = [await state("a"), await state("b")];
    expect(q.phase).toBe("question");
    expect(q.answerEnds! - now).toBe(DUEL.answerSeconds * SEC + LEAD_MS);
    const after = await send("a", "joga");
    expect(after.rev).toBeGreaterThan(b.rev);
    expect(after.mine!.ms).toBe(0);
    expect((await state("b")).rev).toBe(after.rev);
  });

  it("ends by itself when the time is up", async () => {
    await send("a", "cest");
    const v = await until("reveal");
    expect(v.reveal).toMatchObject({ winner: "me", theirs: { answer: null, tier: 0 } });
  });
});

describe("a match", () => {
  beforeEach(start);

  it("two fields are a goal, and the ball goes back to the centre", async () => {
    await round("joga", "cest");
    expect(await round("joga", "cest")).toMatchObject({ ball: DUEL.goalAt, score: [1, 0], reveal: { goal: "me" } });
    expect(await until("question")).toMatchObject({ ball: 0, score: [1, 0], round: 3 });
  });

  it("a draw goes to the golden goal: the better answer wins, two wrong ones play on", async () => {
    for (let i = 0; i < 8; i++) {
      await round("x", "x");
      await until("reveal");
      await sendAgain();
    }
    expect(await until("question")).toMatchObject({ golden: true, round: 9, score: [0, 0] });
    now += 30 * SEC; // nobody answers
    await state("b");
    expect(await until("question")).toMatchObject({ golden: true, round: 10 });
    expect(await round("cest", "srednji")).toMatchObject({ score: [0, 1], reveal: { goal: "opponent" } });
    expect(await until("kickoff")).toMatchObject({ no: 2, wins: [0, 1], results: [[0, 1]] });
  });

  it("two won matches win the duel; a rematch needs both and brings new questions", async () => {
    let last = await state("a");
    for (let i = 0; i < 16; i++) last = await round("joga", "cest");
    expect(last.score).toEqual([4, 0]);
    expect(await until("over")).toMatchObject({ wins: [2, 0], results: [[4, 0], [4, 0]], over: { winner: "me", reason: "wins" } });
    const used = (await deps.store.get(code))!.state.used;
    expect(new Set(used).size).toBe(16);
    expect(await rematchDuel(deps, "a", code, now)).toMatchObject({ phase: "over", rematch: { me: true, opponent: false } });
    expect(await rematchDuel(deps, "b", code, now)).toMatchObject({ phase: "kickoff", wins: [0, 0], no: 1 });
    expect((await deps.store.get(code))!.state.used).toEqual(used);
  });

  /** After two tries with an unknown answer both are done; waits for the next question. */
  async function sendAgain() {
    now += PAUSE.reveal;
    await state("b");
  }
});

describe("who may play", () => {
  it("nobody before the migration, then only testers, all once it is opened on its own", () => {
    expect(duelOpenFor(parseDuel(undefined), ["a"], "a")).toBe(false);
    const closed = parseDuel({ open: false });
    expect([duelOpenFor(closed, ["a"], "a"), duelOpenFor(closed, ["a"], "b"), duelOpenFor(closed, ["a"], null)]).toEqual([true, false, false]);
    expect(duelOpenFor(parseDuel({ open: true }), [], "b")).toBe(true);
  });
});

describe("the next duel", () => {
  beforeEach(start);

  it("brings neither player a question of their last duels", async () => {
    for (let i = 0; i < 5; i++) await round("joga", "cest");
    const used = (await deps.store.get(code))!.state.used;
    code = (await newDuel(deps, "a", now)).code;
    await start();
    const state = (await deps.store.get(code))!.state;
    expect(state.used.slice(0, used.length)).toEqual(used);
    expect(used).not.toContain(state.questionId);
  });

  it("cannot be entered after the host gave up waiting", async () => {
    code = (await newDuel(deps, "a", now)).code;
    await leaveDuel(deps, "a", code, now);
    await fails(enterDuel(deps, "b", code, now), "not_found");
  });
});

describe("leaving", () => {
  beforeEach(start);

  it("gives the duel to the other one", async () => {
    await leaveDuel(deps, "a", code, now);
    expect((await state("b")).over).toEqual({ winner: "me", reason: "left" });
  });

  it("counts after a minute away, with a warning before", async () => {
    for (let i = 0; i < 30; i++) {
      now += SEC;
      await state("b");
    }
    expect((await state("b")).opponentAway).toBe(30);
    for (let i = 0; i < 31; i++) {
      now += SEC;
      await state("b");
    }
    expect((await state("b")).over).toEqual({ winner: "me", reason: "away" });
    expect((await state("a")).over).toEqual({ winner: "opponent", reason: "away" });
  });
});
