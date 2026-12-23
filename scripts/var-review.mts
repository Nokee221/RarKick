/**
 * VAR review in bulk, done in a Claude conversation without API credit
 * (docs/ARCHITECTURE.md § 11). Nobody goes through the answers one by one.
 *
 *   npm run var -- list <out.json> [days=2]      answers to review, for Claude to read
 *   npm run var -- check <decisions.json>        shows what would change, saves nothing
 *   npm run var -- apply <decisions.json>        backup, save, correct open matches
 *
 * Listed are the texts the models were unsure of and those they rejected, once
 * each: what this script saves is marked REVIEWED and not listed again.
 * The file: { "list": list file, "decisions": [...], "leave": [texts still open] }.
 * A decision: { "q": id or its start, "t": text, "v": "alias", "a": answer on the list }
 *          or { ..., "v": "new", "c": name, "tier": 1-4 }. The rest is wrong.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { DEFAULT_CONFIG } from "../src/domain/config";
import { normalizeAnswer } from "../src/domain/normalize";
import { addDays, localDate } from "../src/domain/time";
import { rescoreMatches } from "../src/server/rescore";
import { SupabaseRepo } from "../src/server/supabaseRepo";

interface Decision {
  q: string;
  t: string;
  v: string;
  a?: string;
  c?: string;
  tier?: number;
}

const REVIEWED = "claude-chat";
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- untyped rows

const [mode, file, daysArg] = process.argv.slice(2);
if (!["list", "check", "apply"].includes(mode) || !file) throw new Error("usage: var-review.mts list <out.json> [days] | check <file> | apply <file>");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

async function all(table: string, columns: string, key: string, values: string[], order: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let i = 0; i < values.length; i += 50)
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from(table).select(columns).in(key, values.slice(i, i + 50)).order(key).order(order).range(from, from + 999);
      if (error) throw new Error(`${table}: ${error.message}`);
      out.push(...(data as Row[]));
      if (data.length < 1000) break;
    }
  return out;
}
const today = localDate(new Date(), DEFAULT_CONFIG.timezone);

async function list() {
  const days = Math.max(1, Number(daysArg ?? 2));
  const dates = Array.from({ length: days }, (_, i) => addDays(today, -i));
  const sets = await all("daily_set_questions", "date, position, question_id", "date", dates, "position");
  const matches = await all("matches", "id, date", "date", dates, "id");
  const questionAt = new Map(sets.map((s) => [`${s.date}|${s.position}`, s.question_id as string]));
  const dateOf = new Map(matches.map((m) => [m.id, m.date as string]));
  const ids = [...new Set(sets.map((s) => s.question_id as string))];
  const [typed, verdicts, questions, answers] = await Promise.all([
    all("match_answers", "match_id, position, normalized, raw_input, tier, timed_out", "match_id", [...dateOf.keys()], "position"),
    all("answer_verdicts", "question_id, normalized, verdict, decided_by, model", "question_id", ids, "normalized"),
    all("questions", "id, prompt", "id", ids, "prompt"),
    all("answers", "id, question_id, canonical, active", "question_id", ids, "canonical"),
  ]);
  const open = new Map(verdicts.filter((v) => v.decided_by === "ai" && v.model !== REVIEWED && (v.verdict === "unsure" || v.verdict === "wrong")).map((v) => [`${v.question_id}|${v.normalized}`, v.verdict as string]));

  const found = new Map<string, { q: string; t: string; sample: string; verdict: string; players: number }>();
  for (const a of typed) {
    if (a.tier !== 0 || a.timed_out || !a.normalized) continue;
    const q = questionAt.get(`${dateOf.get(a.match_id)}|${a.position}`);
    const verdict = open.get(`${q}|${a.normalized}`);
    if (!q || !verdict) continue;
    const key = `${q}|${a.normalized}`;
    const item = found.get(key) ?? { q, t: a.normalized, sample: a.raw_input, verdict, players: 0 };
    item.players++;
    found.set(key, item);
  }
  const out = questions
    .map((q) => ({
      q: q.id,
      prompt: q.prompt,
      list: answers.filter((a) => a.question_id === q.id && a.active).map((a) => a.canonical).join("; "),
      texts: [...found.values()].filter((f) => f.q === q.id).sort((x, y) => y.players - x.players).map(({ t, sample, verdict, players }) => ({ t, sample, verdict, players })),
    }))
    .filter((q) => q.texts.length);
  writeFileSync(file, JSON.stringify(out, null, 1));
  const texts = [...found.values()];
  console.log(`${texts.length} odgovora u ${out.length} pitanja: nejasno ${texts.filter((t) => t.verdict === "unsure").length}, odbijeno ${texts.filter((t) => t.verdict === "wrong").length} → ${file}`);
}

async function decide(save: boolean) {
  const { list: listFile, decisions: given, leave } = JSON.parse(readFileSync(file, "utf8")) as { list: string; decisions: Decision[]; leave: string[] };
  const listed = JSON.parse(readFileSync(listFile, "utf8")) as Array<{ q: string; texts: Array<{ t: string }> }>;
  // Everything on the list that was neither accepted nor left open is wrong.
  const decisions: Decision[] = listed.flatMap((q) =>
    q.texts.flatMap(({ t }) => {
      const own = given.find((d) => q.q.startsWith(d.q) && d.t === t);
      return own ? [{ ...own, q: q.q }] : leave.includes(t) ? [] : [{ q: q.q, t, v: "wrong" }];
    }),
  );
  const lost = given.filter((d) => !decisions.some((x) => x.q.startsWith(d.q) && x.t === d.t));
  if (lost.length) throw new Error(`nema na spisku: ${lost.map((d) => d.t).join(", ")}`);
  const ids = [...new Set(decisions.map((d) => d.q))];
  const [answers, aliases, before] = await Promise.all([
    all("answers", "id, question_id, canonical, active", "question_id", ids, "canonical"),
    all("answer_aliases", "answer_id, question_id, normalized", "question_id", ids, "normalized"),
    all("answer_verdicts", "*", "question_id", ids, "normalized"),
  ]);
  const problems: string[] = [];
  const ready: Array<{ q: string; t: string; v: string; answerId?: string; canonical?: string; tier?: number }> = [];
  for (const d of decisions) {
    const bad = (why: string) => problems.push(`${d.t}: ${why}`);
    if (!d.t || normalizeAnswer(d.t) !== d.t || !ids.includes(d.q)) bad("tekst nije normalizovan");
    else if (d.v === "wrong") ready.push({ q: d.q, t: d.t, v: "wrong" });
    else if (d.v === "alias") {
      const target = answers.find((a) => a.question_id === d.q && a.active && a.canonical === d.a);
      if (target) ready.push({ q: d.q, t: d.t, v: "alias", answerId: target.id });
      else bad(`nema odgovora „${d.a}"`);
    } else if (d.v === "new" && d.c?.trim() && d.c.length <= 60 && [1, 2, 3, 4].includes(d.tier ?? 0)) {
      const same = aliases.find((x) => x.question_id === d.q && x.normalized === normalizeAnswer(d.c!));
      if (same) ready.push({ q: d.q, t: d.t, v: "alias", answerId: same.answer_id });
      else ready.push({ q: d.q, t: d.t, v: "new", canonical: d.c.trim(), tier: d.tier });
    } else bad("neispravna odluka");
  }
  const count = (v: string) => ready.filter((r) => r.v === v).length;
  console.log(`novi ${count("new")}, drugi zapis ${count("alias")}, netačno ${count("wrong")}, neispravno ${problems.length}`);
  for (const p of problems) console.log("  !", p);
  if (!save) return;
  if (problems.length) throw new Error("prvo ispravi neispravne odluke; ništa nije upisano");

  const backup = file.replace(/\.json$/, `.kopija-${Date.now()}.json`);
  writeFileSync(backup, JSON.stringify({ answers, aliases, verdicts: before }, null, 1));
  const added = new Map<string, string>(); // two texts of one new answer
  for (const r of ready) {
    const key = r.canonical ? `${r.q}|${normalizeAnswer(r.canonical)}` : "";
    const existing = added.get(key);
    const { data, error } = await db.rpc("record_verdict", {
      p_question_id: r.q,
      p_normalized: r.t,
      p_verdict: existing ? "alias" : r.v,
      p_answer_id: existing ?? r.answerId ?? null,
      p_canonical: existing ? null : (r.canonical ?? null),
      p_canonical_normalized: existing || !r.canonical ? null : normalizeAnswer(r.canonical),
      p_tier: existing ? null : (r.tier ?? null),
      p_decided_by: "ai",
      p_model: REVIEWED,
      p_from_date: today,
    });
    if (error) throw new Error(`${r.t}: ${error.message} (kopija: ${backup})`);
    if (key && !existing) added.set(key, data as string);
  }
  const config = await new SupabaseRepo(db).getConfig();
  const { corrected } = await rescoreMatches(db, config, addDays(today, -1));
  console.log(`upisano ${ready.length}, ispravljenih utakmica ${corrected}, kopija ${backup}`);
}

await (mode === "list" ? list() : decide(mode === "apply"));
