/**
 * Stores questions written in a Claude conversation (no API credit).
 *
 *   npm run questions -- list <out.md>           every question there is, by category
 *   npm run questions -- check <package.json>    checks everything, saves nothing
 *   npm run questions -- apply <package.json>    writes an undo file, then saves
 *
 * Package: { "questions": [{ prompt, shortLabel, categoryId, answers: [{ canonical, aliases, tier }], blocked?, draft? }],
 *            "additions": [{ id, answers: [...], spellings: [{ answerId, normalized }] }] }
 * Additions make the list of an existing question longer. A question whose day
 * is prepared (today or later) is skipped: its tiers are already fixed.
 * How to write questions: docs/PITANJA.md.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { parseAnswer, parseQuestion, spellingConflict, spellings, type AnswerInput } from "../src/domain/admin";
import { GIVES_EXAMPLES, MIN_ANSWERS } from "../src/domain/aiQuestion";
import { DEFAULT_CONFIG } from "../src/domain/config";
import { normalizeAnswer } from "../src/domain/normalize";
import { localDate } from "../src/domain/time";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- untyped rows
const [mode, file] = process.argv.slice(2);
if (!["list", "check", "apply"].includes(mode) || !file) throw new Error("usage: add-questions.mts list <out.md> | check|apply <package.json>");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const must = <T,>(r: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
};

/** The database returns at most 1000 rows at a time. */
async function pages(query: () => Row): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const page = must(await query().order("id").range(rows.length, rows.length + 999)) as Row[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
const CHUNK = 500;
const chunks = <T,>(list: T[]): T[][] => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

if (mode === "list") {
  const categories = must(await db.from("categories").select("id, name").order("id")) as Row[];
  const rows: Row[] = [];
  for (let from = 0; from === rows.length; from += 1000)
    rows.push(...must(await db.from("questions").select("prompt, status, category_id, answers!answers_question_id_fkey(count)").order("prompt").order("id").range(from, from + 999)));
  const section = (c: Row) => {
    const own = rows.filter((q) => q.category_id === c.id);
    return [`## ${c.id} ${c.name} (${own.length})`, "", ...own.map((q) => `- ${q.prompt} [${q.answers[0]?.count ?? 0}${q.status === "approved" ? "" : `, ${q.status}`}]`), ""].join("\n");
  };
  writeFileSync(file, categories.map(section).join("\n"));
  console.log(`${rows.length} pitanja → ${file}`);
  process.exit(0);
}

const pack = JSON.parse(readFileSync(file, "utf8")) as { questions: Row[]; additions: Row[] };
const problems: string[] = [];
const today = localDate(new Date(), DEFAULT_CONFIG.timezone);

function checkAnswers(where: string, list: Row[], known: Array<AnswerInput & { id: string }> = []): AnswerInput[] {
  const parsed = list.map((a) => {
    const { value, errors } = parseAnswer(a);
    for (const e of Object.values(errors)) problems.push(`${where} / ${a.canonical}: ${e}`);
    if (/[^\p{Script=Latin}\p{N}\p{P}\p{S} ]/u.test([a.canonical, ...a.aliases].join(" "))) problems.push(`${where} / ${a.canonical}: neispravan znak`);
    return value;
  });
  const conflict = spellingConflict([...known, ...parsed.map((a, i) => ({ ...a, id: `n${i}` }))].map((a) => ({ id: a.id, canonical: a.canonical, aliases: a.aliases, editorialTier: a.tier })));
  if (conflict) problems.push(`${where}: ${conflict}`);
  return parsed;
}

const existing: Row[] = [];
for (let from = 0; from === existing.length; from += 1000) existing.push(...must(await db.from("questions").select("prompt").order("id").range(from, from + 999)));
const prompts = new Set(existing.map((q) => normalizeAnswer(q.prompt)));
const newQuestions = pack.questions.map((q) => {
  const { value, errors } = parseQuestion(q);
  for (const e of Object.values(errors)) problems.push(`${q.prompt}: ${e}`);
  if (!value.prompt.startsWith("Navedi ") || GIVES_EXAMPLES.test(value.prompt)) problems.push(`${q.prompt}: tekst pitanja`);
  if (prompts.has(normalizeAnswer(value.prompt))) problems.push(`${q.prompt}: već postoji`);
  prompts.add(normalizeAnswer(value.prompt));
  const answers = checkAnswers(value.shortLabel, q.answers);
  if (answers.length < MIN_ANSWERS) problems.push(`${q.prompt}: premalo odgovora`);
  const own = new Set(answers.flatMap(spellings));
  return { ...value, answers, draft: q.draft === true, blocked: ((q.blocked ?? []) as string[]).filter((b) => !own.has(b)) };
});

/** Existing questions that already accept at least half of the new answers: probably the same question in other words. */
async function similar(answers: AnswerInput[]): Promise<string[]> {
  const names = [...new Set(answers.map((a) => normalizeAnswer(a.canonical)))];
  const hits = new Map<string, Set<string>>();
  for (let i = 0; i < names.length; i += 100)
    for (let from = 0; ; from += 1000) {
      const rows = must(await db.from("answer_aliases").select("question_id, normalized").in("normalized", names.slice(i, i + 100)).order("id").range(from, from + 999)) as Row[];
      for (const r of rows) hits.set(r.question_id, (hits.get(r.question_id) ?? new Set()).add(r.normalized));
      if (rows.length < 1000) break;
    }
  const close = [...hits].map(([id, found]) => ({ id, share: found.size / names.length })).filter((h) => h.share >= 0.5).sort((a, b) => b.share - a.share).slice(0, 3);
  if (!close.length) return [];
  const known = must(await db.from("questions").select("id, prompt").in("id", close.map((c) => c.id))) as Row[];
  return close.map((c) => `${Math.round(c.share * 100)}% istih odgovora: ${known.find((k) => k.id === c.id)?.prompt}`);
}

const prepared = new Set((must(await db.from("daily_set_questions").select("question_id").gte("date", today)) as Row[]).map((r) => r.question_id));
const additions: Array<{ id: string; prompt: string; before: number; answers: AnswerInput[]; spellings: Row[] }> = [];
for (const add of pack.additions) {
  const q = must(await db.from("questions").select("prompt").eq("id", add.id).single()) as Row;
  if (prepared.has(add.id)) {
    console.log(`preskočeno, dan je pripremljen: ${q.prompt}`);
    continue;
  }
  const answers = await pages(() => db.from("answers").select("id, canonical, editorial_tier").eq("question_id", add.id));
  const aliases = await pages(() => db.from("answer_aliases").select("answer_id, normalized").eq("question_id", add.id));
  const wrong = new Set((must(await db.from("answer_verdicts").select("normalized").eq("question_id", add.id).eq("verdict", "wrong")) as Row[]).map((v) => v.normalized));
  const taken = new Set(aliases.map((a) => a.normalized as string));
  const known = answers.map((a) => ({ id: a.id, canonical: a.canonical, tier: a.editorial_tier, aliases: aliases.filter((x) => x.answer_id === a.id).map((x) => x.normalized) }));
  // What the VAR has added or rejected in the meantime stays as it is.
  const fresh = add.answers
    .filter((a: Row) => !taken.has(normalizeAnswer(a.canonical)) && !wrong.has(normalizeAnswer(a.canonical)))
    .map((a: Row) => ({ ...a, aliases: a.aliases.filter((s: string) => !taken.has(normalizeAnswer(s)) && !wrong.has(normalizeAnswer(s))) }));
  const parsed = checkAnswers(q.prompt, fresh, known);
  const own = new Set(parsed.flatMap(spellings));
  const ids = new Set(answers.map((a) => a.id));
  additions.push({ id: add.id, prompt: q.prompt, before: answers.length, answers: parsed, spellings: add.spellings.filter((s: Row) => ids.has(s.answerId) && !taken.has(s.normalized) && !wrong.has(s.normalized) && !own.has(s.normalized)) });
}

for (const q of newQuestions) {
  console.log(`novo, ${q.answers.length} odgovora: ${q.prompt}`);
  for (const s of await similar(q.answers)) console.log(`  ? slično, ${s}`);
}
for (const a of additions) console.log(`dopuna ${a.before} → ${a.before + a.answers.length}, ${a.spellings.length} zapisa: ${a.prompt.slice(0, 80)}`);
console.log(`${newQuestions.length} novih, ${additions.length} dopunjenih, problema ${problems.length}`);
for (const p of problems) console.log("  !", p);

if (mode === "apply") {
  if (problems.length) throw new Error("ništa nije upisano");
  const undoFile = file.replace(/\.json$/, `.povrat-${Date.now()}.json`);
  const undo = { questions: [] as string[], answers: [] as string[], spellings: [] as Row[] };
  const note = () => writeFileSync(undoFile, JSON.stringify(undo, null, 1));
  note();
  const insertAnswers = async (questionId: string, answers: AnswerInput[]) => {
    const id = new Map<string, string>();
    for (const part of chunks(answers)) {
      const saved = must(await db.from("answers").insert(part.map((a) => ({ question_id: questionId, canonical: a.canonical, editorial_tier: a.tier }))).select("id, canonical")) as Row[];
      undo.answers.push(...saved.map((r) => r.id));
      note();
      for (const r of saved) id.set(r.canonical, r.id);
    }
    for (const part of chunks(answers.flatMap((a) => spellings(a).map((normalized) => ({ answer_id: id.get(a.canonical), question_id: questionId, normalized })))))
      must(await db.from("answer_aliases").insert(part).select("id"));
  };
  for (const q of newQuestions) {
    // A draft until it is complete, so a failure halfway never reaches players.
    const row = must(await db.from("questions").insert({ locale: "bs", category_id: q.categoryId, prompt: q.prompt, short_label: q.shortLabel, status: "draft", source: "ai" }).select("id").single()) as Row;
    undo.questions.push(row.id);
    note();
    await insertAnswers(row.id, q.answers);
    if (q.blocked.length) must(await db.from("answer_verdicts").insert(q.blocked.map((normalized) => ({ question_id: row.id, normalized, verdict: "wrong", decided_by: "ai", model: "claude-chat" }))).select("normalized"));
    if (!q.draft) must(await db.from("questions").update({ status: "approved" }).eq("id", row.id).select("id"));
  }
  for (const a of additions) {
    await insertAnswers(a.id, a.answers);
    if (a.spellings.length) {
      const rows = a.spellings.map((s) => ({ answer_id: s.answerId, question_id: a.id, normalized: s.normalized }));
      undo.spellings.push(...rows);
      note();
      must(await db.from("answer_aliases").insert(rows).select("id"));
    }
  }
  console.log(`upisano; za povrat: ${undoFile}`);
}
