import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_INPUTS, DEMO_QUESTIONS } from "./demoQuestions";
import {
  GameError,
  answerQuestion,
  closeAbandoned,
  createClub,
  currentMatch,
  ensureDay,
  getToday,
  nextQuestion,
  recentForm,
  startMatch,
  updateClub,
  warmDay,
} from "./game";
import { getClubView } from "./trophies";
import { MemoryRepo, type SeedQuestion } from "./memoryRepo";
import { LOCALE } from "./repo";
import { normalizeAnswer } from "@/domain/normalize";

// 10:00 in Sarajevo on 11 Dec 2026.
const NOW = Date.parse("2026-12-11T09:00:00Z");
const TODAY = "2026-12-11";
const USER = "user-1";

const CATEGORY_NAMES = ["Geografija", "Nauka", "Priroda", "Muzika", "Hrana i piće", "Filmovi i serije", "Sport", "Historija"];

function seed(): SeedQuestion[] {
  return DEMO_QUESTIONS.map((q, qi) => ({
    id: `q${qi}`,
    categoryId: qi,
    category: CATEGORY_NAMES[qi],
    prompt: q.prompt,
    shortLabel: q.shortLabel,
    answers: q.answers.map((a, ai) => ({ id: `q${qi}a${ai}`, ...a })),
  }));
}

/** The demo input for whichever question is on screen. */
function inputFor(prompt: string): string {
  return DEMO_INPUTS[DEMO_QUESTIONS.findIndex((q) => q.prompt === prompt)];
}

async function expectGameError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e) => e instanceof GameError && e.code === code);
}

let repo: MemoryRepo;

beforeEach(async () => {
  repo = new MemoryRepo(seed());
  await createClub(repo, USER, { name: "FK Zmajevi", displayName: "Amar H.", crestColor: 2 });
});

describe("ensureDay", () => {
  it("prepares the day once with eight questions, an opponent and frozen tiers", async () => {
    const day = await ensureDay(repo, TODAY);
    expect(day.prepared).toBe(true);
    expect(new Set(day.questionIds).size).toBe(8);
    expect(day.opponent.name).toMatch(/^(FK|NK) /);
    expect(repo.snapshots.get(`${TODAY}:bs`)!.length).toBe(DEMO_QUESTIONS.reduce((n, q) => n + q.answers.length, 0));

    const again = await ensureDay(repo, TODAY);
    expect(again).toEqual(day);
  });

  it("uses real statistics in the snapshot once a question has enough answers", async () => {
    const planet = repo.questions.get("q1")!;
    planet.totalAnswers = 1000;
    planet.answers.find((a) => a.canonical === "Uran")!.count = 300; // 30 % → common
    await ensureDay(repo, TODAY);
    const uran = repo.snapshots.get(`${TODAY}:bs`)!.find((s) => s.answerId === planet.answers.find((a) => a.canonical === "Uran")!.id)!;
    expect(uran).toMatchObject({ tier: 1, source: "stats" });
  });
});

describe("trips to the database during a match", () => {
  /** Reads that SupabaseRepo keeps in memory are not counted. */
  const PER_PLAYER = ["getOpenMatch", "getMatch", "getMatchAnswers", "getVarInfo", "startQuestion", "applyAnswers"] as const;

  function counted() {
    const calls: string[] = [];
    // Like SupabaseRepo: the match comes with its answers.
    const open = repo.getOpenMatch.bind(repo);
    repo.getOpenMatch = async (userId) => {
      const m = await open(userId);
      return m && { ...m, answers: [...repo.answers.get(m.id)!] };
    };
    const proxy = new Proxy(repo, {
      get(target, key) {
        const value = Reflect.get(target, key);
        if (typeof value !== "function") return value;
        return (...args: unknown[]) => {
          if ((PER_PLAYER as readonly string[]).includes(String(key))) calls.push(String(key));
          return value.apply(target, args);
        };
      },
    });
    return { db: proxy, take: () => calls.splice(0) };
  }

  it("needs two for an exact answer and three when VAR has to be asked", async () => {
    const first = await startMatch(repo, USER, NOW);
    const { db, take } = counted();
    const exact = repo.snapshots.get(`${TODAY}:bs`)!.find((s) => s.questionId === repo.days.get(`${TODAY}:bs`)!.questionIds[0])!;
    const name = repo.questions.get(exact.questionId)!.answers.find((a) => a.id === exact.answerId)!.canonical;
    expect((await answerQuestion(db, USER, { position: first.position, answer: name }, NOW + 1_000)).accepted).toBe(true);
    expect(take()).toEqual(["getOpenMatch", "applyAnswers"]);
    await nextQuestion(db, USER, NOW + 2_000);
    expect(take()).toEqual(["getOpenMatch", "startQuestion"]);
    expect((await answerQuestion(db, USER, { position: 1, answer: "nepostojeci odgovor" }, NOW + 3_000)).var).toBe("pending");
    expect(take()).toEqual(["getOpenMatch", "getVarInfo", "applyAnswers"]);
    const m = await nextQuestion(db, USER, NOW + 4_000);
    expect(take()).toEqual(["getOpenMatch", "getVarInfo", "startQuestion"]);
    expect(m.history.map((h) => h.var)).toEqual([null, "pending"]);
  });

  it("warms the whole day, and nothing before the day is prepared", async () => {
    const read: string[] = [];
    const lists = repo.getSnapshotAnswers.bind(repo);
    repo.getSnapshotAnswers = (d, l, id) => (read.push(id), lists(d, l, id));
    await warmDay(repo, NOW);
    expect(read).toEqual([]);
    const day = await ensureDay(repo, TODAY);
    await warmDay(repo, NOW);
    expect(read).toEqual(day.questionIds);
  });
});

describe("a full match through the services", () => {
  it("plays the demo match to 2:0 and awards 3 points", async () => {
    let view = await startMatch(repo, USER, NOW);
    let now = NOW;
    const tiers: number[] = [];

    while (view.status === "in_progress") {
      expect(view.question).not.toBeNull();
      const result = await answerQuestion(
        repo,
        USER,
        { position: view.position, answer: inputFor(view.question!.prompt) },
        now + 5_000,
      );
      tiers.push(result.tier);
      now += 20_000;
      view = result.match.status === "finished" ? result.match : await nextQuestion(repo, USER, now);
    }

    expect(view.history).toHaveLength(8);
    expect(view.goalsFor + view.goalsAgainst).toBeGreaterThan(0);
    // Same answers as the prototype, so the same tiers, in the day's question order.
    expect([...tiers].sort()).toEqual([0, 1, 1, 1, 2, 4, 4, 4]);
    expect(view.result?.points).toBe(view.goalsFor > view.goalsAgainst ? 3 : view.goalsFor === view.goalsAgainst ? 1 : 0);

    // Everyone has the same questions, so afterwards the answers are not sent back at all.
    expect(view.review).toBeNull();
    const later = JSON.stringify([view, await getToday(repo, USER, now), await currentMatch(repo, USER, now)]);
    expect(later).not.toMatch(/Lazenby|Hrvatska|James Bond/);
  });

  it("records how long each answer took, capped at the answer time", async () => {
    await startMatch(repo, USER, NOW);
    await answerQuestion(repo, USER, { position: 0, answer: "xyz" }, NOW + 7_400);
    await nextQuestion(repo, USER, NOW + 10_000);
    await answerQuestion(repo, USER, { position: 1, answer: "xyz" }, NOW + 10_000 + 26_000); // in the grace period
    await nextQuestion(repo, USER, NOW + 40_000);
    await answerQuestion(repo, USER, { position: 2, answer: "xyz" }, NOW + 40_000 + 60_000); // too late
    const row = (await repo.getOpenMatch(USER))!;
    expect((await repo.getMatchAnswers(row.id)).map((a) => a.answerMs)).toEqual([7_400, 25_000, 25_000]);
  });

  it("starts the timer after the server's own work, not when the request arrived", async () => {
    // The request came in at NOW; reading the match took 3 s before the timer started.
    const view = await startMatch(repo, USER, NOW, () => NOW + 3_000);
    expect(view.question!.endsAt).toBe(NOW + 3_000 + 25_000);
    expect((await repo.getOpenMatch(USER))!.questionStartedAt).toBe(NOW + 3_000);
    // A second "next" (another tab) keeps the running timer.
    const again = await nextQuestion(repo, USER, NOW + 5_000, () => NOW + 6_000);
    expect(again.question!.endsAt).toBe(view.question!.endsAt);
  });

  it("builds the form from finished matches, with gaps for days without one", async () => {
    const finish = async (date: string, goalsFor: number, goalsAgainst: number) => {
      const m = await repo.createMatch(USER, date, LOCALE);
      await repo.applyAnswers(m.id, 0, [], { status: "finished", currentPosition: 8, ballPos: 0, goalsFor, goalsAgainst });
    };
    await finish("2026-12-07", 2, 1);
    await finish("2026-12-08", 1, 1);
    await finish("2026-12-10", 0, 1);
    expect(await recentForm(repo, USER, TODAY, false)).toEqual(["win", "draw", null, "loss"]);
    await finish(TODAY, 3, 0);
    expect(await recentForm(repo, USER, TODAY, true)).toEqual(["win", "draw", null, "loss", "win"]);
    expect(await recentForm(repo, "nobody", TODAY, false)).toEqual([]);
  });

  it("sends no review while the match is running", async () => {
    const view = await startMatch(repo, USER, NOW);
    expect(view.review).toBeNull();
    expect(view.question!.endsAt).toBe(view.question!.deadline - 2_000);
  });

  it("recognises typos and tells why an answer was rejected", async () => {
    const view = await startMatch(repo, USER, NOW);
    const prompt = view.question!.prompt;
    const q = DEMO_QUESTIONS.find((x) => x.prompt === prompt)!;
    const longest = q.answers.map((a) => a.canonical).sort((a, b) => b.length - a.length)[0];
    const typo = longest.slice(0, -1) + "x"; // one wrong letter at the end

    const result = await answerQuestion(repo, USER, { position: 0, answer: typo }, NOW + 1_000);
    expect(result.accepted).toBe(true);
    expect(result.answer).toBe(longest);

    await nextQuestion(repo, USER, NOW + 2_000);
    const wrong = await answerQuestion(repo, USER, { position: 1, answer: "xyzxyz" }, NOW + 3_000);
    expect(wrong).toMatchObject({ accepted: false, reason: "no_match", tier: 0, delta: -2, answer: null });
  });
});

describe("timer", () => {
  it("does not send the next question before the player asks for it", async () => {
    await startMatch(repo, USER, NOW);
    const result = await answerQuestion(repo, USER, { position: 0, answer: "x" }, NOW + 1_000);
    expect(result.match.question).toBeNull();
    expect((await currentMatch(repo, USER, NOW + 60_000)).question).toBeNull();

    const next = await nextQuestion(repo, USER, NOW + 60_000);
    expect(next.question).toMatchObject({ position: 1, deadline: NOW + 60_000 + 27_000 });
  });

  it("keeps the same deadline after a refresh", async () => {
    const first = await startMatch(repo, USER, NOW);
    const again = await nextQuestion(repo, USER, NOW + 10_000);
    const refreshed = await currentMatch(repo, USER, NOW + 12_000);
    expect(again.question!.deadline).toBe(first.question!.deadline);
    expect(refreshed.question!.deadline).toBe(first.question!.deadline);
  });

  it("turns a late answer into a timeout", async () => {
    await startMatch(repo, USER, NOW);
    const result = await answerQuestion(repo, USER, { position: 0, answer: "Japan" }, NOW + 28_000);
    expect(result).toMatchObject({ accepted: false, reason: "timeout", tier: 0 });
  });

  it("records an expired question as a timeout when the player comes back", async () => {
    await startMatch(repo, USER, NOW);
    const view = await currentMatch(repo, USER, NOW + 5 * 60_000);
    expect(view.position).toBe(1);
    expect(view.history).toEqual([{ tier: 0, goal: null, var: null }]);
    expect(view.question).toBeNull();
  });
});

describe("VAR", () => {
  it("sends an unrecognized answer to VAR and shows the verdict later", async () => {
    await startMatch(repo, USER, NOW);
    const result = await answerQuestion(repo, USER, { position: 0, answer: "Nepostojeći odgovor" }, NOW + 1_000);
    expect(result).toMatchObject({ accepted: false, reason: "no_match", tier: 0, delta: -2, var: "pending" });
    expect(result.match.history[0].var).toBe("pending");

    const { questionId } = await repo.getDayQuestion(TODAY, LOCALE, 0);
    repo.verdicts.push({ questionId, normalized: "nepostojeci odgovor", verdict: "wrong" });
    expect((await currentMatch(repo, USER, NOW + 2_000)).history[0].var).toBe("rejected");
  });

  it("closes VAR when the day is final without an accepted verdict", async () => {
    await startMatch(repo, USER, NOW);
    await answerQuestion(repo, USER, { position: 0, answer: "Nepostojeći odgovor" }, NOW + 1_000);
    repo.finalDays.add(`${TODAY}|${LOCALE}`);
    expect((await currentMatch(repo, USER, NOW + 2_000)).history[0].var).toBe("closed");
  });

  it("keeps timeouts and empty answers out of VAR", async () => {
    await startMatch(repo, USER, NOW);
    const result = await answerQuestion(repo, USER, { position: 0, answer: "  " }, NOW + 1_000);
    expect(result.var).toBeNull();
  });
});

describe("blocked texts", () => {
  /** A one-letter typo of a listed answer of the first question, accepted as a typo by default. */
  async function typo() {
    await ensureDay(repo, TODAY);
    const { questionId } = await repo.getDayQuestion(TODAY, LOCALE, 0);
    const answers = await repo.getSnapshotAnswers(TODAY, LOCALE, questionId);
    const a = answers.find((x) => normalizeAnswer(x.canonical).length >= 5 && normalizeAnswer(x.canonical).length <= 8)!;
    return { questionId, text: normalizeAnswer(a.canonical) + "x" };
  }

  it("refuses a text judged wrong before the day, even within the typo tolerance", async () => {
    const { questionId, text } = await typo();
    repo.verdicts.push({ questionId, normalized: text, verdict: "wrong", decidedAt: NOW - 24 * 3600_000 });
    await startMatch(repo, USER, NOW);
    const result = await answerQuestion(repo, USER, { position: 0, answer: text }, NOW + 1_000);
    expect(result).toMatchObject({ accepted: false, tier: 0, var: "rejected" });
  });

  it("keeps the day's rule: a verdict from today does not block yet", async () => {
    const { questionId, text } = await typo();
    repo.verdicts.push({ questionId, normalized: text, verdict: "wrong", decidedAt: NOW - 60_000 });
    await startMatch(repo, USER, NOW);
    const result = await answerQuestion(repo, USER, { position: 0, answer: text }, NOW + 1_000);
    expect(result.accepted).toBe(true);
  });
});

describe("rules and guard rails", () => {
  it("requires a club", async () => {
    await expectGameError(startMatch(repo, "no-club", NOW), "no_club");
  });

  it("allows one match per day", async () => {
    await startMatch(repo, USER, NOW);
    await closeAbandoned(repo, [(await repo.getOpenMatch(USER))!], NOW + 24 * 3600_000, "2026-12-12");
    await expectGameError(startMatch(repo, USER, NOW + 120_000), "already_played");
  });

  it("resumes an open match instead of creating a second one", async () => {
    const a = await startMatch(repo, USER, NOW);
    const b = await startMatch(repo, USER, NOW + 1_000);
    expect(b.question!.deadline).toBe(a.question!.deadline);
    expect(repo.matches.size).toBe(1);
  });

  it("rejects a second answer to the same question", async () => {
    await startMatch(repo, USER, NOW);
    await answerQuestion(repo, USER, { position: 0, answer: "x" }, NOW + 1_000);
    await expectGameError(answerQuestion(repo, USER, { position: 0, answer: "y" }, NOW + 2_000), "wrong_position");
  });

  it("gives the same result when a lost answer is sent again, also after the last question", async () => {
    let m = await startMatch(repo, USER, NOW);
    for (let i = 0; m.status !== "finished"; i++) {
      const at = NOW + i * 10_000;
      const answer = DEMO_QUESTIONS.find((q) => q.prompt === m.question!.prompt)?.answers[i % 2]?.canonical ?? "xyz";
      const first = await answerQuestion(repo, USER, { position: i, answer }, at + 1_000);
      expect(await answerQuestion(repo, USER, { position: i, answer }, at + 5_000)).toEqual(first);
      m = first.match.status === "finished" ? first.match : await nextQuestion(repo, USER, at + 9_000);
    }
    expect([...repo.answers.values()][0]).toHaveLength(8);
  });

  it("rejects an answer before the question was opened", async () => {
    await startMatch(repo, USER, NOW);
    await answerQuestion(repo, USER, { position: 0, answer: "x" }, NOW + 1_000);
    await expectGameError(answerQuestion(repo, USER, { position: 1, answer: "y" }, NOW + 2_000), "question_not_started");
  });

  it("rejects malformed input", async () => {
    await startMatch(repo, USER, NOW);
    await expectGameError(answerQuestion(repo, USER, { position: "0", answer: "x" }, NOW), "invalid_input");
    await expectGameError(answerQuestion(repo, USER, { position: 0, answer: 5 }, NOW), "invalid_input");
  });

  it("cuts answers to 60 characters", async () => {
    await startMatch(repo, USER, NOW);
    await answerQuestion(repo, USER, { position: 0, answer: "a".repeat(500) }, NOW + 1_000);
    const match = (await repo.getMatch(USER, TODAY))!;
    expect(repo.answers.get(match.id)![0].rawInput).toHaveLength(60);
  });

  it("never sends answers to the browser", async () => {
    const view = await startMatch(repo, USER, NOW);
    const json = JSON.stringify(view);
    for (const q of DEMO_QUESTIONS) {
      for (const a of q.answers) expect(json.includes(`"${a.canonical}"`)).toBe(false);
    }
  });
});

describe("abandoned matches", () => {
  it("closes a match from an earlier day when the player starts today's", async () => {
    await startMatch(repo, USER, NOW);
    await answerQuestion(repo, USER, { position: 0, answer: "x" }, NOW + 1_000);

    const tomorrow = NOW + 24 * 3600_000;
    repo.questions.forEach((q) => (q.lastUsedOn = null)); // allow the same questions again in the test
    const view = await startMatch(repo, USER, tomorrow);
    expect(view.date).toBe("2026-12-12");

    const yesterday = (await repo.getMatch(USER, TODAY))!;
    expect(yesterday.status).toBe("finished");
    expect(repo.answers.get(yesterday.id)).toHaveLength(8);
  });

  it("leaves today's match open, however long the player is away", async () => {
    await startMatch(repo, USER, NOW);
    expect(await closeAbandoned(repo, [(await repo.getOpenMatch(USER))!], NOW + 10_000, TODAY)).toBe(0);
    expect(await closeAbandoned(repo, [(await repo.getOpenMatch(USER))!], NOW + 3600_000, TODAY)).toBe(0);
    const back = await startMatch(repo, USER, NOW + 3600_000);
    expect(back).toMatchObject({ status: "in_progress", position: 1 });
  });

  it("lets a match begun before midnight be finished until 00:15", async () => {
    const midnight = Date.parse(`${TODAY}T23:00:00Z`); // 00:00 in Sarajevo, winter time
    await startMatch(repo, USER, midnight - 60_000);
    await answerQuestion(repo, USER, { position: 0, answer: "x" }, midnight - 50_000);
    const rows = await repo.listOpenMatches("2026-12-12");
    expect(await closeAbandoned(repo, rows, midnight + 5 * 60_000, "2026-12-12")).toBe(0);
    expect(await startMatch(repo, USER, midnight + 5 * 60_000)).toMatchObject({ date: TODAY, position: 1 });
    expect(await closeAbandoned(repo, rows, midnight + 16 * 60_000, "2026-12-12")).toBe(1);
  });

  it("shows how the match ended when the last answer's reply was lost", async () => {
    await startMatch(repo, USER, NOW);
    for (let i = 0; i < 8; i++) {
      await answerQuestion(repo, USER, { position: i, answer: "x" }, NOW + i * 1000 + 500);
      if (i < 7) await nextQuestion(repo, USER, NOW + i * 1000 + 900);
    }
    const end = await currentMatch(repo, USER, NOW + 20_000);
    expect(end.status).toBe("finished");
    expect(end.history).toHaveLength(8);
  });
});

describe("clubs and today", () => {
  it("validates and keeps club names unique regardless of case", async () => {
    await expectGameError(createClub(repo, "u2", { name: "fk zmajevi", displayName: "Lejla" }), "name_taken");
    await expectGameError(createClub(repo, "u3", { name: "x", displayName: "Lejla" }), "invalid_club");
    await expectGameError(createClub(repo, USER, { name: "FK Novi", displayName: "Amar" }), "club_exists");
  });

  it("edits the club without touching other clubs' names", async () => {
    await createClub(repo, "u2", { name: "FK Drugi", displayName: "Lejla" });
    await expectGameError(updateClub(repo, USER, { name: "fk drugi", displayName: "Amar" }), "name_taken");
    await expectGameError(updateClub(repo, "u9", { name: "FK Niko", displayName: "Niko" }), "no_club");
    await updateClub(repo, USER, { name: "FK ZMAJEVI", displayName: "Amar", crestColor: 3 });
    expect(await repo.getClub(USER)).toMatchObject({ name: "FK ZMAJEVI", displayName: "Amar", crestColor: 3 });
  });

  it("starts with an empty cabinet and no place", async () => {
    const view = await getClubView(repo, USER, NOW);
    expect(view.month).toEqual({ rank: null, wins: 0, goalsFor: 0, goalsAgainst: 0 });
    expect(view.trophies).toHaveLength(9);
    expect(view.trophies.every((t) => t.wonOn === null)).toBe(true);
  });

  it("shows today's opponent and the player's match", async () => {
    const before = await getToday(repo, USER, NOW);
    expect(before.date).toBe(TODAY);
    expect(before.club?.name).toBe("FK Zmajevi");
    expect(before.match).toBeNull();

    await startMatch(repo, USER, NOW);
    const during = await getToday(repo, USER, NOW + 1_000);
    expect(during.match?.status).toBe("in_progress");

    const guest = await getToday(repo, null, NOW);
    expect(guest.opponent).toEqual(before.opponent);
    expect(guest.match).toBeNull();
  });
});

describe("during a pause", () => {
  const DURING = Date.parse("2026-12-31T09:00:00Z");

  it("draws nothing, starts nothing and says when the next match is", async () => {
    const view = await getToday(repo, USER, DURING);
    expect(view.pause).toEqual({ now: true, resumes: "2027-01-02" });
    expect(view.match).toBeNull();
    await expectGameError(startMatch(repo, USER, DURING), "day_unavailable");
    expect(await repo.getDay("2026-12-31", LOCALE)).toBeNull();
    expect(repo.matches.size).toBe(0);
  });

  it("lets a match that midnight caught in the middle go on", async () => {
    await startMatch(repo, USER, Date.parse("2026-12-30T22:59:55Z"));
    const after = await getToday(repo, USER, Date.parse("2026-12-30T23:00:05Z"));
    expect(after.pause?.now).toBe(true);
    expect(after.match?.status).toBe("in_progress");
  });

  it("is announced the day before and over on the day of the next match", async () => {
    expect((await getToday(repo, USER, Date.parse("2026-12-30T09:00:00Z"))).pause).toEqual({ now: false, resumes: "2027-01-02" });
    const next = Date.parse("2027-01-02T09:00:00Z");
    expect((await getToday(repo, USER, next)).pause).toBeNull();
    expect((await startMatch(repo, USER, next)).status).toBe("in_progress");
  });
});

describe("without enough questions", () => {
  it("reports the day as unavailable instead of crashing", async () => {
    const empty = new MemoryRepo(seed().slice(0, 5));
    await expectGameError(getToday(empty, null, NOW), "day_unavailable");
  });
});
