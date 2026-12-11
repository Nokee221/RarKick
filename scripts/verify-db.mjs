/**
 * Read-only check of the cloud database: the schema exists, the config is
 * seeded, and the browser (publishable key) can read nothing.
 * Usage: npm run db:verify
 */

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(url, process.env.SUPABASE_SECRET_KEY, opts);
const browser = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, opts);

const TABLES = [
  "app_config", "categories", "questions", "answers", "answer_aliases", "crests",
  "daily_sets", "daily_set_questions", "daily_tier_snapshot", "answer_stats",
  "question_totals", "stats_aggregated_days", "clubs", "matches", "match_answers", "answer_reports",
];

let failed = 0;
const check = (ok, label, detail = "") => {
  console.log(`${ok ? "✔" : "✖"} ${label}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
};

console.log(`Projekat: ${new URL(url).hostname.split(".")[0]}\n`);

for (const table of TABLES) {
  const { error, count } = await server.from(table).select("*", { count: "exact", head: true });
  check(!error, `tabela ${table}`, error ? error.message : `${count} redova`);
}

const { data: config } = await server.from("app_config").select("key, value");
const cfg = Object.fromEntries((config ?? []).map((r) => [r.key, r.value]));
check(
  JSON.stringify(cfg.tier_deltas) === JSON.stringify({ 0: -2, 1: -1, 2: 1, 3: 2, 4: 3 }),
  "pomaci lopte +3/+2/+1/−1/−2",
);
check(cfg.goal_distance === 3 && cfg.questions_per_match === 8 && cfg.answer_seconds === 25, "gol na ±3, 8 pitanja, 25 s");
check(cfg.timezone === "Europe/Sarajevo", "vremenska zona Europe/Sarajevo");

const { count: categories } = await server.from("categories").select("*", { count: "exact", head: true });
check(categories === 10, "10 kategorija", `${categories}`);

const lb = await server.rpc("leaderboard", { p_from: null, p_to: null });
check(!lb.error, "funkcija leaderboard radi za server", lb.error?.message ?? `${lb.data.length} klubova`);

console.log("\nIz ugla preglednika (javni ključ):");
for (const table of ["app_config", "clubs", "matches", "answers"]) {
  const { data, error } = await browser.from(table).select("*").limit(1);
  check(error !== null || data.length === 0, `ne vidi ${table}`, error ? "odbijeno" : "0 redova");
}
const lbBrowser = await browser.rpc("leaderboard", { p_from: null, p_to: null });
check(lbBrowser.error !== null, "ne može pozvati leaderboard", lbBrowser.error ? "odbijeno" : "DOZVOLJENO");

console.log(failed ? `\n✖ ${failed} provjera nije prošlo.` : "\n✔ Sve provjere prošle.");
process.exit(failed ? 1 : 0);
