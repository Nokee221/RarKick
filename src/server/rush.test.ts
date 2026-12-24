import { beforeEach, describe, expect, it } from "vitest";
import { createClub, GameError } from "./game";
import { MemoryRepo, type SeedQuestion } from "./memoryRepo";
import { answerRush, currentRush, nextRush, rushHome, rushTeaser, startRush, type RushAnswerView, type RushDeps, type RushView } from "./rush";
import { MemoryRushStore } from "./rushStore";

const NOW = Date.parse("2027-01-15T09:00:00Z");
const SEC = 1000;

/** Every question knows "cest" (tier 1), "srednji", "rijedak" and "joga" (tier 4). */
function seed(): SeedQuestion[] {
  return Array.from({ length: 120 }, (_, i) => ({
    id: `q${i}`,
    categoryId: i % 12,
    category: `K${i % 12}`,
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
  repo.config = { ...repo.config, rush: { open: true, runsPerDay: 3, testers: [] } };
  store = new MemoryRushStore((id) => repo.clubs.get(id) ?? null);
  deps = { repo, store };
  now = NOW;
  for (const [id, name] of [["a", "FK Zidari"], ["b", "FK Malter"]]) await createClub(repo, id, { name, displayName: "Igrač" });
});

const fails = (p: Promise<unknown>, code: string) => expect(p).rejects.toSatisfy((e) => e instanceof GameError && e.code === code);

/** The next match of the open run, or a new run. */
async function go(user: string): Promise<RushView> {
  const open = await store.getOpenRun(user);
  return open ? nextRush(deps, user, open.id, now) : startRush(deps, user, now);
}

/** Plays the next match with the same answer to every question. */
async function playMatch(user: string, answer: string): Promise<RushAnswerView> {
  let view: RushView = await go(user);
  for (;;) {
    const last = await answerRush(deps, user, { run: view.run.id, position: view.match.position, answer }, (now += 2 * SEC));
    if (last.match.status === "finished") return last;
    view = await nextRush(deps, user, view.run.id, (now += SEC));
  }
}

async function lose(user: string) {
  let view = await go(user);
  while (view.match.status !== "finished") view = await nextRush(deps, user, view.run.id, (now += 60 * SEC));
  return view;
}

describe("a run", () => {
  it("is closed by default", async () => {
    repo.config = { ...repo.config, rush: { open: false, runsPerDay: 3, testers: [] } };
    await fails(rushHome(deps, "a", now), "not_found");
    await fails(startRush(deps, "a", now), "not_found");
    expect(await rushTeaser(deps, "a")).toBeNull();
  });

  it("while closed, is open to its testers only", async () => {
    repo.config = { ...repo.config, rush: { open: false, runsPerDay: 3, testers: ["b"] } };
    await fails(startRush(deps, "a", now), "not_found");
    expect((await startRush(deps, "b", now)).run.wins).toBe(0);
    expect(await rushTeaser(deps, "b")).toEqual({ record: null });
    expect(await rushTeaser(deps, "a")).toBeNull();
    expect(await rushTeaser(deps, null)).toBeNull();
  });

  it("needs a club", async () => fails(startRush(deps, "nobody", now), "no_club"));

  it("goes on after a win, into a new league after two", async () => {
    const first = await playMatch("a", "joga");
    expect(first.run).toMatchObject({ status: "in_progress", wins: 1, next: { no: 2, name: "Seoska livada", tries: 3 } });
    expect(first.match.goalsFor).toBe(8);
    expect((await playMatch("a", "joga")).run).toMatchObject({ wins: 2, current: { leagueIndex: 0 }, next: { no: 3, leagueIndex: 1 } });
    const third = await go("a");
    expect(third.run.current).toMatchObject({ no: 3, name: "Općinska liga", stage: 2 });
    expect(third.match.opponent.name).toMatch(/^(FK|NK) /);
  });

  it("a draw is not enough", async () => {
    // On the meadow a common answer does not move the ball.
    const r = await playMatch("a", "cest");
    expect(r.match.result!.outcome).toBe("draw");
    expect(r.run).toMatchObject({ status: "finished", wins: 0 });
  });

  it("ends with the first defeat", async () => {
    await playMatch("a", "joga");
    const end = await lose("a");
    expect(end.run).toMatchObject({ status: "finished", wins: 1 });
    // The reply to the last answer may get lost: the page can still ask how it ended.
    expect(await currentRush(deps, "a", end.run.id, now)).toMatchObject({ run: { status: "finished", wins: 1 }, match: { status: "finished" } });
    await fails(currentRush(deps, "b", end.run.id, now), "no_open_match");
    await fails(nextRush(deps, "a", end.run.id, now), "no_open_match");
  });

  it("never runs out of leagues; legends start behind", async () => {
    let last!: RushAnswerView;
    for (let i = 0; i < 22; i++) last = await playMatch("a", "joga");
    expect(last.run).toMatchObject({ wins: 22, current: { name: "Legende igre 1", lead: 1 }, next: { name: "Legende igre 2", lead: 2 } });
    expect(last.match).toMatchObject({ goalsFor: 8, goalsAgainst: 1 });
  });

  it("does not repeat a question or an opponent while there are new ones", async () => {
    const opponents = new Set<string>();
    for (let i = 0; i < 12; i++) opponents.add((await playMatch("a", "joga")).match.opponent.name);
    expect(opponents.size).toBe(12);
    const used = store.runs[0].used;
    expect(used).toHaveLength(96);
    expect(new Set(used).size).toBe(96);
  });

  it("allows three runs a day, and new ones tomorrow", async () => {
    for (let i = 0; i < 3; i++) await lose("a");
    expect((await rushHome(deps, "a", now)).runsLeft).toBe(0);
    await fails(startRush(deps, "a", now), "no_runs_left");
    now += 24 * 3600 * SEC;
    expect((await rushHome(deps, "a", now)).runsLeft).toBe(3);
    await startRush(deps, "a", now);
  });

  it("is given up by leaving: a new start costs a new run, and the wins stay", async () => {
    await playMatch("a", "joga");
    const left = store.runs[0].id;
    const fresh = await startRush(deps, "a", now);
    expect(fresh.run).toMatchObject({ wins: 0, current: { no: 1 } });
    await fails(nextRush(deps, "a", left, now), "no_open_match");
    await fails(answerRush(deps, "a", { run: left, position: 0, answer: "joga" }, now), "no_open_match");
    const home = await rushHome(deps, "a", now);
    expect(home.runsLeft).toBe(1);
    expect(home.records.me!.wins).toBe(1);
  });

  it("uses every question except those of today's and tomorrow's daily match", async () => {
    for (const x of repo.questions.values()) x.lastUsedOn = Number(x.id.slice(1)) >= 100 ? "2099-01-01" : null;
    for (let i = 0; i < 9; i++) await playMatch("a", "joga");
    expect(store.runs[0].used.every((id) => Number(id.slice(1)) < 100)).toBe(true);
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
    const run = (await startRush(deps, "a", now)).run.id;
    const one = await answerRush(deps, "a", { run, position: 0, answer: "blabla" }, now + SEC);
    expect(one).toMatchObject({ accepted: false, retriesLeft: 2, reason: "no_match" });
    expect(one.match.question!.endsAt).toBe(now + 25 * SEC);
    expect(await answerRush(deps, "a", { run, position: 0, answer: "drugo" }, now + 2 * SEC)).toMatchObject({ retriesLeft: 1 });
    const three = await answerRush(deps, "a", { run, position: 0, answer: "blabla" }, now + 3 * SEC);
    expect(three.retriesLeft).toBeUndefined();
    expect(three).toMatchObject({ tier: 0, delta: -2, match: { position: 1 } });
    expect(store.misses.size).toBe(2);
    expect(store.misses.get(`${store.runs[0].used[0]}|blabla`)).toBe(2);
  });

  it("costs nothing more when it arrives twice, and a recorded answer gives the same result", async () => {
    const run = (await startRush(deps, "a", now)).run.id;
    const one = await answerRush(deps, "a", { run, position: 0, answer: "blabla" }, now + SEC);
    expect(await answerRush(deps, "a", { run, position: 0, answer: "blabla" }, now + 2 * SEC)).toEqual(one);
    const hit = await answerRush(deps, "a", { run, position: 0, answer: "joga" }, now + 3 * SEC);
    expect(await answerRush(deps, "a", { run, position: 0, answer: "joga" }, now + 7 * SEC)).toEqual(hit);
  });

  it("is followed by a known one that counts in full", async () => {
    const run = (await startRush(deps, "a", now)).run.id;
    await answerRush(deps, "a", { run, position: 0, answer: "blabla" }, now + SEC);
    const r = await answerRush(deps, "a", { run, position: 0, answer: "joga" }, now + 5 * SEC);
    expect(r).toMatchObject({ accepted: true, tier: 4, goal: "for", match: { goalsFor: 1 } });
    // The tries start again with the next question.
    const next = await nextRush(deps, "a", run, now + 6 * SEC);
    expect(await answerRush(deps, "a", { run, position: next.match.position, answer: "x1" }, now + 7 * SEC)).toMatchObject({ retriesLeft: 2 });
  });

  it("gets fewer tries higher up, and none from the sixth league", async () => {
    for (let i = 0; i < 4; i++) await playMatch("a", "joga");
    const third = await go("a");
    expect(await answerRush(deps, "a", { run: third.run.id, position: 0, answer: "blabla" }, now + SEC)).toMatchObject({ retriesLeft: 1 });
    expect((await answerRush(deps, "a", { run: third.run.id, position: 0, answer: "blabla" }, now + SEC)).tier).toBe(0);
    while ((await store.getOpenRun("a"))!.wins < 10) {
      await playMatch("a", "joga");
    }
    const sixth = await go("a");
    const r = await answerRush(deps, "a", { run: sixth.run.id, position: 0, answer: "blabla" }, now + SEC);
    expect(r).toMatchObject({ tier: 0, delta: -3, goal: "against" });
    expect(r.retriesLeft).toBeUndefined();
  });

  it("an empty box costs no try", async () => {
    const run = (await startRush(deps, "a", now)).run.id;
    for (let i = 0; i < 5; i++) expect(await answerRush(deps, "a", { run, position: 0, answer: "  " }, now + SEC)).toMatchObject({ retriesLeft: 3, reason: "empty" });
    expect(store.misses.size).toBe(0);
  });

  it("cannot be tried again once the clock is at zero", async () => {
    const run = (await startRush(deps, "a", now)).run.id;
    const r = await answerRush(deps, "a", { run, position: 0, answer: "blabla" }, now + 25 * SEC);
    expect(r).toMatchObject({ tier: 0, match: { position: 1 } });
    expect(r.retriesLeft).toBeUndefined();
  });

  it("is not listed for review again if it was already judged wrong", async () => {
    const view = await startRush(deps, "a", now);
    const run = view.run.id;
    const id = store.runs[0].used[view.match.position];
    repo.verdicts.push({ questionId: id, normalized: "blabla", verdict: "wrong" });
    expect(await answerRush(deps, "a", { run, position: 0, answer: "Blabla" }, now + SEC)).toMatchObject({ retriesLeft: 2 });
    expect(store.misses.size).toBe(0);
  });
});

describe("cheating", () => {
  it("a late answer is a timeout", async () => {
    const run = (await startRush(deps, "a", now)).run.id;
    expect(await answerRush(deps, "a", { run, position: 0, answer: "joga" }, now + 28 * SEC)).toMatchObject({ reason: "timeout", tier: 0, answer: null });
  });

  it("asking again keeps the clock running", async () => {
    const first = await startRush(deps, "a", now);
    const run = first.run.id;
    expect((await currentRush(deps, "a", run, now + 10 * SEC)).match.question!.endsAt).toBe(first.match.question!.endsAt);
    expect((await nextRush(deps, "a", run, now + 10 * SEC)).match.question!.endsAt).toBe(first.match.question!.endsAt);
  });

  it("a double submit counts once", async () => {
    const run = (await startRush(deps, "a", now)).run.id;
    const both = await Promise.allSettled([1, 2].map(() => answerRush(deps, "a", { run, position: 0, answer: "joga" }, now + SEC)));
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
    expect((await rushTeaser(deps, "a"))!.record).toMatchObject({ clubName: "FK Malter", wins: 2 });
    const home = await rushHome(deps, "a", now);
    expect(home.records).toMatchObject({ record: { clubName: "FK Malter" }, me: { rank: 2, wins: 1 } });
    expect(home.bestLeague).toBe(0);
    expect((await rushHome(deps, "b", now)).bestLeague).toBe(1);
  });

  it("leaves out players without a win and those excluded from the competition", async () => {
    await lose("a");
    await playMatch("b", "joga");
    expect(await store.records("a")).toMatchObject({ record: { userId: "b" }, me: null });
    expect(await store.records("a", ["b"])).toEqual({ record: null, me: null });
  });
});
