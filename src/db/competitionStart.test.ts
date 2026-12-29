/** The scripts run by hand before the prize competition, on a made-up database (PGlite). */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite, type Results } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BIG, TABLES, pieces } from "./tables";

const read = (...path: string[]) => readFileSync(join(process.cwd(), "supabase", ...path), "utf8");
const MIGRATIONS = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql")).sort().map((f) => read("migrations", f));

const player = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const DATES = ["2026-12-15", "2026-12-30", "2027-01-01", "2027-01-02"];

/** Filled once; every test gets its own copy. */
let filled: PGlite;
let db: PGlite;

/** The script as it is, only with "today" of our choice. */
const wipe = (now = "2026-12-31 12:00+01") => {
  const text = read("brisanje-probnih.sql");
  expect(text).toContain("now() at time zone");
  return db.exec(text.replace("now() at time zone", `timestamptz '${now}' at time zone`));
};
const last = (results: Results[]) => results.at(-1)!.rows as Array<Record<string, unknown>>;
const count = async (table: string, where = "true") => Number((await db.query<{ n: string }>(`select count(*) as n from ${table} where ${where}`)).rows[0].n);
const dump = async (table: string) => (await db.query(`select t::text as r from ${table} t order by 1`)).rows;
const check = async () => Object.fromEntries((last(await db.exec(read("provjera-prije-takmicenja.sql"))) as Array<{ stavka: string; stanje: string; u_redu: string }>).map((r) => [r.stavka, [r.stanje, r.u_redu]]));
const competition = (clubs: string) => {
  const text = read("takmicenje.sql");
  expect(text).toMatch(/array\[[^\]]*\]/);
  return db.exec(text.replace(/array\[[^\]]*\]/, `array[${clubs}]`));
};

beforeAll(async () => {
  db = filled = new PGlite({ extensions: { citext } });
  await db.exec(`
    create schema auth; create table auth.users (id uuid primary key, raw_app_meta_data jsonb);
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
  `);
  for (const sql of MIGRATIONS) await db.exec(sql);
  await db.exec(`
    insert into auth.users values ('${player(1)}', '{"role":"admin"}'), ('${player(2)}', '{}'), ('${player(3)}', null);
    insert into public.clubs (user_id, name, display_name, crest_color) values
      ('${player(1)}', 'FK Prvi', 'Prvi', 0), ('${player(2)}', 'FK TEST', 'Drugi', 1), ('${player(3)}', 'FK Treći', 'Treći', 2);
    insert into public.questions (id, category_id, prompt, short_label, status, last_used_on)
      select '${player(9)}', min(id), 'Navedi nešto', 'Nešto', 'approved', '2026-12-15' from public.categories;
  `);
  for (const date of DATES) {
    await db.exec(`
      insert into public.daily_sets (date, opponent_name, opponent_color, source, published, prepared_at) values ('${date}', 'FK Ponoć', 5, 'auto', true, now());
      insert into public.daily_set_questions values ('${date}', 'bs', 0, '${player(9)}');
      insert into public.rush_runs (id, user_id, date, attempt, status, match) values (gen_random_uuid(), '${player(1)}', '${date}', 1, 'finished', '{"a":1}');
      insert into public.duels (code, host, guest, state, created_at) values ('AB${date.slice(5).replace("-", "").slice(1)}', '${player(1)}', '${player(3)}', '{}', '${date} 10:00+01');
    `);
    for (const n of [1, 2, 3])
      await db.exec(`
        with m as (insert into public.matches (user_id, date, status, current_position, goals_for, finished_at) values ('${player(n)}', '${date}', 'finished', 8, ${n}, now()) returning id)
        insert into public.match_answers (match_id, position, raw_input, normalized, tier, delta, ball_after) select id, 0, 'Bla', 'bla', 0, -2, -2 from m;
      `);
  }
}, 60_000);

beforeEach(async () => {
  db = (await filled.clone()) as PGlite;
});
afterEach(() => db.close());

describe("brisanje-probnih.sql", () => {
  it("refuses to run while the last test match is still played", async () => {
    await expect(wipe("2026-12-30 23:59+01")).rejects.toThrow(/Prerano/);
    await db.exec("rollback");
    expect(await count("public.matches")).toBe(12);
  });

  it("refuses while a test match is open", async () => {
    await db.exec(`update public.matches set status = 'in_progress', finished_at = null where date = '2026-12-30' and user_id = '${player(2)}'`);
    await expect(wipe()).rejects.toThrow(/otvorena/);
    await db.exec("rollback");
    expect(await count("public.matches")).toBe(12);
  });

  it("deletes only test results and keeps everything else as it was", async () => {
    const touched = ["matches", "match_answers", "rush_runs", "duels"];
    const others = Object.keys(TABLES).filter((t) => !touched.includes(t));
    const before = await Promise.all(others.map((t) => dump(`public.${t}`)));
    const january = await dump("(select * from public.matches where date = '2027-01-02')");

    expect(last(await wipe())).toEqual([
      { sta: "Dnevne utakmice", u_kopiji: 9, ostalo: 0 },
      { sta: "Njihovi odgovori", u_kopiji: 9, ostalo: 0 },
      { sta: "Put do vrha", u_kopiji: 3, ostalo: 0 },
      { sta: "1 na 1", u_kopiji: 3, ostalo: 0 },
    ]);
    expect(await dump("public.matches")).toEqual(january);
    expect([await count("public.match_answers"), await count("public.rush_runs"), await count("public.duels")]).toEqual([3, 1, 1]);
    expect(await Promise.all(others.map((t) => dump(`public.${t}`)))).toEqual(before);
  });

  it("can be run again, also after the start, without touching the competition", async () => {
    await wipe();
    expect(last(await wipe("2027-01-05 12:00+01"))[0]).toEqual({ sta: "Dnevne utakmice", u_kopiji: 9, ostalo: 0 });
    expect(await count("public.matches", "date = '2027-01-02'")).toBe(3);
  });

  it("is undone completely by vrati-probne.sql, also after a second round", async () => {
    const tables = ["matches", "match_answers", "rush_runs", "duels"];
    const before = await Promise.all(tables.map((t) => dump(`public.${t}`)));
    for (let round = 0; round < 2; round++) {
      await wipe();
      await db.exec(read("vrati-probne.sql"));
      expect(await Promise.all(tables.map((t) => dump(`public.${t}`)))).toEqual(before);
    }
  });

  it("brings back the rest when a player has deleted the account", async () => {
    await wipe();
    await db.exec(`delete from auth.users where id = '${player(3)}'`);
    await db.exec(read("vrati-probne.sql"));
    expect(await count("public.matches", "date < '2027-01-02'")).toBe(6);
    expect(await count("public.duels", "created_at < '2027-01-02'")).toBe(0);
  });

  it("keeps the put-aside rows away from browsers", async () => {
    await wipe();
    for (const role of ["anon", "authenticated"]) expect((await db.query<{ ok: boolean }>(`select has_schema_privilege('${role}', 'kopija', 'usage') as ok`)).rows[0].ok).toBe(false);
  });
});

describe("takmicenje.sql", () => {
  it("does not start while a club in the list does not exist", async () => {
    await expect(db.exec(read("takmicenje.sql"))).rejects.toThrow(/Nema kluba s nazivom/);
    expect(await count("public.app_config", "key = 'competition'")).toBe(0);
  });

  it("leaves out admins and the listed clubs, whatever the letter case, and can be run again", async () => {
    for (let i = 0; i < 2; i++) {
      const [row] = last(await competition("'fk test'"));
      expect(row).toMatchObject({ naziv: "Januar", od: "2027-01-02", do: "2027-01-31" });
      expect(String(row.ne_takmice_se).split(", ").sort()).toEqual(["FK Prvi", "FK TEST"]);
    }
    const { rows } = await db.query<{ value: { excluded: string[] } }>("select value from public.app_config where key = 'competition'");
    expect(rows[0].value.excluded.sort()).toEqual([player(1), player(2)]);
  });
});

describe("provjera-prije-takmicenja.sql", () => {
  it("shows what is left before and that all is done after", async () => {
    await db.exec("delete from public.matches where date = '2027-01-01'; delete from public.daily_sets where date = '2027-01-01'");
    const before = await check();
    expect(before["Probne utakmice (do 1.1.)"]).toEqual(["6", "NE"]);
    expect(before["Takmičenje"]).toEqual(["nije uključeno", "NE"]);
    expect(before["Odgovori koje VAR još nije pogledao"]).toEqual(["1", "NE"]);

    await wipe();
    await db.exec("delete from public.match_answers"); // January's unknown answers are not part of this check
    await competition("'FK TEST'");
    const after = await check();
    expect(after["Takmičenje"]).toEqual(["Januar, 2027-01-02 do 2027-01-31", "DA"]);
    expect(after["Ne takmiče se"][0]).toBe("FK Prvi, FK TEST");
    expect(after["Novi modovi za sve igrače"]).toEqual(["zatvoreni", "DA"]);
    expect(Object.entries(after).filter(([, [, ok]]) => ok === "NE").map(([name]) => name)).toEqual(["Neiskorištena pitanja (treba 240)"]);
  });
});

describe("the backup", () => {
  it("covers every table, in the order of its primary key", async () => {
    const { rows } = await db.query<{ t: string; k: string }>(`
      select c.relname as t, string_agg(a.attname, ',' order by array_position(i.indkey::int2[], a.attnum)) as k
      from pg_index i join pg_class c on c.oid = i.indrelid join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attnum = any (i.indkey)
      where i.indisprimary and n.nspname = 'public' group by c.relname`);
    expect(Object.fromEntries(rows.map((r) => [r.t, r.k.split(",")]))).toEqual(TABLES);
    expect(await count("pg_tables", "schemaname = 'public'")).toBe(rows.length);
  });

  it("splits the big tables without a gap", () => {
    for (const table of BIG) {
      const all = pieces(table, 1000);
      expect([all[0].after, all.at(-1)!.upTo]).toEqual([null, null]);
      for (let i = 1; i < all.length; i++) expect(all[i].after).toBe(all[i - 1].upTo);
    }
  });
});
