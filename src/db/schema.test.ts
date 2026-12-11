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
