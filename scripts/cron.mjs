/**
 * Runs a background job against the local dev server, the way the scheduler will.
 * Usage: npm run cron -- daily | verdicts | questions | remind [query]
 *   npm run cron -- questions max=2
 */

const job = process.argv[2];
if (!["daily", "verdicts", "questions", "remind"].includes(job)) {
  console.error("Usage: npm run cron -- daily | verdicts | questions | remind [query]");
  process.exit(1);
}
const query = process.argv[3] ? `?${process.argv[3]}` : "";
const base = process.env.APP_URL ?? "http://localhost:3000";

const started = Date.now();
const res = await fetch(`${base}/api/cron/${job}${query}`, {
  method: "POST",
  headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
});
console.log(res.status, JSON.stringify(await res.json(), null, 2));
console.log(`${Math.round((Date.now() - started) / 1000)} s`);
