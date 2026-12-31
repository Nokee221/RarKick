/**
 * Creates (or resets) the demo player in the TEST database and stores the
 * generated password in .env.local as DEMO_EMAIL / DEMO_PASSWORD.
 * The demo player also gets app_metadata.role = "admin" in the test database.
 * The demo login only works in `npm run dev` (see src/app/api/dev/login).
 * Usage: npm run db:demo-user
 */

import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const EMAIL = "demo@dnevna-utakmica.test";
const ENV_FILE = ".env.local";

// The live database and the one before it: demo data must never get into it.
if (/ysfaghlcoklvxliqmvpx|kdwxhnlexkpukkzilfgs/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) throw new Error("Ovo je prava baza. Demo podaci se u nju ne upisuju.");

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

console.log(`Projekat: ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0]}`);

const password = randomBytes(18).toString("base64url");
const metadata = { full_name: "Demo igrač" };
// The demo player is also the admin of the test database, to try the /admin screens.
const appMetadata = { role: "admin" };

const created = await db.auth.admin.createUser({ email: EMAIL, password, email_confirm: true, user_metadata: metadata, app_metadata: appMetadata });
if (created.error) {
  // Already exists: find it and give it the new password.
  const { data, error } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw new Error(error.message);
  const user = data.users.find((u) => u.email === EMAIL);
  if (!user) throw new Error(created.error.message);
  const updated = await db.auth.admin.updateUserById(user.id, { password, email_confirm: true, user_metadata: metadata, app_metadata: appMetadata });
  if (updated.error) throw new Error(updated.error.message);
  console.log(`= demo igrač već postoji (${user.id}), lozinka obnovljena`);
} else {
  console.log(`+ demo igrač napravljen (${created.data.user.id})`);
}

const lines = readFileSync(ENV_FILE, "utf8")
  .split(/\r?\n/)
  .filter((l) => !/^DEMO_(EMAIL|PASSWORD)=/.test(l) && !l.startsWith("# Demo player"));
while (lines.length && lines[lines.length - 1] === "") lines.pop();
lines.push("", "# Demo player for `npm run dev` only (test database).", `DEMO_EMAIL=${EMAIL}`, `DEMO_PASSWORD=${password}`, "");
writeFileSync(ENV_FILE, lines.join("\n"));
console.log(`✔ podaci za prijavu upisani u ${ENV_FILE}`);
