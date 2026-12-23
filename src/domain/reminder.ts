/** Daily reminder (web push): who gets it and what it says. */

export type PushSubscriptionRow = { endpoint: string; user_id: string; p256dh: string; auth: string };

export type PushSubscriptionInput = { endpoint: string; p256dh: string; auth: string };

/** Subscriptions of players who have not started today's match. */
export function reminderTargets<T extends { user_id: string }>(subs: T[], playedToday: Iterable<string>): T[] {
  const played = new Set(playedToday);
  return subs.filter((s) => !played.has(s.user_id));
}

export function reminderMessage(opponentName: string | null): { title: string; body: string; url: string } {
  return {
    title: "Dnevni derbi ⚽",
    body: opponentName ? `${opponentName} je već na terenu. Današnja utakmica te čeka!` : "Današnja utakmica te čeka!",
    url: "/",
  };
}

/** Sent right after the reminder is turned on. */
export const TEST_MESSAGE = {
  title: "Podsjetnik radi 🔔",
  body: "Ovako ćemo ti se javiti u 18:00, ako taj dan još nisi odigrao.",
  url: "/",
};

/**
 * The push services browsers use (Chrome and most Android, Apple, Firefox,
 * Edge). The server posts to the address the browser gives, so no other is accepted.
 */
const PUSH_HOSTS = ["fcm.googleapis.com", "push.apple.com", "push.services.mozilla.com", "notify.windows.com"];

function isPushAddress(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port } = new URL(endpoint);
  return protocol === "https:" && port === "" && PUSH_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));
}

/** Validates what the browser sent; null when it is not a usable subscription. */
export function parseSubscription(body: unknown): PushSubscriptionInput | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = typeof b.endpoint === "string" ? b.endpoint : "";
  const p256dh = typeof b.keys?.p256dh === "string" ? b.keys.p256dh : "";
  const auth = typeof b.keys?.auth === "string" ? b.keys.auth : "";
  if (endpoint.length > 1000 || !isPushAddress(endpoint)) return null;
  if (!p256dh || !auth || p256dh.length > 200 || auth.length > 100) return null;
  return { endpoint, p256dh, auth };
}
