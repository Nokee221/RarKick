/**
 * Read-only smoke test of SupabaseRepo against the cloud database.
 * Writes nothing. Usage: npm run db:smoke
 */

import { createClient } from "@supabase/supabase-js";
import { localDate } from "../src/domain/time";
import { LOCALE } from "../src/server/repo";
import { SupabaseRepo } from "../src/server/supabaseRepo";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});
const repo = new SupabaseRepo(db);

let failed = 0;
const check = (ok: boolean, label: string, detail = "") => {
  console.log(`${ok ? "✔" : "✖"} ${label}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
};

const config = await repo.getConfig();
check(config.questionsPerMatch === 8 && config.tierDeltas[0] === -2, "postavke igre se čitaju iz baze");

const candidates = await repo.listCandidates(LOCALE);
const categories = new Set(candidates.map((c) => c.categoryId)).size;
check(categories >= config.questionsPerMatch, "dovoljno odobrenih pitanja za automatski set", `${candidates.length} pitanja, ${categories} kategorija`);

const inputs = await repo.getTierInputs(candidates.map((c) => c.id));
check(inputs.length > 0, "odgovori i statistika za snapshot", `${inputs.length} odgovora`);

const today = localDate(new Date(), config.timezone);
const day = await repo.getDay(today, LOCALE);
check(true, `današnji dan ${today}`, day ? (day.prepared ? "pripremljen" : "nije pripremljen") : "još ne postoji");

const crests = await repo.listActiveCrestIds();
check(true, "grbovi", `${crests.length} aktivnih`);

// Probe the game functions (same migration) without writing: no match has this id.
const probe = await db.rpc("apply_answers", {
  p_match_id: "00000000-0000-0000-0000-000000000000",
  p_from_position: 0,
  p_answers: [],
  p_match: {},
});
check(
  !probe.error && probe.data === false,
  "funkcije apply_answers i prepare_day postoje",
  probe.error ? `${probe.error.code}: pokreni migraciju 20261211000400_game_functions.sql` : "",
);

console.log(failed ? `\n✖ ${failed} provjera nije prošlo.` : "\n✔ Sve provjere prošle.");
process.exit(failed ? 1 : 0);
