/**
 * `npm run nova -- <korak>`: the move to the new database DnevniDerbi, step by step in docs/PRELAZAK.md.
 * The old database (.env.local) is only read. The new one is in .env.nova.
 *
 *   sql       writes the scripts for the SQL Editor to D:/fq-assets/deploy/nova-baza
 *   prenesi   makes the new database the same as the old one, without test results
 *   provjeri  reads both and names the differences
 *   igra      the game on this computer (http://localhost:3000) on the new database
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { checkNotFinished, checkStructure, compare, moveAccounts, moveTables } from "../src/db/move";
import { scripts } from "../src/db/newDatabaseSql";
import { database, target } from "./lib/supabaseTables";

const NEW_ENV = process.env.NOVA_ENV ?? ".env.nova";
const KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"];
const seconds = (from: number) => `${Math.round((Date.now() - from) / 1000)} s`;

function newEnv(): Record<string, string> {
  if (!existsSync(NEW_ENV)) throw new Error(`Nema fajla ${NEW_ENV}. Pokreni prvo: npm run nova -- sql`);
  const env = parseEnv(readFileSync(NEW_ENV, "utf8")) as Record<string, string>;
  const empty = KEYS.filter((k) => !env[k]?.trim());
  if (empty.length) throw new Error(`U ${NEW_ENV} nije upisano: ${empty.join(", ")}`);
  if (env.NEXT_PUBLIC_SUPABASE_URL.trim() === process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) throw new Error("STANI: u .env.nova je adresa stare baze.");
  return Object.fromEntries(KEYS.map((k) => [k, env[k].trim()]));
}

function both() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) throw new Error("U .env.local nema adrese ili ključa stare baze.");
  const env = newEnv();
  return { source: database(url, key), to: target(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY) };
}

const steps: Record<string, () => Promise<void> | void> = {
  sql() {
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret) throw new Error("U .env.local nema CRON_SECRET.");
    const dir = process.env.NOVA_DIR ?? "D:/fq-assets/deploy/nova-baza";
    const read = (path: string) => readFileSync(join("supabase", path), "utf8");
    const migrations = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    mkdirSync(dir, { recursive: true });
    for (const [name, text] of Object.entries(scripts(read, migrations, secret))) writeFileSync(join(dir, name), text);
    if (!existsSync(NEW_ENV)) writeFileSync(NEW_ENV, `# Nova baza DnevniDerbi: Project Settings → API Keys. Ovaj fajl ostaje na računaru.\n${KEYS.map((k) => `${k}=`).join("\n")}\n`);
    console.log(`Skripte su u ${dir}\nKljučevi nove baze idu u ${NEW_ENV}`);
  },

  async prenesi() {
    const { source, to } = both();
    const started = Date.now();
    await checkStructure(source, to);
    await checkNotFinished(to);
    const accounts = await moveAccounts(source, to);
    console.log(`nalozi: ${accounts.total}, novih ${accounts.created}\n`);
    console.log("Čitam obje baze…");
    await moveTables(source, to, (r) => console.log(`${r.table.padEnd(24)}${String(r.rows).padStart(8)}   poslano ${r.sent}${r.dropped ? `, obrisano ${r.dropped}` : ""}`));
    console.log(`\n${seconds(started)}. Upoređujem…`);
    await steps.provjeri();
  },

  async provjeri() {
    const { source, to } = both();
    await checkStructure(source, to);
    const { problems, rows } = await compare(source, to);
    if (problems.length) {
      console.error(`\n✖ Baze NISU iste:\n  ${problems.join("\n  ")}`);
      process.exitCode = 1;
    } else console.log(`\n✔ Baze su iste: ${rows} redova i svi nalozi.`);
  },

  igra() {
    // Real environment variables win over .env.local.
    const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3000"], { env: { ...process.env, ...newEnv() }, stdio: "inherit" });
    next.on("exit", (code) => process.exit(code ?? 0));
  },
};

const step = steps[process.argv[2] ?? ""];
if (!step) {
  console.error(`Koraci: ${Object.keys(steps).join(", ")}`);
  process.exit(1);
}
try {
  await step();
} catch (e) {
  console.error(`\n✖ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
}
