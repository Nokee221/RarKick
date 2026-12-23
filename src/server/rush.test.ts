import { beforeEach, describe, expect, it } from "vitest";
import { createClub, GameError } from "./game";
import { MemoryRepo, type SeedQuestion } from "./memoryRepo";
import { answerRush, currentRush, nextRushQuestion, rushHome, rushTeaser, startRush, type RushAnswerView, type RushDeps, type RushView } from "./rush";
import { MemoryRushStore } from "./rushStore";

const NOW = Date.parse("2027-01-15T09:00:00Z");
const SEC = 1000;

/** Every question knows "cest" (tier 1), "srednji", "rijedak" and "joga" (tier 4). */
function seed(): SeedQuestion[] {
  return Array.from({ length: 48 }, (_, i) => ({
    id: `q${i}`,
    categoryId: i % 8,
    category: `K${i % 8}`,
    prompt: `Navedi nešto ${i}`,
    shortLabel: `Nešto ${i}`,
    lastUsedOn: "2027-01-10",
    answers: (["cest", "srednji", "rijedak", "joga"] as const).map((canonical, t) => ({ id: `q${i}-${t}`, canonical, editorialTier: (t + 1) as 1 | 2 | 3 | 4 })),
  }));
}

let repo: MemoryRepo;
let store: MemoryRushStore;
let deps: RushDeps;
let now: number;

beforeEach(async () => {
  repo = new MemoryRepo(seed());
  repo.config = { ...repo.config, rush: { open: true, runsPerDay: 3 } };
  store = new MemoryRushStore((id) => repo.clubs.get(id) ?? null);
  deps = { repo, store };
  now = NOW;
  for (const [id, name] of [["a", "FK Zidari"], ["b", "FK Malter"]]) await createClub(repo, id, { name, displayName: "Igrač" });
});

const fails = (p: Promise<unknown>, code: string) => expect(p).rejects.toSatisfy((e) => e instanceof GameError && e.code === code);

/** Plays the open match with the same answer to every question. */
async function playMatch(user: string, answer: string): Promise<RushAnswerView> {
  let view: RushView = await startRush(deps, user, now);
  for (;;) {
    const last = await answerRush(deps, user, { position: view.match.position, answer }, (now += 2 * SEC));
    if (last.match.status === "finished") return last;
    view = await nextRushQuestion(deps, user, (now += SEC));
  }
}

async function lose(user: string) {
  let view = await startRush(deps, user, now);
  while (view.match.status !== "finished") view = await nextRushQuestion(deps, user, (now += 60 * SEC));
  return view;
}

describe("a run", () => {
  it("is closed by default", async () => {
    repo.config = { ...repo.config, rush: { open: false, runsPerDay: 3 } };
    await fails(rushHome(deps, "a", now), "not_found");
    await fails(startRush(deps, "a", now), "not_found");
    expect(await rushTeaser(deps)).toBeNull();
  });

  it("needs a club", async () => fails(startRush(deps, "nobody", now), "no_club"));

  it("goes on after a win, with a harder opponent every two matches", async () => {
    const first = await playMatch("a", "joga");
    expect(first.run).toMatchObject({ status: "in_progress", wins: 1, next: { no: 2, wave: 1, answerSeconds: 25 } });
    expect(first.match.goalsFor).toBe(5);
    const second = await playMatch("a", "joga");
    expect(second.run).toMatchObject({ wins: 2, next: { no: 3, wave: 2 } });
    const third = await startRush(deps, "a", now);
    expect(third.run.current).toMatchObject({ no: 3, waveName: "Mjesna liga" });
    expect(third.match.opponent.name).toMatch(/^(FK|NK) /);
  });

  it("goes on after a draw, which is not a win", async () => {
    // First wave: a common answer does not move the ball.
    const r = await playMatch("a", "cest");
    expect(r.match.result!.outcome).toBe("draw");
    expect(r.run).toMatchObject({ status: "in_progress", wins: 0, draws: 1 });
  });

  it("ends with the first defeat", async () => {
    await playMatch("a", "joga");
    const end = await lose("a");
    expect(end.run).toMatchObject({ status: "finished", wins: 1 });
    await fails(currentRush(deps, "a", now), "no_open_match");
  });

  it("does not repeat a question or an opponent while there are new ones", async () => {
    const opponents = new Set<string>();
    for (let i = 0; i < 6; i++) opponents.add((await playMatch("a", "joga")).match.opponent.name);
    expect(opponents.size).toBe(6);
    const used = store.runs[0].used;
    expect(used).toHaveLength(30);
    expect(new Set(used).size).toBe(30);
  });

  it("allows three runs a day, and new ones tomorrow", async () => {
    for (let i = 0; i < 3; i++) await lose("a");
    expect((await rushHome(deps, "a", now)).runsLeft).toBe(0);
    await fails(startRush(deps, "a", now), "no_runs_left");
    now += 24 * 3600 * SEC;
    expect((await rushHome(deps, "a", now)).runsLeft).toBe(3);
    await startRush(deps, "a", now);
  });

  it("can be left and continued another day", async () => {
    await playMatch("a", "joga");
    now += 30 * 3600 * SEC;
    expect((await rushHome(deps, "a", now)).open!.run.wins).toBe(1);
    expect((await startRush(deps, "a", now)).run.current.no).toBe(2);
    expect(store.runs).toHaveLength(1);
  });

  it("never uses questions that wait for a daily match", async () => {
    for (const x of repo.questions.values()) if (Number(x.id.slice(1)) >= 40) x.lastUsedOn = null;
    for (let i = 0; i < 9; i++) await playMatch("a", "joga");
    expect(store.runs[0].used.every((id) => Number(id.slice(1)) < 40)).toBe(true);
  });

  it("leaves the daily match and its table alone", async () => {
    await playMatch("a", "joga");
    expect(repo.matches.size).toBe(0);
    expect(repo.answers.size).toBe(0);
    expect(await repo.leaderboard(null, null)).toEqual([]);
  });
});

describe("an answer the list does not know", () => {
  it("can be tried again twice, then counts as wrong", async () => {
    await startRush(deps, "a", now);
    const one = await answerRush(deps, "a", { position: 0, answer: "blabla" }, now + SEC);
    expect(one).toMatchObject({ accepted: false, retriesLeft: 2, reason: "no_match" });
    expect(one.match.question!.endsAt).toBe(now + 25 * SEC);
    expect(await answerRush(deps, "a", { position: 0, answer: "drugo" }, now + 2 * SEC)).toMatchObject({ retriesLeft: 1 });
    const three = await answerRush(deps, "a", { position: 0, answer: "blabla" }, now + 3 * SEC);
    expect(three.retriesLeft).toBeUndefined();
    expect(three).toMatchObject({ tier: 0, delta: -2, match: { position: 1 } });
    expect(store.misses.size).toBe(2);
    expect(store.misses.get(`${store.runs[0].used[0]}|blabla`)).toBe(2);
  });

  it("is followed by a known one that counts in full", async () => {
    await startRush(deps, "a", now);
    await answerRush(deps, "a", { position: 0, answer: "blabla" }, now + SEC);
    const r = await answerRush(deps, "a", { position: 0, answer: "joga" }, now + 5 * SEC);
    expect(r).toMatchObject({ accepted: true, tier: 4, goal: "for", match: { goalsFor: 1 } });
    // The tries start again with the next question.
    const next = await nextRushQuestion(deps, "a", now + 6 * SEC);
    expect(await answerRush(deps, "a", { position: next.match.position, answer: "x1" }, now + 7 * SEC)).toMatchObject({ retriesLeft: 2 });
  });

  it("an empty box costs no try", async () => {
    await startRush(deps, "a", now);
    for (let i = 0; i < 5; i++) expect(await answerRush(deps, "a", { position: 0, answer: "  " }, now + SEC)).toMatchObject({ retriesLeft: 3, reason: "empty" });
    expect(store.misses.size).toBe(0);
  });

  it("cannot be tried again once the clock is at zero", async () => {
    await startRush(deps, "a", now);
    const r = await answerRush(deps, "a", { position: 0, answer: "blabla" }, now + 25 * SEC);
    expect(r).toMatchObject({ tier: 0, match: { position: 1 } });
    expect(r.retriesLeft).toBeUndefined();
  });

  it("is not listed for review again if it was already judged wrong", async () => {
    const view = await startRush(deps, "a", now);
    const id = store.runs[0].used[view.match.position];
    repo.verdicts.push({ questionId: id, normalized: "blabla", verdict: "wrong" });
    expect(await answerRush(deps, "a", { position: 0, answer: "Blabla" }, now + SEC)).toMatchObject({ retriesLeft: 2 });
    expect(store.misses.size).toBe(0);
  });
});

describe("cheating", () => {
  it("a late answer is a timeout", async () => {
    await startRush(deps, "a", now);
    expect(await answerRush(deps, "a", { position: 0, answer: "joga" }, now + 28 * SEC)).toMatchObject({ reason: "timeout", tier: 0, answer: null });
  });

  it("a refresh keeps the clock running", async () => {
    const first = await startRush(deps, "a", now);
    expect((await currentRush(deps, "a", now + 10 * SEC)).match.question!.endsAt).toBe(first.match.question!.endsAt);
    expect((await startRush(deps, "a", now + 10 * SEC)).match.question!.endsAt).toBe(first.match.question!.endsAt);
  });

  it("a double submit counts once", async () => {
    await startRush(deps, "a", now);
    const both = await Promise.allSettled([1, 2].map(() => answerRush(deps, "a", { position: 0, answer: "joga" }, now + SEC)));
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(store.runs[0].match.state.answers).toHaveLength(1);
  });

  it("the answer list never reaches the browser", async () => {
    expect(JSON.stringify(await startRush(deps, "a", now))).not.toContain("joga");
  });
});

describe("the record", () => {
  it("belongs to the best run, also while it is still being played", async () => {
    await playMatch("a", "joga");
    await lose("a");
    await playMatch("b", "joga");
    await playMatch("b", "joga");
    expect((await rushTeaser(deps))!.record).toMatchObject({ clubName: "FK Malter", wins: 2 });
    const home = await rushHome(deps, "a", now);
    expect(home.table.top.map((r) => [r.rank, r.clubName, r.wins])).toEqual([[1, "FK Malter", 2], [2, "FK Zidari", 1]]);
    expect(home.table.me).toMatchObject({ rank: 2, wins: 1 });
  });

  it("leaves out players without a win and those excluded from the competition", async () => {
    await lose("a");
    await playMatch("b", "joga");
    expect((await store.table("a", 50, 2)).total).toBe(1);
    expect((await store.table("a", 50, 2, ["b"])).top).toEqual([]);
  });
});
