/**
 * Safety check before `supabase db push`: the linked Supabase project must be
 * the one in .env.local (NEXT_PUBLIC_SUPABASE_URL). This stops migrations from
 * ever reaching another project on the same Supabase account.
 */

import { existsSync, readFileSync } from "node:fs";

const fail = (msg) => {
  console.error(`\n✖ ${msg}\n  Ništa nije poslano u bazu.\n`);
  process.exit(1);
};

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const expected = url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/)?.[1];
if (!expected) fail("NEXT_PUBLIC_SUPABASE_URL u .env.local nije ispravan Supabase URL.");

const refFile = "supabase/.temp/project-ref";
if (!existsSync(refFile)) fail(`Projekat nije povezan. Pokreni: npx supabase link --project-ref ${expected}`);

const linked = readFileSync(refFile, "utf8").trim();
if (linked !== expected) {
  fail(`Povezan je projekat "${linked}", a .env.local traži "${expected}". Pokreni: npx supabase link --project-ref ${expected}`);
}

console.log(`✔ Ciljni projekat: ${linked}`);
