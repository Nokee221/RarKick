/**
 * Applies an approved question audit (scripts/audit-questions.mts) to the TEST
 * database: aliases for correct inputs the list missed, missing answers, the
 * share-based tiers, and archives questions with too few answers.
 * Writes backup.json first and applied.json after, for an undo.
 *
 *   npx tsx --env-file=.env.local scripts/apply-audit.mts <audit-dir> [--dry | --only-blocks]
 *
 * Wrong inputs the list accepted and look-alike decoys are stored as 'wrong'
 * verdicts: from the next day they never pass as a typo (src/domain/matchAnswer.ts).
 * --only-blocks stores just those, for a second audit of already fixed questions.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spellingConflict, spellings } from "../src/domain/admin";
import type { AuditFindings, AuditQuestion } from "../src/domain/audit";
import type { AnswerDefinition } from "../src/domain/matchAnswer";
import { normalizeAnswer } from "../src/domain/normalize";

const [dir, flag] = process.argv.slice(2);
if (!dir) throw new Error("usage: apply-audit.mts <audit-dir> [--dry]");
const dry = flag === "--dry";
const onlyBlocks = flag === "--only-blocks";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const { questions, results } = JSON.parse(readFileSync(join(dir, "audit.json"), "utf8")) as {
  questions: AuditQuestion[];
  results: Array<{ findings: AuditFindings | null }>;
};

function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

// Backup of everything the audit covers.
const ids = questions.map((q) => q.id);
if (!dry && !onlyBlocks) {
  writeFileSync(
    join(dir, "backup.json"),
    JSON.stringify({
      questions: must(await db.from("questions").select("id, status").in("id", ids)),
      answers: must(await db.from("answers").select("id, question_id, editorial_tier").in("question_id", ids)),
    }),
  );
}

const applied = { blocks: [] as Array<{ questionId: string; normalized: string }>, archived: [] as string[], tiers: [] as Array<{ id: string; from: number; to: number }>, aliasIds: [] as number[], answerIds: [] as string[] };
const skipped: string[] = [];
let aliasCount = 0;

for (let i = 0; i < questions.length; i++) {
  const q = questions[i];
  const f = results[i].findings;
  if (!f) continue;

  // Blocked texts. A text already judged (by VAR or an admin) keeps its verdict.
  for (const text of new Set([...f.falseHits, ...(f.decoys ?? [])].map((x) => normalizeAnswer(x.text)).filter(Boolean))) {
    if (!dry) {
      const r = await db
        .from("answer_verdicts")
        .upsert({ question_id: q.id, normalized: text, verdict: "wrong", decided_by: "ai", model: "claude-opus-5-5" }, { onConflict: "question_id,normalized", ignoreDuplicates: true })
        .select("normalized");
      if (r.error) throw new Error(r.error.message);
      if (!r.data?.length) continue;
    }
    applied.blocks.push({ questionId: q.id, normalized: text });
  }
  if (onlyBlocks) continue;

  if (f.codeIssues.some((x) => x.includes("najmanje"))) {
    if (!dry) must(await db.from("questions").update({ status: "archived" }).eq("id", q.id));
    applied.archived.push(q.id);
    continue;
  }

  const defs: AnswerDefinition[] = q.answers.map((a) => ({ id: a.id, canonical: a.canonical, aliases: [...a.aliases], editorialTier: a.tier }));
  const known = () => new Set(defs.flatMap((d) => spellings({ canonical: d.canonical, aliases: d.aliases })));

  // 1. Tiers.
  for (const c of f.tierChanges) {
    const a = q.answers.find((x) => x.canonical === c.canonical);
    if (!a) continue;
    if (!dry) must(await db.from("answers").update({ editorial_tier: c.to }).eq("id", a.id));
    applied.tiers.push({ id: a.id, from: c.from, to: c.to });
  }

  // 2. Aliases for correct inputs the list did not recognize.
  for (const m of f.misses) {
    const target = defs.find((d) => d.canonical === m.expected);
    const s = normalizeAnswer(m.text);
    if (!target || !s || known().has(s)) continue;
    target.aliases.push(s);
    const conflict = spellingConflict(defs);
    if (conflict) {
      target.aliases.pop();
      skipped.push(`${q.prompt.slice(0, 30)}: „${m.text}" (${conflict})`);
      continue;
    }
    aliasCount++;
    if (!dry) {
      const row = must(await db.from("answer_aliases").insert({ answer_id: target.id, question_id: q.id, normalized: s }).select("id").single()) as { id: number };
      applied.aliasIds.push(row.id);
    }
  }

  // 3. Missing answers. Notes in brackets mean the model was unsure it fits the question.
  for (const raw of f.missing) {
    // A year in brackets only tells films apart: "Hamlet (1948)" → "Hamlet".
    const m = { ...raw, canonical: raw.canonical.replace(/\s*\(\d{4}\)$/, "") };
    if (m.canonical.includes("(")) {
      skipped.push(`${q.prompt.slice(0, 30)}: ${m.canonical} (napomena u zagradi)`);
      continue;
    }
    const taken = known();
    const all = spellings({ canonical: m.canonical, aliases: m.aliases });
    if (taken.has(normalizeAnswer(m.canonical))) continue;
    const fresh = all.filter((s) => !taken.has(s));
    const def: AnswerDefinition = { id: `new-${m.canonical}`, canonical: m.canonical, aliases: fresh.filter((s) => s !== normalizeAnswer(m.canonical)), editorialTier: m.tier };
    defs.push(def);
    const conflict = spellingConflict(defs);
    if (conflict) {
      defs.pop();
      skipped.push(`${q.prompt.slice(0, 30)}: ${m.canonical} (${conflict})`);
      continue;
    }
    if (!dry) {
      const row = must(await db.from("answers").insert({ question_id: q.id, canonical: m.canonical, editorial_tier: m.tier }).select("id").single()) as { id: string };
      must(await db.from("answer_aliases").insert(fresh.map((normalized) => ({ answer_id: row.id, question_id: q.id, normalized }))));
      def.id = row.id;
      applied.answerIds.push(row.id);
    } else applied.answerIds.push(def.id);
  }
}

if (!dry) writeFileSync(join(dir, onlyBlocks ? "applied-blocks.json" : "applied.json"), JSON.stringify(applied, null, 1));
console.log(
  `${dry ? "PROBA, ništa nije upisano. " : ""}zabranjenih zapisa: ${applied.blocks.length}, arhivirano pitanja: ${applied.archived.length}, promjena nivoa: ${applied.tiers.length}, novih sinonima: ${aliasCount}, novih odgovora: ${applied.answerIds.length}, preskočeno: ${skipped.length}`,
);
for (const s of skipped) console.log("  preskočeno: " + s);
