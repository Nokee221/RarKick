/**
 * Runs the real Supabase migrations against PGlite (Postgres in WebAssembly),
 * so the schema's rules are tested without Docker or a cloud database.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@/domain/config";

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");

let db: PGlite;

const U1 = "00000000-0000-0000-0000-000000000001";
const U2 = "00000000-0000-0000-0000-000000000002";
const U3 = "00000000-0000-0000-0000-000000000003";
const U4 = "00000000-0000-0000-0000-000000000004";

async function expectError(sql: string, pattern: RegExp) {
  await expect(db.exec(sql)).rejects.toThrow(pattern);
}

beforeAll(async () => {
  db = new PGlite({ extensions: { citext } });
  // Minimal stand-in for Supabase's auth schema.
  await db.exec(`
    create schema auth; create table auth.users (id uuid primary key);
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    -- Older Supabase projects granted everything to the browser roles by default.
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
  }
  await db.exec(`
    insert into auth.users (id) values ('${U1}'), ('${U2}'), ('${U3}'), ('${U4}');
    insert into public.clubs (user_id, name, display_name, crest_color) values
      ('${U1}', 'FK Zmajevi', 'Amar H.', 0),
      ('${U2}', 'NK Vjetrenjača', 'Lejla M.', 5),
      ('${U3}', 'FK Lastavica', 'Ivana K.', 4),
      ('${U4}', 'FK Ravnica', 'Haris B.', 3);
    insert into public.daily_sets (date, opponent_name, opponent_color, source) values
      ('2026-12-01', 'FK Ponoć', 5, 'auto'),
      ('2026-12-02', 'FK Svitanje', 6, 'auto'),
      ('2026-11-30', 'FK Sumrak', 1, 'auto');
  `);
}, 60_000);

function finished(user: string, date: string, gf: number, ga: number) {
  return `insert into public.matches (user_id, date, status, current_position, goals_for, goals_against, finished_at)
          values ('${user}', '${date}', 'finished', 8, ${gf}, ${ga}, now());`;
}

describe("migrations", () => {
  it("enable RLS on every public table", async () => {
    const { rows } = await db.query<{ tablename: string; rowsecurity: boolean }>(
      `select tablename, rowsecurity from pg_tables where schemaname = 'public'`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(16);
    expect(rows.filter((r) => !r.rowsecurity)).toEqual([]);
  });

  it("give table access to the server role only, never to browser roles", async () => {
    const { rows } = await db.query<{ tablename: string; server: boolean; anon: boolean; authed: boolean }>(`
      select tablename,
             has_table_privilege('service_role', 'public.' || tablename, 'select, insert, update, delete') as server,
             has_table_privilege('anon', 'public.' || tablename, 'select, insert, update, delete') as anon,
             has_table_privilege('authenticated', 'public.' || tablename, 'select, insert, update, delete') as authed
      from pg_tables where schemaname = 'public'`);
    expect(rows.filter((r) => !r.server).map((r) => r.tablename)).toEqual([]);
    expect(rows.filter((r) => r.anon || r.authed).map((r) => r.tablename)).toEqual([]);

    const fn = await db.query<{ server: boolean; anon: boolean }>(`
      select has_function_privilege('service_role', 'public.leaderboard(date, date)', 'execute') as server,
             has_function_privilege('anon', 'public.leaderboard(date, date)', 'execute') as anon`);
    expect(fn.rows[0]).toEqual({ server: true, anon: false });
  });

  it("seed the same game config as src/domain/config.ts", async () => {
    const { rows } = await db.query<{ key: string; value: unknown }>(`select key, value from public.app_config`);
    const config = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    expect(config.tier_thresholds).toEqual(DEFAULT_CONFIG.tierThresholds);
    expect(config.tier_deltas).toEqual(
      Object.fromEntries(Object.entries(DEFAULT_CONFIG.tierDeltas).map(([k, v]) => [k, v])),
    );
    expect(config.goal_distance).toBe(DEFAULT_CONFIG.goalDistance);
    expect(config.questions_per_match).toBe(DEFAULT_CONFIG.questionsPerMatch);
    expect(config.answer_seconds).toBe(DEFAULT_CONFIG.answerSeconds);
    expect(config.answer_grace_seconds).toBe(DEFAULT_CONFIG.answerGraceSeconds);
    expect(config.question_repeat_days).toBe(DEFAULT_CONFIG.questionRepeatDays);
    expect(config.stats_min_answers).toBe(DEFAULT_CONFIG.statsMinAnswers);
    expect(config.answer_max_length).toBe(DEFAULT_CONFIG.answerMaxLength);
    expect(config.timezone).toBe(DEFAULT_CONFIG.timezone);
  });

  it("seed the ten categories", async () => {
    const { rows } = await db.query(`select slug from public.categories`);
    expect(rows).toHaveLength(10);
  });
});

describe("game rules enforced by the database", () => {
  it("allows only one match per player per day", async () => {
    await db.exec(`insert into public.matches (user_id, date) values ('${U1}', '2026-12-02');`);
    await expectError(
      `insert into public.matches (user_id, date) values ('${U1}', '2026-12-02');`,
      /duplicate key|unique/i,
    );
  });

  it("allows only one answer per question", async () => {
    const { rows } = await db.query<{ id: string }>(
      `select id from public.matches where user_id = '${U1}' and date = '2026-12-02'`,
    );
    const matchId = rows[0].id;
    await db.exec(`insert into public.match_answers (match_id, position, tier, delta, ball_after)
                   values ('${matchId}', 0, 0, -2, -2);`);
    await expectError(
      `insert into public.match_answers (match_id, position, tier, delta, ball_after)
       values ('${matchId}', 0, 0, -2, -2);`,
      /duplicate key|unique/i,
    );
  });

  it("rejects a match on a day that has no daily set", async () => {
    await expectError(`insert into public.matches (user_id, date) values ('${U2}', '2027-01-01');`, /foreign key/i);
  });

  it("keeps club names unique regardless of letter case", async () => {
    await db.exec(`insert into auth.users (id) values ('00000000-0000-0000-0000-000000000009');`);
    await expectError(
      `insert into public.clubs (user_id, name, display_name, crest_color)
       values ('00000000-0000-0000-0000-000000000009', 'fk zmajevi', 'Neko', 1);`,
      /duplicate key|unique/i,
    );
  });

  it("only lets an alias point to an answer of the same question", async () => {
    await db.exec(`
      insert into public.questions (id, category_id, prompt, short_label, status) values
        ('10000000-0000-0000-0000-000000000001', 1, 'Navedi državu u Aziji', 'Država u Aziji', 'approved'),
        ('10000000-0000-0000-0000-000000000002', 7, 'Navedi životinju u vodi', 'Životinja u vodi', 'approved');
      insert into public.answers (id, question_id, canonical, editorial_tier) values
        ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Butan', 4);
      insert into public.answer_aliases (answer_id, question_id, normalized) values
        ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'bhutan');
    `);
    await expectError(
      `insert into public.answer_aliases (answer_id, question_id, normalized)
       values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'butan');`,
      /foreign key/i,
    );
    await expectError(
      `insert into public.answer_aliases (answer_id, question_id, normalized)
       values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Butan!');`,
      /check/i,
    );
  });
});

describe("leaderboard", () => {
  beforeAll(async () => {
    await db.exec(`
      ${finished(U1, "2026-12-01", 2, 0)}
      ${finished(U2, "2026-12-01", 1, 0)}
      ${finished(U3, "2026-12-01", 3, 1)}
      ${finished(U4, "2026-12-01", 3, 1)}
      ${finished(U2, "2026-11-30", 4, 0)}
    `);
  });

  it("ranks by points, goal difference, goals for and wins; full ties share a rank", async () => {
    const { rows } = await db.query<{ rank: number; club_name: string; points: number; goal_diff: number }>(
      `select rank, club_name, points, goal_diff from public.leaderboard('2026-12-01', '2026-12-31')`,
    );
    expect(rows.map((r) => [Number(r.rank), r.club_name, Number(r.points), Number(r.goal_diff)])).toEqual([
      [1, "FK Lastavica", 3, 2],
      [1, "FK Ravnica", 3, 2],
      [3, "FK Zmajevi", 3, 2],
      [4, "NK Vjetrenjača", 3, 1],
    ]);
  });

  it("puts the faster player first when everything else is equal", async () => {
    const answers = async (user: string, ms: number) => {
      const { rows } = await db.query<{ id: string }>(
        `select id from public.matches where user_id = '${user}' and date = '2026-12-01'`,
      );
      await db.exec(`insert into public.match_answers (match_id, position, tier, delta, ball_after, answer_ms)
                     values ('${rows[0].id}', 0, 0, -2, -2, ${ms}), ('${rows[0].id}', 1, 0, -2, 0, ${ms})`);
    };
    await answers(U3, 14_000);
    await answers(U4, 6_000);
    const { rows } = await db.query<{ rank: number; user_id: string; avg_answer_ms: number }>(
      `select rank, user_id, avg_answer_ms from public.leaderboard('2026-12-01', '2026-12-31') where user_id in ('${U3}', '${U4}')`,
    );
    expect(rows.map((r) => [Number(r.rank), r.user_id, r.avg_answer_ms])).toEqual([
      [1, U4, 6000],
      [2, U3, 14000],
    ]);
  });

  it("counts every finished match when no period is given", async () => {
    const { rows } = await db.query<{ club_name: string; played: number; points: number }>(
      `select club_name, played, points from public.leaderboard() where club_name = 'NK Vjetrenjača'`,
    );
    expect(Number(rows[0].played)).toBe(2);
    expect(Number(rows[0].points)).toBe(6);
  });

  it("ignores matches still in progress", async () => {
    const { rows } = await db.query<{ club_name: string }>(
      `select club_name from public.leaderboard('2026-12-02', '2026-12-02')`,
    );
    expect(rows).toEqual([]);
  });
});

describe("game functions", () => {
  const Q = ["30000000-0000-0000-0000-000000000001", "30000000-0000-0000-0000-000000000002"];
  const A = ["40000000-0000-0000-0000-000000000001", "40000000-0000-0000-0000-000000000002"];
  const DAY = "2026-12-05";
  const opponent = JSON.stringify({ name: "FK Oluja", crest_id: null, color: 3 });
  const snapshot = JSON.stringify([
    { answer_id: A[0], question_id: Q[0], tier: 4, source: "editorial" },
    { answer_id: A[1], question_id: Q[1], tier: 1, source: "stats" },
  ]);
  const prepare = (source = "auto") =>
    db.query<{ ok: boolean }>(
      `select public.prepare_day($1, 'bs', $2::jsonb, $3, $4::uuid[], $5::jsonb) as ok`,
      [DAY, opponent, source, `{${Q.join(",")}}`, snapshot],
    );

  beforeAll(async () => {
    await db.exec(`
      insert into public.questions (id, category_id, prompt, short_label, status) values
        ('${Q[0]}', 2, 'Navedi rimskog cara', 'Rimski car', 'approved'),
        ('${Q[1]}', 4, 'Navedi planetu', 'Planeta', 'approved');
      insert into public.answers (id, question_id, canonical, editorial_tier) values
        ('${A[0]}', '${Q[0]}', 'Galba', 4), ('${A[1]}', '${Q[1]}', 'Mars', 1);
      -- An unpublished draft for the day: the automatic set must replace it.
      insert into public.daily_sets (date, opponent_name, opponent_color, source, published)
        values ('${DAY}', 'Nacrt', 0, 'manual', false);
    `);
  });

  it("prepare_day freezes the day once and replaces an unpublished draft", async () => {
    expect((await prepare()).rows[0].ok).toBe(true);
    expect((await prepare()).rows[0].ok).toBe(false);

    const set = await db.query<{ opponent_name: string; published: boolean; prepared: boolean }>(
      `select opponent_name, published, prepared_at is not null as prepared from public.daily_sets where date = '${DAY}'`,
    );
    expect(set.rows[0]).toEqual({ opponent_name: "FK Oluja", published: true, prepared: true });

    const questions = await db.query<{ question_id: string }>(
      `select question_id from public.daily_set_questions where date = '${DAY}' order by position`,
    );
    expect(questions.rows.map((r) => r.question_id)).toEqual(Q);

    const snap = await db.query(`select * from public.daily_tier_snapshot where date = '${DAY}'`);
    expect(snap.rows).toHaveLength(2);

    const used = await db.query<{ last_used_on: string }>(
      `select last_used_on::text from public.questions where id = '${Q[0]}'`,
    );
    expect(used.rows[0].last_used_on).toBe(DAY);
  });

  it("a missing answer goes back on a drawn day's list, and the others keep their tier", async () => {
    // The statement SupabaseRepo.addToSnapshot sends.
    const list = () => db.query<{ answer_id: string; tier: number }>(`select answer_id, tier from public.daily_tier_snapshot where date = '${DAY}' order by answer_id`);
    const before = (await list()).rows;
    await db.exec("begin");
    try {
      await db.query(`delete from public.daily_tier_snapshot where date = '${DAY}' and answer_id = $1`, [before[0].answer_id]);
      await db.query(
        `insert into public.daily_tier_snapshot (date, locale, answer_id, question_id, tier, source)
         select '${DAY}', 'bs', id, question_id, case when id = $1 then $2::smallint else 4 end, 'editorial' from public.answers where id = any ($3::uuid[])
         on conflict (date, locale, answer_id) do nothing`,
        [before[0].answer_id, before[0].tier, before.map((r) => r.answer_id)],
      );
      expect((await list()).rows).toEqual(before);
    } finally {
      await db.exec("rollback");
    }
  });

  it("apply_answers stores an answer only for the current position", async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.matches (user_id, date) values ('${U3}', '${DAY}') returning id`,
    );
    const matchId = rows[0].id;
    const answer = (position: number) =>
      JSON.stringify([
        { position, raw_input: "Galba", normalized: "galba", answer_id: A[0], tier: 4, delta: 3, ball_after: 0, goal: "for", timed_out: false, answer_ms: 7400 },
      ]);
    const state = JSON.stringify({ status: "in_progress", current_position: 1, ball_pos: 0, goals_for: 1, goals_against: 0 });
    const apply = (from: number, position: number) =>
      db.query<{ ok: boolean }>(`select public.apply_answers($1, $2::smallint, $3::jsonb, $4::jsonb) as ok`, [
        matchId,
        from,
        answer(position),
        state,
      ]);

    expect((await apply(0, 0)).rows[0].ok).toBe(true);
    // A double submit for position 0 now fails without writing anything.
    expect((await apply(0, 0)).rows[0].ok).toBe(false);

    const match = await db.query<{ current_position: number; goals_for: number; status: string }>(
      `select current_position, goals_for, status from public.matches where id = '${matchId}'`,
    );
    expect(match.rows[0]).toEqual({ current_position: 1, goals_for: 1, status: "in_progress" });
    const answers = await db.query<{ answer_ms: number }>(`select * from public.match_answers where match_id = '${matchId}'`);
    expect(answers.rows).toHaveLength(1);
    expect(answers.rows[0].answer_ms).toBe(7400);
  });

  it("apply_answers finishes a match and stamps finished_at", async () => {
    const { rows } = await db.query<{ id: string }>(
      `select id from public.matches where user_id = '${U3}' and date = '${DAY}'`,
    );
    const many = JSON.stringify(
      Array.from({ length: 7 }, (_, i) => ({
        position: i + 1, raw_input: "", normalized: "", answer_id: null, tier: 0, delta: -2, ball_after: 0, goal: null, timed_out: true,
      })),
    );
    const done = JSON.stringify({ status: "finished", current_position: 8, ball_pos: 0, goals_for: 1, goals_against: 4 });
    const ok = await db.query<{ ok: boolean }>(
      `select public.apply_answers($1, 1::smallint, $2::jsonb, $3::jsonb) as ok`,
      [rows[0].id, many, done],
    );
    expect(ok.rows[0].ok).toBe(true);
    const match = await db.query<{ finished: boolean }>(
      `select finished_at is not null as finished from public.matches where id = '${rows[0].id}'`,
    );
    expect(match.rows[0].finished).toBe(true);
  });

  it("are callable by the server role only", async () => {
    const { rows } = await db.query<{ server: boolean; anon: boolean }>(`
      select has_function_privilege('service_role', 'public.apply_answers(uuid, smallint, jsonb, jsonb)', 'execute') as server,
             has_function_privilege('anon', 'public.prepare_day(date, text, jsonb, text, uuid[], jsonb)', 'execute') as anon`);
    expect(rows[0]).toEqual({ server: true, anon: false });
  });
});

describe("verdicts on unrecognized answers", () => {
  const Q = ["30000000-0000-0000-0000-000000000001", "30000000-0000-0000-0000-000000000002"];
  const A0 = "40000000-0000-0000-0000-000000000001";
  const DAY = "2026-12-05"; // prepared in "game functions": Q[0] at position 0, Q[1] at 1
  const verdict = (args: { q: string; text: string; verdict: string; answer?: string; canonical?: string; tier?: number }) =>
    db.query<{ id: string | null }>(
      `select public.record_verdict($1, $2, $3, $4, $5, $6, $7::smallint, 'admin', null, $8) as id`,
      [args.q, args.text, args.verdict, args.answer ?? null, args.canonical ?? null, args.canonical?.toLowerCase() ?? null, args.tier ?? null, DAY],
    );
  const list = () =>
    db.query<{ question_id: string; normalized: string; sample: string; players: number }>(
      `select question_id, normalized, sample, players from public.unrecognized_answers('2026-12-01')`,
    );

  beforeAll(async () => {
    for (const user of [U1, U4]) {
      await db.exec(`
        with m as (insert into public.matches (user_id, date, status, current_position) values ('${user}', '${DAY}', 'in_progress', 2) returning id)
        insert into public.match_answers (match_id, position, raw_input, normalized, tier, delta, ball_after, timed_out)
        select id, 0, '', '', 0, -2, -2, true from m
        union all select id, 1, 'Jupiter', 'jupiter', 0, -2, 0, false from m;`);
    }
  });

  it("lists each unrecognized text once with the number of players, without timeouts", async () => {
    const { rows } = await list();
    expect(rows.map((r) => [r.question_id, r.normalized, r.sample, Number(r.players)])).toEqual([[Q[1], "jupiter", "Jupiter", 2]]);
  });

  it("a new answer goes into the day's snapshot with its tier and leaves the list", async () => {
    const { rows } = await verdict({ q: Q[1], text: "jupiter", verdict: "new", canonical: "Jupiter", tier: 3 });
    const id = rows[0].id!;
    const snap = await db.query<{ tier: number; source: string }>(
      `select tier, source from public.daily_tier_snapshot where date = '${DAY}' and answer_id = '${id}'`,
    );
    expect(snap.rows).toEqual([{ tier: 3, source: "editorial" }]);
    const alias = await db.query(`select 1 from public.answer_aliases where answer_id = '${id}' and normalized = 'jupiter'`);
    expect(alias.rows).toHaveLength(1);
    expect((await list()).rows).toEqual([]);
  });

  it("changing the verdict to wrong removes the spelling", async () => {
    await verdict({ q: Q[1], text: "jupiter", verdict: "wrong" });
    const alias = await db.query(`select 1 from public.answer_aliases where question_id = '${Q[1]}' and normalized = 'jupiter'`);
    expect(alias.rows).toEqual([]);
    const v = await db.query<{ verdict: string; answer_id: string | null }>(
      `select verdict, answer_id from public.answer_verdicts where question_id = '${Q[1]}' and normalized = 'jupiter'`,
    );
    expect(v.rows[0]).toEqual({ verdict: "wrong", answer_id: null });
  });

  it("an alias must point to an answer of the same question", async () => {
    await expect(verdict({ q: Q[1], text: "galbica", verdict: "alias", answer: A0 })).rejects.toThrow(/does not belong/);
    const { rows } = await verdict({ q: Q[0], text: "galbica", verdict: "alias", answer: A0 });
    expect(rows[0].id).toBe(A0);
  });

  it("are callable by the server role only", async () => {
    const { rows } = await db.query<{ server: boolean; anon: boolean }>(`
      select has_function_privilege('service_role', 'public.unrecognized_answers(date)', 'execute') as server,
             has_function_privilege('anon', 'public.record_verdict(uuid, text, text, uuid, text, text, smallint, text, text, date)', 'execute') as anon`);
    expect(rows[0]).toEqual({ server: true, anon: false });
  });
});

describe("re-scoring after a verdict", () => {
  const Q1 = "30000000-0000-0000-0000-000000000002";
  const DAY = "2026-12-05"; // two matches typed "jupiter" at position 1 (see "verdicts on unrecognized answers")
  const toRescore = () =>
    db.query<{ match_id: string; position: number; answer_id: string | null; tier: number }>(
      `select * from public.answers_to_rescore('2026-12-01')`,
    );
  let jupiter = "";
  let matches: string[] = [];

  beforeAll(async () => {
    jupiter = (await db.query<{ id: string }>(`select id from public.answers where question_id = '${Q1}' and canonical = 'Jupiter'`)).rows[0].id;
    matches = (await db.query<{ id: string }>(`select id from public.matches where date = '${DAY}' and user_id in ('${U1}', '${U4}') order by id`)).rows.map((r) => r.id);
    await db.query(`select public.record_verdict($1, 'jupiter', 'alias', $2, null, null, null, 'ai', 'test', $3)`, [Q1, jupiter, DAY]);
  });

  it("finds the unrecognized answers the verdict now accepts, with the day's tier", async () => {
    const { rows } = await toRescore();
    expect(rows.map((r) => [r.match_id, r.position, r.answer_id, r.tier])).toEqual(matches.map((m) => [m, 1, jupiter, 3]));
  });

  it("writes a replayed match unless the player answered in between", async () => {
    const answers = JSON.stringify([
      { position: 0, answer_id: null, tier: 0, delta: -2, ball_after: -2, goal: null, by_verdict: false },
      { position: 1, answer_id: jupiter, tier: 3, delta: 2, ball_after: 0, goal: null, by_verdict: true },
    ]);
    const match = JSON.stringify({ ball_pos: 0, goals_for: 0, goals_against: 0 });
    const call = (id: string, position: number) =>
      db.query<{ ok: boolean }>(`select public.rescore_match($1, $2::smallint, $3::jsonb, $4::jsonb) as ok`, [id, position, answers, match]);

    expect((await call(matches[0], 3)).rows[0].ok).toBe(false);
    for (const id of matches) expect((await call(id, 2)).rows[0].ok).toBe(true);

    const a = await db.query(`select tier, answer_id, by_verdict from public.match_answers where match_id = '${matches[0]}' and position = 1`);
    expect(a.rows[0]).toEqual({ tier: 3, answer_id: jupiter, by_verdict: true });
    const m = await db.query(`select corrected_at is not null as corrected from public.matches where id = '${matches[0]}'`);
    expect(m.rows[0]).toEqual({ corrected: true });
    expect((await toRescore()).rows).toEqual([]);
  });

  it("a verdict changed to wrong takes the accepted answer back", async () => {
    await db.query(`select public.record_verdict($1, 'jupiter', 'wrong', null, null, null, null, 'admin', null, $2)`, [Q1, DAY]);
    const { rows } = await toRescore();
    expect(rows.map((r) => [r.position, r.answer_id, r.tier])).toEqual([[1, null, 0], [1, null, 0]]);
  });

  it("leaves aggregated days alone", async () => {
    await db.exec(`insert into public.stats_aggregated_days (date, locale) values ('${DAY}', 'bs')`);
    expect((await toRescore()).rows).toEqual([]);
    await db.exec(`delete from public.stats_aggregated_days where date = '${DAY}'`);
  });

  it("are callable by the server role only", async () => {
    const { rows } = await db.query<{ server: boolean; anon: boolean }>(`
      select has_function_privilege('service_role', 'public.answers_to_rescore(date)', 'execute') as server,
             has_function_privilege('anon', 'public.rescore_match(uuid, smallint, jsonb, jsonb)', 'execute') as anon`);
    expect(rows[0]).toEqual({ server: true, anon: false });
  });
});

describe("closing a day", () => {
  const DAY = "2026-12-05";
  const aggregate = async () => (await db.query<{ ok: boolean }>(`select public.aggregate_day('${DAY}', 'bs') as ok`)).rows[0].ok;

  it("waits while a match of the day is open", async () => {
    expect((await db.query(`select * from public.days_to_aggregate('2026-12-06')`)).rows).toContainEqual(expect.objectContaining({ locale: "bs" }));
    expect(await aggregate()).toBe(false);
  });

  it("adds the day's answers to the statistics once", async () => {
    await db.exec(`update public.matches set status = 'finished', finished_at = now() where date = '${DAY}' and status = 'in_progress'`);
    const expected = await db.query<{ recognized: number; given: number }>(`
      select count(*) filter (where a.answer_id is not null)::int as recognized, count(*) filter (where not a.timed_out)::int as given
      from public.match_answers a join public.matches m on m.id = a.match_id where m.date = '${DAY}'`);

    expect(await aggregate()).toBe(true);
    expect(await aggregate()).toBe(false);

    const stats = await db.query<{ n: number }>(`select coalesce(sum(count), 0)::int as n from public.answer_stats`);
    const totals = await db.query<{ n: number }>(`select coalesce(sum(total_answers), 0)::int as n from public.question_totals`);
    expect([stats.rows[0].n, totals.rows[0].n]).toEqual([expected.rows[0].recognized, expected.rows[0].given]);
    expect(expected.rows[0].given).toBeGreaterThan(0);
    const days = await db.query<{ date: string }>(`select date::text from public.days_to_aggregate('2026-12-06')`);
    expect(days.rows.map((r) => r.date)).not.toContain(DAY);
  });

  it("is callable by the server role only", async () => {
    const { rows } = await db.query<{ server: boolean; anon: boolean }>(`
      select has_function_privilege('service_role', 'public.aggregate_day(date, text)', 'execute') as server,
             has_function_privilege('anon', 'public.days_to_aggregate(date)', 'execute') as anon`);
    expect(rows[0]).toEqual({ server: true, anon: false });
  });
});

describe("Put do vrha", () => {
  const Q = "00000000-0000-0000-0000-0000000000aa";
  let n = 0;
  const run = (user: string, wins: number, gf: number, ga: number, ms: number, status = "finished", date = "2027-01-15", attempt = ++n) =>
    db.exec(`insert into public.rush_runs (id, user_id, date, attempt, status, wins, goals_for, goals_against, answers, answer_ms, match)
             values (gen_random_uuid(), '${user}', '${date}', ${attempt}, '${status}', ${wins}, ${gf}, ${ga}, 10, ${ms}, '{}')`);
  const records = async (user: string | null, skip = "{}") =>
    (await db.query<{ pos: number; club_name: string; wins: number }>(`select * from public.rush_records($1, $2)`, [user, skip])).rows.map((r) => [Number(r.pos), r.club_name, r.wins]);

  it("is closed until it is opened", async () => {
    const { rows } = await db.query<{ value: unknown }>(`select value from public.app_config where key = 'rush'`);
    expect(rows[0].value).toEqual({ open: false, runsPerDay: 2, testers: [] });
  });

  it("allows one open run per player and each attempt once", async () => {
    await run(U1, 1, 3, 1, 90_000, "in_progress", "2027-01-15", 1);
    await expect(run(U1, 0, 0, 0, 0, "in_progress", "2027-01-15", 2)).rejects.toThrow(/rush_runs_open_idx/);
    await expect(run(U1, 0, 0, 0, 0, "finished", "2027-01-15", 1)).rejects.toThrow(/duplicate key/);
    await db.exec(`delete from public.rush_runs`);
  });

  it("ranks the best run of each player: wins, goal difference, goals, speed", async () => {
    n = 0;
    await run(U1, 5, 12, 4, 90_000);
    await run(U1, 3, 20, 1, 10_000);
    await run(U2, 5, 12, 4, 80_000);
    await run(U3, 7, 9, 5, 90_000, "in_progress");
    await run(U4, 0, 0, 2, 90_000);
    expect(await records(null)).toEqual([[1, "FK Lastavica", 7]]);
    expect(await records(U1)).toEqual([[1, "FK Lastavica", 7], [3, "FK Zmajevi", 5]]);
    expect(await records(U2)).toEqual([[1, "FK Lastavica", 7], [2, "NK Vjetrenjača", 5]]);
  });

  it("shows the record holder once, players without a win only the record, and leaves out skipped ones", async () => {
    expect(await records(U3)).toHaveLength(1);
    expect(await records(U4)).toEqual([[1, "FK Lastavica", 7]]);
    expect(await records(null, `{${U3}}`)).toEqual([[1, "NK Vjetrenjača", 5]]);
  });

  it("counts an unknown answer once per text", async () => {
    await db.exec(`insert into public.questions (id, category_id, prompt, short_label, status)
                   select '${Q}', min(id), 'Navedi nešto za zid', 'Zid', 'draft' from public.categories`);
    await db.exec(`select public.rush_miss('${Q}', 'cigla', 'Cigla'); select public.rush_miss('${Q}', 'cigla', 'cigla')`);
    const { rows } = await db.query(`select raw_input, count, reviewed from public.rush_misses`);
    expect(rows).toEqual([{ raw_input: "Cigla", count: 2, reviewed: false }]);
  });

  it("is callable by the server role only", async () => {
    const { rows } = await db.query<{ server: boolean; anon: boolean; authed: boolean }>(`
      select has_function_privilege('service_role', 'public.rush_records(uuid, uuid[])', 'execute') as server,
             has_function_privilege('anon', 'public.rush_records(uuid, uuid[])', 'execute') as anon,
             has_function_privilege('authenticated', 'public.rush_miss(uuid, text, text)', 'execute') as authed`);
    expect(rows[0]).toEqual({ server: true, anon: false, authed: false });
  });
});

describe("El Clasico", () => {
  const add = (code: string, host: string, guest: string | null) =>
    db.exec(`insert into public.duels (code, host, guest, state) values ('${code}', '${host}', ${guest ? `'${guest}'` : "null"}, '{"used": ["x"]}')`);

  it("is closed until it is opened", async () => {
    const { rows } = await db.query<{ value: unknown }>(`select value from public.app_config where key = 'duel'`);
    expect(rows[0].value).toEqual({ open: false });
  });

  it("keeps each code once, valid, and never lets a player play alone", async () => {
    await add("ABCDE", U1, U2);
    await expect(add("ABCDE", U3, null)).rejects.toThrow(/duplicate key/);
    await expect(add("abc", U3, null)).rejects.toThrow(/duels_code_check/);
    await expect(add("FGHJK", U3, U3)).rejects.toThrow(/check/);
  });

  it("is closed to the browser", async () => {
    const { rows } = await db.query(`select has_table_privilege('service_role', 'public.duels', 'update') as server,
      has_table_privilege('anon', 'public.duels', 'select') as anon, has_table_privilege('authenticated', 'public.duels', 'select') as authed`);
    expect(rows[0]).toEqual({ server: true, anon: false, authed: false });
  });
});
