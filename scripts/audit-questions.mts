/**
 * Question audit (src/domain/audit.ts) over the approved questions of the TEST
 * database. Reads only; writes a JSON file and a Bosnian report for the admin.
 *
 *   npx tsx --env-file=.env.local scripts/audit-questions.mts <out-dir> [limit]
 */

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIT_SCHEMA, AUDIT_SYSTEM_PROMPT, analyzeAudit, auditMessage, type AuditFindings, type AuditQuestion } from "../src/domain/audit";
import type { AnswerTier } from "../src/domain/tiers";

const MODEL = "claude-opus-5-5";
const PARALLEL = 4;
// Opus 5.5, $ per million tokens.
const PRICE = { input: 4, output: 20 };
const TIER_NAMES: Record<number, string> = { 4: "Joga bonito (+3)", 3: "Kroz noge (+2)", 2: "Pas u noge (+1)", 1: "Pročitao te (−1)" };

const [outDir, limitArg] = process.argv.slice(2);
if (!outDir) throw new Error("usage: audit-questions.mts <out-dir> [limit]");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const claude = new Anthropic();

function rows<T>(r: { data: T[] | null; error: { message: string } | null }): T[] {
  if (r.error) throw new Error(r.error.message);
  return r.data ?? [];
}

async function loadQuestions(): Promise<AuditQuestion[]> {
  const cats = new Map(rows(await db.from("categories").select("id, name")).map((c) => [c.id as number, c.name as string]));
  let qs = rows(await db.from("questions").select("id, category_id, prompt").eq("status", "approved").order("created_at"));
  if (limitArg) qs = qs.slice(0, Number(limitArg));
  const out: AuditQuestion[] = [];
  for (const q of qs) {
    const answers = rows(await db.from("answers").select("id, canonical, editorial_tier").eq("question_id", q.id).eq("active", true).order("canonical"));
    const aliases = rows(await db.from("answer_aliases").select("answer_id, normalized").eq("question_id", q.id));
    out.push({
      id: q.id,
      category: cats.get(q.category_id) ?? "",
      prompt: q.prompt,
      answers: answers.map((a) => ({
        id: a.id,
        canonical: a.canonical,
        tier: a.editorial_tier as AnswerTier,
        aliases: aliases.filter((x) => x.answer_id === a.id).map((x) => x.normalized as string),
      })),
    });
  }
  return out;
}

async function audit(q: AuditQuestion) {
  const stream = claude.beta.messages.stream({
    model: MODEL,
    max_tokens: 32000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON schema object
    output_config: { effort: "high", format: { type: "json_schema", schema: AUDIT_SCHEMA as any } },
    system: AUDIT_SYSTEM_PROMPT,
    messages: [{ role: "user", content: auditMessage(q) }],
  });
  const res = await stream.finalMessage();
  const cost = (res.usage.input_tokens * PRICE.input + res.usage.output_tokens * PRICE.output) / 1e6;
  const text = res.content.find((b) => b.type === "text");
  let reply: unknown = null;
  if (res.stop_reason !== "refusal" && res.stop_reason !== "max_tokens" && text?.type === "text") {
    try {
      reply = JSON.parse(text.text);
    } catch {
      reply = null;
    }
  }
  return { findings: analyzeAudit(q, reply), reply, cost };
}

function report(qs: AuditQuestion[], results: Array<{ findings: AuditFindings | null }>, cost: number): string {
  const out: string[] = [];
  const all = results.map((r) => r.findings).filter((f): f is AuditFindings => f !== null);
  const count = (f: (x: AuditFindings) => number) => all.reduce((s, x) => s + f(x), 0);
  out.push(`# Provjera pitanja (${new Date().toISOString().slice(0, 10)})`, "");
  out.push(`Pitanja: ${qs.length} · trošak AI: ~${cost.toFixed(2)} $`, "");
  out.push("| Nalaz | Ukupno |", "|---|---|");
  out.push(`| Tehnički problemi | ${count((x) => x.codeIssues.length)} |`);
  out.push(`| Prijedlozi promjene nivoa | ${count((x) => x.tierChanges.length)} (od toga za 2+ nivoa: ${count((x) => x.tierChanges.filter((c) => Math.abs(c.from - c.to) >= 2).length)}) |`);
  out.push(`| Tačni upisi koje lista ne prepoznaje | ${count((x) => x.misses.length)} |`);
  out.push(`| Netačni upisi koje lista pogrešno prizna | ${count((x) => x.falseHits.length)} |`);
  out.push(`| Opasne slične riječi (postaju zabranjene) | ${count((x) => x.decoys.length)} |`);
  out.push(`| Odgovori koji nedostaju | ${count((x) => x.missing.length)} |`);
  out.push(`| Sumnjivi odgovori na listi | ${count((x) => x.wrong.length)} |`, "");

  qs.forEach((q, i) => {
    const f = results[i].findings;
    out.push("---", "", `## ${i + 1}. ${q.prompt}`, "", `${q.category} · ${q.answers.length} odgovora`, "");
    if (!f) {
      out.push("AI provjera nije uspjela (neispravan odgovor modela).", "");
      return;
    }
    if (f.codeIssues.length) out.push("**Tehnički problemi:**", ...f.codeIssues.map((x) => `- ${x}`), "");
    if (f.tierChanges.length) {
      out.push("**Nivoi** (procjena: koliko % igrača bi upisalo baš taj odgovor):", "", "| Odgovor | Sada | Prijedlog | Procjena |", "|---|---|---|---|");
      for (const c of [...f.tierChanges].sort((a, b) => Math.abs(b.from - b.to) - Math.abs(a.from - a.to) || b.percent - a.percent)) {
        const big = Math.abs(c.from - c.to) >= 2 ? " ⚠️" : "";
        out.push(`| ${c.canonical}${big} | ${TIER_NAMES[c.from]} | ${TIER_NAMES[c.to]} | ${c.percent} % |`);
      }
      out.push("", `Zbir procjena za odgovore s liste: ${f.sharesSum} %.`, "");
    } else out.push("**Nivoi:** bez prijedloga promjene.", "");
    if (f.misses.length) out.push("**Tačni upisi koje lista ne prepoznaje** (išli bi na VAR):", ...f.misses.map((m) => `- „${m.text}" → trebalo bi ${m.expected}${m.got ? `, a prepoznato je kao ${m.got}` : ""}`), "");
    if (f.falseHits.length) out.push("**Netačni upisi koje lista pogrešno prizna:**", ...f.falseHits.map((m) => `- „${m.text}" → prepoznato kao ${m.got}`), "");
    if (f.decoys.length) out.push("**Opasne slične riječi** (netačne, a tolerancija bi ih priznala):", ...f.decoys.map((d) => `- „${d.text}" → liči na ${d.got}`), "");
    if (f.missing.length) out.push("**Odgovori koji nedostaju:**", ...f.missing.map((m) => `- ${m.canonical} (${m.percent} % → ${TIER_NAMES[m.tier]})${m.aliases.length ? `; zapisi: ${m.aliases.join(", ")}` : ""}`), "");
    if (f.wrong.length) out.push("**Sumnjivi odgovori na listi:**", ...f.wrong.map((w) => `- ${w.canonical}: ${w.why}`), "");
  });
  return out.join("\n");
}

const qs = await loadQuestions();
console.log(`${qs.length} pitanja`);
const results: Array<Awaited<ReturnType<typeof audit>>> = new Array(qs.length);
let cost = 0;
for (let i = 0; i < qs.length; i += PARALLEL) {
  const chunk = qs.slice(i, i + PARALLEL);
  const started = Date.now();
  const done = await Promise.all(chunk.map((q) => audit(q).catch((e) => ({ findings: null, reply: String(e), cost: 0 }))));
  done.forEach((r, j) => {
    results[i + j] = r;
    cost += r.cost;
    console.log(`${i + j + 1}. ${chunk[j].prompt.slice(0, 60)} … ${r.findings ? "ok" : "NEUSPJEŠNO"} (${r.cost.toFixed(3)} $)`);
  });
  console.log(`  ${((Date.now() - started) / 1000).toFixed(0)} s`);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "audit.json"), JSON.stringify({ questions: qs, results }, null, 1));
writeFileSync(join(outDir, "izvjestaj.md"), report(qs, results, cost));
console.log(`ukupno ~${cost.toFixed(2)} $ → ${join(outDir, "izvjestaj.md")}`);
