/** The move to a new database, with the real scripts, on two made-up databases (PGlite). */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LEFT_BEHIND, checkNotFinished, checkStructure, compare, moveAccounts, moveTables, type Account, type Row, type Target } from "./move";
import { APP_URL, scripts } from "./newDatabaseSql";
import { TABLES } from "./tables";

const read = (path: string) => readFileSync(join(process.cwd(), "supabase", path), "utf8");
const MIGRATIONS = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql")).sort();
const SQL = scripts(read, MIGRATIONS, "tajna-123");
const player = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;

/** Stand-ins for what Supabase brings along: accounts, scheduled jobs, web calls and the vault. */
async function empty(): Promise<PGlite> {
  const db = new PGlite({ extensions: { citext } });
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users (id uuid primary key, email text unique, raw_user_meta_data jsonb, raw_app_meta_data jsonb);
    create schema cron; create table cron.job (jobid serial, jobname text, schedule text, command text, active boolean default true);
    create function cron.schedule(a text, b text, c text) returns int language sql as $$ insert into cron.job (jobname, schedule, command) values (a, b, c) returning jobid $$;
    create function cron.unschedule(j int) returns boolean language sql as $$ delete from cron.job where jobid = j returning true $$;
    create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
    create function vault.create_secret(v text, n text) returns void language sql as $$ insert into vault.decrypted_secrets values (n, v) $$;
    create schema net; create function net.http_post(url text, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ select 1::bigint $$;
  `);
  return db;
}

/** As the server's key does it: with that role's rights, one JSON batch at a time. */
function api(db: PGlite): Target {
  const asServer = async <T>(run: () => Promise<T>) => {
    await db.exec("set role service_role");
    try {
      return await run();
    } finally {
      await db.exec("reset role");
    }
  };
  return {
    async columns() {
      const { rows } = await db.query<{ t: string; c: string }>("select table_name t, string_agg(column_name, ',') c from information_schema.columns where table_schema = 'public' group by 1");
      return Object.fromEntries(rows.map((r) => [r.t, r.c.split(",")]));
    },
    read: (table) => asServer(async () => (await db.query<{ r: Row }>(`select to_jsonb(t) as r from public.${table} t`)).rows.map((x) => x.r)),
    async accounts() {
      const { rows } = await db.query<{ id: string; email: string; u: Record<string, unknown>; a: { role?: string } | null }>("select id, email, raw_user_meta_data u, raw_app_meta_data a from auth.users");
      return rows.map((r) => ({ id: r.id, email: r.email, user_metadata: r.u, role: r.a?.role ?? null }));
    },
    async upsert(table, key, rows) {
      if (!rows.length) return;
      const columns = Object.keys(rows[0]);
      const set = columns.filter((c) => !key.includes(c)).map((c) => `${c} = excluded.${c}`);
      await asServer(() =>
        db.query(`insert into public.${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::public.${table}, $1) on conflict (${key}) do ${set.length ? `update set ${set}` : "nothing"}`, [JSON.stringify(rows)]),
      );
    },
    async remove(table, key, rows) {
      for (const row of rows) await asServer(() => db.query(`delete from public.${table} where ${key.map((k, i) => `${k}::text = $${i + 1}`).join(" and ")}`, key.map((k) => String(row[k]))));
    },
    async createAccount(a: Account) {
      await db.query("insert into auth.users values ($1, $2, $3, $4)", [a.id, a.email, JSON.stringify(a.user_metadata), JSON.stringify(a.role ? { role: a.role } : {})]);
    },
  };
}

let old: PGlite;
let fresh: PGlite;
const value = async (db: PGlite, sql: string) => Object.values((await db.query<Record<string, unknown>>(sql)).rows[0])[0];

beforeAll(async () => {
  [old, fresh] = await Promise.all([empty(), empty()]);
  for (const m of MIGRATIONS) await old.exec(read(`migrations/${m}`));
  await old.exec(read("schedule.sql").replace(/^create extension.*$/gm, ""));
  await old.exec(`
    insert into auth.users values ('${player(1)}', 'a@x.test', '{"name":"A"}', '{"role":"admin"}'), ('${player(2)}', 'B@x.test', '{}', '{}'), ('${player(3)}', 'c@x.test', '{}', null);
    insert into public.clubs (user_id, name, display_name, crest_id, crest_color) values
      ('${player(1)}', 'FK Prvi', 'Prvi', 101, 0), ('${player(2)}', 'FK TEST', 'Drugi', null, 1), ('${player(3)}', 'FK Klotivac', 'Treći', 102, 2);
    insert into public.crests (id, file_path) overriding system value values (400, 'crests/400.webp');
    delete from public.categories where id = 3;
    insert into public.categories (id, slug, name) overriding system value values (77, 'nova', 'Nova');
    update public.app_config set value = '{"open": false, "runsPerDay": 2, "testers": ["${player(1)}"]}' where key = 'rush';
    insert into public.questions (id, category_id, prompt, short_label, status, last_used_on) values
      ('${player(8)}', 77, 'Navedi nešto', 'Nešto', 'approved', '2026-12-15'), ('${player(9)}', 1, 'Navedi "drugo"', 'Drugo', 'draft', null);
    insert into public.answers (question_id, canonical, editorial_tier) select '${player(8)}', 'Odgovor ' || i, 1 + i % 4 from generate_series(1, 50) i;
    insert into public.answer_aliases (answer_id, question_id, normalized) select id, question_id, lower(canonical) from public.answers;
    delete from public.answer_aliases where id in (2, 5);
    insert into public.answer_verdicts (question_id, normalized, verdict, decided_by) values ('${player(8)}', 'bla', 'wrong', 'ai');
    insert into public.daily_sets (date, opponent_name, opponent_crest_id, opponent_color, source, published, prepared_at) values ('2026-12-30', 'FK Ponoć', 101, 5, 'auto', true, now());
    insert into public.daily_set_questions values ('2026-12-30', 'bs', 0, '${player(8)}');
    insert into public.daily_tier_snapshot select '2026-12-30', 'bs', id, question_id, 1, 'editorial' from public.answers;
    insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://fcm.googleapis.com/x', '${player(1)}', 'p', 'a');
    insert into public.rush_misses (question_id, normalized, raw_input) values ('${player(8)}', 'nema', 'Nema');
    insert into public.rush_runs (id, user_id, date, attempt, match) values (gen_random_uuid(), '${player(1)}', '2026-12-30', 1, '{}');
    insert into public.duels (code, host, state) values ('AB123', '${player(1)}', '{}');
    insert into public.matches (user_id, date, status, finished_at) values ('${player(1)}', '2026-12-30', 'finished', now());
  `);
}, 60_000);
afterAll(() => Promise.all([old.close(), fresh.close()]));

const withoutExtensions = (sql: string) => sql.replace(/^create extension if not exists pg_.*$/gm, "");

// The steps of docs/PRELAZAK.md in their order: each one builds on the one before.
describe("the move to a new database", () => {
  it("refuses to build in a database that already has something in it", async () => {
    const other = await empty();
    await other.exec("create table public.tudja (id int); insert into public.tudja values (1)");
    await expect(other.exec(SQL["1-NOVA-struktura.sql"])).rejects.toThrow(/STANI/);
    expect(await value(other, "select count(*) from pg_tables where schemaname = 'public'")).toBe(1);
    for (const name of ["2-STARA-zaustavi-poslove.sql", "3-NOVA-zavrsi.sql", "4-NOVA-poslovi.sql"]) await expect(other.exec(withoutExtensions(SQL[name]))).rejects.toThrow(/STANI/);
    await expect(checkStructure(api(old), api(other))).rejects.toThrow(/STANI/);
    await other.close();
  });

  it("builds the structure in one go, open to the server only", async () => {
    const result = await fresh.exec(SQL["1-NOVA-struktura.sql"]);
    expect(result.at(-1)!.rows).toEqual([{ gotovo: "Baza DnevniDerbi je spremna za podatke", tabela: Object.keys(TABLES).length }]);
    await checkStructure(api(old), api(fresh));
    const rights = (role: string, mode: string) => value(fresh, `select count(*) filter (where has_table_privilege('${role}', oid, '${mode}')) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`);
    for (const mode of ["select", "insert", "update", "delete"]) expect(await rights("service_role", mode)).toBe(Object.keys(TABLES).length);
    expect([await rights("anon", "select"), await rights("authenticated", "select")]).toEqual([0, 0]);
    expect(await value(fresh, "select count(*) from pg_tables where schemaname = 'public' and not rowsecurity")).toBe(0);
  });

  it("does not finish before the data is there, and does not take one database for the other", async () => {
    await expect(fresh.exec(SQL["3-NOVA-zavrsi.sql"])).rejects.toThrow(/nisu preneseni/);
    await expect(fresh.exec(SQL["2-STARA-zaustavi-poslove.sql"])).rejects.toThrow(/STANI/);
    await expect(old.exec(SQL["3-NOVA-zavrsi.sql"])).rejects.toThrow(/STANI/);
    await expect(old.exec(withoutExtensions(SQL["4-NOVA-poslovi.sql"]))).rejects.toThrow(/STANI/);
  });

  it("stops the jobs of the old database", async () => {
    expect(await value(old, "select count(*) from cron.job")).toBe(2);
    expect((await old.exec(SQL["2-STARA-zaustavi-poslove.sql"])).at(-1)!.rows).toEqual([{ poslova_ostalo: 0 }]);
  });

  it("names a player who signed in to the new database too early", async () => {
    await fresh.exec(`insert into auth.users values ('${player(7)}', 'b@x.test', '{}', '{}')`);
    await expect(moveAccounts(api(old), api(fresh))).rejects.toThrow(player(7));
    await fresh.exec(`delete from auth.users where id = '${player(7)}'`);
  });

  it("does not take a key without rights for an empty game", async () => {
    const blind: Target = { ...api(old), read: async () => [] };
    await expect(moveTables(blind, api(fresh))).rejects.toThrow(/STANI/);
    await expect(compare(blind, api(fresh))).rejects.toThrow(/STANI/);
  });

  it("moves accounts and everything but test results, and leaves the old database as it was", async () => {
    const before = await Promise.all(Object.keys(TABLES).map((t) => api(old).read(t)));
    expect(await moveAccounts(api(old), api(fresh))).toEqual({ total: 3, created: 3 });
    await moveTables(api(old), api(fresh));
    expect((await compare(api(old), api(fresh))).problems).toEqual([]);
    for (const t of LEFT_BEHIND) expect(await value(fresh, `select count(*) from public.${t}`)).toBe(0);
    expect(await value(fresh, "select count(*) from public.answer_aliases")).toBe(48);
    expect(await value(fresh, "select name from public.categories where id = 77")).toBe("Nova");
    expect(await Promise.all(Object.keys(TABLES).map((t) => api(old).read(t)))).toEqual(before);
  });

  it("run again sends only what has changed", async () => {
    await old.exec(`
      update public.questions set status = 'draft' where id = '${player(8)}';
      insert into auth.users values ('${player(4)}', 'd@x.test', '{}', '{}');
      insert into public.clubs (user_id, name, display_name, crest_color) values ('${player(4)}', 'FK Kasni', 'Kasni', 1);
      delete from public.answer_aliases where id = 10;
      insert into public.answer_aliases (answer_id, question_id, normalized) select id, question_id, 'odgovor 10' from public.answers where canonical = 'Odgovor 11';
    `);
    expect((await compare(api(old), api(fresh))).problems).toHaveLength(4);
    expect(await moveAccounts(api(old), api(fresh))).toEqual({ total: 4, created: 1 });
    const report = await moveTables(api(old), api(fresh));
    expect(report.filter((r) => r.sent || r.dropped).map((r) => [r.table, r.sent, r.dropped])).toEqual([["questions", 1, 0], ["answer_aliases", 1, 1], ["clubs", 1, 0]]);
    expect((await compare(api(old), api(fresh))).problems).toEqual([]);
  });

  it("finishes: numbering goes on, the competition is on and the check shows it", async () => {
    await checkNotFinished(api(fresh));
    const rows = (await fresh.exec(SQL["3-NOVA-zavrsi.sql"])).at(-1)!.rows as Array<{ stavka: string; stanje: string; u_redu: string }>;
    expect(rows.find((r) => r.stavka === "Takmičenje")!.u_redu).toBe("DA");
    expect(rows.find((r) => r.stavka === "Ne takmiče se")!.stanje).toBe("FK Klotivac, FK Prvi, FK TEST");
    expect(rows.find((r) => r.stavka.startsWith("Probne utakmice"))!.stanje).toBe("0");
    await fresh.exec(`insert into public.answer_aliases (answer_id, question_id, normalized) select id, question_id, 'sasvim novo' from public.answers limit 1`);
    expect(await value(fresh, "select max(id) - (select max(id) from public.answer_aliases where normalized <> 'sasvim novo') from public.answer_aliases")).toBe(1);
  });

  it("refuses another move afterwards: it would delete what is new", async () => {
    await expect(checkNotFinished(api(fresh))).rejects.toThrow(/STANI/);
  });

  it("schedules the jobs at the new address", async () => {
    await fresh.exec(withoutExtensions(SQL["4-NOVA-poslovi.sql"]));
    expect((await fresh.query("select jobname from cron.job order by 1")).rows).toEqual([{ jobname: "dnevni-posao" }, { jobname: "podsjetnik" }]);
    expect((await fresh.query("select * from vault.decrypted_secrets order by name")).rows).toEqual([
      { name: "app_url", decrypted_secret: APP_URL },
      { name: "cron_secret", decrypted_secret: "tajna-123" },
    ]);
  });
});
