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
import { TABLES } from "../src/db/tables";
import { connect, count, readTable } from "./lib/supabaseTables";

const arg = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Nema adrese ili ključa baze u .env.local.");
const db = connect(url, key);

const only = arg("--samo")?.split(",");
const unknown = only?.filter((t) => !(t in TABLES));
if (unknown?.length) throw new Error(`Nepoznate tabele: ${unknown.join(", ")}`);
const names = only ?? Object.keys(TABLES);

const started = Date.now();
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const dir = resolve(arg("--u") ?? "D:/fq-assets/backups", `kopija-${stamp}`);
mkdirSync(dir, { recursive: true });

const before = Object.fromEntries(await Promise.all(names.map(async (t) => [t, await count(db, t)] as const)));

const manifest: Record<string, { rows: number; sha256: string }> = {};
const problems: string[] = [];
for (const table of names) {
  const rows = await readTable(db, table);
  const text = JSON.stringify(rows);
  const file = join(dir, `${table}.json`);
  writeFileSync(file, text);
  const sha256 = createHash("sha256").update(text).digest("hex");
  if (createHash("sha256").update(readFileSync(file)).digest("hex") !== sha256) problems.push(`${table}: fajl nije dobro zapisan`);
  const keys = new Set(rows.map((r) => TABLES[table].map((c) => String(r[c])).join("|")));
  if (keys.size !== rows.length) problems.push(`${table}: neki redovi su pročitani dvaput`);
  const now = await count(db, table);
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
