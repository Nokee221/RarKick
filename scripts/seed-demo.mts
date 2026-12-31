/**
 * Puts the eight prototype questions into the TEST database (approved).
 * Idempotent: a question whose prompt already exists is skipped.
 * Usage: npm run db:seed-demo
 */

import { createClient } from "@supabase/supabase-js";
import { normalizeAnswer } from "../src/domain/normalize";
import { DEMO_QUESTIONS } from "../src/server/demoQuestions";

// The live database and the one before it: demo data must never get into it.
if (/ysfaghlcoklvxliqmvpx|kdwxhnlexkpukkzilfgs/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) throw new Error("Ovo je prava baza. Demo podaci se u nju ne upisuju.");

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

const categories = must(await db.from("categories").select("id, slug")) ?? [];
const categoryId = new Map(categories.map((c) => [c.slug as string, c.id as number]));

console.log(`Projekat: ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0]}`);

for (const q of DEMO_QUESTIONS) {
  const existing = must(await db.from("questions").select("id").eq("prompt", q.prompt).maybeSingle());
  if (existing) {
    console.log(`= ${q.prompt} (već postoji)`);
    continue;
  }
  const question = must(
    await db
      .from("questions")
      .insert({ category_id: categoryId.get(q.slug), prompt: q.prompt, short_label: q.shortLabel, status: "approved" })
      .select("id")
      .single(),
  )!;
  const answers = must(
    await db
      .from("answers")
      .insert(q.answers.map((a) => ({ question_id: question.id, canonical: a.canonical, editorial_tier: a.editorialTier })))
      .select("id, canonical"),
  )!;
  const idByName = new Map(answers.map((a) => [a.canonical as string, a.id as string]));
  const aliases = q.answers.flatMap((a) =>
    [...new Set([a.canonical, ...a.aliases].map(normalizeAnswer))].map((normalized) => ({
      answer_id: idByName.get(a.canonical),
      question_id: question.id,
      normalized,
    })),
  );
  must(await db.from("answer_aliases").insert(aliases));
  console.log(`+ ${q.prompt}: ${answers.length} odgovora, ${aliases.length} zapisa`);
}

// Four placeholder crest shapes until the ComfyUI set arrives. The UI draws
// them by position (src/ui/crest.ts); deactivate them when real crests land.
const PLACEHOLDER_CRESTS = ["placeholder/shield", "placeholder/circle", "placeholder/flat-shield", "placeholder/hexagon"];
const crests = must(await db.from("crests").select("file_path")) ?? [];
const have = new Set(crests.map((c) => c.file_path as string));
const missing = PLACEHOLDER_CRESTS.filter((p) => !have.has(p));
if (missing.length) must(await db.from("crests").insert(missing.map((file_path) => ({ file_path }))));
console.log(missing.length ? `+ privremeni grbovi: ${missing.length}` : "= privremeni grbovi već postoje");
