/**
 * `npm run proba`: the whole game on this computer with made-up players.
 * Everything lives in memory (src/server/proba.ts). The addresses and keys of the real
 * database are emptied here, before Next reads .env.local, so nothing can reach it.
 */
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";

const PORT = "3001";
const lan = Object.values(networkInterfaces())
  .flat()
  .filter((n) => n && n.family === "IPv4" && !n.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(n.address))
  .map((n) => n.address);

const closed = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "CRON_SECRET", "ANTHROPIC_API_KEY", "VAPID_PRIVATE_KEY", "DEMO_EMAIL", "DEMO_PASSWORD"];
const env = { ...process.env, ...Object.fromEntries(closed.map((k) => [k, ""])), PROBA: "1", PROBA_LAN: lan.join(",") };

console.log(`\nNa ovom računaru:  http://localhost:${PORT}/proba`);
for (const ip of lan) console.log(`Na telefonu (isti Wi-Fi):  http://${ip}:${PORT}/proba`);
console.log("");
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", PORT], { env, stdio: "inherit" });
next.on("exit", (code) => process.exit(code ?? 0));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => next.kill());
