import "server-only";

import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireEnv } from "@/lib/env";
import { localDate } from "@/domain/time";
import { reminderMessage, reminderTargets, type PushSubscriptionInput, type PushSubscriptionRow } from "@/domain/reminder";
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

/** Sends today's reminder to everyone subscribed who has not started today's match. */
export async function sendReminders(now = new Date()) {
  const db = supabaseAdmin();
  const config = await repo().getConfig();
  const today = localDate(now, config.timezone);

  const subs = ((await db.from("push_subscriptions").select("endpoint, user_id, p256dh, auth")).data ?? []) as PushSubscriptionRow[];
  if (!subs.length) return { date: today, sent: 0, skipped: 0, removed: 0 };
  const played = ((await db.from("matches").select("user_id").eq("date", today)).data ?? []).map((m) => m.user_id as string);
  const set = (await db.from("daily_sets").select("opponent_name").eq("date", today).maybeSingle()).data;
  const targets = reminderTargets(subs, played);
  const payload = JSON.stringify(reminderMessage(set?.opponent_name ?? null));

  webpush.setVapidDetails("https://dnevni-derbi.vercel.app", requireEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY"), requireEnv("VAPID_PRIVATE_KEY"));
  let sent = 0;
  const gone: string[] = [];
  await Promise.all(
    targets.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600 });
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // 404/410: the player revoked permission or reinstalled; forget that phone.
        if (status === 404 || status === 410) gone.push(s.endpoint);
        else console.error("push failed", status);
      }
    }),
  );
  if (gone.length) await db.from("push_subscriptions").delete().in("endpoint", gone);
  return { date: today, sent, skipped: subs.length - targets.length, removed: gone.length };
}
