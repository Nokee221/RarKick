/**
 * `npm run kopija`: a full copy of the game's tables to this computer, one JSON file per table.
 * It only reads. The folder holds players' names and push addresses: it stays outside the repo.
 * Accounts (emails) live in Supabase Auth and are not copied; nothing here deletes them.
 *
 *   npm run kopija                        → D:/fq-assets/backups/kopija-<time>
 *   npm run kopija -- --samo matches,duels   only these tables
 *   npm run kopija -- --u <folder>           another place
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { BIG, TABLES, pieces, type Piece } from "../src/db/tables";

const PAGE = 1000;
/** Few at a time: the game runs on the same database. */
const AT_ONCE = 5;

const arg = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Nema adrese ili ključa baze u .env.local.");
const db = createClient(url, key, { auth: { persistSession: false } });

const only = arg("--samo")?.split(",");
const unknown = only?.filter((t) => !(t in TABLES));
if (unknown?.length) throw new Error(`Nepoznate tabele: ${unknown.join(", ")}`);
const names = only ?? Object.keys(TABLES);

async function read<T>(what: string, ask: () => PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await ask();
    if (!error) return data;
    if (attempt === 4) throw new Error(`${what}: ${error.message}`);
    await new Promise((r) => setTimeout(r, attempt * 1000));
  }
}

async function count(table: string): Promise<number> {
  for (let attempt = 1; ; attempt++) {
    const { count: n, error } = await db.from(table).select("*", { count: "exact", head: true });
    if (n !== null && !error) return n;
    if (attempt === 4) throw new Error(`${table}: ne mogu prebrojati redove`);
    await new Promise((r) => setTimeout(r, attempt * 1000));
  }
}

type Row = Record<string, unknown>;

async function readPiece(table: string, piece: Piece): Promise<Row[]> {
  const rows: Row[] = [];
  const order = TABLES[table];
  let after = piece.after;
  for (let from = 0; ; from += PAGE) {
    const page = await read(table, () => {
      let q = db.from(table).select("*");
      for (const column of order) q = q.order(column);
      if (!BIG.includes(table)) return q.range(from, from + PAGE - 1);
      // Big tables go on from the last row: skipping half a million rows would be slow.
      if (after !== null) q = q.gt(order[0], after);
      if (piece.upTo !== null) q = q.lte(order[0], piece.upTo);
      return q.limit(PAGE);
    });
    const got = (page ?? []) as Row[];
    rows.push(...got);
    if (got.length < PAGE) return rows;
    after = got.at(-1)![order[0]] as string | number;
  }
}

const started = Date.now();
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const dir = resolve(arg("--u") ?? "D:/fq-assets/backups", `kopija-${stamp}`);
mkdirSync(dir, { recursive: true });

const before = Object.fromEntries(await Promise.all(names.map(async (t) => [t, await count(t)] as const)));
const lastAlias = names.includes("answer_aliases") ? ((await read("answer_aliases", () => db.from("answer_aliases").select("id").order("id", { ascending: false }).limit(1)))?.[0]?.id ?? 0) : 0;

const jobs = names.flatMap((table) => pieces(table, lastAlias).map((piece, i) => ({ table, piece, i })));
const parts: Record<string, Row[][]> = Object.fromEntries(names.map((t) => [t, []]));
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) parts[job.table][job.i] = await readPiece(job.table, job.piece);
  }),
);

const manifest: Record<string, { rows: number; sha256: string }> = {};
const problems: string[] = [];
for (const table of names) {
  const rows = parts[table].flat();
  const text = JSON.stringify(rows);
  const file = join(dir, `${table}.json`);
  writeFileSync(file, text);
  const sha256 = createHash("sha256").update(text).digest("hex");
  if (createHash("sha256").update(readFileSync(file)).digest("hex") !== sha256) problems.push(`${table}: fajl nije dobro zapisan`);
  const keys = new Set(rows.map((r) => TABLES[table].map((c) => String(r[c])).join("|")));
  if (keys.size !== rows.length) problems.push(`${table}: neki redovi su pročitani dvaput`);
  const now = await count(table);
  if (rows.length !== before[table] || rows.length !== now) problems.push(`${table}: pročitano ${rows.length}, a u bazi ${before[table]} prije i ${now} poslije`);
  manifest[table] = { rows: rows.length, sha256 };
  console.log(`${table.padEnd(24)}${String(rows.length).padStart(8)}`);
}
writeFileSync(join(dir, "sadrzaj.json"), JSON.stringify({ at: new Date().toISOString(), full: !only, ok: problems.length === 0, tables: manifest }, null, 2));

console.log(`\n${dir}\n${Math.round((Date.now() - started) / 1000)} s`);
if (problems.length) {
  console.error(`\n✖ Kopija NIJE potpuna:\n  ${problems.join("\n  ")}\n  Neko je možda upravo pisao u bazu. Pokreni ponovo.`);
  process.exit(1);
}
console.log("✔ Kopija je potpuna: broj redova se slaže s bazom u svakoj tabeli.");
