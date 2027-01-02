import "server-only";

import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireEnv } from "@/lib/env";
import { isPaused } from "@/domain/pause";
import { localDate } from "@/domain/time";
import { TEST_MESSAGE, reminderMessage, reminderTargets, type PushSubscriptionInput, type PushSubscriptionRow } from "@/domain/reminder";
import { repo } from "./http";

export async function saveSubscription(userId: string, sub: PushSubscriptionInput): Promise<{ ok: true }> {
  const { error } = await supabaseAdmin()
    .from("push_subscriptions")
    .upsert({ endpoint: sub.endpoint, user_id: userId, p256dh: sub.p256dh, auth: sub.auth }, { onConflict: "endpoint" });
  if (error) throw new Error(error.message);
  return { ok: true };
}

export async function deleteSubscription(userId: string, endpoint: string): Promise<{ ok: true }> {
  const { error } = await supabaseAdmin().from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", endpoint);
  if (error) throw new Error(error.message);
  return { ok: true };
}

/** Every row of a select, 1000 at a time (Supabase caps one response). A failed read stops the job. */
async function all<T>(select: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await select(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) return rows;
  }
}

/** Sends one message. "gone": the player revoked permission or reinstalled; that phone can be forgotten. */
async function send(s: Omit<PushSubscriptionRow, "user_id">, message: ReturnType<typeof reminderMessage>, ttl: number): Promise<"sent" | "gone" | "failed"> {
  webpush.setVapidDetails("https://dnevniderbi.com", requireEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY"), requireEnv("VAPID_PRIVATE_KEY"));
  try {
    // High urgency: otherwise a sleeping Android phone may hold the message back.
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), { TTL: ttl, urgency: "high", timeout: 10_000 });
    return "sent";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("push failed", new URL(s.endpoint).host, status ?? "no reply");
    return "failed";
  }
}

/** One test message to the player's own phone. */
export async function sendTest(userId: string, endpoint: string): Promise<{ sent: boolean; gone: boolean }> {
  const { data, error } = await supabaseAdmin().from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", userId).eq("endpoint", endpoint).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { sent: false, gone: true };
  const result = await send(data, TEST_MESSAGE, 600);
  if (result === "gone") await deleteSubscription(userId, endpoint);
  return { sent: result === "sent", gone: result === "gone" };
}

/**
 * A warning to the admins' phones that something in the game needs a look.
 * Returns how many phones got it: 0 also when no admin has notifications on.
 */
export async function sendToAdmins(body: string): Promise<number> {
  const db = supabaseAdmin();
  const subs = await all<PushSubscriptionRow>((a, b) => db.from("push_subscriptions").select("endpoint, user_id, p256dh, auth").order("endpoint").range(a, b));
  const admins = new Set<string>();
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    for (const u of data.users) if (u.app_metadata?.role === "admin") admins.add(u.id);
    if (data.users.length < 1000) break;
  }
  const message = { title: "Provjera utakmice ⚠️", body, url: "/admin" };
  const results = await Promise.all(subs.filter((s) => admins.has(s.user_id)).map((s) => send(s, message, 24 * 3600)));
  return results.filter((r) => r === "sent").length;
}

/** Sends today's reminder to everyone subscribed who has not started today's match. */
export async function sendReminders(now = new Date()) {
  const db = supabaseAdmin();
  const config = await repo().getConfig();
  const today = localDate(now, config.timezone);
  if (isPaused(config.pause, today)) return { date: today, sent: 0, skipped: 0, removed: 0, failed: 0 };

  const subs = await all<PushSubscriptionRow>((a, b) => db.from("push_subscriptions").select("endpoint, user_id, p256dh, auth").order("endpoint").range(a, b));
  if (!subs.length) return { date: today, sent: 0, skipped: 0, removed: 0, failed: 0 };
  const played = await all<{ user_id: string }>((a, b) => db.from("matches").select("user_id").eq("date", today).order("id").range(a, b));
  const set = (await db.from("daily_sets").select("opponent_name").eq("date", today).maybeSingle()).data;
  const targets = reminderTargets(subs, played.map((m) => m.user_id));
  const message = reminderMessage(set?.opponent_name ?? null);

  // In groups: a thousand connections at once would choke the server.
  const results: Array<Awaited<ReturnType<typeof send>>> = [];
  for (let i = 0; i < targets.length; i += 100) results.push(...(await Promise.all(targets.slice(i, i + 100).map((s) => send(s, message, 6 * 3600)))));
  const gone = targets.filter((_, i) => results[i] === "gone").map((s) => s.endpoint);
  // The addresses are long and travel in the URL: a few at a time.
  for (let i = 0; i < gone.length; i += 10) await db.from("push_subscriptions").delete().in("endpoint", gone.slice(i, i + 10));
  const count = (r: string) => results.filter((x) => x === r).length;
  return { date: today, sent: count("sent"), skipped: subs.length - targets.length, removed: gone.length, failed: count("failed") };
}
