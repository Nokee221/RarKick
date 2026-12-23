/**
 * Bulk review of the answers "Put do vrha" did not know, done in a Claude
 * conversation without API credit. Has nothing to do with the VAR.
 *
 *   npm run put -- list <out.json> [limit=400]    waiting answers, most frequent first
 *   npm run put -- check <decisions.json>         shows what would change, saves nothing
 *   npm run put -- apply <decisions.json>         writes a backup of the lists, then saves
 *
 * The file: { "list": list file, "decisions": [...], "leave": [texts still open] }.
 * A decision: { "q": id or its start, "t": text, "v": "alias", "a": answer on the list }
 *          or { ..., "v": "new", "c": name, "tier": 1-4 }. The rest is wrong.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { decideMiss, listMisses, type MissDecision } from "../src/server/rushReview";
import { pages } from "../src/server/supabaseRepo";

const [mode, file, limit] = process.argv.slice(2);
if (!["list", "check", "apply"].includes(mode) || !file) throw new Error("usage: rush-review.mts list <out.json> [limit] | check <file> | apply <file>");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

interface Listed {
  q: string;
  prompt: string;
  list: Array<{ id: string; canonical: string }>;
  texts: Array<{ t: string; sample: string; count: number }>;
}

if (mode === "list") {
  const { items, answers } = await listMisses(db, Math.min(1000, Number(limit ?? 400)));
  const out: Listed[] = [...new Set(items.map((i) => i.questionId))].map((q) => ({
    q,
    prompt: items.find((i) => i.questionId === q)!.prompt,
    list: answers[q] ?? [],
    texts: items.filter((i) => i.questionId === q).map((i) => ({ t: i.normalized, sample: i.sample, count: i.count })),
  }));
  writeFileSync(file, JSON.stringify(out, null, 1));
  console.log(`${items.length} odgovora u ${out.length} pitanja → ${file}`);
} else {
  const { list, decisions, leave } = JSON.parse(readFileSync(file, "utf8")) as {
    list: string;
    decisions: Array<{ q: string; t: string; v: string; a?: string; c?: string; tier?: number }>;
    leave: string[];
  };
  const listed = JSON.parse(readFileSync(list, "utf8")) as Listed[];
  const problems = decisions.filter((d) => !listed.some((q) => q.q.startsWith(d.q) && q.texts.some((x) => x.t === d.t))).map((d) => `${d.t}: nema na spisku`);
  const ready: Array<{ q: string; t: string; d: MissDecision }> = [];
  for (const q of listed)
    for (const { t } of q.texts) {
      const own = decisions.find((d) => q.q.startsWith(d.q) && d.t === t);
      const target = own?.v === "alias" ? q.list.find((a) => a.canonical === own.a) : undefined;
      if (!own) {
        if (!leave.includes(t)) ready.push({ q: q.q, t, d: { verdict: "wrong" } });
      } else if (target) ready.push({ q: q.q, t, d: { verdict: "alias", answerId: target.id } });
      else if (own.v === "new" && own.c?.trim() && own.c.length <= 60 && [1, 2, 3, 4].includes(own.tier ?? 0)) ready.push({ q: q.q, t, d: { verdict: "new", canonical: own.c.trim(), tier: own.tier! } });
      else problems.push(`${t}: neispravna odluka`);
    }
  const count = (v: string) => ready.filter((r) => r.d.verdict === v).length;
  console.log(`novi ${count("new")}, drugi zapis ${count("alias")}, netačno ${count("wrong")}, neispravno ${problems.length}`);
  for (const p of problems) console.log("  !", p);
  if (mode === "apply") {
    if (problems.length) throw new Error("prvo ispravi neispravne odluke; ništa nije upisano");
    const ids = listed.map((q) => q.q);
    const [answers, aliases] = await Promise.all([
      pages((a, b) => db.from("answers").select("*").in("question_id", ids).order("id").range(a, b)),
      pages((a, b) => db.from("answer_aliases").select("*").in("question_id", ids).order("id").range(a, b)),
    ]);
    const backup = file.replace(/\.json$/, `.kopija-${Date.now()}.json`);
    writeFileSync(backup, JSON.stringify({ answers, aliases }));
    for (const r of ready) await decideMiss(db, r.q, r.t, r.d);
    console.log(`upisano ${ready.length}, kopija ${backup}`);
  }
}
